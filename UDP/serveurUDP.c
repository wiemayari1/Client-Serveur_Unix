#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
#include <time.h>
#include <sys/types.h>
#include <sys/socket.h>
#include <netinet/in.h>

/* Constantes */
#define NMAX 100

int main(int argc, char *argv[])
{
    /* Déclarations */
    int s;
    int n, nombres[NMAX];
    int i;

    struct sockaddr_in adrServeur, adrClient;
    socklen_t lgAdr = sizeof(adrClient);

    /* Vérification des arguments */
    if (argc != 2) {
        printf("Usage : %s port\n", argv[0]);
        exit(1);
    }

    /* Création de la socket */
    s = socket(AF_INET, SOCK_DGRAM, 0);

    if (s == -1) {
        perror("Erreur socket");
        exit(1);
    }

    /* Remplissage de l'adresse */
    adrServeur.sin_family = AF_INET;
    adrServeur.sin_addr.s_addr = INADDR_ANY;
    adrServeur.sin_port = htons(atoi(argv[1]));

    /* Attachement */
    if (bind(s, (struct sockaddr *)&adrServeur, sizeof(adrServeur)) == -1) {
        perror("Erreur bind");
        close(s);
        exit(1);
    }

    /* Initialisation du générateur de nombres aléatoires */
    srand(time(NULL));

    printf("Serveur UDP en attente...\n");

    /* Boucle principale */
    while (1) {

        /* Réception de n */
        if (recvfrom(s, &n, sizeof(n), 0, (struct sockaddr *)&adrClient, &lgAdr) == -1) {
            perror("Erreur recvfrom");
            continue;
        }

        printf("Nombre reçu : %d\n", n);

        if (n < 1 || n > NMAX) {
            printf("Nombre invalide !\n");
            continue;
        }

        /* Tirage des nombres */
        for (i = 0; i < n; i++) {
            nombres[i] = rand() % 100 + 1;
        }

        /* Envoi des nombres */
        if (sendto(s, nombres, n * sizeof(int), 0, (struct sockaddr *)&adrClient, lgAdr) == -1) {
            perror("Erreur sendto");
        }
        else {
            printf("%d nombres envoyés au client.\n", n);
        }
    }

    /* Fermeture de la socket */
    close(s);
    return 0;
}
