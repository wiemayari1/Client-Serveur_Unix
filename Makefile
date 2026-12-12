
# commandes : make help

CC      = gcc
CFLAGS  = -Wall -Wextra -g
LDFLAGS =

BIN = bin
OBJ = obj

.DEFAULT_GOAL := all

HOTE     ?= localhost
PORT_UDP ?= 5000
PORT_TCP ?= 6000
TPORT    ?= 7000

# sources

# UDP
SRC_serveurUDP = UDP/serveurUDP.c
SRC_clientUDP  = UDP/clientUDP.c

# Monoclient / Monoserveur
SRC_serveur_mono = TCP/Mono/monoserveur.c
SRC_client_mono  = TCP/Mono/monoclient.c

# Multiclient / Monoserveur
SRC_serveur_multi_mono = TCP/MultiClient_MonoServeur/monoserveur.c
SRC_client_multi_mono  = TCP/MultiClient_MonoServeur/multiclient.c

# Multiclient / Multiserveur
SRC_serveur_multi_multi = TCP/MultiClient_MultiServeur/multiserveur.c
SRC_client_multi_multi  = TCP/MultiClient_MultiServeur/multiclient.c


# programmes
UDP_PROGS = serveurUDP clientUDP

MONO_PROGS = serveur_mono client_mono

MULTICLIENT_MONO_PROGS = serveur_multi_mono client_multi_mono

MULTICLIENT_MULTI_PROGS = serveur_multi_multi client_multi_multi

PROGS = $(UDP_PROGS) $(MONO_PROGS) \
        $(MULTICLIENT_MONO_PROGS) $(MULTICLIENT_MULTI_PROGS)


# compilation puis edition des liens

define REGLES
$(OBJ)/$(1).o: $(SRC_$(1)) | $(OBJ)
	$(CC) $(CFLAGS) -c $$< -o $$@

$(BIN)/$(1): $(OBJ)/$(1).o | $(BIN)
	$(CC) $(LDFLAGS) $$< -o $$@
endef

$(foreach p,$(PROGS),$(eval $(call REGLES,$(p))))


$(BIN) $(OBJ):
	mkdir -p $@


.PHONY: all udp mono multiclient_mono multiclient_multi one \
        test test-udp test-mono test-multiclient-mono \
        test-multiclient-multi clean help


# compilation de tous les programmes

all: udp mono multiclient_mono multiclient_multi

udp: $(addprefix $(BIN)/,$(UDP_PROGS))

mono: $(addprefix $(BIN)/,$(MONO_PROGS))

multiclient_mono: $(addprefix $(BIN)/,$(MULTICLIENT_MONO_PROGS))

multiclient_multi: $(addprefix $(BIN)/,$(MULTICLIENT_MULTI_PROGS))


# compiler un seul source
# exemple : make one SRC=UDP/clientUDP.c

OUT ?= $(basename $(notdir $(SRC)))

one: | $(BIN) $(OBJ)
	$(CC) $(CFLAGS) -c $(SRC) -o $(OBJ)/$(OUT).o
	$(CC) $(LDFLAGS) $(OBJ)/$(OUT).o -o $(BIN)/$(OUT)


# execution

run-serveurUDP: $(BIN)/serveurUDP
	./$< $(PORT_UDP)

run-clientUDP: $(BIN)/clientUDP
	./$< $(HOTE) $(PORT_UDP)

run-serveur_%: $(BIN)/serveur_%
	./$< $(PORT_TCP)

run-client_%: $(BIN)/client_%
	./$< $(HOTE) $(PORT_TCP)


# essais

test: all
	@./test.sh

test-udp: udp
	@./test.sh udp

test-mono: mono
	@./test.sh mono

test-multiclient-mono: multiclient_mono
	@./test.sh multiclient_mono

test-multiclient-multi: multiclient_multi
	@./test.sh multiclient_multi


# nettoyage

clean:
	rm -rf $(BIN) $(OBJ)


# aide

help:
	@echo "make                       : compiler tous les programmes"
	@echo "make udp                   : compiler UDP"
	@echo "make mono                  : compiler Monoclient / Monoserveur"
	@echo "make multiclient_mono      : compiler Multiclient / Monoserveur"
	@echo "make multiclient_multi     : compiler Multiclient / Multiserveur"
	@echo "make one SRC=chemin/prog.c : compiler un seul fichier"
	@echo "make run-serveurUDP        : lancer le serveur UDP"
	@echo "make run-clientUDP         : lancer le client UDP"
	@echo "make run-serveur_mono      : lancer le serveur TCP mono"
	@echo "make run-client_mono       : lancer le client TCP mono"
	@echo "make test                  : lancer tous les tests"
	@echo "make clean                 : supprimer bin/ et obj/"
