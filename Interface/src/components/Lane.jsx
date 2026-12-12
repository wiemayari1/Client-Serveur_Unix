// Le « fil » entre client et serveur. Trait pointillé = UDP (datagrammes
// indépendants), trait plein = connexion TCP établie.
export default function Lane({ proto, connected, event, host, port }) {
  const solid = proto === "TCP" && connected;
  const note =
    proto === "UDP"
      ? "Datagrammes indépendants, aucune connexion"
      : connected
      ? "Connexion établie"
      : "Aucune connexion ouverte";
  return (
    <section className={`lane ${proto.toLowerCase()}`} aria-label="Liaison réseau">
      <div className="node"><b>Client</b><span>ce navigateur</span></div>
      <div className={`wire ${solid ? "solid" : "dashed"}`}>
        {event && event.proto === proto && (
          <span key={event.id} className={`pkt ${event.dir}`}>
            <i />
            <em>{event.label}</em>
          </span>
        )}
        <small>{note}</small>
      </div>
      <div className="node"><b>Serveur</b><span>{host || "?"}:{port || "?"}</span></div>
    </section>
  );
}
