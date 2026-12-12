// Compile (make) et lance les serveurs C du dépôt, tels quels, depuis la racine du projet.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { listeners, programOf } from "./proc.js";
import { checkPort } from "./protocol.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const running = new Map(); // "programme:port" -> processus lancé par nous

export function projectRoot(from) {
  const root = path.resolve(from, "..");
  return fs.existsSync(path.join(root, "Makefile")) && fs.existsSync(path.join(root, "UDP", "serveurUDP.c")) ? root : null;
}

// quel programme du Makefile, avec quels ports, pour une étape
function plan(proto, etape, port) {
  if (proto === "udp") return { target: "udp", prog: "serveurUDP", ports: [port], kind: "udp" };
  const target = { mono: "mono", multiclient: "multiclient", multiservice: "multiservice" }[etape];
  if (!target) return null;
  return { target, prog: `serveur_${target}`, ports: etape === "multiservice" ? [0, 1, 2, 3, 4].map((i) => port + i) : [port], kind: "tcp" };
}

// arrête un serveur lancé par nous, avec ses fils (multiservice en crée un par rôle)
function killTree(child) {
  try { process.kill(-child.pid, "SIGTERM"); } catch { try { child.kill("SIGTERM"); } catch { /* déjà arrêté */ } }
}

// un AUTRE programme du projet écoute-t-il déjà sur ces ports ? (ex. serveur_mono resté actif après un changement d'étape)
function otherProgram(p) {
  for (const [port, l] of Object.entries(listeners(p.ports, p.kind))) {
    if (!l.up || !l.pid) continue;
    const name = programOf(l.pid);
    if (name && name !== p.prog) return { port, pid: l.pid, name };
  }
  return null;
}

const isUp = (p) => Object.values(listeners(p.ports, p.kind)).every((l) => l.up);
const anyUp = (p) => Object.values(listeners(p.ports, p.kind)).some((l) => l.up);

export async function startServer(root, { proto, etape, port }) {
  port = checkPort(port, proto === "tcp" && etape === "multiservice" ? 4 : 0);
  const p = plan(proto, etape, port);
  if (!p) throw new Error("Étape inconnue.");
  const other = otherProgram(p);
  if (other) {
    const ours = [...running.entries()].filter(([, c]) => c.prog === other.name);
    if (ours.length === 0) throw new Error(`Le port ${other.port} est occupé par ${other.name} (pid ${other.pid}), pas par ${p.prog}. Arrêtez-le (kill ${other.pid}) ou changez de port.`);
    for (const [key, c] of ours) { killTree(c.child); running.delete(key); }
    for (let i = 0; i < 30 && anyUp(p); i++) await sleep(100);
  }
  if (isUp(p)) return { started: false };
  if (anyUp(p)) throw new Error(`Le port ${port} est déjà utilisé par un autre programme.`);
  const make = spawnSync("make", ["-C", root, p.target], { encoding: "utf8" });
  if (make.error || make.status !== 0) throw new Error(`Compilation impossible (make ${p.target}) : ${(make.stderr || make.error?.message || "").trim().split("\n").slice(-3).join(" ")}`);
  const key = `${p.prog}:${port}`;
  const child = spawn(path.join(root, "bin", p.prog), [String(port)], { cwd: root, stdio: "ignore", detached: true });
  running.set(key, { prog: p.prog, child });
  child.on("exit", () => { if (running.get(key)?.child === child) running.delete(key); });
  child.on("error", () => running.delete(key));
  for (let i = 0; i < 30; i++) {
    if (isUp(p)) return { started: true };
    await sleep(100);
  }
  throw new Error(`Le serveur ${p.prog} n'écoute pas sur le port ${port}.`);
}

export function stopAll() {
  for (const c of running.values()) killTree(c.child);
  running.clear();
}
process.on("exit", stopAll);
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { stopAll(); process.exit(0); });
