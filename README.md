# Client / Serveur sous UNIX — UDP et TCP

Mini-projet **Programmation Système et Réseaux sous UNIX** (sockets en C).

| Partie | Dossier | Programmes |
|---|---|---|
| 1. UDP (mode non connecté) | `UDP/` | `serveurUDP.c`, `clientUDP.c` |
| 2a. TCP monoclient / monoserveur | `TCP/Mono/` | `monoserveur.c`, `monoclient.c` |
| 2b. TCP multiclient / monoserveur | `TCP/MultiClient_MonoServeur/` | `monoserveur.c`, `multiclient.c` |
| 2c. TCP multiclient / multiservice | `TCP/MultiClient_MultiServeur/` | `multiserveur.c`, `multiclient.c` |
| Interface web (React) | `Interface/` | voir `Interface/README.md` |

Prérequis : `gcc` et `make` sous Linux/UNIX. Tous les tests se font en local (`localhost`).

---

## 1. Compilation, édition des liens, exécution

Le `Makefile` fait les deux étapes séparément pour chaque programme : `gcc -c` (`.c` → `obj/*.o`) puis `gcc` (`.o` → `bin/*`). Chaque programme est associé à son source dans la section « sources » du Makefile.

```bash
make                 # compile et lie les 8 programmes dans bin/
make udp             # ou : make mono | make multiclient | make multiservice
make one SRC=UDP/clientUDP.c OUT=essai   # un seul source, nom donné en paramètre
make help
make clean           # supprime bin/ et obj/
```

| Source | Exécutable (dans `bin/`) |
|---|---|
| `UDP/serveurUDP.c` | `serveurUDP` |
| `UDP/clientUDP.c` | `clientUDP` |
| `TCP/Mono/monoserveur.c` | `serveur_mono` |
| `TCP/Mono/monoclient.c` | `client_mono` |
| `TCP/MultiClient_MonoServeur/monoserveur.c` | `serveur_multiclient` |
| `TCP/MultiClient_MonoServeur/multiclient.c` | `client_multiclient` |
| `TCP/MultiClient_MultiServeur/multiserveur.c` | `serveur_multiservice` |
| `TCP/MultiClient_MultiServeur/multiclient.c` | `client_multiservice` |

Exécution (un serveur dans un terminal, un client dans un autre). Valeurs par défaut : `HOTE=localhost`, `PORT_UDP=5000`, `PORT_TCP=6000`.

```bash
make run-serveurUDP        # terminal 1
make run-clientUDP         # terminal 2

make run-serveur_mono      # terminal 1   (ou serveur_multiclient, serveur_multiservice)
make run-client_mono       # terminal 2   (ou client_multiclient, client_multiservice)

make run-client_mono PORT_TCP=6500 HOTE=localhost
```

Équivalent à la main : `./bin/serveur_mono 6000` puis `./bin/client_mono localhost 6000`.

**Lancer les serveurs depuis la racine du dépôt** : les chemins des services « liste des fichiers » et « contenu d'un fichier » sont relatifs au répertoire de lancement du serveur.

---

## 2. Jeu de test automatique

Un seul script, `test.sh`, teste tout : UDP, les trois versions TCP, les erreurs d'usage, l'authentification, les cinq services, la liste des fichiers, les accès refusés, les clients simultanés.

```bash
make test                 # tout (compile d'abord)
make test-udp             # ou test-mono, test-multiclient, test-multiservice
./test.sh multiservice    # appel direct (après make)
TPORT=8000 make test      # autre port de départ (7000 par défaut)
```

Chaque vérification affiche `OK` ou `ECHEC`. Fin attendue : `Tous les essais sont passes.` Les ports utilisés sont `TPORT` (UDP), `TPORT+10` (mono), `TPORT+20` (multiclient) et `TPORT+30` à `TPORT+34` (multiservice). Les journaux sont dans `obj/t_*.srv` et `obj/t_*.out`.

Les trois versions TCP reçoivent exactement les mêmes saisies : login `admin` / `1234`, puis

