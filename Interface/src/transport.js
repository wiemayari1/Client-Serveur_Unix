// Couche d'accès au réseau. L'interface ne connaît que ces méthodes :
//   probe({proto, host, port, etape})            -> état et PID des serveurs
//   udp({host, port, n})                         -> { numbers }
//   connect({host, port, user, password, etape}) -> { services }
//   call(serviceId, arg)                         -> { output }
//   close()
// Deux implémentations : « démo » (simulée dans le navigateur) et « passerelle »
// (WebSocket vers gateway/server.js, qui parle aux vrais serveurs C).
import { SERVICES, ROLES, AUTH_SIZE, requestSize, targetKey } from "./model.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a));
const pad = (n) => String(n).padStart(2, "0");
const plural = (n, w) => `${n} ${w}${n > 1 ? "s" : ""}`;

/* ------------------------------------------------------------------ */
/* Mode démo : tout est simulé, aucun serveur nécessaire               */
/* ------------------------------------------------------------------ */
const DIRS = {
  ".": ["Makefile", "README.md", "test.sh", "Interface", "TCP", "UDP"],
  UDP: ["serveurUDP.c", "clientUDP.c"],
  Interface: ["package.json", "gateway", "src"],
  TCP: ["Mono", "MultiClient_MonoServeur", "MultiClient_MultiServeur"],
  "TCP/Mono": ["serveur.c", "client.c"],
};
const FILES = {
  Makefile: "# commandes : make help\n\nCC      = gcc\nCFLAGS  = -Wall -Wextra -g\n\nBIN = bin\nOBJ = obj",
  "README.md": "# Client / Serveur sous UNIX — UDP et TCP",
  "test.sh": "#!/bin/sh\n# usage : ./test.sh [udp|mono|multiclient|multiservice]",
};
const refused = (p) => p.startsWith("/") || p.includes("..");

