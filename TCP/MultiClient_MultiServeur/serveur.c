/*
 * serveur_multiserveur.c -- Multiclient / Multiserveur (multiservice)
 *
 * Le programme lance 5 serveurs independants (5 processus), chacun sur son
 * propre port et chacun parallele (un fils par connexion) :
 *
 *      port       : serveur d'authentification
 *      port + 1   : service date et heure
 *      port + 2   : service liste des fichiers
 *      port + 3   : service contenu d'un fichier
 *      port + 4   : service duree de connexion
 *
 * Le serveur d'authentification renvoie un jeton de session et l'heure de
 * debut de session ; les serveurs de service refusent toute requete qui ne
 * porte pas ce jeton.
 *
 * Usage : ./serveur_multiserveur port
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <errno.h>
#include <signal.h>
#include <stdint.h>
#include <endian.h>
#include <time.h>
#include <dirent.h>
#include <sys/types.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <sys/socket.h>
#include <netinet/in.h>
#include <arpa/inet.h>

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
#define TP   104           /* taille du parametre d'une requete */

/* ---- Messages echanges (tailles fixes, identiques cote client et serveur) ---- */
typedef struct {
    char login[TL];
    char password[TL];
} t_auth;

typedef struct {            /* reponse du serveur d'authentification */
    int32_t ok;             /* 1 = accepte, 0 = refuse (ordre reseau) */
    int32_t token;          /* jeton de session (ordre reseau)        */
    int64_t debut;          /* debut de session, time_t (big endian)  */
} t_rep_auth;

