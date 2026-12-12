import { useState } from "react";

// Filtres
const FILTERS = [["all", "Tout"], ["UDP", "UDP"], ["TCP", "TCP"]];

export default function Trace({ trace, onClear }) {
  // Déclarations
  const [filter, setFilter] = useState("all");
  const rows = filter === "all" ? trace : trace.filter((e) => e.proto === filter);
  return (
    <section className="trace" aria-label="Trace réseau">
      {/* En-tête */}
      <header>
        <h2>Trace réseau</h2>
        <div className="seg small" role="group" aria-label="Filtrer par protocole">
          {FILTERS.map(([id, label]) => (
            <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>
          ))}
        </div>
        <button className="ghost small" onClick={onClear} disabled={trace.length === 0}>Effacer</button>
      </header>
      {rows.length === 0 ? (
        <p className="empty">Aucun paquet échangé.</p>
      ) : (
        <ol>
          {rows.map((e) => (
            <li key={e.id} className={`${e.proto.toLowerCase()} ${e.dir} ${e.err ? "err" : ""}`}>
              <time>{e.t}</time>
              <span className="badge">{e.proto}</span>
              <span className="arrow" title={e.dir === "out" ? "envoi" : "réception"}>{e.dir === "out" ? "→" : "←"}</span>
              <span className="lbl">{e.label}</span>
              <span className="size">{e.size ? `${e.size} o` : ""}</span>
              <span className="ms">{e.ms != null ? `${e.ms < 10 ? e.ms.toFixed(1) : Math.round(e.ms)} ms` : ""}</span>
              <span className="pidc">{e.pid ? `pid ${e.pid}` : ""}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
