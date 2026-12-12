// Compile (make) et lance les serveurs C du dépôt, tels quels, depuis la racine du projet.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { listeners } from "./proc.js";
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

const isUp = (p) => Object.values(listeners(p.ports, p.kind)).every((l) => l.up);
const anyUp = (p) => Object.values(listeners(p.ports, p.kind)).some((l) => l.up);

export async function startServer(root, { proto, etape, port }) {
  port = checkPort(port, proto === "tcp" && etape === "multiservice" ? 4 : 0);
  const p = plan(proto, etape, port);
  if (!p) throw new Error("Étape inconnue.");
  if (isUp(p)) return { started: false };
  if (anyUp(p)) throw new Error(`Le port ${port} est déjà utilisé par un autre programme.`);
  const make = spawnSync("make", ["-C", root, p.target], { encoding: "utf8" });
  if (make.error || make.status !== 0) throw new Error(`Compilation impossible (make ${p.target}) : ${(make.stderr || make.error?.message || "").trim().split("\n").slice(-3).join(" ")}`);
  const key = `${p.prog}:${port}`;
  const child = spawn(path.join(root, "bin", p.prog), [String(port)], { cwd: root, stdio: "ignore" });
  running.set(key, child);
  child.on("exit", () => running.delete(key));
  child.on("error", () => running.delete(key));
  for (let i = 0; i < 30; i++) {
    if (isUp(p)) return { started: true };
    await sleep(100);
  }
  throw new Error(`Le serveur ${p.prog} n'écoute pas sur le port ${port}.`);
}

export function stopAll() {
  for (const c of running.values()) { try { c.kill("SIGTERM"); } catch { /* déjà arrêté */ } }
  running.clear();
}
process.on("exit", stopAll);
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { stopAll(); process.exit(0); });
