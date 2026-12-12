// Couche d'accès au réseau. L'interface ne connaît que ces méthodes :
//   probe({proto, host, port, etape})            -> état et PID des serveurs
//   udp({host, port, n})                         -> { numbers }
//   connect({clientId, host, port, user, password, etape})
//   call(clientId, serviceId, arg)               -> { output }
//   close(clientId)
// Tout passe par le pont (bridge/plugin.js, démarré avec `npm run dev`) : il compile et lance les
// serveurs C du dépôt, et chaque cadre « Client » y correspond à un vrai processus client.
import { SERVICES, ROLES, AUTH_SIZE, requestSize, targetKey } from "./model.js";

const MAX_CLIENTS = 4;
const plural = (n, w) => `${n} ${w}${n > 1 ? "s" : ""}`;
const bridgeUrl = () => `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/bridge`;

export function createTransport(emit, setNet, setLink) {
  let ws = null;
  let opening = null;
  let seq = 0;
  let nextClient = 0;
  let clients = []; // { id, pid, port, session, waiting, ready }
  const pending = new Map();

  function open() {
    if (ws && ws.readyState === WebSocket.OPEN) return Promise.resolve();
    if (opening) return opening;
    opening = new Promise((resolve, reject) => {
      let sock;
      const down = () => new Error("Pont vers les serveurs C indisponible : lancez l’interface avec « npm run dev ».");
      try { sock = new WebSocket(bridgeUrl()); } catch { opening = null; setLink("down"); return reject(down()); }
      sock.onopen = () => { ws = sock; opening = null; setLink("ok"); resolve(); };
      sock.onerror = () => { opening = null; setLink("down"); reject(down()); };
      sock.onclose = () => {
        if (ws === sock) ws = null;
        setLink("down");
        clients.forEach((c) => { c.ready = null; }); // les processus clients sont perdus avec le pont
        pending.forEach((p) => p.reject(new Error("Connexion au pont perdue.")));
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
      const timer = setTimeout(() => { pending.delete(id); reject(new Error("Le serveur n'a pas répondu (délai dépassé).")); }, ms);
      pending.set(id, { resolve: (m) => (clearTimeout(timer), resolve(m)), reject: (e) => (clearTimeout(timer), reject(e)) });
      ws.send(JSON.stringify({ id, ...msg }));
    });
  }

  const publish = () => setNet({
    clientPid: clients[0]?.pid ?? null,
    clientPort: clients[0]?.port ?? null,
    clients: clients.map((c) => ({ id: c.id, pid: c.pid, port: c.port, connected: !!c.session, waiting: !!c.waiting, child: c.session?.child ?? null })),
  });
  const find = (id) => clients.find((c) => c.id === id) ?? clients[0];

  // le processus client est créé côté pont ; on le recrée si le pont a redémarré
  function spawn(c) {
    if (!c.ready) {
      c.ready = request({ type: "client_new", clientId: c.id })
        .then((m) => { c.pid = m.clientPid; publish(); })
        .catch((e) => { c.ready = null; throw e; });
    }
    return c.ready;
  }
  const newClient = () => { const c = { id: ++nextClient, pid: null, port: null, session: null, waiting: false, ready: null }; clients = [...clients, c]; return c; };

  const absorb = (m) => { if (m.servers) setNet({ servers: m.servers }); };

  // « envoi » -> attente de la réponse du vrai serveur -> « réception » (ou l'échec)
  async function exchange(c, proto, out, msg, inLabel, target, ms) {
    emit({ dir: "out", proto, ...out, target, clientId: c.id });
    try {
      await spawn(c);
      const m = await request({ clientId: c.id, ...msg }, ms);
      absorb(m);
      if (m.clientPid) c.pid = m.clientPid;
      emit({ dir: "in", proto, label: inLabel(m), size: m.bytesIn, ms: m.ms, pid: m.serverPid, target, clientId: c.id });
      return m;
    } catch (e) {
      emit({ dir: "in", proto, label: `échec : ${e.message}`, err: true, target, clientId: c.id });
      throw e;
    }
  }

  return {
    name: "serveurs C",
    init() {},
    dispose() { try { ws?.close(); } catch { /* déjà fermé */ } },

    // repart d'un seul client (au démarrage et à chaque changement d'étape)
    reset() {
      clients.forEach((c) => { if (c.ready) request({ type: "client_drop", clientId: c.id }).catch(() => {}); });
      clients = [];
      const c = newClient();
      publish();
      spawn(c).catch(() => {});
    },
    addClient() {
      if (clients.length >= MAX_CLIENTS) return null;
      const c = newClient();
      publish();
      spawn(c).catch(() => {});
      return c.id;
    },
    // supprime un client déconnecté (il en reste toujours au moins un)
    removeClient(id) {
      const c = clients.find((x) => x.id === id);
      if (!c || c.session || clients.length <= 1) return;
      clients = clients.filter((x) => x.id !== id);
      publish();
      if (c.ready) request({ type: "client_drop", clientId: id }).catch(() => {});
    },

    async probe({ proto, host, port, etape }) {
      try {
        const m = await request({ type: "probe", proto, host, port: Number(port), etape }, 20000);
        absorb(m);
        setNet({ notice: m.startError ?? "" });
      } catch { /* l'état « injoignable » est déjà signalé */ }
    },
    async start({ proto, host, port, etape }) {
      const m = await request({ type: "start", proto, host, port: Number(port), etape }, 30000);
      absorb(m);
      setNet({ notice: "" });
    },

    udp: ({ host, port, n }) => {
      const c = clients[0];
      return exchange(c, "UDP", { label: `n = ${n}`, size: 4 }, { type: "udp", host, port: Number(port), n }, (m) => plural(m.numbers.length, "nombre"), "udp");
    },

    async connect({ clientId, host, port, user, password, etape }) {
      const c = find(clientId);
      const multi = etape === "multiservice";
      const target = multi ? "auth" : "srv";
      emit({ dir: "out", proto: "TCP", label: `AUTH ${user}`, size: AUTH_SIZE, target, clientId: c.id });
      c.waiting = true;
      publish();
      try {
        await spawn(c);
        // en monoclient, un autre client déjà connecté fait attendre celui-ci
        const m = await request({ type: "tcp_connect", clientId: c.id, host, port: Number(port), user, password, etape }, 30000);
        absorb(m);
        c.pid = m.clientPid ?? c.pid;
        c.port = m.clientPort ?? c.port;
        c.session = { etape, port: Number(port), child: m.childPid ?? null };
        c.waiting = false;
        publish();
        emit({ dir: "in", proto: "TCP", label: m.childPid ? `OK · fils ${m.childPid}` : "OK", size: m.bytesIn, ms: m.ms, pid: m.serverPid, target: targetKey(etape, "auth", c.id), clientId: c.id });
        return { services: SERVICES };
      } catch (e) {
        c.waiting = false;
        publish();
        emit({ dir: "in", proto: "TCP", label: `échec : ${e.message}`, err: true, target, clientId: c.id });
        throw e;
      }
    },

    async call(clientId, id, arg) {
      const c = find(clientId);
      if (!c.session) throw new Error("Aucune connexion ouverte.");
      const { etape, port } = c.session;
      const idx = ROLES.findIndex((r) => r.key === id);
      const m = await exchange(
        c, "TCP",
        { label: etape === "multiservice" ? `SERVICE ${id} → :${port + idx}` : `SERVICE ${id}${arg ? " " + arg : ""}`, size: requestSize(etape, id) },
        { type: "tcp_call", service: id, arg },
        (r) => plural(String(r.output).split("\n").length, "ligne"),
        targetKey(etape, id, c.id)
      );
      return { output: m.output };
    },

    async close(clientId) {
      const c = find(clientId);
      if (!c.session) return;
      const { etape } = c.session;
      const target = targetKey(etape, null, c.id);
      if (etape !== "multiservice") emit({ dir: "out", proto: "TCP", label: "FIN", size: requestSize(etape, "end"), target, clientId: c.id });
      try {
        await request({ type: "tcp_close", clientId: c.id });
        if (etape !== "multiservice") emit({ dir: "in", proto: "TCP", label: "Fin de connexion", target, clientId: c.id });
      } catch { /* connexion déjà coupée */ }
      c.session = null;
      publish();
    },
  };
}
