#!/bin/sh
# usage : ./test.sh [udp|mono|multiclient|multiservice|auth]   (sans argument : tout)

BIN=bin
OBJ=obj
BASE=${TPORT:-7000}
mkdir -p "$OBJ"
ECHECS=0

ok()  { echo "   OK      $1"; }
ko()  { echo "   ECHEC   $1"; ECHECS=$((ECHECS + 1)); }

# verifie qu'un fichier contient un motif
contient() {
    if grep -q -- "$2" "$1"; then ok "$3"; else ko "$3"; fi
}

# verifie qu'un fichier ne contient pas un motif
absent() {
    if grep -q -- "$2" "$1"; then ko "$3"; else ok "$3"; fi
}

# saisies communes aux trois versions TCP (login, puis services 1 a 5)
saisies() {
    printf 'admin\n1234\n'
    printf '1\n'
    printf '2\n.\n'
    printf '2\nUDP\n'
    printf '2\nnexistepas\n'
    printf '2\n..\n'
    printf '2\n/etc\n'
    printf '3\nMakefile\n'
    printf '3\nnexistepas\n'
    printf '3\n../Makefile\n'
    printf '4\n'
    printf '9\n'
    printf '5\n'
}

verifier_tcp() {
    f=$1
    contient "$f" "Authentification r.\{1,2\}ussie"                "authentification admin/1234"
    contient "$f" "Date et heure : "                            "service 1 : date et heure"
    contient "$f" "Liste des fichiers de \\."                   "service 2 : repertoire ."
    contient "$f" "Makefile"                                    "service 2 : . contient Makefile"
    contient "$f" "Liste des fichiers de UDP"                   "service 2 : repertoire UDP"
    contient "$f" "serveurUDP.c"                                "service 2 : UDP contient serveurUDP.c"
    contient "$f" "Erreur ouverture repertoire"                 "service 2 : repertoire inexistant"
    contient "$f" "Acces refuse a ce repertoire"                "service 2 : .. et /etc refuses"
    contient "$f" "gcc -Wall\\|CC *= gcc"                       "service 3 : contenu de Makefile"
    contient "$f" "Impossible d'ouvrir le fichier"              "service 3 : fichier inexistant"
    contient "$f" "Acces refuse a ce fichier"                   "service 3 : ../Makefile refuse"
    contient "$f" "Duree de connexion : [0-9]* secondes"        "service 4 : duree de connexion"
    contient "$f" "Choix invalide"                              "choix hors menu"
    contient "$f" "Fin de connexion"                            "service 5 : fin"
}

mauvais_mdp() {
    prog=$1; port=$2
    printf 'admin\nmauvais\n' | ./$BIN/$prog localhost "$port" > $OBJ/t_mdp.out 2>&1
    contient $OBJ/t_mdp.out "Authentification refus" "mauvais mot de passe refuse"
}

test_udp() {
    echo "== UDP (port $BASE) =="
    stdbuf -oL ./$BIN/serveurUDP $BASE > $OBJ/t_udp.srv 2>&1 & pid=$!
    sleep 0.5
    for i in 1 2 3; do
        ./$BIN/clientUDP localhost $BASE > $OBJ/t_udp.out
        n=$(sed -n 's/^Nombre g[^:]*: //p' $OBJ/t_udp.out)
        nb=$(tail -n 1 $OBJ/t_udp.out | wc -w)
        if [ "$n" = "$nb" ] && [ -n "$n" ]; then ok "essai $i : $n nombres demandes, $n recus"; else ko "essai $i : n=$n recus=$nb"; fi
        sleep 1
    done
    hors=$(tail -n 1 $OBJ/t_udp.out | tr ' ' '\n' | awk 'NF && ($1<1 || $1>100)' | wc -l)
    [ "$hors" = 0 ] && ok "valeurs entre 1 et 100" || ko "valeurs hors 1..100"
    kill $pid 2>/dev/null; wait $pid 2>/dev/null
    contient $OBJ/t_udp.srv "nombres envoy" "journal serveur"
    ./$BIN/clientUDP > $OBJ/t_udp.out 2>&1;           contient $OBJ/t_udp.out "Usage" "client sans argument"
    ./$BIN/serveurUDP > $OBJ/t_udp.out 2>&1;          contient $OBJ/t_udp.out "Usage" "serveur sans port"
    ./$BIN/clientUDP hote.inexistant.invalid 1 > $OBJ/t_udp.out 2>&1
    contient $OBJ/t_udp.out "introuvable" "nom de serveur inexistant"
}

