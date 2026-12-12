// Couche d'accès au réseau. L'interface ne connaît que ces 5 méthodes :
//   udp({host, port, n})              -> { numbers: number[] }
//   connect({host, port, user, password, etape}) -> { pid, services }
//   call(serviceId, arg)              -> { output }
//   close()                           -> void
// Deux implémentations : "démo" (simulée dans le navigateur) et "passerelle"
// (WebSocket vers un pont Node qui parle aux vrais serveurs C).

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const jitter = (a, b) => a + Math.random() * (b - a);

export const SERVICES = [
  { id: "time", label: "Date et heure", hint: "Horloge système du serveur" },
  { id: "ls", label: "Liste des fichiers", hint: "Contenu d’un répertoire", arg: { label: "Répertoire", def: "." } },
  { id: "cat", label: "Contenu d’un fichier", hint: "Affiche un fichier texte", arg: { label: "Fichier", def: "notes.txt" } },
  { id: "uptime", label: "Durée de connexion", hint: "Temps écoulé depuis votre connexion" },
];

// Étapes du sujet : quels services le serveur expose-t-il ?
export const ETAPES = [
  { id: "mono", label: "Monoclient / monoserveur", multiClient: false, services: ["time"] },
  { id: "multiclient", label: "Multiclient / monoserveur", multiClient: true, services: ["time"] },
  { id: "multiserveur", label: "Multiclient / multiservice", multiClient: true, services: ["time", "ls", "cat", "uptime"] },
];

const pad = (n) => String(n).padStart(2, "0");

/* ------------------------------------------------------------------ */
/* Mode démo : tout est simulé, aucun serveur nécessaire               */
/* ------------------------------------------------------------------ */
const DEMO_USERS = { admin: "1234" };
const DEMO_DIRS = {
  ".": [
    ["drwxr-xr-x", "-", "src"],
    ["drwxr-xr-x", "-", "docs"],
    ["-rw-r--r--", "1.8K", "Makefile"],
    ["-rw-r--r--", "612B", "notes.txt"],
  ],
  src: [
    ["-rw-r--r--", "4.2K", "serveur.c"],
    ["-rw-r--r--", "2.9K", "client.c"],
  ],
  docs: [["-rw-r--r--", "18K", "rapport.pdf"]],
};
const DEMO_FILES = {
  "notes.txt": "Mini-projet Programmation Système et Réseaux sous UNIX\nService exécuté par le processus fils du serveur.\nRemise : 12 décembre 2025.",
  Makefile: "CC = gcc\nCFLAGS = -Wall -Wextra -g\nall: udp mono multi",
};

