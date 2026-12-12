import { handle, explain } from "./protocol.js";

// Déclarations
const s = { etape: null, sock: null, rd: null };
let chain = Promise.resolve();

// Réception des requêtes
process.on("message", (m) => {
  chain = chain.then(async () => {
    let reply;
    try { reply = await handle(s, m); } catch (e) { reply = { error: explain(e, m.host, m.port) }; }
    process.send({ id: m.id, ...reply });
  });
});
// Arrêt du client
process.on("disconnect", () => { s.sock?.destroy(); process.exit(0); });
process.send({ ready: true, pid: process.pid });