function demoTransport(emit, setNet) {
  const clientPid = rnd(9000, 30000);
  const clientPort = rnd(40000, 60000);
  const parent = rnd(2000, 8000);
  const servers = {
    udp: { pid: parent, up: true },
    srv: { pid: parent + 1, up: true },
    ...Object.fromEntries(ROLES.map((r, i) => [r.key, { pid: parent + 10 + i, up: true }])),
  };
  let session = null;
  let peers = [];

  const ports = (port) =>
    Object.fromEntries(Object.entries(servers).map(([k, v]) => {
      const i = ROLES.findIndex((r) => r.key === k);
      return [k, { ...v, port: Number(port) + Math.max(i, 0) }];
    }));
  const publish = () => setNet({ children: session?.child ? [{ pid: session.child, peerPort: clientPort, mine: true }, ...peers] : peers });

  return {
    name: "démo",
    init() { setNet({ clientPid, clientPort, servers: ports(0) }); },
    async probe({ port }) { setNet({ clientPid, clientPort, servers: ports(port) }); },
    async udp({ port, n }) {
      setNet({ servers: ports(port) });
      emit({ dir: "out", proto: "UDP", label: `n = ${n}`, size: 4, target: "udp" });
      const ms = rnd(180, 380);
      await sleep(ms);
      const numbers = Array.from({ length: n }, () => 1 + Math.floor(Math.random() * 100));
      emit({ dir: "in", proto: "UDP", label: plural(n, "nombre"), size: n * 4, ms, pid: servers.udp.pid, target: "udp" });
      return { numbers };
    },
    async connect({ port, user, password, etape }) {
      setNet({ servers: ports(port) });
      const target = etape === "multiservice" ? "auth" : "srv";
      emit({ dir: "out", proto: "TCP", label: `AUTH ${user}`, size: AUTH_SIZE, target });
      const ms = rnd(150, 300);
      await sleep(ms);
      if (user !== "admin" || password !== "1234") {
        emit({ dir: "in", proto: "TCP", label: "REFUSÉ", size: etape === "multiservice" ? 16 : 4, ms, pid: servers[target === "auth" ? "auth" : "srv"].pid, target, err: true });
        throw new Error("Identifiants refusés par le serveur.");
      }
      const child = etape === "multiclient" ? parent + rnd(100, 400) : null;
      session = { start: Date.now(), child, etape, port: Number(port) };
      emit({ dir: "in", proto: "TCP", label: child ? `OK · fils ${child}` : "OK", size: etape === "multiservice" ? 16 : 4, ms, pid: child ?? servers[target].pid, target: targetKey(etape, "auth", child) });
      publish();
      return { services: SERVICES };
    },
    async call(id, arg) {
      if (!session) throw new Error("Aucune connexion ouverte.");
      const { etape, child, port } = session;
      const target = targetKey(etape, id, child);
      const idx = ROLES.findIndex((r) => r.key === id);
      emit({ dir: "out", proto: "TCP", label: etape === "multiservice" ? `SERVICE ${id} → :${port + idx}` : `SERVICE ${id}${arg ? " " + arg : ""}`, size: requestSize(etape, id), target });
      const ms = rnd(150, 400);
      await sleep(ms);
      let output;
      if (id === "time") {
        const d = new Date();
        output = `Date et heure : ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
      } else if (id === "ls") {
        const dir = (arg || ".").replace(/\/$/, "") || ".";
        if (refused(dir)) output = "Acces refuse a ce repertoire.";
        else if (!DIRS[dir]) output = "Erreur ouverture repertoire.";
        else output = `Liste des fichiers de ${dir} :\n${DIRS[dir].join("\n")}`;
      } else if (id === "cat") {
        if (!arg) output = "Nom de fichier manquant.";
        else if (refused(arg)) output = "Acces refuse a ce fichier.";
        else output = FILES[arg] ?? "Impossible d'ouvrir le fichier.";
      } else {
        output = `Duree de connexion : ${Math.round((Date.now() - session.start) / 1000)} secondes`;
      }
      emit({ dir: "in", proto: "TCP", label: plural(output.split("\n").length, "ligne"), size: 4096, ms, pid: child ?? servers[target]?.pid ?? servers.srv.pid, target });
      return { output };
    },
    async close() {
      if (!session) return;
      const { etape, child } = session;
      if (etape !== "multiservice") {
        emit({ dir: "out", proto: "TCP", label: "FIN", size: requestSize(etape, "end"), target: targetKey(etape, null, child) });
        await sleep(120);
        emit({ dir: "in", proto: "TCP", label: "Fin de connexion", size: 4096, ms: 120, pid: child ?? servers.srv.pid, target: targetKey(etape, null, child) });
      }
      session = null;
      peers = [];
      publish();
    },
    // « + client » : un autre client se connecte (fils en plus, ou file d'attente en monoclient)
    addPeer(etape) {
      peers = [...peers, etape === "multiclient"
        ? { pid: parent + rnd(400, 900), peerPort: rnd(40000, 60000), mine: false }
        : { pid: null, waiting: true, peerPort: rnd(40000, 60000), mine: false }];
      publish();
    },
  };
}

/* ------------------------------------------------------------------ */
/* Mode passerelle : JSON sur WebSocket, voir gateway/server.js        */
/* ------------------------------------------------------------------ */
function wsTransport(url, emit, setNet, setLink) {
  let ws = null;
  let opening = null;
  let seq = 0;
  let ctx = null; // { etape } de la session TCP en cours
  const pending = new Map();

  function open() {
    if (ws && ws.readyState === WebSocket.OPEN) return Promise.resolve();
    if (opening) return opening;
    opening = new Promise((resolve, reject) => {
      let sock;
      try { sock = new WebSocket(url); } catch { opening = null; setLink("down"); return reject(new Error(`Adresse de passerelle invalide : ${url}`)); }
      sock.onopen = () => { ws = sock; opening = null; setLink("ok"); resolve(); };
      sock.onerror = () => { opening = null; setLink("down"); reject(new Error(`Passerelle injoignable (${url}). Lancez « npm run gateway ».`)); };
      sock.onclose = () => {
        if (ws === sock) ws = null;
        setLink("down");
        pending.forEach((p) => p.reject(new Error("Passerelle déconnectée.")));
        pending.clear();
      };
      sock.onmessage = (e) => {
        let m;
        try { m = JSON.parse(e.data); } catch { return; }
        const p = pending.get(m.id);
        if (!p) return;
        pending.delete(m.id);
        m.error ? p.reject(new Error(m.error)) : p.resolve(m);
      };
    });
    return opening;
  }

  async function request(msg, ms = 10000) {
    await open();
    const id = ++seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { pending.delete(id); reject(new Error("La passerelle n'a pas répondu (délai dépassé).")); }, ms);
      pending.set(id, { resolve: (m) => (clearTimeout(timer), resolve(m)), reject: (e) => (clearTimeout(timer), reject(e)) });
      ws.send(JSON.stringify({ id, ...msg }));
    });
  }

  const absorb = (m) => {
    const patch = {};
    if (m.clientPid) patch.clientPid = m.clientPid;
    if (m.clientPort) patch.clientPort = m.clientPort;
    if (m.servers) patch.servers = m.servers;
    if (m.children) patch.children = m.children;
    if (Object.keys(patch).length) setNet(patch);
  };
  const mineOf = (m) => m.children?.find((c) => c.mine)?.pid ?? m.serverPid ?? null;

  // émet « envoi », attend la réponse, émet « réception » (ou l'échec)
  async function exchange(proto, out, msg, inLabel, target) {
    emit({ dir: "out", proto, ...out, target });
    try {
      const m = await request(msg);
      absorb(m);
      emit({ dir: "in", proto, label: inLabel(m), size: m.bytesIn, ms: m.ms, pid: m.serverPid, target });
      return m;
    } catch (e) {
      emit({ dir: "in", proto, label: `échec : ${e.message}`, err: true, target });
      throw e;
    }
  }

  return {
    name: "passerelle",
    init() {},
    dispose() { try { ws?.close(); } catch { /* déjà fermé */ } },
    async probe({ proto, host, port, etape }) {
      try { absorb(await request({ type: "probe", proto, host, port: Number(port), etape }, 4000)); } catch { /* l'état « injoignable » est déjà signalé */ }
    },
    udp: ({ host, port, n }) =>
      exchange("UDP", { label: `n = ${n}`, size: 4 }, { type: "udp", host, port: Number(port), n }, (m) => plural(m.numbers.length, "nombre"), "udp"),
    async connect({ host, port, user, password, etape }) {
      const multi = etape === "multiservice";
      const m = await exchange(
        "TCP", { label: `AUTH ${user}`, size: AUTH_SIZE },
        { type: "tcp_connect", host, port: Number(port), user, password, etape },
        (r) => (r.serverPid && etape === "multiclient" ? `OK · fils ${r.serverPid}` : "OK"),
        multi ? "auth" : "srv"
      );
      ctx = { etape, port: Number(port), child: etape === "multiclient" ? mineOf(m) : null };
      return { services: SERVICES };
    },
    async call(id, arg) {
      if (!ctx) throw new Error("Aucune connexion ouverte.");
      const { etape, port } = ctx;
      const target = targetKey(etape, id, ctx.child);
      const m = await exchange(
        "TCP",
        { label: etape === "multiservice" ? `SERVICE ${id} → :${port + ROLES.findIndex((r) => r.key === id)}` : `SERVICE ${id}${arg ? " " + arg : ""}`, size: requestSize(etape, id) },
        { type: "tcp_call", service: id, arg },
        (r) => plural(String(r.output).split("\n").length, "ligne"),
        target
      );
      return { output: m.output };
    },
    async close() {
      if (!ctx) return;
      const { etape, child } = ctx;
      ctx = null;
      if (etape === "multiservice") return;
      emit({ dir: "out", proto: "TCP", label: "FIN", size: requestSize(etape, "end"), target: targetKey(etape, null, child) });
      try {
        await request({ type: "tcp_close" });
        emit({ dir: "in", proto: "TCP", label: "Fin de connexion", target: targetKey(etape, null, child) });
        setNet({ children: [] });
      } catch { /* connexion déjà coupée */ }
    },
  };
}

export function createTransport(mode, wsUrl, emit, setNet, setLink) {
  return mode === "demo" ? demoTransport(emit, setNet) : wsTransport(wsUrl, emit, setNet, setLink);
}
