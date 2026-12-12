// Un processus « client » : il garde sa propre connexion TCP vers les serveurs C.
// Lancé par le pont (plugin.js) avec child_process.fork : un cadre « Client » de l'interface
// correspond donc à un vrai processus, avec son pid et son port local.
import { handle, explain } from "./protocol.js";

const s = { etape: null, sock: null, rd: null }; // état de la session de ce client
let chain = Promise.resolve();                    // une requête à la fois

process.on("message", (m) => {
  chain = chain.then(async () => {
    let reply;
    try { reply = await handle(s, m); } catch (e) { reply = { error: explain(e, m.host, m.port) }; }
    process.send({ id: m.id, ...reply });
  });
});
process.on("disconnect", () => { s.sock?.destroy(); process.exit(0); });
process.send({ ready: true, pid: process.pid });
