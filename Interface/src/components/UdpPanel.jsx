import { useState } from "react";

export default function UdpPanel({ transport, host, port }) {
  const [nmax, setNmax] = useState(20);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [runs, setRuns] = useState([]);

  async function send() {
    const max = Math.max(1, Math.min(500, Number(nmax) || 1));
    const n = 1 + Math.floor(Math.random() * max);
    setBusy(true);
    setError("");
    try {
      const { numbers } = await transport.udp({ host, port, n });
      setRuns((r) => [{ id: Date.now(), n, numbers }, ...r].slice(0, 6));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const cur = runs[0];
  const stats = cur && {
    min: Math.min(...cur.numbers),
    max: Math.max(...cur.numbers),
    avg: Math.round(cur.numbers.reduce((a, b) => a + b, 0) / cur.numbers.length),
  };

  return (
    <div className="panel udp">
      <div className="col controls">
        <h2>Client UDP</h2>
        <p>Tire un nombre <b>n</b> entre 1 et NMAX, l’envoie au serveur, puis affiche les n nombres tirés au sort qu’il renvoie.</p>
        <label>NMAX
          <input type="number" min="1" max="500" value={nmax} onChange={(e) => setNmax(e.target.value)} />
        </label>
        <button className="primary" onClick={send} disabled={busy}>
          {busy ? "En attente du serveur…" : "Tirer n et envoyer"}
        </button>
        {error && <p className="error" role="alert">{error}</p>}
      </div>

      <div className="col result">
        {!cur ? (
          <p className="empty">Aucune réponse pour l’instant. Lancez un envoi : le serveur doit répondre avec exactement n nombres.</p>
        ) : (
          <>
            <div className="bignum">
              <span>n envoyé</span>
              <strong>{cur.n}</strong>
              <span className="meta">min {stats.min} · max {stats.max} · moyenne {stats.avg}</span>
            </div>
            <ul className="chips" aria-label="Nombres reçus">
              {cur.numbers.map((x, i) => <li key={i}>{x}</li>)}
            </ul>
            {runs.length > 1 && (
              <div className="history">
                <h3>Échanges précédents</h3>
                <ul>
                  {runs.slice(1).map((r) => (
                    <li key={r.id}>n = {r.n} : {r.numbers.slice(0, 8).join(", ")}{r.numbers.length > 8 ? "…" : ""}</li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
