import { useCallback, useMemo, useRef, useState } from "react";
import { createTransport, ETAPES } from "./transport.js";
import Lane from "./components/Lane.jsx";
import UdpPanel from "./components/UdpPanel.jsx";
import TcpPanel from "./components/TcpPanel.jsx";

const stamp = () => {
  const d = new Date();
  const p = (n, l = 2) => String(n).padStart(l, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
};

export default function App() {
  const [mode, setMode] = useState("demo");
  const [wsUrl, setWsUrl] = useState("ws://localhost:8080");
  const [host, setHost] = useState("localhost");
  const [udpPort, setUdpPort] = useState("5000");
  const [tcpPort, setTcpPort] = useState("6000");
  const [etape, setEtape] = useState("multiserveur");
  const [tab, setTab] = useState("tcp");
  const [tcpUp, setTcpUp] = useState(false);
  const [last, setLast] = useState(null);
  const [trace, setTrace] = useState([]);
  const nextId = useRef(0);

  const emit = useCallback((e) => {
    const evt = { ...e, id: ++nextId.current, t: stamp() };
    setLast(evt);
    setTrace((t) => [evt, ...t].slice(0, 80));
  }, []);

  const transport = useMemo(() => createTransport(mode, wsUrl, emit), [mode, wsUrl, emit]);
  const etapeDef = ETAPES.find((e) => e.id === etape);
  const proto = tab === "udp" ? "UDP" : "TCP";

  return (
    <div className="app">
      <header className="top">
        <div>
          <h1>Console sockets UNIX</h1>
          <p className="sub">Pilotez vos serveurs C en UDP et en TCP depuis le navigateur.</p>
        </div>
        <div className="seg" role="group" aria-label="Mode de connexion">
          <button aria-pressed={mode === "demo"} onClick={() => setMode("demo")}>Démo</button>
          <button aria-pressed={mode === "ws"} onClick={() => setMode("ws")}>Passerelle</button>
        </div>
      </header>

      <section className="settings" aria-label="Paramètres de connexion">
        {mode === "ws" && (
          <label className="wide">Passerelle WebSocket
            <input value={wsUrl} onChange={(e) => setWsUrl(e.target.value)} spellCheck="false" />
          </label>
        )}
        <label>Hôte du serveur
          <input value={host} onChange={(e) => setHost(e.target.value)} spellCheck="false" />
        </label>
        <label>Port UDP
          <input value={udpPort} onChange={(e) => setUdpPort(e.target.value)} inputMode="numeric" />
        </label>
        <label>Port TCP
          <input value={tcpPort} onChange={(e) => setTcpPort(e.target.value)} inputMode="numeric" disabled={tcpUp} />
        </label>
        <label className="wide">Étape du serveur TCP
          <select value={etape} onChange={(e) => setEtape(e.target.value)} disabled={tcpUp}>
            {ETAPES.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
          </select>
        </label>
      </section>

      <Lane proto={proto} connected={tcpUp} event={last} host={host} port={proto === "UDP" ? udpPort : tcpPort} />

      <nav className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === "udp"} className="udp" onClick={() => setTab("udp")}>
          UDP <small>sans connexion</small>
        </button>
        <button role="tab" aria-selected={tab === "tcp"} className="tcp" onClick={() => setTab("tcp")}>
          TCP <small>{tcpUp ? "session ouverte" : "avec connexion"}</small>
        </button>
      </nav>

      <main>
        {tab === "udp" ? (
          <UdpPanel transport={transport} host={host} port={udpPort} />
        ) : (
          <TcpPanel
            transport={transport}
            demo={mode === "demo"}
            host={host}
            port={tcpPort}
            etape={etapeDef}
            onState={setTcpUp}
          />
        )}
      </main>

      <section className="trace" aria-label="Trace réseau">
        <h2>Trace réseau</h2>
        {trace.length === 0 ? (
          <p className="empty">Aucun paquet échangé. Envoyez une requête pour voir passer les messages.</p>
        ) : (
          <ol>
            {trace.map((e) => (
              <li key={e.id} className={`${e.proto.toLowerCase()} ${e.dir}`}>
                <time>{e.t}</time>
                <span className="badge">{e.proto}</span>
                <span className="dir">{e.dir === "out" ? "envoi" : "réception"}</span>
                <span className="lbl">{e.label}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
