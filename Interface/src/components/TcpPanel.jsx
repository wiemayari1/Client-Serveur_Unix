import { useEffect, useRef, useState } from "react";

const pad = (n) => String(n).padStart(2, "0");
const fmt = (s) => `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
const isError = (t) => /^(Acces refuse|Erreur |Impossible|Choix invalide|Nom de fichier manquant)/.test(t);

export default function TcpPanel({ transport, clientId, label, host, port, etape, services }) {
  // Déclarations
  const [user, setUser] = useState("admin");
  const [password, setPassword] = useState("1234");
  const [session, setSession] = useState(null);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState("");
  const [choice, setChoice] = useState(services[0].id);
  const [arg, setArg] = useState("");
  const [out, setOut] = useState([]);
  const [, setTick] = useState(0);
  const screen = useRef(null);

  useEffect(() => {
    if (!session) return;
    const t = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [session]);
  useEffect(() => { screen.current?.scrollTo({ top: 0 }); }, [out]);
  useEffect(() => { setSession(null); setOut([]); setError(""); }, [transport, etape.id]);

  // Authentification
  async function login(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    // Client en attente (monoserveur)
    const timer = etape.id === "mono" ? setTimeout(() => setSlow(true), 1000) : null;
    try {
      await transport.connect({ clientId, host, port, user, password, etape: etape.id });
      setSession({ start: Date.now() });
      setChoice(services[0].id);
      setArg("");
      setOut([{ id: 0, cmd: `connexion ${user}@${host}:${port}`, text: "Authentifié." }]);
    } catch (err) {
      setError(err.message);
    } finally {
      clearTimeout(timer);
      setSlow(false);
      setBusy(false);
    }
  }

  // Exécution du service
  async function run() {
    const svc = services.find((s) => s.id === choice);
    setBusy(true);
    try {
      const r = await transport.call(clientId, svc.id, svc.arg ? arg : undefined);
      setOut((o) => [{ id: Date.now(), cmd: svc.label + (svc.arg ? ` (${arg || "."})` : ""), text: r.output, bad: isError(r.output) }, ...o]);
    } catch (err) {
      setOut((o) => [{ id: Date.now(), cmd: svc.label, text: err.message, bad: true }, ...o]);
    } finally {
      setBusy(false);
    }
  }

  // Fin de connexion
  async function logout() {
    setBusy(true);
    try { await transport.close(clientId); } catch { }
    setSession(null);
    setBusy(false);
  }

  // Choix du service
  function pick(s) {
    setChoice(s.id);
    setArg(s.arg?.def ?? "");
  }

  // Formulaire de connexion
  if (!session) {
    return (
      <div className="panel tcp">
        <form className="login" onSubmit={login}>
          {label && <h2 className="who">Connexion · {label}</h2>}
          <label>Nom d’utilisateur
            <input value={user} onChange={(e) => setUser(e.target.value)} autoComplete="username" required />
          </label>
          <label>Mot de passe
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          </label>
          <button className="primary" disabled={busy}>{busy ? "Connexion…" : "Se connecter"}</button>
          {busy && slow && <p className="wait" role="status">En attente… le serveur sert déjà un autre client. Votre connexion sera acceptée dès qu’il aura choisi « Fin ».</p>}
          {error && <p className="error" role="alert">{error}</p>}
        </form>
      </div>
    );
  }

  // Menu des services
  const svc = services.find((s) => s.id === choice);
  const elapsed = Math.floor((Date.now() - session.start) / 1000);

  return (
    <div className="panel tcp session">
      {/* Menu */}
      <div className="col controls">
        <div className="sess-head">
          <h2>Services{label ? ` · ${label}` : ""}</h2>
          <span className="timer" title="Durée de la session côté client">{fmt(elapsed)}</span>
        </div>
        <ul className="menu" role="radiogroup" aria-label="Services du serveur">
          {services.map((s) => (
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
            <input value={arg} onChange={(e) => setArg(e.target.value)} placeholder={svc.arg.def} spellCheck="false" />
          </label>
        )}
        <div className="actions">
          <button className="primary" onClick={run} disabled={busy || !svc}>Exécuter le service</button>
          <button className="ghost" onClick={logout} disabled={busy}>Fin</button>
        </div>
      </div>

      {/* Résultats */}
      <div className="col result">
        <div className="console" ref={screen} aria-live="polite">
          {out.map((o) => (
            <div key={o.id} className={`entry ${o.bad ? "bad" : ""}`}>
              <div className="cmd">{o.cmd}</div>
              <pre>{o.text}</pre>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
