/*
 * client_multiclient.c -- client du serveur parallele (Multiclient / Monoserveur)
 *
 * Usage : ./client_multiclient nom_serveur port
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <errno.h>
#include <signal.h>
#include <stdint.h>
#include <sys/types.h>
#include <sys/socket.h>
#include <netinet/in.h>
#include <arpa/inet.h>
#include <netdb.h>

#define NMAX 4096          /* taille d'une reponse du serveur */
#define TL   50            /* taille login / mot de passe     */
#define LOGIN_ATTENDU "admin"
#define MDP_ATTENDU   "1234"

/* Numeros des services (= choix du menu) */
#define SRV_DATE    1
#define SRV_LISTE   2
#define SRV_FICHIER 3
#define SRV_DUREE   4
#define SRV_FIN     5
#define TP   100           /* taille du parametre d'une requete */

/* ---- Messages echanges (tailles fixes, identiques cote client et serveur) ---- */
typedef struct {
    char login[TL];
    char password[TL];
} t_auth;

typedef struct {
    int32_t choix;          /* service demande (ordre reseau) */
    char    param[TP];      /* repertoire ou nom de fichier   */
} t_requete;

/* ---- Lecture / ecriture completes sur un flux TCP ----
 * read() peut rendre moins d'octets que demande : on boucle.
 * Retournent 0 si tout est transfere, -1 sinon (erreur ou fin de flux). */
static int lire_tout(int fd, void *buf, size_t n)
{
    size_t lu = 0;
    while (lu < n) {
        ssize_t r = read(fd, (char *)buf + lu, n - lu);
        if (r == 0) return -1;
        if (r < 0) {
            if (errno == EINTR) continue;
            return -1;
        }
        lu += (size_t)r;
    }
    return 0;
}

static int ecrire_tout(int fd, const void *buf, size_t n)
{
    size_t ecrit = 0;
    while (ecrit < n) {
        ssize_t r = write(fd, (const char *)buf + ecrit, n - ecrit);
        if (r < 0) {
            if (errno == EINTR) continue;
            return -1;
        }
        ecrit += (size_t)r;
    }
    return 0;
}

/* ---- Connexion a un serveur : socket + connect. Retourne -1 si erreur ---- */
static int connecter_serveur(const char *hote, int port)
{
    struct sockaddr_in adr;
    struct hostent *hp = gethostbyname(hote);
    if (hp == NULL) {
        fprintf(stderr, "Serveur introuvable.\n");
        return -1;
    }
    int s = socket(AF_INET, SOCK_STREAM, 0);
    if (s == -1) { perror("Erreur socket"); return -1; }

    memset(&adr, 0, sizeof(adr));
    adr.sin_family = AF_INET;
    adr.sin_port = htons(port);
    memcpy(&adr.sin_addr, hp->h_addr_list[0], hp->h_length);

    if (connect(s, (struct sockaddr *)&adr, sizeof(adr)) == -1) {
        perror("Erreur connect");
        close(s);
        return -1;
    }
    return s;
}

/* ---- Saisie clavier ---- */
static void lire_ligne(const char *invite, char *dst, size_t n)
{
    printf("%s", invite);
    fflush(stdout);
    if (fgets(dst, (int)n, stdin) == NULL) {
        dst[0] = '\0';
        return;
    }
    dst[strcspn(dst, "\n")] = '\0';
}

static int lire_entier(const char *invite)      /* -1 si saisie invalide */
{
    char buf[32], *fin;
    lire_ligne(invite, buf, sizeof(buf));
    long v = strtol(buf, &fin, 10);
    if (fin == buf || *fin != '\0') return -1;
    return (int)v;
}

int main(int argc, char *argv[])
{
    int s, choix;
    int32_t auth;
    t_auth a;
    t_requete rq;
    char reponse[NMAX];

    if (argc != 3) {
        printf("Usage : %s nom_serveur port\n", argv[0]);
        exit(1);
    }

    signal(SIGPIPE, SIG_IGN);

    s = connecter_serveur(argv[1], atoi(argv[2]));
    if (s == -1)
        exit(1);
    printf("Connexion reussie.\n");

    /* Authentification */
    memset(&a, 0, sizeof(a));
    lire_ligne("Login : ", a.login, TL);
    lire_ligne("Mot de passe : ", a.password, TL);

    if (ecrire_tout(s, &a, sizeof(a)) < 0 ||
        lire_tout(s, &auth, sizeof(auth)) < 0) {
        printf("Erreur de communication.\n");
        close(s);
        return 1;
    }
    if (ntohl(auth) == 0) {
        printf("Authentification refusee.\n");
        close(s);
        return 0;
    }
    printf("Authentification reussie !\n");

    /* Menu des services */
    do {
        printf("\n===== MENU DES SERVICES =====\n");
        printf("1. Date et heure\n");
        printf("2. Liste des fichiers\n");
        printf("3. Contenu d'un fichier\n");
        printf("4. Duree de connexion\n");
        printf("5. Fin\n");

        choix = lire_entier("Votre choix : ");
        if (choix == -1 && feof(stdin))
            choix = SRV_FIN;                    /* entree fermee : on quitte proprement */

        memset(&rq, 0, sizeof(rq));
        rq.choix = htonl(choix);

        if (choix == SRV_LISTE)
            lire_ligne("Repertoire (vide = courant) : ", rq.param, TP);
        else if (choix == SRV_FICHIER)
            lire_ligne("Nom du fichier : ", rq.param, TP);

        if (ecrire_tout(s, &rq, sizeof(rq)) < 0 ||
            lire_tout(s, reponse, NMAX) < 0) {
            printf("Serveur deconnecte.\n");
            break;
        }
        reponse[NMAX - 1] = '\0';
        printf("\nResultat :\n%s\n", reponse);

    } while (choix != SRV_FIN);

    close(s);
    return 0;
}