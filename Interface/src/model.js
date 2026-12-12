// Ce que l'interface sait des serveurs C du projet.

export const SERVICES = [
  { id: "time", n: 1, label: "Date et heure", hint: "Horloge du serveur" },
  { id: "ls", n: 2, label: "Liste des fichiers", hint: "Contenu d’un répertoire", arg: { label: "Répertoire", def: "." } },
  { id: "cat", n: 3, label: "Contenu d’un fichier", hint: "Affiche un fichier texte", arg: { label: "Fichier", def: "Makefile" } },
  { id: "uptime", n: 4, label: "Durée de connexion", hint: "Temps écoulé depuis la connexion" },
];

// Les trois étapes TCP du projet (les trois offrent les quatre services).
export const ETAPES = [
  { id: "mono", label: "Monoclient / monoserveur", prog: "serveur_mono", multiClient: false },
  { id: "multiclient", label: "Multiclient / monoserveur", prog: "serveur_multiclient", multiClient: true },
  { id: "multiservice", label: "Multiclient / multiservice", prog: "serveur_multiservice", multiClient: true, multiService: true },
];

// Multiservice : un serveur par rôle, sur les ports P, P+1 … P+4.
export const ROLES = [
  { key: "auth", label: "Authentification" },
  { key: "time", label: "Date et heure" },
  { key: "ls", label: "Liste des fichiers" },
  { key: "cat", label: "Contenu d’un fichier" },
  { key: "uptime", label: "Durée de connexion" },
];

// Taille (en octets) des messages échangés, d'après les structures du code C.
export const AUTH_SIZE = 100; // login[50] + password[50]
export function requestSize(etape, service) {
  if (etape === "multiservice") return 120;
  if (etape === "multiclient") return 104;
  return service === "ls" || service === "cat" ? 104 : 4;
}

// Clé de la ligne « serveur » visée par un échange (en multiclient : le fils du client).
export function targetKey(etape, service, clientId) {
  if (etape === "multiservice") return service ?? "auth";
  if (etape === "multiclient" && clientId != null) return `child:${clientId}`;
  return "srv";
}

export const NET0 = { clientPid: null, clientPort: null, servers: {}, clients: [], notice: "" };
