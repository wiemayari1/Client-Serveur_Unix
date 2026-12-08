
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <sys/types.h>
#include <sys/socket.h>
#include <netinet/in.h>
#include <netdb.h>

#define NMAX 4096

int main(int argc, char *argv[])
{
    int s, auth, choix;
    struct sockaddr_in adrServeur;
    struct hostent *hp;

    char login[50] = {0};
    char password[50] = {0};
    char fichier[100] = {0};
    char reponse[NMAX];

    if (argc != 3) {
        printf("Usage : %s nom_serveur port\n", argv[0]);
        exit(1);
    }

    /* Création de la socket TCP */
    s = socket(AF_INET, SOCK_STREAM, 0);

    if (s == -1) {
        perror("Erreur socket");
        exit(1);
    }

    /* Récupération de l'adresse du serveur */
    hp = gethostbyname(argv[1]);

    if (hp == NULL) {
        printf("Serveur introuvable.\n");
        close(s);
        exit(1);
    }

    /* Préparation de l'adresse du serveur */
    adrServeur.sin_family = AF_INET;
    adrServeur.sin_port = htons(atoi(argv[2]));

    memcpy(&adrServeur.sin_addr, hp->h_addr, hp->h_length);

    /* Connexion au serveur */
    if (connect(s, (struct sockaddr *)&adrServeur,
                sizeof(adrServeur)) == -1) {
        perror("Erreur connect");
        close(s);
        exit(1);
    }

    printf("Connexion réussie.\n");

    /* Authentification */
    printf("Login : ");
    scanf("%49s", login);

    printf("Mot de passe : ");
    scanf("%49s", password);

    write(s, login, sizeof(login));
    write(s, password, sizeof(password));

    if (read(s, &auth, sizeof(auth)) <= 0) {
        printf("Erreur de communication.\n");
        close(s);
        return 1;
    }

    if (auth == 0) {
        printf("Authentification refusée.\n");
        close(s);
        return 0;
    }

    printf("Authentification réussie !\n");

    /* Menu des services */
    do {
        printf("\n===== MENU DES SERVICES =====\n");
        printf("1. Date et heure\n");
        printf("2. Liste des fichiers\n");
        printf("3. Contenu d'un fichier\n");
        printf("4. Duree de connexion\n");
        printf("5. Fin\n");
        printf("Votre choix : ");

        scanf("%d", &choix);

        write(s, &choix, sizeof(choix));

        if (choix == 3) {
            printf("Nom du fichier : ");
            scanf("%99s", fichier);
            write(s, fichier, sizeof(fichier));
        }

        if (read(s, reponse, sizeof(reponse)) <= 0) {
            printf("Serveur déconnecté.\n");
            break;
        }

        printf("\nRésultat :\n%s\n", reponse);

    } while (choix != 5);

    close(s);

    return 0;
}
