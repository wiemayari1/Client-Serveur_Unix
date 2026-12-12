#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
#include <time.h>
#include <string.h>
#include <sys/types.h>
#include <sys/socket.h>
#include <netinet/in.h>
#include <netdb.h>

/* Constantes */
#define NMAX 100

int main(int argc, char *argv[])
{
    /* Déclarations */
    int s;
    int n, nombres[NMAX];
    int i;

    struct sockaddr_in adrServeur;
    struct hostent *hp;
    socklen_t lgAdr = sizeof(adrServeur);

    /* Vérification des arguments */
    if (argc != 3) {
        printf("Usage : %s nom_serveur port\n", argv[0]);
        exit(1);
    }

    /* Création de la socket */
    s = socket(AF_INET, SOCK_DGRAM, 0);

    if (s == -1) {
        perror("Erreur socket");
        exit(1);
    }

    /* Recherche de l'adresse du serveur */
    hp = gethostbyname(argv[1]);

    if (hp == NULL) {
        printf("Serveur introuvable !\n");
        close(s);
        exit(1);
    }

    /* Remplissage de l'adresse */
    adrServeur.sin_family = AF_INET;
    adrServeur.sin_port = htons(atoi(argv[2]));

    memcpy(&adrServeur.sin_addr, hp->h_addr, hp->h_length);

    /* Tirage de n */
    srand(time(NULL));
    n = rand() % NMAX + 1;

    printf("Nombre généré : %d\n", n);

    /* Envoi de n */
    if (sendto(s, &n, sizeof(n), 0, (struct sockaddr *)&adrServeur, lgAdr) == -1) {
        perror("Erreur sendto");
        close(s);
        exit(1);
    }

    /* Réception des nombres */
    if (recvfrom(s, nombres, sizeof(nombres), 0,
                 NULL, NULL) == -1) {
        perror("Erreur recvfrom");
        close(s);
        exit(1);
    }

    /* Affichage */
    printf("\nLes nombres reçus du serveur :\n");

    for (i = 0; i < n; i++) {
        printf("%d ", nombres[i]);
    }

    printf("\n");

    /* Fermeture de la socket */
    close(s);

    return 0;
}
