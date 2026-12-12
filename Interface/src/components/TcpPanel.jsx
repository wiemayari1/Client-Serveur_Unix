import { useEffect, useRef, useState } from "react";
import { SERVICES } from "../transport.js";
import { connexionEnvoi, connexionReponse, serviceEnvoi, serviceReponse } from "../ladder.js";

const p2 = (n) => String(n).padStart(2, "0");
const duree = (s) => `${p2(Math.floor(s / 3600))}:${p2(Math.floor((s % 3600) / 60))}:${p2(s % 60)}`;

export default function TcpPanel({ transport, simulation, host, port, etape, ajouter, onConnexion }) {
  const [user, setUser] = useState("");
  const [password, setPassword] = useState("");
  const [session, setSession] = useState(null); // { debut, pid }
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState("");
  const [choisi, setChoisi] = useState(null); // service en attente de son argument
  const [arg, setArg] = useState("");
  const [resultats, setResultats] = useState([]);
  const [, setTic] = useState(0);
  const [autres, setAutres] = useState([]);
  const champ = useRef(null);

  useEffect(() => onConnexion(!!session), [session, onConnexion]);
  useEffect(() => {
    if (!session) return;
    const t = setInterval(() => setTic((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [session]);
  // changer de mode ou d'étape ferme la session affichée
  useEffect(() => { setSession(null); setResultats([]); setChoisi(null); setAutres([]); }, [transport, etape.id]);
  useEffect(() => { if (choisi) champ.current?.focus(); }, [choisi]);

  async function seConnecter(e) {
    e.preventDefault();
    setOccupe(true);
    setErreur("");
    ajouter(connexionEnvoi({ etape: etape.id, host, port, user }), "tcp");
    try {
      const r = await transport.connect({ host, port, user, password, etape: etape.id });
      ajouter(connexionReponse({ etape: etape.id, ok: r.ok }), "tcp");
      if (r.ok) {
        setSession({ debut: Date.now(), pid: r.pid });
        setResultats([{ id: 0, texte: "Authentification réussie !" }]);
      } else {
        setErreur("Authentification refusée.");
      }
    } catch (err) {
      ajouter([{ c: "connect() : échec", s: "" }], "tcp");
      setErreur(err.message);
    } finally {
      setOccupe(false);
    }
  }

  async function demander(svc, valeur) {
    setOccupe(true);
    setErreur("");
    setChoisi(null);
    ajouter(serviceEnvoi({ etape: etape.id, host, port, svc, arg: valeur }), "tcp");
    try {
      const r = await transport.call(svc.id, valeur);
      ajouter(serviceReponse({ etape: etape.id, svc }), "tcp");
      setResultats((x) => [{ id: Date.now(), titre: svc.label + (valeur ? ` (${valeur})` : ""), texte: r.output }, ...x]);
      if (svc.id === "fin") setSession(null);
    } catch (err) {
      setErreur(err.message);
    } finally {
      setOccupe(false);
    }
  }

  function clic(svc) {
    if (occupe) return;
    if (svc.arg) {
      setChoisi(svc);
      setArg(svc.arg.def);
    } else {
      demander(svc);
    }
  }

  // touches 1 à 5, comme dans le menu du client C
  useEffect(() => {
    if (!session) return;
    const touche = (e) => {
      if (/input|textarea/i.test(e.target.tagName)) return;
      const svc = SERVICES.find((s) => String(s.num) === e.key);
      if (svc) clic(svc);
    };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  });

  if (!session) {
    return (
      <fieldset className="client">
        <legend>Client TCP</legend>
        <form onSubmit={seConnecter}>
          <p className="aide">Le serveur vérifie le login et le mot de passe avant d'ouvrir la session (admin / 1234).</p>
          <label className="champ">Login
            <input value={user} onChange={(e) => setUser(e.target.value)} autoComplete="username" required />
          </label>
          <label className="champ">Mot de passe
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          </label>
          <button className="action" disabled={occupe}>{occupe ? "Connexion…" : "Se connecter"}</button>
          {erreur && <p className="erreur" role="alert">{erreur}</p>}
        </form>
        {resultats.length > 0 && <div className="sortie"><pre>{resultats[0].texte}</pre></div>}
      </fieldset>
    );
  }

  const secondes = Math.floor((Date.now() - session.debut) / 1000);

  return (
    <fieldset className="client">
      <legend>Client TCP — connecté</legend>
      <p className="session">{user}@{host}:{port} · connecté depuis {duree(secondes)}</p>

      <ol className="menu" aria-label="Menu des services">
        {SERVICES.map((s) => (
          <li key={s.id}>
            <button onClick={() => clic(s)} disabled={occupe} className={choisi?.id === s.id ? "ouvert" : ""}>
              <kbd>{s.num}</kbd> {s.label}
            </button>
            {choisi?.id === s.id && (
              <form className="argument" onSubmit={(e) => { e.preventDefault(); demander(s, arg); }}>
                <label>{s.arg.label}
                  <input ref={champ} value={arg} onChange={(e) => setArg(e.target.value)} spellCheck="false" />
                </label>
                <button className="action" disabled={occupe}>Envoyer</button>
              </form>
            )}
          </li>
        ))}
      </ol>
      {erreur && <p className="erreur" role="alert">{erreur}</p>}

      <div className="sortie">
        {resultats.map((r) => (
          <div key={r.id} className="resultat">
            {r.titre && <p className="titre">Résultat — {r.titre}</p>}
            <pre>{r.texte.trimEnd()}</pre>
          </div>
        ))}
      </div>

      {etape.fork && simulation && (
        <div className="processus">
          <p>
            Processus du serveur : père {session.pid ? session.pid - 1 : "?"}, fils {session.pid ?? "?"} (vous)
            {autres.map((o) => `, fils ${o}`)}
          </p>
          <button className="lien" onClick={() => setAutres((a) => [...a, (session.pid ?? 4000) + 3 * (a.length + 1)])}>
            + simuler un autre client
          </button>
        </div>
      )}
    </fieldset>
  );
}
