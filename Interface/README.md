# Interface web — TP Sockets UNIX

Une page qui joue le rôle du client (UDP ou TCP) et qui affiche à côté, ligne par ligne, ce que font les deux programmes C : appels système du client à gauche, du serveur à droite, et ce qui circule entre les deux au milieu.

Prérequis : Node.js 18 ou plus récent.

## 1. Mode simulation (sans serveur)

```bash
cd Interface
npm install
npm run dev          # http://localhost:5173
```

La simulation reproduit les réponses de vos programmes C (mêmes messages, même menu). Login `admin`, mot de passe `1234`.

À essayer :
- **TCP** : se connecter, puis cliquer sur un service du menu (ou appuyer sur les touches 1 à 5). Pour « Liste des fichiers », saisir un répertoire : `.`, `UDP`, `TCP`, `TCP/Mono`. Pour « Contenu d'un fichier » : `Makefile` ou `README.md`.
- **Étape** (Monoclient, Multiclient, Multiservice) : la trace change. En multiclient, on voit le `fork()` ; en multiservice, une nouvelle connexion vers le port `P + choix` pour chaque service. La date a le même format que dans le programme correspondant.
- **UDP** : envoyer avec `n` aléatoire, ou imposer `n` (au-delà de 100, le serveur répond « Nombre invalide ! » et n'envoie rien).

## 2. Avec vos vrais serveurs

Un navigateur ne peut pas ouvrir de socket TCP ou UDP. Le dossier `pont/` contient un petit programme Node qui le fait à sa place, avec les mêmes octets que vos clients C (`t_auth`, `t_requete`, réponses de 4096 octets…). Il fonctionne avec les trois étapes TCP et avec l'UDP.

```bash
# terminal 1 : le ou les serveurs, lancés depuis la racine du dépôt
make
./bin/serveurUDP 5000
./bin/serveur_mono 6000            # ou serveur_multiclient / serveur_multiservice

# terminal 2 : la passerelle
cd Interface/pont
npm install
node pont.js                       # ws://localhost:8080

# terminal 3 : l'interface
cd Interface
npm run dev
```

Dans la page : choisir **Vrais serveurs (passerelle)**, vérifier l'hôte et les ports, choisir l'étape qui correspond au serveur lancé, puis utiliser la page comme en simulation.

- La passerelle n'écoute que sur `127.0.0.1` et n'accepte que les pages venant de `localhost`.
- « Liste des fichiers » et « Contenu d'un fichier » portent sur le répertoire d'où le **serveur** a été lancé.
- Le journal `printf` des serveurs reste dans leur terminal ; la page montre les appels système, pas ces messages.

## Structure

```
Interface/
├── index.html, package.json, vite.config.js
├── src/
│   ├── App.jsx                paramètres, onglets
│   ├── transport.js           simulation + passerelle (WebSocket)
│   ├── ladder.js              appels système affichés pour chaque action
│   ├── styles.css
│   └── components/            Echanges.jsx, UdpPanel.jsx, TcpPanel.jsx
└── pont/
    ├── pont.js                passerelle WebSocket -> serveurs C
    └── package.json
```

Build de production : `npm run build`.
