import { useState } from "react";

const NMAX = 100;

export default function UdpPanel({ transport, host, port }) {
  // Déclarations
  const [nmax, setNmax] = useState(NMAX);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [runs, setRuns] = useState([]);

  // Envoi de n au serveur
  async function send() {
    const max = Math.max(1, Math.min(NMAX, Number(nmax) || 1));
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

  // Statistiques
  const cur = runs[0];
  const stats = cur && {
    min: Math.min(...cur.numbers),
    max: Math.max(...cur.numbers),
    avg: Math.round(cur.numbers.reduce((a, b) => a + b, 0) / cur.numbers.length),
  };

  return (
    <div className="panel udp">
      {/* Commandes */}
      <div className="col controls">
        <h2>Client UDP</h2>
        <label>NMAX
          <input type="number" min="1" max={NMAX} value={nmax} onChange={(e) => setNmax(e.target.value)} />
        </label>
        <button className="primary" onClick={send} disabled={busy}>
          {busy ? "En attente du serveur…" : "Tirer n et envoyer"}
        </button>
        {error && <p className="error" role="alert">{error}</p>}
      </div>

      {/* Résultat */}
      <div className="col result">
        {!cur ? (
          <p className="empty">Aucune réponse pour l’instant.</p>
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
                    <li key={r.id}>n = {r.n} : {r.numbers.join(", ")}</li>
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
