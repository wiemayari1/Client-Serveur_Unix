// Liste des services
export const SERVICES = [
  { id: "time", n: 1, label: "Date et heure", hint: "Horloge du serveur" },
  { id: "ls", n: 2, label: "Liste des fichiers", hint: "Contenu d’un répertoire", arg: { label: "Répertoire", def: "." } },
  { id: "cat", n: 3, label: "Contenu d’un fichier", hint: "Affiche un fichier texte", arg: { label: "Fichier", def: "Makefile" } },
  { id: "uptime", n: 4, label: "Durée de connexion", hint: "Temps écoulé depuis la connexion" },
];

export const ETAPES = [
  { id: "mono", label: "Monoclient / monoserveur", prog: "serveur_mono", multiClient: false },
  { id: "multiclient", label: "Multiclient / monoserveur", prog: "serveur_multiclient", multiClient: true },
  { id: "multiservice", label: "Multiclient / multiservice", prog: "serveur_multiservice", multiClient: true, multiService: true },
];

export const ROLES = [
  { key: "auth", label: "Authentification" },
  { key: "time", label: "Date et heure" },
  { key: "ls", label: "Liste des fichiers" },
  { key: "cat", label: "Contenu d’un fichier" },
  { key: "uptime", label: "Durée de connexion" },
];

export const AUTH_SIZE = 100;
export function requestSize(etape, service) {
  if (etape === "multiservice") return 120;
  if (etape === "multiclient") return 104;
  return service === "ls" || service === "cat" ? 104 : 4;
}

export function targetKey(etape, service, clientId) {
  if (etape === "multiservice") return service ?? "auth";
  if (etape === "multiclient" && clientId != null) return `child:${clientId}`;
  return "srv";
}

// État de départ
export const NET0 = { clientPid: null, clientPort: null, servers: {}, clients: [], notice: "" };