| Saisie | Vérifié |
|---|---|
| `1` | `Date et heure : ...` |
| `2` puis `.` | `Liste des fichiers de .` et la présence de `Makefile` |
| `2` puis `UDP` | `Liste des fichiers de UDP` et la présence de `serveurUDP.c` |
| `2` puis `nexistepas` | `Erreur ouverture repertoire.` |
| `2` puis `..` ou `/etc` | `Acces refuse a ce repertoire.` |
| `3` puis `Makefile` | contenu du Makefile |
| `3` puis `nexistepas` | `Impossible d'ouvrir le fichier.` |
| `3` puis `../Makefile` | `Acces refuse a ce fichier.` |
| `4` | `Duree de connexion : N secondes` |
| `9` | `Choix invalide.` |
| `5` | `Fin de connexion.` |
| mauvais mot de passe | `Authentification refusee.` |

Contrôles propres à chaque étape : UDP (3 essais, `n` valeurs reçues, valeurs entre 1 et 100, usages, serveur inconnu), mono (un 2e client est servi après le 1er), multiclient (3 clients simultanés, un fils par client, aucun zombie, saisie vide pour le service 2), multiservice (2 clients en parallèle, un journal par serveur, jeton valide, second serveur sur les mêmes ports refusé).

---

## 3. Tests à la main

### 3.1 UDP

```bash
./bin/serveurUDP 5000                  # terminal 1
./bin/clientUDP localhost 5000         # terminal 2
```

Le client tire `n` entre 1 et `NMAX` (100), l'envoie, et le serveur répond avec `n` nombres entre 1 et 100.

```
Nombre généré : 31

Les nombres reçus du serveur :
82 16 79 44 53 ... (31 nombres)
```

| # | Test | Résultat attendu |
|---|---|---|
| U1 | Lancer le client plusieurs fois de suite | `n` change, le serveur reste actif |
| U2 | Nombre de valeurs reçues | Toujours égal au `n` affiché |
| U3 | Valeurs reçues | Toutes comprises entre 1 et 100 |
| U4 | Client sans argument | `Usage : ./clientUDP nom_serveur port` |
| U5 | Serveur sans port | `Usage : ./serveurUDP port` |
| U6 | Nom de serveur inexistant | `Serveur introuvable !` |
| U7 | Deux clients en même temps | Chacun reçoit sa propre réponse |

### 3.2 TCP — menu commun aux trois versions

Identifiants : **`admin`** / **`1234`**.

```
1. Date et heure
2. Liste des fichiers
3. Contenu d'un fichier
4. Duree de connexion
5. Fin
```

Service 2 : le client demande un **répertoire**. Dans les trois versions la liste est construite de la même façon : `.` ou (multiclient, multiservice) saisie vide = répertoire courant du serveur, chemin absolu ou contenant `..` refusé, répertoire inexistant signalé, liste coupée par `...` si elle dépasse la taille d'une réponse. Service 3 : nom du fichier, mêmes règles d'accès.

Tests communs (à faire dans chaque version) :

| # | Test | Résultat attendu |
|---|---|---|
| C1 | Login `admin` / `1234` | `Authentification réussie !` puis le menu |
| C2 | Mauvais mot de passe | `Authentification refusée.` |
| C3 | Choix 1 | Date et heure, identiques à la commande `date` |
| C4 | Choix 2 avec `.` | Fichiers de la racine : `Makefile`, `TCP`, `UDP`, `Interface`... |
| C5 | Choix 2 avec `UDP` | `Liste des fichiers de UDP :` puis `serveurUDP.c`, `clientUDP.c`... |
| C6 | Choix 2 avec `TCP/Mono` | `monoserveur.c`, `monoclient.c` |
| C7 | Choix 2 avec un répertoire inexistant | `Erreur ouverture repertoire.` |
| C8 | Choix 2 avec `..` ou `/etc` | `Acces refuse a ce repertoire.` |
| C9 | Choix 3 avec `Makefile` | Contenu du fichier |
| C10 | Choix 3 avec un fichier inexistant | `Impossible d'ouvrir le fichier.` |
| C11 | Choix 3 avec `../Makefile` ou `/etc/passwd` | `Acces refuse a ce fichier.` |
| C12 | Choix 4 deux fois, quelques secondes d'écart | La durée augmente |
| C13 | Choix hors menu (`9`) | `Choix invalide.` |
| C14 | Choix 5 | `Fin de connexion.` |

Différence à connaître : le serveur mono affiche la date avec `ctime()` (`Sat Dec 12 11:07:35 2026`), les deux autres au format `jj/mm/aaaa hh:mm:ss`. Le client mono lit le répertoire avec `scanf` : il ne peut pas envoyer une saisie vide, utiliser `.`.

