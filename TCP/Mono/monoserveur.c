#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <time.h>
#include <dirent.h>
#include <sys/types.h>
#include <sys/socket.h>
#include <netinet/in.h>

/* Constantes */
#define NMAX 4096

/* Contrôle du chemin */
int chemin_autorise(const char *p)
{
    if (p[0] == '/') return 0;
    if (strstr(p, "..") != NULL) return 0;
    return 1;
}

int main(int argc, char *argv[])
{
    /* Déclarations */
    int s, client;
    int choix, auth;
    int opt = 1;
    struct sockaddr_in adrServeur, adrClient;
    socklen_t lgAdr = sizeof(adrClient);

    char login[50], password[50];
    char fichier[100], rep[100], reponse[NMAX];
    char ligne[256];
    const char *dossier;
    size_t pos, l;

    time_t debut, maintenant;
    FILE *fp;
    DIR *d;
    struct dirent *entree;

    /* Vérification des arguments */
    if (argc != 2) {
        printf("Usage : %s port\n", argv[0]);
        exit(1);
    }

    /* Création de la socket */
    s = socket(AF_INET, SOCK_STREAM, 0);

    if (s == -1) {
        perror("Erreur socket");
        exit(1);
    }

    setsockopt(s, SOL_SOCKET, SO_REUSEADDR, &opt, sizeof(opt));

    /* Remplissage de l'adresse */
    adrServeur.sin_family = AF_INET;
    adrServeur.sin_addr.s_addr = INADDR_ANY;
    adrServeur.sin_port = htons(atoi(argv[1]));

    /* Attachement */
    if (bind(s, (struct sockaddr *)&adrServeur,
             sizeof(adrServeur)) == -1) {
        perror("Erreur bind");
        close(s);
        exit(1);
    }

    /* Écoute */
    if (listen(s, 5) == -1) {
        perror("Erreur listen");
        close(s);
        exit(1);
    }

    printf("Serveur TCP en attente...\n");

    /* Boucle principale */
    while (1) {

        /* Attente d'un client */
        client = accept(s, (struct sockaddr *)&adrClient, &lgAdr);

        if (client == -1) {
            perror("Erreur accept");
            continue;
        }

        printf("Client connecté.\n");

        debut = time(NULL);

        /* Authentification */
        if (read(client, login, sizeof(login)) <= 0 ||
            read(client, password, sizeof(password)) <= 0) {
            close(client);
            continue;
        }

        if (strcmp(login, "admin") == 0 &&
            strcmp(password, "1234") == 0)
            auth = 1;
        else
            auth = 0;

        write(client, &auth, sizeof(auth));

        if (auth == 0) {
            printf("Authentification refusée.\n");
            close(client);
            continue;
        }

        printf("Authentification réussie.\n");

        /* Services */
        while (1) {

            if (read(client, &choix, sizeof(choix)) <= 0)
                break;

            memset(reponse, 0, sizeof(reponse));

            switch (choix) {

                /* Date et heure */
                case 1:
                    maintenant = time(NULL);
                    snprintf(reponse, sizeof(reponse),
                             "Date et heure : %s", ctime(&maintenant));
                    break;

                /* Liste des fichiers */
                case 2:
                    if (read(client, rep, sizeof(rep)) <= 0)
                        goto fin_client;
                    rep[sizeof(rep) - 1] = '\0';

                    dossier = rep[0] ? rep : ".";

                    if (!chemin_autorise(dossier)) {
                        strcpy(reponse, "Acces refuse a ce repertoire.");
                        break;
                    }

                    d = opendir(dossier);

                    if (d == NULL) {
                        strcpy(reponse, "Erreur ouverture repertoire.");
                        break;
                    }

                    pos = (size_t)snprintf(reponse, sizeof(reponse),
                                           "Liste des fichiers de %s :\n", dossier);

                    while ((entree = readdir(d)) != NULL) {
                        if (strcmp(entree->d_name, ".") == 0 || strcmp(entree->d_name, "..") == 0) {
                            continue;
                        }
                        l = strlen(entree->d_name);
                        if (pos + l + 2 >= sizeof(reponse) - 16) {
                            strcpy(reponse + pos, "...\n");
                            break;
                        }
                        memcpy(reponse + pos, entree->d_name, l);
                        pos += l;
                        reponse[pos++] = '\n';
                    }

                    closedir(d);
                    break;

                /* Contenu d'un fichier */
                case 3:
                    if (read(client, fichier, sizeof(fichier)) <= 0)
                        goto fin_client;

                    fichier[sizeof(fichier) - 1] = '\0';

                    if (!chemin_autorise(fichier)) {
                        strcpy(reponse, "Acces refuse a ce fichier.");
                        break;
                    }

                    fp = fopen(fichier, "r");

                    if (fp == NULL) {
                        strcpy(reponse, "Impossible d'ouvrir le fichier.");
                    } else {
                        while (fgets(ligne, sizeof(ligne), fp) != NULL) {
                            if (strlen(reponse) +
                                strlen(ligne) < sizeof(reponse))
                                strcat(reponse, ligne);
                            else
                                break;
                        }
                        fclose(fp);
                    }
                    break;

                /* Durée de connexion */
                case 4:
                    maintenant = time(NULL);
                    snprintf(reponse, sizeof(reponse),
                             "Duree de connexion : %.0f secondes",
                             difftime(maintenant, debut));
                    break;

                /* Fin */
                case 5:
                    strcpy(reponse, "Fin de connexion.");
                    write(client, reponse, sizeof(reponse));
                    goto fin_client;

                /* Choix invalide */
                default:
                    strcpy(reponse, "Choix invalide.");
            }

            if (write(client, reponse, sizeof(reponse)) <= 0)
                break;
        }

        /* Fin de connexion */
        fin_client:
        printf("Client déconnecté.\n");
        close(client);
    }

    /* Fermeture de la socket */
    close(s);
    return 0;
}
