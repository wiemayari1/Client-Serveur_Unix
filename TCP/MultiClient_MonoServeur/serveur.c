/*
 * serveur_multiclient.c -- Multiclient / Monoserveur
 * Un seul programme serveur, parallele : le pere n'accepte que les
 * connexions, chaque client est servi par un processus fils (fork).
 *
 * Usage : ./serveur_multiclient port
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <errno.h>
#include <signal.h>
#include <stdint.h>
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

/* Dialogue complet avec un client (execute dans le fils). */
static void traiter_client(int client)
{
    time_t debut = time(NULL);          /* debut de la connexion du client */
    t_auth a;
    t_requete rq;
    char reponse[NMAX];

    /* Authentification */
    if (lire_tout(client, &a, sizeof(a)) < 0)
        return;
    a.login[TL - 1] = '\0';
    a.password[TL - 1] = '\0';

    int32_t ok = (strcmp(a.login, LOGIN_ATTENDU) == 0 &&
                  strcmp(a.password, MDP_ATTENDU) == 0);
    int32_t ok_reseau = htonl(ok);
    if (ecrire_tout(client, &ok_reseau, sizeof(ok_reseau)) < 0)
        return;

    if (!ok) {
        printf("[fils %d] Authentification refusee.\n", getpid());
        return;
    }
    printf("[fils %d] Authentification reussie.\n", getpid());

    /* Boucle de service */
    while (lire_tout(client, &rq, sizeof(rq)) == 0) {
        rq.param[TP - 1] = '\0';
        int fin = traiter_service(ntohl(rq.choix), rq.param, debut, reponse);
        if (ecrire_tout(client, reponse, NMAX) < 0)
            break;
        if (fin)
            break;
    }
}

int main(int argc, char *argv[])
{
    if (argc != 2) {
        printf("Usage : %s port\n", argv[0]);
        exit(1);
    }

    setvbuf(stdout, NULL, _IOLBF, 0);   /* evite de dupliquer du texte bufferise dans les fils */
    installer_signaux();

    int s = creer_socket_ecoute(atoi(argv[1]));
    if (s == -1)
        exit(1);

    printf("Serveur TCP parallele en attente sur le port %s (pid %d)...\n", argv[1], getpid());

    while (1) {
        struct sockaddr_in adrClient;
        socklen_t lgAdr = sizeof(adrClient);
        int client = accept(s, (struct sockaddr *)&adrClient, &lgAdr);

        if (client == -1) {
            if (errno != EINTR)
                perror("Erreur accept");
            continue;
        }

        pid_t pid = fork();
        if (pid == -1) {
            perror("Erreur fork");
            close(client);
            continue;
        }

        if (pid == 0) {                 /* ----- FILS ----- */
            close(s);                   /* le fils n'ecoute pas */
            printf("[fils %d] Client connecte : %s:%d\n", getpid(), inet_ntoa(adrClient.sin_addr), ntohs(adrClient.sin_port));
            traiter_client(client);
            printf("[fils %d] Client deconnecte.\n", getpid());
            close(client);
            _exit(0);
        }

        close(client);                  /* ----- PERE : retourne a accept() ----- */
    }

    close(s);
    return 0;
}