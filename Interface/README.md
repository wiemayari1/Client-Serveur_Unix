# Console sockets UNIX — interface React

Interface web pour le mini-projet **Programmation Système et Réseaux sous UNIX** :
client UDP (n nombres aléatoires) et client TCP (authentification + services du serveur).

Dépôt du projet C : <https://github.com/wiemayari1/Client-Serveur_Unix>
(dossiers `UDP/`, `TCP/Mono`, `TCP/MultiClient_MonoServeur`, `TCP/MultiClient_MultiServeur`, `Makefile`).

> Cette archive contient **uniquement l'interface**, déjà rangée dans le dossier `Interface/`
> du dépôt : dézippez à la racine du projet, à côté de `TCP/`, `UDP/` et `Makefile`.

---

## 1. Tester l'interface seule (mode Démo)

Aucun serveur C n'est nécessaire : le mode **Démo** simule UDP et TCP dans le navigateur.

```bash
cd Interface
npm install
npm run dev          # http://localhost:5173
```

Prérequis : Node.js 18 ou plus récent.

| Onglet | Que faire | Résultat attendu |
|---|---|---|
| UDP | Régler NMAX, cliquer **Tirer n et envoyer** | n s'affiche en grand, puis exactement n nombres reçus |
| TCP | Se connecter avec `admin` / `1234` | Le fil devient plein, la session s'ouvre |
| TCP | Mauvais mot de passe | Message « Identifiants refusés par le serveur » |
| TCP | Services : date et heure, liste de fichiers (`.`, `src`, `docs`), contenu de fichier (`notes.txt`, `Makefile`), durée de connexion | Résultat dans la console noire |
| TCP | **Simuler un autre client** | Tableau des processus : un PID par client (multiclient) ou client en attente (monoclient) |
| TCP | **Fin** | Fermeture de la session |

Le sélecteur **Étape du serveur TCP** reprend les trois étapes du sujet
(monoclient, multiclient/monoserveur, multiclient/multiservice). Les étapes 1 et 2 n'exposent
que « Date et heure », l'étape 3 expose les quatre services.

---

## 2. Tester le projet C (sans l'interface)

```bash
git clone https://github.com/wiemayari1/Client-Serveur_Unix.git
cd Client-Serveur_Unix
make            # compile tout dans bin/   (make udp | make mono | make multi)
```

Binaires générés par le `Makefile` : `serveurUDP`, `clientUDP`, `serveur_mono`, `client_mono`,
`serveur_multiclient`, `client_multiclient`, `serveur_multiserveur`, `client_multiserveur`.

Un serveur par terminal, un client dans un autre terminal. Arguments selon le sujet
(serveur : port ; client : hôte puis port). **Adaptez-les si votre code en attend d'autres.**

```bash
# UDP
./bin/serveurUDP 5000                 # terminal 1
./bin/clientUDP localhost 5000        # terminal 2

# TCP étape 1 : monoclient / monoserveur
./bin/serveur_mono 6000
./bin/client_mono localhost 6000

# TCP étape 2 : multiclient / monoserveur
./bin/serveur_multiclient 6000
./bin/client_multiclient localhost 6000      # à lancer dans 3 terminaux

# TCP étape 3 : multiclient / multiservice
./bin/serveur_multiserveur 6000
./bin/client_multiserveur localhost 6000
```

### Jeu de test à dérouler

| # | Test | Vérification |
|---|---|---|
| 1 | UDP avec n = 1 | 1 nombre reçu |
| 2 | UDP avec n = NMAX | NMAX nombres reçus, aucun paquet perdu en local |
| 3 | UDP serveur arrêté | Le client ne reste pas bloqué indéfiniment (prévoir un délai) |
| 4 | TCP mauvais mot de passe | Refus, la session ne s'ouvre pas |
| 5 | TCP bon mot de passe | Menu des services affiché |
| 6 | Date et heure | Correspond à `date` sur la machine serveur |
| 7 | Liste d'un répertoire | Identique à `ls` ; répertoire inexistant : message d'erreur |
| 8 | Contenu d'un fichier | Identique à `cat` ; fichier inexistant : message d'erreur |
| 9 | Durée de connexion | Augmente d'un appel à l'autre |
| 10 | Choix « Fin » | Client quitte proprement, le serveur reste disponible |
| 11 | 3 clients simultanés (étapes 2 et 3) | Les trois sont servis en parallèle |
| 12 | Un client tué avec Ctrl+C | Le serveur continue ; pas de processus zombie |

Commandes utiles pendant les tests :

```bash
ss -ulpn | grep 5000      # le serveur UDP écoute-t-il ?
ss -tlpn | grep 6000      # le serveur TCP écoute-t-il ?
pstree -p $(pgrep -f serveur_multiserveur | head -1)   # un fils par client
ps aux | grep defunct     # doit rester vide (pas de zombies)
valgrind --leak-check=full ./bin/clientUDP localhost 5000
```

Dépannage : `Address already in use` : attendre quelques secondes ou changer de port ;
`Connection refused` : le serveur n'est pas lancé ou le port est faux.

---

## 3. Relier l'interface aux vrais serveurs C (mode Passerelle)

Un navigateur ne peut pas ouvrir de socket TCP ou UDP brut. Le mode **Passerelle** parle donc
en WebSocket à un petit pont (Node, Python…) qui, lui, se connecte aux serveurs C avec `net` et `dgram`.
Le pont n'est pas inclus ici : il dépend du protocole exact de vos programmes C.

Messages JSON échangés (chaque requête porte un `id` que la réponse reprend) :

| Requête du navigateur | Réponse de la passerelle |
|---|---|
| `{type:"udp", host, port, n}` | `{numbers:[...]}` |
| `{type:"tcp_connect", host, port, user, password, etape}` | `{pid, services:["time","ls","cat","uptime"]}` |
| `{type:"tcp_call", service, arg}` | `{output:"..."}` |
| `{type:"tcp_close"}` | `{}` |
| (toute erreur) | `{error:"message affiché à l'écran"}` |

Dans l'interface : bouton **Passerelle**, saisir l'URL (par défaut `ws://localhost:8080`), puis procéder comme en démo.

---

## Structure

```
Interface/
├── index.html
├── package.json
├── vite.config.js
└── src/
    ├── main.jsx
    ├── App.jsx                  paramètres, onglets, trace réseau
    ├── transport.js             mode démo + mode passerelle (WebSocket)
    ├── styles.css
    └── components/
        ├── Lane.jsx             le « fil » client/serveur animé
        ├── UdpPanel.jsx
        └── TcpPanel.jsx         login, services, console, processus serveur
```

Build de production : `npm run build` (sortie dans `dist/`).
