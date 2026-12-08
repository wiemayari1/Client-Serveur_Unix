
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <time.h>
#include <dirent.h>
#include <sys/types.h>
#include <sys/socket.h>
#include <netinet/in.h>

#define NMAX 4096

int main(int argc, char *argv[])
{
    int s, client;
    int choix, auth;
    struct sockaddr_in adrServeur, adrClient;
    socklen_t lgAdr = sizeof(adrClient);

    char login[50], password[50];
    char fichier[100], reponse[NMAX];
    char ligne[256];

    time_t debut, maintenant;
    FILE *fp;
    DIR *d;
    struct dirent *entree;

    if (argc != 2) {
        printf("Usage : %s port\n", argv[0]);
        exit(1);
    }

    /* Création de la socket TCP */
    s = socket(AF_INET, SOCK_STREAM, 0);

    if (s == -1) {
        perror("Erreur socket");
        exit(1);
    }

    /* Préparation de l'adresse du serveur */
    adrServeur.sin_family = AF_INET;
    adrServeur.sin_addr.s_addr = INADDR_ANY;
    adrServeur.sin_port = htons(atoi(argv[1]));

    /* Association de la socket au port */
    if (bind(s, (struct sockaddr *)&adrServeur,
             sizeof(adrServeur)) == -1) {
        perror("Erreur bind");
        close(s);
        exit(1);
    }

    /* Mise en attente des connexions */
    if (listen(s, 5) == -1) {
        perror("Erreur listen");
        close(s);
        exit(1);
    }

    printf("Serveur TCP en attente...\n");

    while (1) {

        /* Acceptation d'un client */
        client = accept(s, (struct sockaddr *)&adrClient, &lgAdr);

        if (client == -1) {
            perror("Erreur accept");
            continue;
        }

        printf("Client connecté.\n");

        debut = time(NULL);

        /* Réception des identifiants */
        if (read(client, login, sizeof(login)) <= 0 ||
            read(client, password, sizeof(password)) <= 0) {
            close(client);
            continue;
        }

        /* Vérification des identifiants */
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

        /* Traitement des demandes du client */
        while (1) {

            if (read(client, &choix, sizeof(choix)) <= 0)
                break;

            memset(reponse, 0, sizeof(reponse));

            switch (choix) {

                case 1:
                    maintenant = time(NULL);
                    snprintf(reponse, sizeof(reponse),
                             "Date et heure : %s", ctime(&maintenant));
                    break;

                case 2:
                    d = opendir(".");

                    if (d == NULL) {
                        strcpy(reponse, "Erreur ouverture repertoire.");
                    } else {
                        strcpy(reponse, "Liste des fichiers :\n");

                        while ((entree = readdir(d)) != NULL) {
                            if (strlen(reponse) +
                                strlen(entree->d_name) + 2 < sizeof(reponse)) {
                                strcat(reponse, entree->d_name);
                                strcat(reponse, "\n");
                            }
                        }

                        closedir(d);
                    }
                    break;

                case 3:
                    if (read(client, fichier, sizeof(fichier)) <= 0)
                        goto fin_client;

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

                case 4:
                    maintenant = time(NULL);
                    snprintf(reponse, sizeof(reponse),
                             "Duree de connexion : %.0f secondes",
                             difftime(maintenant, debut));
                    break;

                case 5:
                    strcpy(reponse, "Fin de connexion.");
                    write(client, reponse, sizeof(reponse));
                    goto fin_client;

                default:
                    strcpy(reponse, "Choix invalide.");
            }

            if (write(client, reponse, sizeof(reponse)) <= 0)
                break;
        }

        fin_client:
        printf("Client déconnecté.\n");
        close(client);
    }

    close(s);
    return 0;
}
