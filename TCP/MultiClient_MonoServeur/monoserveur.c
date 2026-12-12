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

/* Constantes */
#define NMAX 4096
#define TL   50
#define LOGIN_ATTENDU "admin"
#define MDP_ATTENDU   "1234"

#define SRV_DATE    1
#define SRV_LISTE   2
#define SRV_FICHIER 3
#define SRV_DUREE   4
#define SRV_FIN     5
#define TP   100

/* Messages */
typedef struct {
    char login[TL];
    char password[TL];
} t_auth;

typedef struct {
    int32_t choix;
    char    param[TP];
} t_requete;

/* Lecture complète */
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

/* Écriture complète */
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

/* Contrôle du chemin */
static int chemin_autorise(const char *p)
{
    if (p[0] == '/') return 0;
    if (strstr(p, "..") != NULL) return 0;
    return 1;
}

/* Services */
static int traiter_service(int choix, const char *param, time_t debut, char *reponse)
{
    /* Déclarations */
    time_t maintenant = time(NULL);
    memset(reponse, 0, NMAX);

    switch (choix) {

    /* Date et heure */
    case SRV_DATE: {
        struct tm tm;
        char buf[64];
        localtime_r(&maintenant, &tm);
        strftime(buf, sizeof(buf), "%d/%m/%Y %H:%M:%S", &tm);
        snprintf(reponse, NMAX, "Date et heure : %s", buf);
        break;
    }

    /* Liste des fichiers */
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
            if (strcmp(e->d_name, ".") == 0 || strcmp(e->d_name, "..") == 0) {
                continue;
            }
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

    /* Contenu d'un fichier */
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

    /* Durée de connexion */
    case SRV_DUREE:
        snprintf(reponse, NMAX, "Duree de connexion : %.0f secondes",
                 difftime(maintenant, debut));
        break;

    /* Fin */
    case SRV_FIN:
        strcpy(reponse, "Fin de connexion.");
        return 1;

    /* Choix invalide */
    default:
        strcpy(reponse, "Choix invalide.");
    }
    return 0;
}

/* Handler SIGCHLD */
static void gestionnaire_sigchld(int sig)
{
    int sauve = errno;
    (void)sig;
    while (waitpid(-1, NULL, WNOHANG) > 0)
        ;
    errno = sauve;
}

/* Installation des handlers */
static void installer_signaux(void)
{
    struct sigaction sa;
    memset(&sa, 0, sizeof(sa));
    sa.sa_handler = gestionnaire_sigchld;
    sigemptyset(&sa.sa_mask);
    sa.sa_flags = SA_RESTART;
    sigaction(SIGCHLD, &sa, NULL);
    signal(SIGPIPE, SIG_IGN);
}

/* Création de la socket d'écoute */
static int creer_socket_ecoute(int port)
{
    /* Déclarations */
    struct sockaddr_in adr;
    int opt = 1;
    int s = socket(AF_INET, SOCK_STREAM, 0);
    if (s == -1) { perror("Erreur socket"); return -1; }

    setsockopt(s, SOL_SOCKET, SO_REUSEADDR, &opt, sizeof(opt));

    memset(&adr, 0, sizeof(adr));
    adr.sin_family = AF_INET;
    adr.sin_addr.s_addr = INADDR_ANY;
    adr.sin_port = htons(port);

    /* Attachement */
    if (bind(s, (struct sockaddr *)&adr, sizeof(adr)) == -1) {
        perror("Erreur bind");
        close(s);
        return -1;
    }
    /* Écoute */
    if (listen(s, 10) == -1) {
        perror("Erreur listen");
        close(s);
        return -1;
    }
    return s;
}

/* Dialogue avec un client */
static void traiter_client(int client)
{
    /* Déclarations */
    time_t debut = time(NULL);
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

    /* Services */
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
    /* Vérification des arguments */
    if (argc != 2) {
        printf("Usage : %s port\n", argv[0]);
        exit(1);
    }

    setvbuf(stdout, NULL, _IOLBF, 0);
    /* Installation des handlers */
    installer_signaux();

    /* Création de la socket d'écoute */
    int s = creer_socket_ecoute(atoi(argv[1]));
    if (s == -1)
        exit(1);

    printf("Serveur TCP parallele en attente sur le port %s (pid %d)...\n", argv[1], getpid());

    /* Boucle principale */
    while (1) {
        struct sockaddr_in adrClient;
        socklen_t lgAdr = sizeof(adrClient);
        /* Attente d'un client */
        int client = accept(s, (struct sockaddr *)&adrClient, &lgAdr);

        if (client == -1) {
            if (errno != EINTR)
                perror("Erreur accept");
            continue;
        }

        /* Création d'un fils */
        pid_t pid = fork();
        if (pid == -1) {
            perror("Erreur fork");
            close(client);
            continue;
        }

        /* Fils */
        if (pid == 0) {
            close(s);
            printf("[fils %d] Client connecte : %s:%d\n", getpid(), inet_ntoa(adrClient.sin_addr), ntohs(adrClient.sin_port));
            traiter_client(client);
            printf("[fils %d] Client deconnecte.\n", getpid());
            close(client);
            _exit(0);
        }

        /* Père */
        close(client);
    }

    close(s);
    return 0;
}
