import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ROLES } from "../model.js";

const ROW_H = 66;
const GAP = 10;
const MAX_CLIENTS = 4;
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
  const anyOpen = net.clients.some((c) => c.connected);
  const parent = {
    key: "srv",
    title: etape.prog,
    sub: `:${p}`,
    pid: srv("srv").pid,
    state: anyOpen && !etape.multiClient ? "busy" : state("srv"),
  };
  if (!etape.multiClient) {
    const waiting = net.clients.filter((c) => c.waiting).length;
    return [{ ...parent, note: waiting ? `${waiting} en attente` : null }];
  }
  // un emplacement par client : rempli dès que le serveur a fait le fork() de son fils
  const many = net.clients.length > 1;
  const slots = net.clients.map((c, i) => (c.connected
    ? { key: `child:${c.id}`, child: true, title: many ? `fils · Client ${i + 1}` : "fils", sub: `client :${c.port}`, pid: c.child, state: "busy" }
    : { key: `slot:${c.id}`, empty: true }));
  return [parent, ...slots];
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

export default function Stage({ proto, etape, host, port, connected, net, event, activeId, onSelect, onAddClient, onRemoveClient, onStart }) {
  const rows = buildRows({ proto, etape, port, net, connected });
  const H = rows.length * ROW_H + (rows.length - 1) * GAP;
  const wiresRef = useRef(null);
  const w = useWidth(wiresRef);
  const cy = H / 2;
  const yOf = (i) => i * (ROW_H + GAP) + ROW_H / 2;
  const multiClientTcp = proto === "TCP" && etape.multiClient && !etape.multiService;
  const multiServiceTcp = proto === "TCP" && !!etape.multiService;
  const manyClients = proto === "TCP";
  const down = rows.some((r) => r.state === "down");
  const nbOpen = net.clients.filter((c) => c.connected).length;

  // un cadre par client : chacun s'authentifie et utilise les services de son côté
  const n = net.clients.length;
  const clients = manyClients ? net.clients.map((c, i) => ({
    ...c, num: i + 1,
    // multiclient : aligné sur son fils ; multiservice : réparti sur la hauteur
    y: multiClientTcp ? yOf(i + 1) : n === 1 ? cy : ROW_H / 2 + (i * (H - ROW_H)) / (n - 1),
    row: i + 1,
  })) : [];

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
  if (fresh && active < 0) active = 0;
  const origin = manyClients ? (clients.find((c) => c.id === fresh?.clientId) ?? clients[0]) : null;
  const originY = origin ? origin.y : cy;
  const multiService = multiServiceTcp;
  const isMono = proto === "TCP" && !etape.multiClient;

  const note =
    proto === "UDP" ? "Datagrammes indépendants · aucune connexion"
    : multiService ? (nbOpen ? `${nbOpen > 1 ? `${nbOpen} sessions ouvertes` : "Session ouverte"} · une connexion courte par service` : "Aucune connexion ouverte")
    : nbOpen ? `${nbOpen} connexion${nbOpen > 1 ? "s" : ""} TCP établie${nbOpen > 1 ? "s" : ""}` : "Aucune connexion ouverte";

  return (
    <section className={`stage ${proto.toLowerCase()} ${manyClients ? "multi" : ""}`} aria-label="Échange entre client et serveur">
      <header className="stage-head">
        <span className="tag">{proto}</span>
        <span>{proto === "UDP" ? "sans connexion" : etape.label}</span>
        <span className="host">{host || "?"}</span>
        <span className="state">
          {down && (
            <button className="ghost small" onClick={onStart}>Démarrer le serveur</button>
          )}
          {manyClients && etape.multiClient && (
            <button className="ghost small" onClick={onAddClient} disabled={n >= MAX_CLIENTS}>+ client</button>
          )}
          <span className="note">{note}</span>
        </span>
      </header>

      <div className="stage-body">
        {manyClients ? (
          <div className="clients" style={{ height: H }}>
            {clients.map((c) => {
              const sel = n > 1 && c.id === activeId;
              return (
                <div key={c.id}
                  className={`node client ${sel ? "sel" : ""} ${c.connected ? "" : "idle"} ${pulse && fresh?.clientId === c.id ? "on" : ""}`}
                  style={{ top: c.y - ROW_H / 2, height: ROW_H }}
                  role={n > 1 ? "button" : undefined} tabIndex={n > 1 ? 0 : undefined} aria-pressed={n > 1 ? sel : undefined}
                  onClick={() => onSelect?.(c.id)}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect?.(c.id); } }}>
                  <div className="l1">
                    <b>{n > 1 ? `Client ${c.num}` : "Client"}</b>
                    <span className="pid">pid {c.pid ?? "—"}</span>
                    {n > 1 && !c.connected && (
                      <button className="rm" title={`Supprimer le Client ${c.num}`} aria-label={`Supprimer le Client ${c.num}`}
                        onClick={(e) => { e.stopPropagation(); onRemoveClient?.(c.id); }}
                        onKeyDown={(e) => e.stopPropagation()}>×</button>
                    )}
                  </div>
                  <div className="l2">
                    <span className="sub">{c.connected && !multiService ? `:${c.port}` : ""}</span>
                    {c.connected ? <span className="chip ok">session ✓</span>
                      : c.waiting ? <span className="chip wait">en attente…</span>
                      : <span className="chip idle">non connecté</span>}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className={`node client ${pulse ? "on" : ""}`}>
            <div className="l1"><b>Client</b><span className="pid">pid {net.clientPid ?? "—"}</span></div>
          </div>
        )}

        <div className="wires" ref={wiresRef} style={{ height: H }}>
          <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} aria-hidden="true">
            {manyClients && !multiClientTcp
              ? clients.flatMap((c) => rows.map((r, i) => (
                  // monoclient : trait plein tant que la connexion reste ouverte ; multiservice : connexions courtes
                  <path key={`${c.id}>${r.key}`} d={wire(w, c.y, yOf(i), false)}
                    className={["wire", isMono && c.connected ? "solid" : "", pulse && fresh?.clientId === c.id && i === active ? "on" : ""].join(" ")} />
                )))
              : multiClientTcp
              ? clients.flatMap((c) => {
                  const mine = pulse && fresh?.clientId === c.id;
                  // lien vers le serveur parent (accept) : pointillé
                  const out = [<path key={`${c.id}>srv`} d={wire(w, c.y, yOf(0), false)} className={["wire", mine && active === 0 ? "on" : ""].join(" ")} />];
                  // connexion établie avec son propre fils : trait plein
                  if (c.connected) out.push(<path key={`${c.id}>fils`} d={wire(w, c.y, c.y, false)} className={["wire solid", mine && active === c.row ? "on" : ""].join(" ")} />);
                  return out;
                })
              : rows.map((r, i) => {
                  const on = pulse && i === active;
                  // fil plein = connexion TCP ouverte avec ce processus
                  const live = false;
                  const cls = ["wire", live ? "solid" : "", on ? "on" : ""].join(" ");
                  return <path key={r.key} d={wire(w, cy, yOf(i), false)} className={cls} />;
                })}
            {fresh && active >= 0 && (
              <Packet key={fresh.id} event={fresh} w={w}
                path={wire(w, originY, yOf(active), fresh.dir === "in")} />
            )}
          </svg>
        </div>

        <div className="servers">
          {rows.map((r, i) => r.empty ? <div key={r.key} style={{ height: ROW_H }} aria-hidden="true" /> : (
            <div key={r.key} className={`node server ${r.child ? "child" : ""} ${pulse && i === active ? "on" : ""} ${r.state}`} style={{ height: ROW_H }}>
              <div className="l1">
                <i className="dot" title={r.state === "down" ? "hors ligne" : r.state === "listen" ? "en écoute" : r.state === "busy" ? "occupé" : "état inconnu"} />
                <b title={r.title}>{r.title}</b>
              </div>
              <div className="l2">
                <span className="sub">{r.state === "down" ? "hors ligne · " : ""}{r.sub}{r.note ? ` · ${r.note}` : ""}</span>
                <span className="pid">pid {r.pid ?? "—"}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

    </section>
  );
}
