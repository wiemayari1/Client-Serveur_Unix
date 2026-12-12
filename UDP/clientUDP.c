#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
#include <time.h>
#include <string.h>
#include <sys/types.h>
#include <sys/socket.h>
#include <netinet/in.h>
#include <netdb.h>

#define NMAX 100

int main(int argc, char *argv[])
{
    int s;
    int n, nombres[NMAX];
    int i;

    struct sockaddr_in adrServeur;
    struct hostent *hp;
    socklen_t lgAdr = sizeof(adrServeur);

    /* arguments */
    if (argc != 3) {
        printf("Usage : %s nom_serveur port\n", argv[0]);
        exit(1);
    }

    /* socket */
    s = socket(AF_INET, SOCK_DGRAM, 0);

    if (s == -1) {
        perror("Erreur socket");
        exit(1);
    }

    /* adresse du serveur */
    hp = gethostbyname(argv[1]);

    if (hp == NULL) {
        printf("Serveur introuvable !\n");
        close(s);
        exit(1);
    }

    adrServeur.sin_family = AF_INET;
    adrServeur.sin_port = htons(atoi(argv[2]));

    memcpy(&adrServeur.sin_addr, hp->h_addr, hp->h_length);

    /* nombre aleatoire */
    srand(time(NULL));
    n = rand() % NMAX + 1;

    printf("Nombre généré : %d\n", n);

    /* envoi */
    if (sendto(s, &n, sizeof(n), 0, (struct sockaddr *)&adrServeur, lgAdr) == -1) {
        perror("Erreur sendto");
        close(s);
        exit(1);
    }

    /* reception */
    if (recvfrom(s, nombres, sizeof(nombres), 0,
                 NULL, NULL) == -1) {
        perror("Erreur recvfrom");
        close(s);
        exit(1);
    }

    /* affichage */
    printf("\nLes nombres reçus du serveur :\n");

    for (i = 0; i < n; i++) {
        printf("%d ", nombres[i]);
    }

    printf("\n");

    /* fin */
    close(s);

    return 0;
}