typedef struct {
    int32_t choix;          /* service demande (ordre reseau)         */
    int32_t token;          /* jeton de session (ordre reseau)        */
    int64_t debut;          /* debut de session (big endian)          */
    char    param[TP];      /* repertoire ou nom de fichier           */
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

/* ---- Services du serveur ----
 * param doit etre termine par '\0'. reponse : tampon de NMAX octets.
 * Retourne 1 si le client demande la fin, 0 sinon. */

/* Refuse les chemins absolus et les ".." : le client ne peut lire que
 * sous le repertoire de lancement du serveur. */
static int chemin_autorise(const char *p)
{
    if (p[0] == '/') return 0;
    if (strstr(p, "..") != NULL) return 0;
    return 1;
}

static int traiter_service(int choix, const char *param, time_t debut, char *reponse)
{
    time_t maintenant = time(NULL);
    memset(reponse, 0, NMAX);

    switch (choix) {

    case SRV_DATE: {
        struct tm tm;
        char buf[64];
        localtime_r(&maintenant, &tm);
        strftime(buf, sizeof(buf), "%d/%m/%Y %H:%M:%S", &tm);
        snprintf(reponse, NMAX, "Date et heure : %s", buf);
        break;
    }

    case SRV_LISTE: {
        const char *rep = param[0] ? param : ".";
        if (!chemin_autorise(rep)) {
            strcpy(reponse, "Acces refuse a ce repertoire.");
            break;
        }
        DIR *d = opendir(rep);
        if (d == NULL) {
            strcpy(reponse, "Erreur ouverture repertoire.");
            break;
        }
        size_t pos = (size_t)snprintf(reponse, NMAX, "Liste des fichiers de %s :\n", rep);
        struct dirent *e;
        while ((e = readdir(d)) != NULL) {
            size_t l = strlen(e->d_name);
            if (pos + l + 2 >= NMAX - 16) {
                strcpy(reponse + pos, "...\n");
                break;
            }
            memcpy(reponse + pos, e->d_name, l);
            pos += l;
            reponse[pos++] = '\n';
        }
        closedir(d);
        break;
    }

    case SRV_FICHIER: {
        struct stat st;
        if (param[0] == '\0') {
            strcpy(reponse, "Nom de fichier manquant.");
        } else if (!chemin_autorise(param)) {
            strcpy(reponse, "Acces refuse a ce fichier.");
        } else if (stat(param, &st) != 0 || !S_ISREG(st.st_mode)) {
            strcpy(reponse, "Impossible d'ouvrir le fichier.");
        } else {
            FILE *fp = fopen(param, "r");
            if (fp == NULL) {
                strcpy(reponse, "Impossible d'ouvrir le fichier.");
            } else {
                size_t n = fread(reponse, 1, NMAX - 32, fp);
                reponse[n] = '\0';
                if (fgetc(fp) != EOF)
                    strcat(reponse, "\n[... contenu tronque ...]");
                fclose(fp);
            }
        }
        break;
    }

    case SRV_DUREE:
        snprintf(reponse, NMAX, "Duree de connexion : %.0f secondes",
                 difftime(maintenant, debut));
        break;

    case SRV_FIN:
        strcpy(reponse, "Fin de connexion.");
        return 1;

    default:
        strcpy(reponse, "Choix invalide.");
    }
    return 0;
}

/* ---- Processus fils termines : on les recupere (pas de zombies) ---- */
static void gestionnaire_sigchld(int sig)
{
    int sauve = errno;
    (void)sig;
    while (waitpid(-1, NULL, WNOHANG) > 0)
        ;
    errno = sauve;
}

static void installer_signaux(void)
{
    struct sigaction sa;
    memset(&sa, 0, sizeof(sa));
    sa.sa_handler = gestionnaire_sigchld;
    sigemptyset(&sa.sa_mask);
    sa.sa_flags = SA_RESTART;
    sigaction(SIGCHLD, &sa, NULL);
    signal(SIGPIPE, SIG_IGN);   /* ecrire vers un client parti ne tue pas le serveur */
}

/* ---- Socket d'ecoute : socket + bind + listen. Retourne -1 si erreur ---- */
static int creer_socket_ecoute(int port)
{
    struct sockaddr_in adr;
    int opt = 1;
    int s = socket(AF_INET, SOCK_STREAM, 0);
    if (s == -1) { perror("Erreur socket"); return -1; }

    setsockopt(s, SOL_SOCKET, SO_REUSEADDR, &opt, sizeof(opt));

    memset(&adr, 0, sizeof(adr));
    adr.sin_family = AF_INET;
    adr.sin_addr.s_addr = INADDR_ANY;
    adr.sin_port = htons(port);

    if (bind(s, (struct sockaddr *)&adr, sizeof(adr)) == -1) {
        perror("Erreur bind");
        close(s);
        return -1;
    }
    if (listen(s, 10) == -1) {
        perror("Erreur listen");
        close(s);
        return -1;
    }
    return s;
}

#define NB_ROLES 5      /* 0 = authentification, 1..4 = services */

static const char *NOMS[NB_ROLES] = {
    "authentification", "date/heure", "liste des fichiers",
    "contenu d'un fichier", "duree de connexion"
};

/* Serveur d'authentification : une connexion = une demande. */
static void traiter_auth(int c, int32_t token)
{
    t_auth a;
    t_rep_auth r;

    if (lire_tout(c, &a, sizeof(a)) < 0)
        return;
    a.login[TL - 1] = '\0';
    a.password[TL - 1] = '\0';

    memset(&r, 0, sizeof(r));
    if (strcmp(a.login, LOGIN_ATTENDU) == 0 &&
        strcmp(a.password, MDP_ATTENDU) == 0) {
        r.ok = htonl(1);
        r.token = htonl(token);
        r.debut = (int64_t)htobe64((uint64_t)time(NULL));
        printf("[auth %d] Authentification reussie (%s).\n", getpid(), a.login);
    } else {
        printf("[auth %d] Authentification refusee (%s).\n", getpid(), a.login);
    }
    ecrire_tout(c, &r, sizeof(r));
}

/* Serveur d'un service : une connexion = une requete. */
static void traiter_requete(int c, int role, int32_t token)
{
    t_requete rq;
    char reponse[NMAX];

    if (lire_tout(c, &rq, sizeof(rq)) < 0)
        return;
    rq.param[TP - 1] = '\0';

    if ((int32_t)ntohl(rq.token) != token) {
        memset(reponse, 0, NMAX);
        strcpy(reponse, "Acces refuse : session invalide.");
        printf("[%s %d] Requete refusee (jeton invalide).\n", NOMS[role], getpid());
    } else {
        time_t debut = (time_t)be64toh((uint64_t)rq.debut);
        traiter_service(role, rq.param, debut, reponse);
        printf("[%s %d] Requete traitee.\n", NOMS[role], getpid());
    }
    ecrire_tout(c, reponse, NMAX);
}

/* Boucle d'un serveur : accept() puis fork() par connexion. */
static void boucle_serveur(int ecoute, int role, int32_t token)
{
    installer_signaux();

    while (1) {
        struct sockaddr_in adr;
        socklen_t lg = sizeof(adr);
        int c = accept(ecoute, (struct sockaddr *)&adr, &lg);

        if (c == -1) {
            if (errno != EINTR)
                perror("Erreur accept");
            continue;
        }

        pid_t pid = fork();
        if (pid == -1) {
            perror("Erreur fork");
            close(c);
            continue;
        }
        if (pid == 0) {
            close(ecoute);
            if (role == 0)
                traiter_auth(c, token);
            else
                traiter_requete(c, role, token);
            close(c);
            _exit(0);
        }
        close(c);
    }
}

int main(int argc, char *argv[])
{
    int ecoute[NB_ROLES];
    int port, r, j;

    if (argc != 2) {
        printf("Usage : %s port\n", argv[0]);
        exit(1);
    }
    port = atoi(argv[1]);

    setvbuf(stdout, NULL, _IOLBF, 0);
    signal(SIGPIPE, SIG_IGN);

    /* Jeton de session partage par les 5 serveurs (herite par fork). */
    srand((unsigned)time(NULL) ^ (unsigned)getpid());
    int32_t token = (int32_t)(((uint32_t)rand() << 8) ^ (uint32_t)rand());
    if (token == 0) token = 1;

    /* On cree toutes les sockets avant de forker : une erreur de port
     * est detectee tout de suite. */
    for (r = 0; r < NB_ROLES; r++) {
        ecoute[r] = creer_socket_ecoute(port + r);
        if (ecoute[r] == -1) {
            fprintf(stderr, "Impossible d'ouvrir le port %d\n", port + r);
            exit(1);
        }
    }

    printf("Serveur multiservice (pid %d) :\n", getpid());
    for (r = 0; r < NB_ROLES; r++)
        printf("  port %d -> %s\n", port + r, NOMS[r]);

    for (r = 0; r < NB_ROLES; r++) {
        pid_t pid = fork();
        if (pid == -1) {
            perror("Erreur fork");
            exit(1);
        }
        if (pid == 0) {
            for (j = 0; j < NB_ROLES; j++)
                if (j != r) close(ecoute[j]);
            boucle_serveur(ecoute[r], r, token);
            _exit(0);
        }
    }

    for (r = 0; r < NB_ROLES; r++)
        close(ecoute[r]);

    /* Le pere attend ses 5 serveurs (Ctrl-C les arrete tous). */
    while (wait(NULL) > 0 || errno == EINTR)
        ;
    return 0;
}