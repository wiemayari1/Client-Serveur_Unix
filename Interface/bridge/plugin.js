// Pont entre l'interface (navigateur) et les serveurs C du projet.
// Démarré avec `npm run dev` : aucune passerelle à lancer à part.
//   - un WebSocket /bridge pour l'interface (JSON)
//   - un processus client (client.js) par cadre « Client » (protocole binaire réel)
//   - compilation (make) et lancement automatiques des serveurs C, ou réutilisation de ceux déjà lancés
import { WebSocketServer } from "ws";
import { fork } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { probe, explain, Fail } from "./protocol.js";
import { projectRoot, startServer, stopAll } from "./servers.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const CLIENT = path.join(here, "client.js");
const LOCAL = ["localhost", "127.0.0.1", "::1", "0.0.0.0", os.hostname()];

export default function bridge() {
  const root = projectRoot(path.resolve(here, ".."));
  const tried = new Set(); // configurations dont le démarrage automatique a échoué (pas de nouvel essai toutes les 3 s)

  async function ensure(m) {
    if (!root || !LOCAL.includes(String(m.host))) return null;
    const key = `${m.proto}:${m.etape}:${m.port}`;
    if (tried.has(key)) return null;
    try { await startServer(root, m); return null; } catch (e) { tried.add(key); return e.message; } // seuls les echecs sont retenus
  }

  function attach(httpServer) {
    if (!httpServer) return;
    const wss = new WebSocketServer({ noServer: true });
    httpServer.on("upgrade", (req, socket, head) => {
      if (req.url?.split("?")[0] !== "/bridge") return; // le HMR de Vite garde ses propres sockets
      let ok = true;
      try { if (req.headers.origin) ok = new URL(req.headers.origin).host === req.headers.host; } catch { ok = false; }
      if (!ok) return socket.destroy(); // un autre site ne doit pas piloter le pont
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws));
    });

    wss.on("connection", (ws) => {
      const workers = new Map(); // clientId -> { proc, pending: Map(id -> {resolve}) }
      const reply = (id, body) => ws.readyState === ws.OPEN && ws.send(JSON.stringify({ id, ...body }));

      function spawnClient(clientId) {
        return new Promise((resolve, reject) => {
          const proc = fork(CLIENT, { stdio: ["ignore", "ignore", "ignore", "ipc"] });
          const w = { proc, pending: new Map() };
          workers.set(clientId, w);
          const dead = (msg) => { for (const p of w.pending.values()) p.resolve({ error: msg }); w.pending.clear(); if (workers.get(clientId) === w) workers.delete(clientId); };
          proc.on("exit", () => dead("Le processus client s'est arrêté."));
          proc.on("error", (e) => reject(e));
          proc.on("message", (m) => {
            if (m.ready) return resolve({ clientPid: m.pid });
            const p = w.pending.get(m.id);
            if (p) { w.pending.delete(m.id); p.resolve(m); }
          });
        });
      }

      function toClient(clientId, m) {
        const w = workers.get(clientId);
        if (!w) throw new Fail("Client inconnu.");
        return new Promise((resolve) => { w.pending.set(m.id, { resolve }); w.proc.send(m); });
      }

      async function handle(m) {
        switch (m.type) {
          case "client_new": return spawnClient(m.clientId);
          case "client_drop": {
            const w = workers.get(m.clientId);
            workers.delete(m.clientId);
            w?.proc.kill("SIGTERM");
            return {};
          }
          case "probe": {
            const error = await ensure(m);
            const r = probe(m);
            return error ? { ...r, startError: error } : r;
          }
          case "start": {
            if (!root) throw new Fail("Dossier du projet introuvable : impossible de lancer les serveurs.");
            if (!LOCAL.includes(String(m.host))) throw new Fail("Seuls les serveurs de cette machine peuvent être lancés.");
            await startServer(root, m);
            return probe(m);
          }
          default: {
            const r = await toClient(m.clientId, m);
            if (r.error) throw new Fail(r.error);
            const { id, ...body } = r;
            return body;
          }
        }
      }

      ws.on("message", async (raw) => {
        let m;
        try { m = JSON.parse(raw); } catch { return; }
        try { reply(m.id, await handle(m)); } catch (e) { reply(m.id, { error: explain(e, m.host, m.port) }); }
      });
      ws.on("close", () => { for (const w of workers.values()) w.proc.kill("SIGTERM"); workers.clear(); });
    });
  }

  return {
    name: "sockets-unix-bridge",
    configureServer(server) { attach(server.httpServer); server.httpServer?.on("close", stopAll); },
    configurePreviewServer(server) { attach(server.httpServer); },
  };
}
