import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ROLES } from "../model.js";

const ROW_H = 66;
const GAP = 10;
const MAX_CHILDREN = 4;
const calm = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

function useWidth(ref) {
  const [w, setW] = useState(320);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(40, Math.round(e.contentRect.width))));
    ro.observe(el);
    setW(el.clientWidth || 320);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

// Les lignes « serveur » à afficher selon le protocole et l'étape.
function buildRows({ proto, etape, port, net, connected }) {
  const p = Number(port) || 0;
  const srv = (k) => net.servers[k] ?? {};
  const state = (k) => (srv(k).up === false ? "down" : srv(k).up ? "listen" : "unknown");

  if (proto === "UDP") {
    return [{ key: "udp", title: "serveurUDP", sub: `:${p} · datagrammes`, pid: srv("udp").pid, state: state("udp") }];
  }
  if (etape.multiService) {
    return ROLES.map((r, i) => ({ key: r.key, title: r.label, sub: `port ${p + i}`, pid: srv(r.key).pid, state: state(r.key) }));
  }
  const parent = {
    key: "srv",
    title: etape.prog,
    sub: etape.multiClient ? `:${p} · accept() + fork()` : `:${p} · un client à la fois`,
    pid: srv("srv").pid,
    state: connected && !etape.multiClient ? "busy" : state("srv"),
  };
  if (!etape.multiClient) {
    const waiting = net.children.filter((c) => c.waiting).length;
    return [{ ...parent, note: waiting ? `${waiting} en attente` : null }];
  }
  const kids = net.children.filter((c) => c.pid);
  const shown = [...kids.filter((c) => c.mine), ...kids.filter((c) => !c.mine)].slice(0, MAX_CHILDREN);
  const rows = [parent, ...shown.map((c) => ({
    key: `child:${c.pid}`, child: true, mine: c.mine, title: c.mine ? "fils · vous" : "fils",
    sub: c.peerPort ? `client :${c.peerPort}` : "client", pid: c.pid, state: "busy",
  }))];
  if (kids.length > MAX_CHILDREN) rows.push({ key: "more", more: true, title: `+ ${kids.length - MAX_CHILDREN} autres fils`, sub: "", state: "busy" });
  return rows;
}

const wire = (w, y0, y1, back) => {
  const m = Math.round(w / 2);
  return back ? `M${w},${y1} C${m},${y1} ${m},${y0} 0,${y0}` : `M0,${y0} C${m},${y0} ${m},${y1} ${w},${y1}`;
};

function Packet({ event, path, w }) {
  const label = event.label.length > 26 ? event.label.slice(0, 25) + "…" : event.label;
  const bw = Math.min(label.length * 6.4 + 18, w - 8);
  const dur = calm() ? "0.01s" : "0.75s";
  return (
    <g className={`packet ${event.dir} ${event.err ? "err" : ""}`}>
      <animateMotion dur={dur} fill="freeze" path={path} calcMode="spline" keyTimes="0;1" keySplines="0.4 0 0.2 1" />
      <animate attributeName="opacity" values="1;1;0" keyTimes="0;0.8;1" dur={dur} fill="freeze" />
      <circle r="6" className="pk-dot" />
      <rect x={-bw / 2} y={-30} width={bw} height="18" rx="9" className="pk-bg" />
      <text y={-17.5} textAnchor="middle" className="pk-tx">{label}</text>
    </g>
  );
}

export default function Stage({ proto, etape, host, port, connected, net, event, mode, onPeer }) {
  const rows = buildRows({ proto, etape, port, net, connected });
  const H = rows.length * ROW_H + (rows.length - 1) * GAP;
  const wiresRef = useRef(null);
  const w = useWidth(wiresRef);
  const cy = H / 2;
  const yOf = (i) => i * (ROW_H + GAP) + ROW_H / 2;

  const fresh = event && event.proto === proto ? event : null;
  // l'éclat autour des nœuds ne dure qu'un instant après chaque message
  const [pulse, setPulse] = useState(false);
  useEffect(() => {
    if (!fresh) return;
    setPulse(true);
    const t = setTimeout(() => setPulse(false), 1100);
    return () => clearTimeout(t);
  }, [fresh?.id]);
  let active = fresh ? rows.findIndex((r) => r.key === fresh.target) : -1;
  if (fresh && active < 0) active = Math.max(0, rows.findIndex((r) => r.mine));
  const multiService = proto === "TCP" && etape.multiService;
  const isStream = proto === "TCP" && !multiService; // une connexion qui reste ouverte

  const note =
    proto === "UDP" ? "Datagrammes indépendants · aucune connexion"
    : multiService ? (connected ? "Session ouverte · une connexion courte par service" : "Aucune connexion ouverte")
    : connected ? "Connexion TCP établie" : "Aucune connexion ouverte";

  return (
    <section className={`stage ${proto.toLowerCase()}`} aria-label="Échange entre client et serveur">
      <header className="stage-head">
        <span className="tag">{proto}</span>
        <span>{proto === "UDP" ? "sans connexion" : etape.label}</span>
        <span className="host">{host || "?"}</span>
        <span className="state">
          {proto === "TCP" && mode === "demo" && etape.multiClient && !multiService && connected && (
            <button className="ghost small" onClick={onPeer}>+ client</button>
          )}
          {proto === "TCP" && mode === "demo" && !etape.multiClient && connected && (
            <button className="ghost small" onClick={onPeer}>+ client en attente</button>
          )}
          <span className="note">{note}</span>
        </span>
      </header>

      <div className="stage-body">
        <div className={`node client ${pulse ? "on" : ""}`}>
          <div className="l1"><b>Client</b><span className="pid">pid {net.clientPid ?? "—"}</span></div>
          <div className="l2">
            <span className="sub">
              {mode === "ws" ? "passerelle" : "simulé"}
              {net.clientPort && isStream && connected ? ` · :${net.clientPort}` : ""}
            </span>
          </div>
          {proto === "TCP" && connected && <span className="chip ok">session ✓</span>}
        </div>

        <div className="wires" ref={wiresRef} style={{ height: H }}>
          <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} aria-hidden="true">
            {rows.map((r, i) => {
              const on = pulse && i === active;
              // fil plein = connexion TCP ouverte avec ce processus
              const live = isStream && connected && (etape.multiClient ? r.mine : r.key === "srv");
              const cls = ["wire", live ? "solid" : "", on ? "on" : ""].join(" ");
              return <path key={r.key} d={wire(w, cy, yOf(i), false)} className={cls} />;
            })}
            {fresh && active >= 0 && (
              <Packet key={fresh.id} event={fresh} w={w}
                path={wire(w, cy, yOf(active), fresh.dir === "in")} />
            )}
          </svg>
        </div>

        <div className="servers">
          {rows.map((r, i) => (
            <div key={r.key} className={`node server ${r.child ? "child" : ""} ${pulse && i === active ? "on" : ""} ${r.mine === false ? "other" : ""} ${r.state}`} style={{ height: ROW_H }}>
              <div className="l1">
                <i className="dot" title={r.state === "down" ? "hors ligne" : r.state === "listen" ? "en écoute" : r.state === "busy" ? "occupé" : "état inconnu"} />
                <b title={r.title}>{r.title}</b>
              </div>
              <div className="l2">
                <span className="sub">{r.state === "down" ? "hors ligne · " : ""}{r.sub}{r.note ? ` · ${r.note}` : ""}</span>
                {!r.more && <span className="pid">pid {r.pid ?? "—"}</span>}
              </div>
            </div>
          ))}
        </div>
      </div>

    </section>
  );
}