### 3.3 Monoclient / monoserveur

```bash
./bin/serveur_mono 6000              # terminal 1
./bin/client_mono localhost 6000     # terminal 2
```

Tests C1 à C14, puis :

| # | Test | Résultat attendu |
|---|---|---|
| M1 | 2e client pendant que le 1er est connecté | Le 2e attend ; il passe quand le 1er choisit `5` |
| M2 | Après le choix `5` | Le serveur reste en attente d'un nouveau client |
| M3 | Relancer le serveur tout de suite après l'avoir arrêté | Pas d'erreur `Address already in use` |

### 3.4 Multiclient / monoserveur (un `fork` par client)

```bash
./bin/serveur_multiclient 6000                 # terminal 1
./bin/client_multiclient localhost 6000        # terminaux 2, 3 et 4
```

Tests C1 à C14 (et, pour C4, la saisie vide), puis :

| # | Test | Résultat attendu |
|---|---|---|
| P1 | Trois clients en même temps | Les trois sont servis sans attendre |
| P2 | Journal du serveur | Une ligne `[fils <pid>] Client connecte : ...` par client, PID différents |
| P3 | `pstree -p $(pgrep -f "bin/serveur_multiclient" \| head -1)` | Un fils par client connecté |
| P4 | Un client quitte (`5`) ou est tué (Ctrl+C) | Les autres continuent, le serveur reste actif |
| P5 | `ps aux \| grep defunct` après les déconnexions | Aucun zombie |
| P6 | Arrêter puis relancer le serveur tout de suite | Pas d'erreur `Address already in use` |

### 3.5 Multiclient / multiservice

Le serveur ouvre **5 ports consécutifs** à partir du port donné :

```
port P     -> authentification
port P+1   -> date et heure
port P+2   -> liste des fichiers
port P+3   -> contenu d'un fichier
port P+4   -> durée de connexion
```

Le client s'authentifie sur `P`, puis contacte `P + choix` pour chaque service. Les ports `P` à `P+4` doivent être libres.

```bash
./bin/serveur_multiservice 6100                 # terminal 1
./bin/client_multiservice localhost 6100        # terminaux 2, 3 et 4
```

Tests C1 à C14 (et, pour C4, la saisie vide), puis :

| # | Test | Résultat attendu |
|---|---|---|
| S1 | `ss -tlpn \| grep -E "610[0-4]"` | Les 5 ports sont à l'écoute |
| S2 | Login, choix 1 | Journal : `[auth ...] Authentification reussie (admin).` puis `[date/heure ...] Requete traitee.` |
| S3 | Choix 2, 3, 4 | Chaque service répond via son propre port et journalise |
| S4 | Trois clients simultanés | Les trois sont servis en parallèle |
| S5 | Choix 5 | `Fin de connexion.` sans contacter de serveur de service |
| S6 | Un 2e serveur sur le même port | `Impossible d'ouvrir le port ...` |

---

## 4. Commandes utiles

```bash
ss -ulpn | grep 5000                      # serveur UDP à l'écoute ?
ss -tlpn | grep -E "6000|610[0-4]"        # serveurs TCP à l'écoute ?
pgrep -a -f "bin/"                        # programmes lancés
pstree -p <pid_du_serveur>                # père et fils
ps aux | grep defunct                     # zombies
valgrind --leak-check=full ./bin/clientUDP localhost 5000
sudo tcpdump -i lo -n udp port 5000       # voir les datagrammes
sudo tcpdump -i lo -n tcp port 6000       # voir les segments TCP
```

**Dépannage**
- `Address already in use` : un ancien serveur tourne encore (`pkill -f bin/serveur`), ou changez de port.
- `Connection refused` : le serveur n'est pas lancé, ou le port du client est différent.
- Le client UDP attend sans fin : le serveur n'est pas lancé (UDP n'avertit pas).
- `make test` échoue sur un port : `TPORT=8000 make test`.

---

## 5. Interface web

Le dossier `Interface/` contient une interface React qui montre, pour chaque action, les appels système des deux programmes (`socket`, `connect`, `write`, `read`, `fork`…). Elle fonctionne en **simulation** (sans serveur) ou avec **vos vrais serveurs** via une petite passerelle Node.

```bash
cd Interface
npm install
npm run dev        # http://localhost:5173
```

Détails dans `Interface/README.md`.
