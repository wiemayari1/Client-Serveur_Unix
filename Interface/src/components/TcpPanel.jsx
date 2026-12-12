import { useEffect, useRef, useState } from "react";

const pad = (n) => String(n).padStart(2, "0");
const fmt = (s) => `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;

export default function TcpPanel({ transport, demo, host, port, etape, onState }) {
  const [user, setUser] = useState(demo ? "admin" : "");
  const [password, setPassword] = useState(demo ? "1234" : "");
  const [session, setSession] = useState(null); // {pid, services, start}
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [choice, setChoice] = useState(null);
  const [arg, setArg] = useState("");
  const [out, setOut] = useState([]);
  const [, setTick] = useState(0);
  const [others, setOthers] = useState([]);
  const screen = useRef(null);

  useEffect(() => onState(!!session), [session, onState]);
  useEffect(() => {
    if (!session) return;
    const t = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [session]);
  useEffect(() => { screen.current?.scrollTo({ top: 0 }); }, [out]);
  // un changement de transport ou d'étape ferme la session locale
  useEffect(() => { setSession(null); setOthers([]); setOut([]); }, [transport, etape.id]);

  async function login(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await transport.connect({ host, port, user, password, etape: etape.id });
      setSession({ ...r, start: Date.now() });
      setChoice(r.services[0]?.id ?? null);
      setArg(r.services[0]?.arg?.def ?? "");
      setOut([{ id: 0, cmd: `connexion ${user}@${host}:${port}`, text: `Authentifié. Processus serveur ${r.pid ?? "?"}.` }]);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function run() {
    const svc = session.services.find((s) => s.id === choice);
    setBusy(true);
    setError("");
    try {
      const r = await transport.call(svc.id, svc.arg ? arg : undefined);
      setOut((o) => [{ id: Date.now(), cmd: svc.label + (svc.arg ? ` (${arg})` : ""), text: r.output }, ...o]);
    } catch (err) {
      setOut((o) => [{ id: Date.now(), cmd: svc.label, text: err.message, bad: true }, ...o]);
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    try { await transport.close(); } catch { /* connexion déjà coupée */ }
    setSession(null);
    setOthers([]);
    setBusy(false);
  }

  function pick(s) {
    setChoice(s.id);
    setArg(s.arg?.def ?? "");
  }

  function addClient() {
    const id = Date.now();
    setOthers((o) => [...o, { id, pid: 4000 + Math.floor(Math.random() * 3000), name: `client-${o.length + 2}`, start: Date.now() }]);
  }

  if (!session) {
    return (
      <div className="panel tcp">
        <form className="col controls" onSubmit={login}>
          <h2>Authentification</h2>
          <p>Le serveur vérifie le nom d’utilisateur et le mot de passe avant d’ouvrir la session.</p>
          <label>Nom d’utilisateur
            <input value={user} onChange={(e) => setUser(e.target.value)} autoComplete="username" required />
          </label>
          <label>Mot de passe
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          </label>
          <button className="primary" disabled={busy}>{busy ? "Connexion…" : "Se connecter"}</button>
          {error && <p className="error" role="alert">{error}</p>}
        </form>
        <div className="col result">
          <p className="empty">
            {demo
              ? "Mode démo : connectez-vous avec admin / 1234."
              : "Le serveur TCP doit être lancé et la passerelle démarrée avant de vous connecter."}
          </p>
        </div>
      </div>
    );
  }

  const svc = session.services.find((s) => s.id === choice);
  const elapsed = Math.floor((Date.now() - session.start) / 1000);
  const blocked = !etape.multiClient && others.length > 0;

  return (
    <div className="panel tcp session">
      <div className="col controls">
        <div className="sess-head">
          <h2>Services</h2>
          <span className="timer" title="Durée de la session côté client">{fmt(elapsed)}</span>
        </div>
        <ul className="menu" role="radiogroup" aria-label="Services du serveur">
          {session.services.map((s) => (
            <li key={s.id}>
              <button role="radio" aria-checked={choice === s.id} onClick={() => pick(s)}>
                <b>{s.label}</b>
                <span>{s.hint}</span>
              </button>
            </li>
          ))}
        </ul>
        {svc?.arg && (
          <label>{svc.arg.label}
            <input value={arg} onChange={(e) => setArg(e.target.value)} spellCheck="false" />
          </label>
        )}
        <div className="actions">
          <button className="primary" onClick={run} disabled={busy || !svc}>Exécuter le service</button>
          <button className="ghost" onClick={logout} disabled={busy}>Fin</button>
        </div>
      </div>

      <div className="col result">
        <div className="console" ref={screen} aria-live="polite">
          {out.map((o) => (
            <div key={o.id} className={`entry ${o.bad ? "bad" : ""}`}>
              <div className="cmd">{o.cmd}</div>
              <pre>{o.text}</pre>
            </div>
          ))}
        </div>

        <div className="monitor">
          <div className="mon-head">
            <h3>Processus serveur</h3>
            {demo && (
              <button className="ghost small" onClick={addClient}>Simuler un autre client</button>
            )}
          </div>
          <table>
            <thead><tr><th>PID</th><th>Client</th><th>État</th></tr></thead>
            <tbody>
              <tr className="me"><td>{session.pid ?? "?"}</td><td>{user} (vous)</td><td>actif</td></tr>
              {demo && others.map((o, i) => (
                <tr key={o.id}>
                  <td>{etape.multiClient || i === 0 ? o.pid : "—"}</td>
                  <td>{o.name}</td>
                  <td>{etape.multiClient ? "actif" : "en attente (accept bloqué)"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {blocked && <p className="hint">En monoclient, le serveur ne traite qu’une connexion à la fois : les suivantes attendent la fin de la session.</p>}
          {demo && etape.multiClient && others.length > 0 && <p className="hint">Serveur parallèle : chaque client est servi par son propre processus.</p>}
        </div>
      </div>
    </div>
  );
}
