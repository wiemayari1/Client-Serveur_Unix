import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createTransport } from "./transport.js";
import { ETAPES, SERVICES, NET0 } from "./model.js";
import Stage from "./components/Stage.jsx";
import UdpPanel from "./components/UdpPanel.jsx";
import TcpPanel from "./components/TcpPanel.jsx";
import Trace from "./components/Trace.jsx";

// Heure de l'événement
const stamp = () => {
  const d = new Date();
  const p = (n, l = 2) => String(n).padStart(l, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
};

export default function App() {
  // Déclarations
  const [host, setHost] = useState("localhost");
  const [udpPort, setUdpPort] = useState("5000");
  const [tcpPort, setTcpPort] = useState("6000");
  const [etapeId, setEtapeId] = useState("multiservice");
  const [tab, setTab] = useState("tcp");
  const [activeId, setActiveId] = useState(null);
  const [link, setLink] = useState("idle");
  const [last, setLast] = useState(null);
  const [trace, setTrace] = useState([]);
  const [net, setNetState] = useState(NET0);
  const nextId = useRef(0);

  // Ajout dans la trace
  const emit = useCallback((e) => {
    const evt = { ...e, id: ++nextId.current, t: stamp() };
    setLast(evt);
    setTrace((t) => [evt, ...t].slice(0, 120));
  }, []);
  const setNet = useCallback((patch) => setNetState((n) => ({
    ...n, ...patch,
    servers: patch.servers ? { ...n.servers, ...patch.servers } : n.servers,
  })), []);

  // Création du transport
  const transport = useMemo(() => createTransport(emit, setNet, setLink), [emit, setNet]);
  useEffect(() => {
    setNetState(NET0);
    setLink("idle");
    transport.init();
    return () => transport.dispose?.();
  }, [transport]);

  useEffect(() => { transport.reset?.(); }, [transport, etapeId]);

  // Client actif
  const tcpUp = net.clients.some((c) => c.connected);
  const activeClient = net.clients.find((c) => c.id === activeId) ?? net.clients[0];
  const addClient = () => { const id = transport.addClient?.(); if (id) setActiveId(id); };

  const etape = ETAPES.find((e) => e.id === etapeId);
  const proto = tab === "udp" ? "UDP" : "TCP";
  const port = tab === "udp" ? udpPort : tcpPort;

  const probeArgs = { proto: tab, host, port, etape: etapeId };
  const probeNow = useCallback(() => transport.probe(probeArgs), [transport, tab, host, port, etapeId]);
  useEffect(() => {
    const first = setTimeout(probeNow, 250);
    const poll = setInterval(probeNow, 3000);
    return () => { clearTimeout(first); clearInterval(poll); };
  }, [probeNow]);
  const startServer = () => transport.start(probeArgs).catch((e) => setNetState((n) => ({ ...n, notice: e.message })));

  const ports = etape.multiService && tab === "tcp" && Number(tcpPort) ? `${tcpPort}–${Number(tcpPort) + 4}` : null;

  // Affichage
  return (
    <div className="app">
      {/* Choix UDP / TCP */}
      <header className="top">
        <div className="seg big" role="tablist" aria-label="Protocole">
          <button role="tab" className="udp" aria-selected={tab === "udp"} onClick={() => setTab("udp")}>
            UDP <small>sans connexion</small>
          </button>
          <button role="tab" className="tcp" aria-selected={tab === "tcp"} onClick={() => setTab("tcp")}>
            TCP <small>{tcpUp ? "session ouverte" : "avec connexion"}</small>
          </button>
        </div>
      </header>

      {/* Paramètres */}
      <section className="settings" aria-label="Paramètres de connexion">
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

      {(link === "down" || net.notice) && (
        <p className="error" role="alert">
          {link === "down" ? "Pont vers les serveurs C indisponible : lancez l’interface avec « npm run dev »." : net.notice}
        </p>
      )}

      {/* Schéma */}
      <Stage
        proto={proto} etape={etape} host={host} port={port}
        connected={tab === "tcp" && tcpUp} net={net} event={last}
        activeId={activeClient?.id} onSelect={setActiveId} onAddClient={addClient} onRemoveClient={(id) => transport.removeClient?.(id)} onStart={startServer}
      />

      {/* Panneaux */}
      <main>
        <div hidden={tab !== "udp"}><UdpPanel transport={transport} host={host} port={udpPort} /></div>
        <div hidden={tab !== "tcp"}>
          {net.clients.map((c, i) => (
            <div key={c.id} hidden={c.id !== activeClient?.id}>
              <TcpPanel
                transport={transport} clientId={c.id} label={etape.multiClient || net.clients.length > 1 ? `Client ${i + 1}` : null}
                host={host} port={tcpPort} etape={etape} services={SERVICES}
              />
            </div>
          ))}
        </div>
      </main>

      {/* Trace */}
      <Trace trace={trace} onClear={() => { setTrace([]); setLast(null); }} />
    </div>
  );
}
