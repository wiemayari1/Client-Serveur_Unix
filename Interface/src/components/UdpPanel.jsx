import { useState } from "react";
import { NMAX } from "../transport.js";
import { udpEnvoi, udpReponse } from "../ladder.js";

export default function UdpPanel({ transport, host, port, ajouter }) {
  const [nImpose, setNImpose] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState("");
  const [essai, setEssai] = useState(null);

  async function envoyer() {
    const n = nImpose === "" ? 1 + Math.floor(Math.random() * NMAX) : Number(nImpose);
    setOccupe(true);
    setErreur("");
    ajouter(udpEnvoi(n), "udp");
    try {
      const { numbers } = await transport.udp({ host, port, n });
      ajouter(udpReponse(n), "udp");
      setEssai({ n, numbers });
    } catch (e) {
      ajouter([{ c: "recvfrom() : pas de réponse", s: n > NMAX ? "n > NMAX : « Nombre invalide ! »" : "" }], "udp");
      setErreur(e.message);
    } finally {
      setOccupe(false);
    }
  }

  return (
    <fieldset className="client">
      <legend>Client UDP</legend>
      <p className="aide">
        Le client tire n entre 1 et NMAX ({NMAX}), l'envoie dans un datagramme, puis affiche les n nombres que le serveur renvoie.
      </p>
      <label className="champ">
        n imposé <small>(vide = aléatoire entre 1 et {NMAX})</small>
        <input type="number" min="1" value={nImpose} onChange={(e) => setNImpose(e.target.value)} placeholder="aléatoire" />
      </label>
      <button className="action" onClick={envoyer} disabled={occupe}>
        {occupe ? "En attente de la réponse…" : "Envoyer à " + host + ":" + port}
      </button>
      {erreur && <p className="erreur" role="alert">{erreur}</p>}

      {essai && (
        <div className="sortie">
          <p>Nombre généré : {essai.n}</p>
          <p>Les nombres reçus du serveur :</p>
          <p className="nombres">{essai.numbers.join(" ")}</p>
        </div>
      )}
    </fieldset>
  );
}
