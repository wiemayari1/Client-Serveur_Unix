import { useCallback, useMemo, useRef, useState } from "react";
import { creerTransport, ETAPES } from "./transport.js";
import Echanges from "./components/Echanges.jsx";
import UdpPanel from "./components/UdpPanel.jsx";
import TcpPanel from "./components/TcpPanel.jsx";

const p = (n, l = 2) => String(n).padStart(l, "0");
const heure = () => {
  const d = new Date();
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
};

export default function App() {
  const [mode, setMode] = useState("simulation");
  const [url, setUrl] = useState("ws://localhost:8080");
  const [host, setHost] = useState("localhost");
  const [portUdp, setPortUdp] = useState("5000");
  const [portTcp, setPortTcp] = useState("6000");
  const [etapeId, setEtapeId] = useState("mono");
  const [proto, setProto] = useState("tcp");
  const [lignes, setLignes] = useState([]);
  const [connecte, setConnecte] = useState(false);
  const compteur = useRef(0);

  const etape = ETAPES.find((e) => e.id === etapeId);
  const transport = useMemo(() => creerTransport(mode, url), [mode, url]);

  const ajouter = useCallback((liste, protocole) => {
    const t = heure();
    setLignes((l) => [...l, ...liste.map((x) => ({ ...x, proto: protocole, t, id: ++compteur.current }))]);
  }, []);

  const cmdServeur = proto === "udp" ? `./bin/serveurUDP ${portUdp}` : `./bin/${etape.serveur} ${portTcp}`;
  const cmdClient = proto === "udp" ? `./bin/clientUDP ${host} ${portUdp}` : `./bin/${etape.client} ${host} ${portTcp}`;

  return (
    <div className="page">
      <header>
        <div>
          <h1>TP Sockets UNIX</h1>
          <p>Programmation Système et Réseaux — client / serveur en UDP et en TCP</p>
        </div>
        <div className="mode" role="group" aria-label="Origine des réponses">
          <label><input type="radio" name="mode" checked={mode === "simulation"} onChange={() => setMode("simulation")} /> Simulation</label>
          <label><input type="radio" name="mode" checked={mode === "passerelle"} onChange={() => setMode("passerelle")} /> Vrais serveurs (passerelle)</label>
        </div>
      </header>

      <fieldset className="params">
        <legend>Paramètres</legend>
        <label>Hôte
          <input value={host} onChange={(e) => setHost(e.target.value)} spellCheck="false" />
        </label>
        <label>Port UDP
          <input value={portUdp} onChange={(e) => setPortUdp(e.target.value)} inputMode="numeric" />
        </label>
        <label>Port TCP
          <input value={portTcp} onChange={(e) => setPortTcp(e.target.value)} inputMode="numeric" disabled={connecte} />
        </label>
        {mode === "passerelle" && (
          <label className="large">Passerelle
            <input value={url} onChange={(e) => setUrl(e.target.value)} spellCheck="false" />
          </label>
        )}
        <div className="etapes" role="radiogroup" aria-label="Étape TCP">
          <span>Étape TCP</span>
          {ETAPES.map((e) => (
            <label key={e.id} className={etapeId === e.id ? "choisie" : ""} title={e.detail}>
              <input type="radio" name="etape" checked={etapeId === e.id} disabled={connecte} onChange={() => setEtapeId(e.id)} />
              {e.label}
              <small>{e.detail}</small>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="onglets" role="tablist">
        <button role="tab" aria-selected={proto === "tcp"} onClick={() => setProto("tcp")}>TCP <small>mode connecté</small></button>
        <button role="tab" aria-selected={proto === "udp"} onClick={() => setProto("udp")}>UDP <small>mode non connecté</small></button>
      </div>

      <div className="corps">
        {proto === "udp" ? (
          <UdpPanel transport={transport} host={host} port={portUdp} ajouter={ajouter} />
        ) : (
          <TcpPanel
            transport={transport}
            simulation={mode === "simulation"}
            host={host}
            port={portTcp}
            etape={etape}
            ajouter={ajouter}
            onConnexion={setConnecte}
          />
        )}
        <Echanges lignes={lignes} cmdClient={cmdClient} cmdServeur={cmdServeur} onEffacer={() => setLignes([])} />
      </div>
    </div>
  );
}
