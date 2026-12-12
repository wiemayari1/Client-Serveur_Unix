import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createTransport } from "./transport.js";
import { ETAPES, SERVICES, NET0 } from "./model.js";
import Stage from "./components/Stage.jsx";
import UdpPanel from "./components/UdpPanel.jsx";
import TcpPanel from "./components/TcpPanel.jsx";
import Trace from "./components/Trace.jsx";

const stamp = () => {
  const d = new Date();
  const p = (n, l = 2) => String(n).padStart(l, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
};

export default function App() {
  const [mode, setMode] = useState("demo");
  const [wsUrl, setWsUrl] = useState("ws://127.0.0.1:8080");
  const [host, setHost] = useState("localhost");
  const [udpPort, setUdpPort] = useState("5000");
  const [tcpPort, setTcpPort] = useState("6000");
  const [etapeId, setEtapeId] = useState("multiservice");
  const [tab, setTab] = useState("tcp");
  const [tcpUp, setTcpUp] = useState(false);
  const [last, setLast] = useState(null);
  const [trace, setTrace] = useState([]);
  const [net, setNetState] = useState(NET0);
  const [link, setLink] = useState("idle");
  const nextId = useRef(0);

  const emit = useCallback((e) => {
    const evt = { ...e, id: ++nextId.current, t: stamp() };
    setLast(evt);
    setTrace((t) => [evt, ...t].slice(0, 120));
  }, []);
  const setNet = useCallback((patch) => setNetState((n) => ({
    ...n, ...patch,
    servers: patch.servers ? { ...n.servers, ...patch.servers } : n.servers,
  })), []);

  const transport = useMemo(() => createTransport(mode, wsUrl, emit, setNet, setLink), [mode, wsUrl, emit, setNet]);
  useEffect(() => {
    setNetState(NET0);
    setLink("idle");
    transport.init();
    return () => transport.dispose?.();
  }, [transport]);

  const etape = ETAPES.find((e) => e.id === etapeId);
  const proto = tab === "udp" ? "UDP" : "TCP";
  const port = tab === "udp" ? udpPort : tcpPort;

  // PID et état des serveurs : relevés au changement de réglage, puis toutes les 3 s (passerelle)
  useEffect(() => {
    const args = { proto: tab, host, port, etape: etapeId };
    const run = () => transport.probe(args);
    const first = setTimeout(run, 250);
    const poll = mode === "ws" ? setInterval(run, 3000) : null;
    return () => { clearTimeout(first); if (poll) clearInterval(poll); };
  }, [transport, mode, tab, host, port, etapeId]);

  const ports = etape.multiService && tab === "tcp" && Number(tcpPort) ? `${tcpPort}–${Number(tcpPort) + 4}` : null;

  return (
    <div className="app">
      <header className="top">
        <div className="seg big" role="tablist" aria-label="Protocole">
          <button role="tab" className="udp" aria-selected={tab === "udp"} onClick={() => setTab("udp")}>
            UDP <small>sans connexion</small>
          </button>
          <button role="tab" className="tcp" aria-selected={tab === "tcp"} onClick={() => setTab("tcp")}>
            TCP <small>{tcpUp ? "session ouverte" : "avec connexion"}</small>
          </button>
        </div>
        <div className="mode">
          {mode === "ws" && (
            <span className={`gw ${link}`} role="status">
              <i className="dot" />
              {link === "ok" ? "passerelle connectée" : link === "down" ? "passerelle injoignable" : "connexion…"}
            </span>
          )}
          <div className="seg" role="group" aria-label="Mode de connexion">
            <button aria-pressed={mode === "demo"} onClick={() => setMode("demo")}>Démo</button>
            <button aria-pressed={mode === "ws"} onClick={() => setMode("ws")}>Passerelle</button>
          </div>
        </div>
      </header>

      <section className="settings" aria-label="Paramètres de connexion">
        {mode === "ws" && (
          <label className="wide">Passerelle WebSocket
            <input value={wsUrl} onChange={(e) => setWsUrl(e.target.value)} spellCheck="false" />
          </label>
        )}
        <label>Hôte du serveur
          <input value={host} onChange={(e) => setHost(e.target.value)} spellCheck="false" disabled={tcpUp} />
        </label>
        {tab === "udp" ? (
          <label>Port UDP
            <input value={udpPort} onChange={(e) => setUdpPort(e.target.value)} inputMode="numeric" />
          </label>
        ) : (
          <>
            <label><span>Port TCP{ports && <em>{ports}</em>}</span>
              <input value={tcpPort} onChange={(e) => setTcpPort(e.target.value)} inputMode="numeric" disabled={tcpUp} />
            </label>
            <label className="wide">Étape du serveur TCP
              <select value={etapeId} onChange={(e) => setEtapeId(e.target.value)} disabled={tcpUp}>
                {ETAPES.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
              </select>
            </label>
          </>
        )}
      </section>

      <Stage
        proto={proto} etape={etape} host={host} port={port}
        connected={tab === "tcp" && tcpUp} net={net} event={last} mode={mode}
        onPeer={() => transport.addPeer?.(etapeId)}
      />

      <main>
        <div hidden={tab !== "udp"}><UdpPanel transport={transport} host={host} port={udpPort} /></div>
        <div hidden={tab !== "tcp"}>
          <TcpPanel
            transport={transport} demo={mode === "demo"} host={host} port={tcpPort}
            etape={etape} services={SERVICES} onState={setTcpUp}
          />
        </div>
      </main>

      <Trace trace={trace} onClear={() => { setTrace([]); setLast(null); }} />
    </div>
  );
}