function demoTransport(emit) {
  let session = null;
  const log = (dir, proto, label) => emit({ dir, proto, label });

  return {
    name: "démo",
    async udp({ n }) {
      log("out", "UDP", `n = ${n}`);
      await sleep(jitter(180, 380));
      const numbers = Array.from({ length: n }, () => 1 + Math.floor(Math.random() * 1000));
      log("in", "UDP", `${n} nombre${n > 1 ? "s" : ""}`);
      return { numbers };
    },
    async connect({ user, password, etape }) {
      log("out", "TCP", "SYN");
      await sleep(jitter(120, 240));
      log("in", "TCP", "SYN-ACK");
      await sleep(80);
      log("out", "TCP", `AUTH ${user}`);
      await sleep(jitter(150, 300));
      if (DEMO_USERS[user] !== password) {
        log("in", "TCP", "REFUSÉ");
        throw new Error("Identifiants refusés par le serveur.");
      }
      const pid = 4000 + Math.floor(Math.random() * 3000);
      session = { start: Date.now(), pid };
      log("in", "TCP", `OK pid ${pid}`);
      const e = ETAPES.find((x) => x.id === etape) ?? ETAPES[2];
      return { pid, services: SERVICES.filter((s) => e.services.includes(s.id)) };
    },
    async call(id, arg) {
      if (!session) throw new Error("Aucune connexion ouverte.");
      log("out", "TCP", `SERVICE ${id}${arg ? " " + arg : ""}`);
      await sleep(jitter(150, 420));
      let output;
      if (id === "time") {
        const d = new Date();
        output = `Date  : ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}\nHeure : ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
      } else if (id === "ls") {
        const rows = DEMO_DIRS[(arg || ".").replace(/\/$/, "")];
        if (!rows) throw new Error(`${arg} : répertoire introuvable sur le serveur.`);
        output = rows.map(([perm, size, name]) => `${perm}  ${size.padStart(5)}  ${name}`).join("\n");
      } else if (id === "cat") {
        const txt = DEMO_FILES[arg];
        if (txt === undefined) throw new Error(`${arg} : fichier introuvable sur le serveur.`);
        output = txt;
      } else if (id === "uptime") {
        const s = Math.floor((Date.now() - session.start) / 1000);
        output = `Connecté depuis ${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
      } else throw new Error("Service inconnu.");
      log("in", "TCP", `${output.split("\n").length} ligne(s)`);
      return { output };
    },
    async close() {
      if (!session) return;
      log("out", "TCP", "FIN");
      await sleep(120);
      log("in", "TCP", "FIN-ACK");
      session = null;
    },
  };
}

/* ------------------------------------------------------------------ */
/* Mode passerelle : JSON sur WebSocket, voir README                   */
/* ------------------------------------------------------------------ */
function wsTransport(url, emit) {
  let ws = null;
  let seq = 0;
  const pending = new Map();

  const open = () =>
    new Promise((resolve, reject) => {
      ws = new WebSocket(url);
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error(`Passerelle injoignable : ${url}`));
      ws.onclose = () => pending.forEach((p) => p.reject(new Error("Passerelle déconnectée.")));
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data);
        const p = pending.get(m.id);
        if (!p) return;
        pending.delete(m.id);
        m.error ? p.reject(new Error(m.error)) : p.resolve(m);
      };
    });

  async function request(proto, label, msg, summarize) {
    if (!ws || ws.readyState !== WebSocket.OPEN) await open();
    const id = ++seq;
    emit({ dir: "out", proto, label });
    const res = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error("Pas de réponse du serveur (délai dépassé)."));
      }, 5000);
      pending.set(id, {
        resolve: (m) => (clearTimeout(timer), resolve(m)),
        reject: (e) => (clearTimeout(timer), reject(e)),
      });
      ws.send(JSON.stringify({ id, ...msg }));
    });
    emit({ dir: "in", proto, label: summarize(res) });
    return res;
  }

  return {
    name: "passerelle",
    udp: ({ host, port, n }) =>
      request("UDP", `n = ${n}`, { type: "udp", host, port: Number(port), n }, (r) => `${r.numbers.length} nombres`),
    async connect({ host, port, user, password, etape }) {
      const r = await request(
        "TCP",
        `AUTH ${user}`,
        { type: "tcp_connect", host, port: Number(port), user, password, etape },
        (x) => `OK pid ${x.pid ?? "?"}`
      );
      const known = (r.services ?? SERVICES.map((s) => s.id)).map((s) => (typeof s === "string" ? s : s.id));
      return { pid: r.pid, services: SERVICES.filter((s) => known.includes(s.id)) };
    },
    call: (id, arg) =>
      request("TCP", `SERVICE ${id}${arg ? " " + arg : ""}`, { type: "tcp_call", service: id, arg }, (r) => `${String(r.output).split("\n").length} ligne(s)`),
    async close() {
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      await request("TCP", "FIN", { type: "tcp_close" }, () => "FIN-ACK");
    },
  };
}

export function createTransport(mode, wsUrl, emit) {
  return mode === "demo" ? demoTransport(emit) : wsTransport(wsUrl, emit);
}