test_mono() {
    p=$((BASE + 10))
    echo "== TCP mono (port $p) =="
    stdbuf -oL ./$BIN/serveur_mono $p > $OBJ/t_mono.srv 2>&1 & pid=$!
    sleep 0.5
    mauvais_mdp client_mono $p
    saisies | ./$BIN/client_mono localhost $p > $OBJ/t_mono.out 2>&1
    verifier_tcp $OBJ/t_mono.out
    saisies | ./$BIN/client_mono localhost $p > $OBJ/t_mono2.out 2>&1
    contient $OBJ/t_mono2.out "Fin de connexion" "serveur disponible pour un 2e client"
    kill $pid 2>/dev/null; wait $pid 2>/dev/null
    contient $OBJ/t_mono.srv "Client connect" "journal serveur"
}

test_multiclient() {
    p=$((BASE + 20))
    echo "== TCP multiclient / monoserveur (port $p) =="
    ./$BIN/serveur_multiclient $p > $OBJ/t_mc.srv 2>&1 & pid=$!
    sleep 0.5
    mauvais_mdp client_multiclient $p
    # trois clients en meme temps
    saisies | ./$BIN/client_multiclient localhost $p > $OBJ/t_mc1.out 2>&1 &
    saisies | ./$BIN/client_multiclient localhost $p > $OBJ/t_mc2.out 2>&1 &
    saisies | ./$BIN/client_multiclient localhost $p > $OBJ/t_mc3.out 2>&1
    sleep 1
    verifier_tcp $OBJ/t_mc1.out
    contient $OBJ/t_mc2.out "Fin de connexion" "client 2 servi"
    contient $OBJ/t_mc3.out "Fin de connexion" "client 3 servi"
    # liste vide = repertoire courant
    printf 'admin\n1234\n2\n\n5\n' | ./$BIN/client_multiclient localhost $p > $OBJ/t_mc4.out 2>&1
    contient $OBJ/t_mc4.out "Liste des fichiers de \\." "service 2 : saisie vide = repertoire courant"
    sleep 0.5
    n=$(grep -c "Client connecte" $OBJ/t_mc.srv)
    [ "$n" -ge 4 ] && ok "journal serveur : $n fils" || ko "journal serveur : $n fils"
    z=$(ps -o stat= --ppid $pid 2>/dev/null | grep -c Z)
    [ "$z" = 0 ] && ok "aucun zombie" || ko "$z zombie(s)"
    kill $pid 2>/dev/null; wait $pid 2>/dev/null
}

test_multiservice() {
    p=$((BASE + 30))
    echo "== TCP multiservice (ports $p a $((p + 4))) =="
    ./$BIN/serveur_multiservice $p > $OBJ/t_ms.srv 2>&1 & pid=$!
    sleep 0.8
    mauvais_mdp client_multiservice $p
    saisies | ./$BIN/client_multiservice localhost $p > $OBJ/t_ms1.out 2>&1 &
    saisies | ./$BIN/client_multiservice localhost $p > $OBJ/t_ms2.out 2>&1
    sleep 1
    verifier_tcp $OBJ/t_ms1.out
    contient $OBJ/t_ms2.out "Fin de connexion" "client 2 servi en parallele"
    printf 'admin\n1234\n2\n\n5\n' | ./$BIN/client_multiservice localhost $p > $OBJ/t_ms3.out 2>&1
    contient $OBJ/t_ms3.out "Liste des fichiers de \\." "service 2 : saisie vide = repertoire courant"
    contient $OBJ/t_ms.srv "\\[auth"                 "journal : serveur d'authentification"
    contient $OBJ/t_ms.srv "\\[date/heure"           "journal : serveur date/heure"
    contient $OBJ/t_ms.srv "\\[liste des fichiers"   "journal : serveur liste"
    contient $OBJ/t_ms.srv "\\[contenu d'un fichier" "journal : serveur fichier"
    contient $OBJ/t_ms.srv "\\[duree de connexion"   "journal : serveur duree"
    absent   $OBJ/t_ms.srv "jeton invalide"          "aucune requete refusee"
    ./$BIN/serveur_multiservice $p > $OBJ/t_ms4.out 2>&1
    contient $OBJ/t_ms4.out "Impossible d'ouvrir le port" "2e serveur sur les memes ports refuse"
    pkill -P $pid 2>/dev/null; kill $pid 2>/dev/null; wait $pid 2>/dev/null
}

cible=${1:-tout}
case $cible in
    udp)          test_udp ;;
    mono)         test_mono ;;
    multiclient)  test_multiclient ;;
    multiservice) test_multiservice ;;
    tout)         test_udp; test_mono; test_multiclient; test_multiservice ;;
    *) echo "usage : $0 [udp|mono|multiclient|multiservice]"; exit 2 ;;
esac

echo
if [ "$ECHECS" = 0 ]; then echo "Tous les essais sont passes."; else echo "$ECHECS essai(s) en echec."; exit 1; fi
