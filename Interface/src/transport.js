// Accès au réseau. L'interface n'utilise que ces méthodes :
//   udp({host, port, n})                          -> { numbers }
//   connect({host, port, user, password, etape})  -> { ok, pid }
//   call(serviceId, arg)                          -> { output }
//   close()
// Deux implémentations : "simulation" (dans le navigateur) et
// "passerelle" (WebSocket vers pont/pont.js, qui parle aux vrais serveurs C).

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pause = () => sleep(120 + Math.random() * 220);

export const NMAX = 100; // défini dans clientUDP.c

// Même menu que les clients C
export const SERVICES = [
  { id: "date", num: 1, label: "Date et heure" },
  { id: "liste", num: 2, label: "Liste des fichiers", arg: { name: "rep", label: "Répertoire (. = courant)", def: "." } },
  { id: "fichier", num: 3, label: "Contenu d'un fichier", arg: { name: "fichier", label: "Nom du fichier", def: "Makefile" } },
  { id: "duree", num: 4, label: "Durée de connexion" },
  { id: "fin", num: 5, label: "Fin" },
];

// Les trois étapes du sujet, avec les exécutables produits par le Makefile
export const ETAPES = [
  { id: "mono", label: "Monoclient", detail: "un client à la fois", serveur: "serveur_mono", client: "client_mono", fork: false },
  { id: "multiclient", label: "Multiclient", detail: "un fork() par client", serveur: "serveur_multiclient", client: "client_multiclient", fork: true },
  { id: "multiservice", label: "Multiservice", detail: "un serveur par service (5 ports)", serveur: "serveur_multiservice", client: "client_multiservice", fork: true },
];

/* ------------------------------------------------------------------ */
/* Simulation : reproduit les réponses des programmes C                */
/* ------------------------------------------------------------------ */
const DIRS = {
  ".": [".", "..", "Makefile", "README.md", "UDP", "TCP", "Interface"],
  UDP: [".", "..", "serveurUDP.c", "clientUDP.c"],
  TCP: [".", "..", "Mono", "MultiClient_MonoServeur", "MultiClient_MultiServeur"],
  "TCP/Mono": [".", "..", "serveur.c", "client.c"],
};
const FILES = {
  Makefile: "CC      = gcc\nCFLAGS  = -Wall -Wextra -g\n\nall: udp mono multiclient multiservice\n",
  "README.md": "# Client / Serveur sous UNIX\nMini-projet Programmation Système et Réseaux.\n",
  "UDP/clientUDP.c": "#include <stdio.h>\n#include <sys/socket.h>\n#define NMAX 100\n/* ... */\n",
};
const p2 = (n) => String(n).padStart(2, "0");
const JOURS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MOIS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const hms = (d) => `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
const interdit = (p) => p.startsWith("/") || p.includes("..");

function simulation() {
  let session = null;
  return {
    name: "simulation",
    async udp({ n }) {
      await pause();
      if (n < 1 || n > NMAX) throw new Error("Pas de réponse : le serveur a refusé n (« Nombre invalide ! »).");
      return { numbers: Array.from({ length: n }, () => 1 + Math.floor(Math.random() * 100)) };
    },
    async connect({ user, password, etape }) {
      await pause();
      if (user !== "admin" || password !== "1234") return { ok: false };
      session = { start: Date.now(), etape, pid: 4000 + Math.floor(Math.random() * 3000) };
      return { ok: true, pid: session.pid };
    },
    async call(id, arg) {
      if (!session) throw new Error("Aucune connexion ouverte.");
      await pause();
      const multi = session.etape !== "mono";
      const d = new Date();
      let output;
      if (id === "date") {
        output = multi
          ? `Date et heure : ${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${hms(d)}`
          : `Date et heure : ${JOURS[d.getDay()]} ${MOIS[d.getMonth()]} ${String(d.getDate()).padStart(2, " ")} ${hms(d)} ${d.getFullYear()}\n`;
      } else if (id === "liste") {
        const rep = arg || ".";
        const liste = DIRS[rep.replace(/\/$/, "") || "."];
        if (interdit(rep)) output = "Acces refuse a ce repertoire.";
        else if (!liste) output = "Erreur ouverture repertoire.";
        else output = `Liste des fichiers de ${rep} :\n${liste.join("\n")}\n`;
      } else if (id === "fichier") {
        if (multi && !arg) output = "Nom de fichier manquant.";
        else if (interdit(arg)) output = "Acces refuse a ce fichier.";
        else output = FILES[arg] ?? "Impossible d'ouvrir le fichier.";
      } else if (id === "duree") {
        output = `Duree de connexion : ${Math.floor((Date.now() - session.start) / 1000)} secondes`;
      } else if (id === "fin") {
        output = "Fin de connexion.";
        session = null;
      }
      return { output };
    },
    async close() { session = null; },
  };
}

/* ------------------------------------------------------------------ */
/* Passerelle : JSON sur WebSocket (voir pont/pont.js)                 */
/* ------------------------------------------------------------------ */
function passerelle(url) {
  let ws = null;
  let seq = 0;
  const attente = new Map();

  const ouvrir = () =>
    new Promise((resolve, reject) => {
      ws = new WebSocket(url);
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error(`Passerelle injoignable (${url}). Lancez « node pont.js » dans Interface/pont.`));
      ws.onclose = () => attente.forEach((p) => p.reject(new Error("Passerelle déconnectée.")));
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data);
        const p = attente.get(m.id);
        if (!p) return;
        attente.delete(m.id);
        m.error ? p.reject(new Error(m.error)) : p.resolve(m);
      };
    });

  async function demander(msg) {
    if (!ws || ws.readyState !== WebSocket.OPEN) await ouvrir();
    const id = ++seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        attente.delete(id);
        reject(new Error("Pas de réponse du serveur (délai dépassé)."));
      }, 5000);
      attente.set(id, {
        resolve: (m) => (clearTimeout(timer), resolve(m)),
        reject: (e) => (clearTimeout(timer), reject(e)),
      });
      ws.send(JSON.stringify({ id, ...msg }));
    });
  }

  return {
    name: "passerelle",
    udp: ({ host, port, n }) => demander({ type: "udp", host, port: Number(port), n }),
    connect: ({ host, port, user, password, etape }) =>
      demander({ type: "tcp_connect", host, port: Number(port), user, password, etape }),
    call: (service, arg) => demander({ type: "tcp_call", service, arg }),
    async close() {
      if (ws && ws.readyState === WebSocket.OPEN) await demander({ type: "tcp_close" }).catch(() => {});
    },
  };
}

export const creerTransport = (mode, url) => (mode === "simulation" ? simulation() : passerelle(url));
