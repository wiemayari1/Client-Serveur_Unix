import { useEffect, useRef } from "react";

// Trace réseau : à gauche ce que fait le client, à droite ce que fait le
// serveur, au milieu ce qui circule entre les deux.
export default function Echanges({ lignes, cmdClient, cmdServeur, onEffacer }) {
  const zone = useRef(null);
  useEffect(() => {
    if (zone.current) zone.current.scrollTop = zone.current.scrollHeight;
  }, [lignes.length]);

  return (
    <fieldset className="echanges">
      <legend>Échanges réseau</legend>
      <div className="entete">
        <div className="c"><b>Client</b><code>$ {cmdClient}</code></div>
        <div className="m" />
        <div className="s"><b>Serveur</b><code>$ {cmdServeur}</code></div>
      </div>
      <div className="echelle" ref={zone} role="log" aria-live="polite">
        {lignes.length === 0 && (
          <p className="vide">Rien n'a encore circulé. Chaque action de la colonne de gauche ajoute ici les appels système des deux programmes.</p>
        )}
        {lignes.map((l) => (
          <div key={l.id} className={`ligne ${l.proto} ${l.dir || "local"} ${l.note ? "note" : ""}`}>
            <time>{l.t.slice(0, 8)}</time>
            <div className="c">{l.c}</div>
            <div className="m">
              {l.dir && (
                <>
                  <span className="msg">{l.msg}</span>
                  <i className="fleche" />
                </>
              )}
            </div>
            <div className="s">{l.s}</div>
          </div>
        ))}
      </div>
      <button className="lien" onClick={onEffacer} disabled={!lignes.length}>Effacer la trace</button>
    </fieldset>
  );
}
