// Passerelle : le navigateur ne peut pas ouvrir de socket TCP/UDP, ce programme
// le fait à sa place. Il reçoit des messages JSON par WebSocket, parle aux
// serveurs C avec exactement les mêmes octets que les clients C, et renvoie
// la réponse en JSON.
//
//   cd Interface/pont && npm install && node pont.js        (port 8080)
//
// Formats des messages : voir les structures t_auth / t_requete des sources C.

const net = require("net");
const dgram = require("dgram");
const { WebSocketServer } = require("ws");

const PORT = Number(process.env.PORT || 8080);
const TL = 50;        // taille login / mot de passe
const NMAX = 4096;    // taille d'une réponse du serveur
const NUM = { date: 1, liste: 2, fichier: 3, duree: 4, fin: 5 };

/* ---------- outils ---------- */

// chaîne -> champ de n octets, complété par des zéros (comme char[n] en C)
const champ = (txt, n) => {
  const b = Buffer.alloc(n);
  b.write(String(txt ?? ""), 0, n - 1, "utf8");
  return b;
};
// réponse du serveur : texte jusqu'au premier '\0'
const texte = (b) => {
  const fin = b.indexOf(0);
  return b.toString("utf8", 0, fin < 0 ? b.length : fin);
};
const int32 = (v, bigEndian) => {
  const b = Buffer.alloc(4);
  bigEndian ? b.writeInt32BE(v) : b.writeInt32LE(v);
  return b;
};

// read() de n octets exactement, même si TCP les livre en plusieurs morceaux
class Flux {
  constructor(sock) {
    this.sock = sock;
    this.buf = Buffer.alloc(0);
    sock.on("data", (d) => { this.buf = Buffer.concat([this.buf, d]); this.verifier(); });
    sock.on("close", () => { this.ferme = true; this.verifier(); });
    sock.on("error", (e) => { this.erreur = e; this.verifier(); });
  }
  lire(n) {
    return new Promise((resolve, reject) => {
      this.attente = { n, resolve, reject };
      this.verifier();
    });
  }
  verifier() {
    const a = this.attente;
    if (!a) return;
    if (this.buf.length >= a.n) {
      this.attente = null;
      const out = this.buf.subarray(0, a.n);
      this.buf = this.buf.subarray(a.n);
      a.resolve(out);
    } else if (this.erreur || this.ferme) {
      this.attente = null;
      a.reject(new Error("Connexion fermée par le serveur."));
    }
  }
  ecrire(b) { this.sock.write(b); }
  fermer() { this.sock.destroy(); }
}

// socket() + connect()
function connecter(host, port) {
  return new Promise((resolve, reject) => {
    const s = net.connect({ host, port, family: 4 });
    s.once("connect", () => resolve(new Flux(s)));
    s.once("error", () => reject(new Error(`Connexion refusée par ${host}:${port} (serveur lancé ?)`)));
  });
}

/* ---------- UDP : sendto() puis recvfrom() ---------- */
function udp({ host, port, n }) {
  return new Promise((resolve, reject) => {
    const s = dgram.createSocket("udp4");
    const fin = (err, val) => { clearTimeout(t); s.close(); err ? reject(err) : resolve(val); };
    const t = setTimeout(() => fin(new Error("Pas de réponse du serveur UDP (délai dépassé).")), 3000);
    s.on("error", (e) => fin(e));
    s.on("message", (msg) => {
      const numbers = [];
      for (let i = 0; i + 4 <= msg.length; i += 4) numbers.push(msg.readInt32LE(i));
      fin(null, { numbers });
    });
    s.send(int32(n, false), port, host, (e) => e && fin(e));
  });
}

/* ---------- TCP : une session par connexion WebSocket ---------- */
async function tcpConnect(sess, { host, port, user, password, etape }) {
  Object.assign(sess, { host, port, etape, token: null });
  const f = await connecter(host, port);
  let ok;
  if (etape === "mono") {
    // le client mono écrit login[50] puis password[50]; auth est un int natif
    f.ecrire(Buffer.concat([champ(user, TL), champ(password, TL)]));
    ok = (await f.lire(4)).readInt32LE(0);
    sess.flux = f;
  } else if (etape === "multiclient") {
    f.ecrire(Buffer.concat([champ(user, TL), champ(password, TL)]));
    ok = (await f.lire(4)).readInt32BE(0);
    sess.flux = f;
  } else {
    // multiservice : t_auth, réponse t_rep_auth { ok, jeton, début } = 16 octets
    f.ecrire(Buffer.concat([champ(user, TL), champ(password, TL)]));
    const r = await f.lire(16);
    ok = r.readInt32BE(0);
    sess.token = r.subarray(4, 16);   // jeton + début, renvoyés tels quels
    f.fermer();
  }
  if (!ok) { sess.flux?.fermer(); sess.flux = null; sess.etape = null; }
  return { ok: !!ok };
}

async function tcpCall(sess, { service, arg }) {
  if (!sess.etape) throw new Error("Aucune connexion ouverte.");
  const num = NUM[service];
  if (!num) throw new Error("Service inconnu.");
  const { etape } = sess;

  if (etape === "mono") {
    const parts = [int32(num, false)];
    if (num === 2 || num === 3) parts.push(champ(arg, 100));
    sess.flux.ecrire(Buffer.concat(parts));
    const out = texte(await sess.flux.lire(NMAX));
    if (num === 5) tcpClose(sess);
    return { output: out };
  }
  if (etape === "multiclient") {
    sess.flux.ecrire(Buffer.concat([int32(num, true), champ(arg, 100)]));
    const out = texte(await sess.flux.lire(NMAX));
    if (num === 5) tcpClose(sess);
    return { output: out };
  }
  // multiservice : le client C ne contacte aucun serveur pour « Fin »
  if (num === 5) { tcpClose(sess); return { output: "Fin de connexion." }; }
  // sinon une nouvelle connexion vers le port P + choix
  const f = await connecter(sess.host, sess.port + num);
  f.ecrire(Buffer.concat([int32(num, true), sess.token, champ(arg, 104)]));
  const out = texte(await f.lire(NMAX));
  f.fermer();
  return { output: out };
}

function tcpClose(sess) {
  sess.flux?.fermer();
  sess.flux = null;
  sess.etape = null;
}

/* ---------- WebSocket ---------- */
// Seules les pages servies depuis cette machine peuvent utiliser la passerelle.
const originOk = (o) => !o || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);

const wss = new WebSocketServer({
  host: "127.0.0.1",
  port: PORT,
  verifyClient: ({ origin }) => originOk(origin),
});

wss.on("connection", (ws) => {
  const sess = {};
  ws.on("message", async (data) => {
    let m;
    try { m = JSON.parse(data); } catch { return; }
    try {
      let rep;
      if (m.type === "udp") rep = await udp(m);
      else if (m.type === "tcp_connect") rep = await tcpConnect(sess, m);
      else if (m.type === "tcp_call") rep = await tcpCall(sess, m);
      else if (m.type === "tcp_close") { tcpClose(sess); rep = {}; }
      else throw new Error("Message inconnu.");
      ws.send(JSON.stringify({ id: m.id, ...rep }));
    } catch (e) {
      ws.send(JSON.stringify({ id: m.id, error: e.message }));
    }
  });
  ws.on("close", () => tcpClose(sess));
});

console.log(`Passerelle prête : ws://localhost:${PORT}`);
