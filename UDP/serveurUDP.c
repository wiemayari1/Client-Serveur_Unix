
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
#include <time.h>
#include <sys/types.h>
#include <sys/socket.h>
#include <netinet/in.h>

#define NMAX 100

int main(int argc, char *argv[])
{
    int s;
    int n, nombres[NMAX];
    int i;

    struct sockaddr_in adrServeur, adrClient;
    socklen_t lgAdr = sizeof(adrClient);

    // Vérification des arguments
    if (argc != 2) {
        printf("Usage : %s port\n", argv[0]);
        exit(1);
    }

    // Création de la socket UDP
    s = socket(AF_INET, SOCK_DGRAM, 0);

    if (s == -1) {
        perror("Erreur socket");
        exit(1);
    }

    // Préparation de l'adresse du serveur
    adrServeur.sin_family = AF_INET;
    adrServeur.sin_addr.s_addr = INADDR_ANY;
    adrServeur.sin_port = htons(atoi(argv[1]));

    // Association de la socket au port
    if (bind(s, (struct sockaddr *)&adrServeur, sizeof(adrServeur)) == -1) {
        perror("Erreur bind");
        close(sock);
        exit(1);
    }

    srand(time(NULL));

    printf("Serveur UDP en attente...\n");

    // Attente des demandes des clients
    while (1) {

        if (recvfrom(sock, &n, sizeof(n), 0,
                     (struct sockaddr *)&adrClient,
                     &lgAdr) == -1) {
            perror("Erreur recvfrom");
            continue;
        }

        printf("Nombre reçu : %d\n", n);

        // Vérification de n
        if (n < 1 || n > NMAX) {
            printf("Nombre invalide !\n");
            continue;
        }

        // Génération de n nombres aléatoires
        for (i = 0; i < n; i++) {
            nombres[i] = rand() % 100 + 1;
        }

        // Envoi des nombres au client
        if (sendto(sock, nombres, n * sizeof(int), 0,
                   (struct sockaddr *)&adrClient,
                   lgAdr) == -1) {
            perror("Erreur sendto");
        }
        else {
            printf("%d nombres envoyés au client.\n", n);
        }
    }

    close(sock);
    return 0;
}
