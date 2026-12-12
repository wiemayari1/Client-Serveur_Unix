// Passerelle WebSocket <-> serveurs C.
// Le navigateur ne peut pas ouvrir de socket brut : cette passerelle parle en JSON avec
// l'interface et en binaire (les structures du code C) avec les vrais serveurs.
//
//   npm run gateway            ->  ws://127.0.0.1:8080
//   PORT=9000 npm run gateway  ->  autre port
import { WebSocketServer } from "ws";
import net from "node:net";
import dgram from "node:dgram";
import os from "node:os";
import { listeners, peers } from "./proc.js";

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.GATEWAY_HOST || "127.0.0.1";
const NMAX_UDP = 100;     // NMAX du serveur UDP
const REPLY = 4096;       // NMAX des réponses TCP
const TL = 50;            // login / mot de passe
const LE = os.endianness() === "LE";

const FILE_OF = { time: 1, ls: 2, cat: 3, uptime: 4 };
const ROLES = ["auth", "time", "ls", "cat", "uptime"];

/* ------------------------------ utilitaires ------------------------------ */
class Fail extends Error {}
const now = () => Number(process.hrtime.bigint() / 1000n) / 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function fixed(text, size) {
  const b = Buffer.alloc(size);
  b.write(String(text ?? ""), 0, size - 1, "utf8");
  return b;
}
const cstr = (buf) => {
  const i = buf.indexOf(0);
  return buf.subarray(0, i < 0 ? buf.length : i).toString("utf8").replace(/\s+$/, "");
};
function checkPort(p, extra = 0) {
  const n = Number(p);
  if (!Number.isInteger(n) || n < 1 || n + extra > 65535) throw new Fail(`Port invalide : ${p}`);
  return n;
}
function explain(e, host, port) {
  if (e instanceof Fail) return e.message;
  switch (e?.code) {
    case "ECONNREFUSED": return `Connexion refusée sur ${host}:${port}. Le serveur est-il lancé ?`;
    case "ENOTFOUND": case "EAI_AGAIN": return `Hôte introuvable : ${host}`;
    case "ECONNRESET": case "EPIPE": return "Connexion coupée par le serveur.";
    default: return e?.message || String(e);
  }
}

// Lecture d'un nombre exact d'octets sur un flux TCP.
class Reader {
  constructor(sock) {
    this.buf = Buffer.alloc(0);
    this.err = null;
    this.wake = null;
    sock.on("data", (d) => { this.buf = Buffer.concat([this.buf, d]); this.notify(); });
    sock.on("close", () => { this.err ??= new Fail("Le serveur a fermé la connexion."); this.notify(); });
    sock.on("error", (e) => { this.err = e; this.notify(); });
  }
  notify() { const w = this.wake; this.wake = null; w?.(); }
  async read(n, ms, onTimeout) {
    const limit = Date.now() + ms;
    while (this.buf.length < n) {
      if (this.err) throw this.err;
      const left = limit - Date.now();
      if (left <= 0) throw new Fail(onTimeout);
      await new Promise((r) => { this.wake = r; setTimeout(r, left); });
    }
    const out = this.buf.subarray(0, n);
    this.buf = this.buf.subarray(n);
    return out;
  }
}

function dial(host, port, ms = 4000) {
  return new Promise((resolve, reject) => {
    const sock = net.connect({ host, port, family: 4 });
    const t = setTimeout(() => { sock.destroy(); reject(new Fail(`Délai dépassé en se connectant à ${host}:${port}.`)); }, ms);
    sock.once("connect", () => { clearTimeout(t); sock.setNoDelay(true); resolve(sock); });
    sock.once("error", (e) => { clearTimeout(t); reject(e); });
  });
}

/* --------------------------------- UDP ---------------------------------- */
async function udp({ host, port, n }) {
  port = checkPort(port);
  n = Number(n);
  if (!Number.isInteger(n) || n < 1 || n > NMAX_UDP) throw new Fail(`n doit être compris entre 1 et ${NMAX_UDP} (NMAX du serveur).`);
  const sock = dgram.createSocket("udp4");
  try {
    const t0 = now();
    const reply = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Fail(`Pas de réponse du serveur UDP sur ${host}:${port} (délai dépassé).`)), 3000);
      sock.once("error", (e) => { clearTimeout(timer); reject(e); });
      sock.once("message", (m) => { clearTimeout(timer); resolve(m); });
      sock.connect(port, host, () => {
        const b = Buffer.alloc(4);
        LE ? b.writeInt32LE(n) : b.writeInt32BE(n);
        sock.send(b, (e) => e && reject(e));
      });
    });
    const ms = now() - t0;
    const numbers = [];
    for (let i = 0; i + 4 <= reply.length; i += 4) numbers.push(LE ? reply.readInt32LE(i) : reply.readInt32BE(i));
    if (numbers.length !== n) throw new Fail(`Réponse inattendue : ${numbers.length} nombre(s) reçu(s) au lieu de ${n}.`);
    return {
      numbers, ms, bytesOut: 4, bytesIn: reply.length,
      clientPid: process.pid, clientPort: sock.address().port,
      serverPid: listeners([port], "udp")[port].pid,
      servers: { udp: { port, ...listeners([port], "udp")[port] } },
    };
  } catch (e) {
    throw new Fail(e?.code === "ECONNREFUSED" ? `Aucun serveur UDP n'écoute sur ${host}:${port}.` : explain(e, host, port));
  } finally {
    try { sock.close(); } catch { /* déjà fermé */ }
  }
}

