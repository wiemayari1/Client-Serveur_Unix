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

    /* arguments */
    if (argc != 2) {
        printf("Usage : %s port\n", argv[0]);
        exit(1);
    }

    /* socket */
    s = socket(AF_INET, SOCK_DGRAM, 0);

    if (s == -1) {
        perror("Erreur socket");
        exit(1);
    }

    /* adresse et bind */
    adrServeur.sin_family = AF_INET;
    adrServeur.sin_addr.s_addr = INADDR_ANY;
    adrServeur.sin_port = htons(atoi(argv[1]));

    if (bind(s, (struct sockaddr *)&adrServeur, sizeof(adrServeur)) == -1) {
        perror("Erreur bind");
        close(s);
        exit(1);
    }

    srand(time(NULL));

    /* boucle principale */
    printf("Serveur UDP en attente...\n");

    while (1) {

        if (recvfrom(s, &n, sizeof(n), 0, (struct sockaddr *)&adrClient, &lgAdr) == -1) {
            perror("Erreur recvfrom");
            continue;
        }

        printf("Nombre reçu : %d\n", n);

        if (n < 1 || n > NMAX) {
            printf("Nombre invalide !\n");
            continue;
        }

        /* tirage des nombres */
        for (i = 0; i < n; i++) {
            nombres[i] = rand() % 100 + 1;
        }

        /* envoi */
        if (sendto(s, nombres, n * sizeof(int), 0, (struct sockaddr *)&adrClient, lgAdr) == -1) {
            perror("Erreur sendto");
        }
        else {
            printf("%d nombres envoyés au client.\n", n);
        }
    }

    close(s);
    return 0;
}
