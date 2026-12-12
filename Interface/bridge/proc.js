// Retrouve les PID des serveurs C en lisant /proc (Linux, WSL).
// Aucun outil externe : ni ss, ni lsof. Hors Linux, les PID restent inconnus.
import fs from "node:fs";
import path from "node:path";

const LISTEN = "0A";
const ESTABLISHED = "01";
const UDP_BOUND = "07";

function table(file) {
  let txt;
  try { txt = fs.readFileSync(file, "utf8"); } catch { return []; }
  return txt.split("\n").slice(1).filter(Boolean).map((l) => {
    const c = l.trim().split(/\s+/);
    return {
      lport: parseInt(c[1].split(":")[1], 16),
      rport: parseInt(c[2].split(":")[1], 16),
      state: c[3],
      inode: c[9],
    };
  });
}

// inode de socket -> plus petit PID qui le possède (les processus des autres utilisateurs sont ignorés)
function owners(inodes) {
  const found = new Map();
  if (inodes.size === 0) return found;
  let pids;
  try { pids = fs.readdirSync("/proc").filter((d) => /^\d+$/.test(d)); } catch { return found; }
  for (const pid of pids) {
    let fds;
    try { fds = fs.readdirSync(`/proc/${pid}/fd`); } catch { continue; }
    for (const fd of fds) {
      let link;
      try { link = fs.readlinkSync(`/proc/${pid}/fd/${fd}`); } catch { continue; }
      const m = /^socket:\[(\d+)\]$/.exec(link);
      if (m && inodes.has(m[1])) {
        const p = Number(pid);
        if (!found.has(m[1]) || p < found.get(m[1])) found.set(m[1], p);
      }
    }
  }
  return found;
}

const tcp = () => [...table("/proc/net/tcp"), ...table("/proc/net/tcp6")];
const udp = () => [...table("/proc/net/udp"), ...table("/proc/net/udp6")];

// { port: { up, pid } } pour des sockets en écoute (TCP) ou liées (UDP)
export function listeners(ports, proto = "tcp") {
  const rows = (proto === "udp" ? udp() : tcp()).filter(
    (r) => ports.includes(r.lport) && r.state === (proto === "udp" ? UDP_BOUND : LISTEN)
  );
  const own = owners(new Set(rows.map((r) => r.inode)));
  const out = {};
  for (const p of ports) {
    const mine = rows.filter((r) => r.lport === p);
    const pids = mine.map((r) => own.get(r.inode)).filter(Boolean);
    out[p] = { up: mine.length > 0, pid: pids.length ? Math.min(...pids) : null };
  }
  return out;
}

// connexions établies côté serveur sur ce port : [{ pid, peerPort }]
export function peers(port) {
  const rows = tcp().filter((r) => r.lport === port && r.state === ESTABLISHED);
  const own = owners(new Set(rows.map((r) => r.inode)));
  return rows.map((r) => ({ pid: own.get(r.inode) ?? null, peerPort: r.rport }));
}

// nom du programme qui tourne sous ce PID (ex. "serveur_mono"), ou null si on ne peut pas le lire
export function programOf(pid) {
  try { return path.basename(fs.readlinkSync(`/proc/${pid}/exe`)).replace(/ \(deleted\)$/, ""); } catch { return null; }
}