/* --------------------------------- TCP ---------------------------------- */
// Une session par connexion WebSocket. Trois protocoles, un par étape du projet :
//   mono         : int natif + param[100]       ; auth : int natif (4 o)
//   multiclient  : int32 réseau + param[100]    ; auth : int32 réseau (4 o)
//   multiservice : {choix, jeton, debut, param[104]} sur le port P+choix ; auth : {ok, jeton, debut} (16 o)
function serversFor(etape, port) {
  if (etape === "multiservice") {
    const l = listeners(ROLES.map((_, i) => port + i));
    return Object.fromEntries(ROLES.map((k, i) => [k, { port: port + i, ...l[port + i] }]));
  }
  return { srv: { port, ...listeners([port])[port] } };
}

function childrenOf(s) {
  if (s.etape !== "multiclient") return [];
  return peers(s.port)
    .filter((p) => p.pid)
    .map((p) => ({ pid: p.pid, peerPort: p.peerPort, mine: p.peerPort === s.sock?.localPort }));
}

async function tcpConnect(s, { host, port, user, password, etape }) {
  if (!["mono", "multiclient", "multiservice"].includes(etape)) throw new Fail("Étape inconnue.");
  port = checkPort(port, etape === "multiservice" ? 4 : 0);
  if (!user || !password) throw new Fail("Identifiant et mot de passe requis.");
  if (Buffer.byteLength(user) >= TL || Buffer.byteLength(password) >= TL) throw new Fail(`Identifiant et mot de passe : ${TL - 1} octets au maximum.`);
  await tcpClose(s, true);

  const login = Buffer.concat([fixed(user, TL), fixed(password, TL)]);
  const sock = await dial(host, port);
  const rd = new Reader(sock);
  const t0 = now();
  const wait = etape === "mono"
    ? "Pas de réponse : en monoclient le serveur sert un seul client à la fois, un autre est peut-être connecté."
    : "Le serveur n'a pas répondu à l'authentification.";
  try {
    sock.write(login);
    if (etape === "multiservice") {
      const r = await rd.read(16, 6000, wait);
      const clientPort = sock.localPort;
      sock.destroy();
      if (r.readInt32BE(0) === 0) throw new Fail("Identifiants refusés par le serveur.");
      Object.assign(s, { etape, host, port, token: Buffer.from(r.subarray(4, 8)), debut: Buffer.from(r.subarray(8, 16)), sock: null, rd: null });
      return { ms: now() - t0, bytesOut: 100, bytesIn: 16, clientPid: process.pid, clientPort, servers: serversFor(etape, port), children: [] };
    }
    const r = await rd.read(4, 6000, wait);
    const ok = etape === "mono" ? (LE ? r.readInt32LE(0) : r.readInt32BE(0)) : r.readInt32BE(0);
    if (ok === 0) throw new Fail("Identifiants refusés par le serveur.");
    Object.assign(s, { etape, host, port, sock, rd });
    sock.on("close", () => { if (s.sock === sock) s.sock = null; });
    await sleep(30); // laisse le fils du serveur apparaître dans /proc
    const children = childrenOf(s);
    const mine = children.find((c) => c.mine);
    return { ms: now() - t0, bytesOut: 100, bytesIn: 4, clientPid: process.pid, clientPort: sock.localPort, serverPid: mine?.pid ?? serversFor(etape, port).srv.pid, servers: serversFor(etape, port), children };
  } catch (e) {
    sock.destroy();
    throw new Fail(explain(e, host, port));
  }
}

