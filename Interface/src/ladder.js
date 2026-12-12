// Ce que font réellement les programmes C, ligne par ligne, pour chaque action.
// Une ligne = { c: appel côté client, s: appel côté serveur, dir, msg }.
//   dir "out" : le client envoie, dir "in" : le serveur répond, sans dir : local.

export const NOMBRE_SERVICE = { date: 1, liste: 2, fichier: 3, duree: 4, fin: 5 };

export function udpEnvoi(n) {
  return [
    { c: "socket(AF_INET, SOCK_DGRAM, 0)", s: "recvfrom() en attente" },
    { c: `sendto(n = ${n})`, dir: "out", msg: "4 octets", s: "recvfrom() → n" },
  ];
}
export function udpReponse(n) {
  return [
    { s: `rand() % 100 + 1, ${n} fois` },
    { c: `recvfrom() → ${n} entiers`, dir: "in", msg: `${4 * n} octets`, s: `sendto(nombres, ${n} × 4)` },
  ];
}

export function connexionEnvoi({ etape, host, port, user }) {
  const r = [
    { c: "socket(AF_INET, SOCK_STREAM, 0)", s: "accept() en attente" },
    { c: `connect(${host}:${port})`, dir: "out", msg: "SYN · SYN-ACK · ACK", s: "accept() → socket du client" },
  ];
  if (etape !== "mono") r.push({ s: "fork() : le fils sert ce client", note: true });
  if (etape === "mono") {
    r.push({ c: "write(login, 50)", dir: "out", msg: user, s: "read(login)" });
    r.push({ c: "write(password, 50)", dir: "out", msg: "••••", s: "read(password)" });
  } else {
    r.push({ c: "write(t_auth, 100)", dir: "out", msg: `${user} / ••••`, s: "read(t_auth)" });
  }
  return r;
}
export function connexionReponse({ etape, ok }) {
  const msg =
    etape === "multiservice" ? `ok = ${ok ? 1 : 0} · jeton · début` : `auth = ${ok ? 1 : 0}`;
  const r = [{ c: "read(auth)", dir: "in", msg, s: `strcmp(...) → write(auth = ${ok ? 1 : 0})` }];
  if (!ok) r.push({ c: "close(s)", s: "close(client)" });
  return r;
}

export function serviceEnvoi({ etape, host, port, svc, arg }) {
  const num = NOMBRE_SERVICE[svc.id];
  const r = [];
  if (svc.id === "fin" && etape === "multiservice") {
    return [{ c: "choix = 5 : aucune requête envoyée", s: "" }];
  }
  if (etape === "multiservice") {
    r.push({ c: `socket() + connect(${host}:${Number(port) + num})`, dir: "out", msg: "nouvelle connexion", s: `accept() sur le port ${Number(port) + num}` });
    r.push({ s: "fork() : le fils traite la requête", note: true });
  }
  if (etape === "mono") {
    r.push({ c: `write(choix = ${num})`, dir: "out", msg: "4 octets", s: "read(choix) → switch" });
    if (svc.arg) r.push({ c: `write(${svc.arg.name}, 100)`, dir: "out", msg: arg || "", s: `read(${svc.arg.name})` });
  } else {
    const taille = etape === "multiclient" ? 104 : 120;
    r.push({ c: `write(t_requete, ${taille})`, dir: "out", msg: `choix = ${num}${arg ? ` · ${arg}` : ""}`, s: "read(t_requete) → traiter_service()" });
  }
  return r;
}
export function serviceReponse({ etape, svc }) {
  if (svc.id === "fin" && etape === "multiservice") {
    return [{ c: "close(s), exit()", s: "" }];
  }
  const r = [{ c: "read(reponse, 4096)", dir: "in", msg: "4096 octets", s: "write(reponse, 4096)" }];
  if (etape === "multiservice") r.push({ c: "close(s)", s: "close(client) · exit() du fils" });
  if (svc.id === "fin" && etape !== "multiservice") r.push({ c: "close(s)", s: etape === "mono" ? "close(client) · retour à accept()" : "close(client) · exit() du fils" });
  return r;
}
