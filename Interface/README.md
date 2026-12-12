# Interface graphique

Interface web reliée aux **vrais programmes C** du projet (UDP, mono, multiclient, multiservice).

```sh
cd Interface
npm install
npm run dev      # puis ouvrir l'adresse affichée par Vite
```

`npm run dev` démarre aussi un pont (`bridge/`) qui :

- compile les serveurs avec le `Makefile` du projet (`make udp | mono | multiclient | multiservice`) et les lance depuis la racine du dépôt (ou réutilise ceux déjà lancés, sur le même port) ;
- crée un **processus client** par cadre « Client » (`bridge/client.js`) qui parle le protocole binaire des structures C ;
- relève les PID réels des serveurs et des fils (`fork`) dans `/proc` (Linux / WSL).

Compte de test des serveurs : `admin` / `1234`. Les serveurs lancés par l'interface s'arrêtent avec elle.