async function tcpCall(s, { service, arg }) {
  const choix = FILE_OF[service];
  if (!choix) throw new Fail("Service inconnu.");
  if (!s.etape || (s.etape !== "multiservice" && !s.sock)) throw new Fail("Aucune connexion ouverte.");
  const param = fixed(arg ?? "", s.etape === "multiservice" ? 104 : 100);
  if (Buffer.byteLength(arg ?? "") >= param.length) throw new Fail(`Paramètre trop long (${param.length - 1} octets au maximum).`);
  const t0 = now();
  const gone = "Le serveur n'a pas répondu.";

  if (s.etape === "multiservice") {
    const port = s.port + choix;
    const req = Buffer.alloc(120);
    req.writeInt32BE(choix, 0);
    s.token.copy(req, 4);
    s.debut.copy(req, 8);
    param.copy(req, 16);
    let sock;
    try {
      sock = await dial(s.host, port);
      const rd = new Reader(sock);
      sock.write(req);
      const out = await rd.read(REPLY, 6000, gone);
      return { output: cstr(out), ms: now() - t0, bytesOut: 120, bytesIn: REPLY, serverPid: listeners([port])[port].pid, port, clientPid: process.pid, clientPort: sock.localPort, servers: serversFor(s.etape, s.port) };
    } catch (e) {
      throw new Fail(explain(e, s.host, port));
    } finally { sock?.destroy(); }
  }

  // mono : l'entier, puis le paramètre seulement pour les services 2 et 3
  // multiclient : toujours la structure complète {choix, param[100]}
  const head = Buffer.alloc(4);
  s.etape === "mono" ? (LE ? head.writeInt32LE(choix) : head.writeInt32BE(choix)) : head.writeInt32BE(choix);
  const withParam = s.etape === "multiclient" || choix === 2 || choix === 3;
  try {
    s.sock.write(withParam ? Buffer.concat([head, param]) : head);
    const out = await s.rd.read(REPLY, 6000, gone);
    const children = childrenOf(s);
    return { output: cstr(out), ms: now() - t0, bytesOut: withParam ? 104 : 4, bytesIn: REPLY, serverPid: children.find((c) => c.mine)?.pid ?? null, children };
  } catch (e) {
    throw new Fail(explain(e, s.host, s.port));
  }
}

async function tcpClose(s, silent = false) {
  const { sock, rd, etape } = s;
  s.sock = s.rd = null;
  if (!sock || sock.destroyed) return {};
  try {
    const b = Buffer.alloc(4);
    etape === "mono" ? (LE ? b.writeInt32LE(5) : b.writeInt32BE(5)) : b.writeInt32BE(5);
    sock.write(b);
    if (!silent) await rd.read(REPLY, 1500, "").catch(() => {});
  } catch { /* le serveur a déjà coupé */ }
  sock.destroy();
  return {};
}

// État des serveurs vu depuis la machine de la passerelle (local uniquement).
function probe({ proto, host, port, etape }) {
  const local = ["localhost", "127.0.0.1", "::1", "0.0.0.0", os.hostname()].includes(String(host));
  port = checkPort(port, proto === "tcp" && etape === "multiservice" ? 4 : 0);
  if (!local) return { servers: {}, children: [], remote: true, clientPid: process.pid };
  if (proto === "udp") return { servers: { udp: { port, ...listeners([port], "udp")[port] } }, clientPid: process.pid };
  return { servers: serversFor(etape, port), clientPid: process.pid };
}

/* ------------------------------ WebSocket ------------------------------- */
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
const wss = new WebSocketServer({
  host: HOST,
  port: PORT,
  // un site web quelconque ne doit pas pouvoir piloter la passerelle
  verifyClient: ({ origin }) => !origin || LOCAL_ORIGIN.test(origin),
});

wss.on("connection", (ws) => {
  const s = { etape: null, sock: null, rd: null };
  let chain = Promise.resolve();

  async function handle(m) {
    switch (m.type) {
      case "udp": return udp(m);
      case "tcp_connect": return tcpConnect(s, m);
      case "tcp_call": return tcpCall(s, m);
      case "tcp_close": return tcpClose(s);
      case "probe": {
        const r = probe(m);
        if (m.proto === "tcp" && m.etape === "multiclient" && s.sock) r.children = childrenOf(s);
        else if (m.proto === "tcp" && m.etape === "multiclient") r.children = peers(checkPort(m.port)).filter((p) => p.pid).map((p) => ({ pid: p.pid, peerPort: p.peerPort, mine: false }));
        return r;
      }
      default: throw new Fail("Requête inconnue.");
    }
  }

  ws.on("message", (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    chain = chain.then(async () => {
      let reply;
      try { reply = await handle(m); } catch (e) { reply = { error: explain(e, m.host, m.port) }; }
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ id: m.id, ...reply }));
    });
  });
  ws.on("close", () => { s.sock?.destroy(); });
});

wss.on("listening", () => console.log(`Passerelle prête : ws://${HOST}:${PORT}`));
wss.on("error", (e) => {
  console.error(e.code === "EADDRINUSE" ? `Le port ${PORT} est déjà utilisé (PORT=9000 npm run gateway).` : e.message);
  process.exit(1);
});
