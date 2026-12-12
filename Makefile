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
SRC_serveurUDP         = UDP/serveurUDP.c
SRC_clientUDP          = UDP/clientUDP.c
SRC_serveur_mono       = TCP/Mono/monoserveur.c
SRC_client_mono        = TCP/Mono/monoclient.c
SRC_serveur_multiclient   = TCP/MultiClient_MonoServeur/monoserveur.c
SRC_client_multiclient    = TCP/MultiClient_MonoServeur/multiclient.c
SRC_serveur_multiservice  = TCP/MultiClient_MultiServeur/multiserveur.c
SRC_client_multiservice   = TCP/MultiClient_MultiServeur/multiclient.c

UDP_PROGS          = serveurUDP clientUDP
MONO_PROGS         = serveur_mono client_mono
MULTICLIENT_PROGS  = serveur_multiclient client_multiclient
MULTISERVICE_PROGS = serveur_multiservice client_multiservice
PROGS = $(UDP_PROGS) $(MONO_PROGS) $(MULTICLIENT_PROGS) $(MULTISERVICE_PROGS)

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

.PHONY: all udp mono multiclient multiservice one test test-udp test-mono \
        test-multiclient test-multiservice clean help

all: udp mono multiclient multiservice

udp:          $(addprefix $(BIN)/,$(UDP_PROGS))
mono:         $(addprefix $(BIN)/,$(MONO_PROGS))
multiclient:  $(addprefix $(BIN)/,$(MULTICLIENT_PROGS))
multiservice: $(addprefix $(BIN)/,$(MULTISERVICE_PROGS))

# un seul source : make one SRC=UDP/clientUDP.c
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

test-multiclient: multiclient
	@./test.sh multiclient

test-multiservice: multiservice
	@./test.sh multiservice

clean:
	rm -rf $(BIN) $(OBJ)

help:
	@echo "make                  compile et lie tous les programmes (bin/)"
	@echo "make udp | mono | multiclient | multiservice"
	@echo "make one SRC=chemin/prog.c [OUT=nom]"
	@echo "make run-serveurUDP   puis make run-clientUDP (autre terminal)"
	@echo "make run-serveur_mono puis make run-client_mono"
	@echo "make test             jeu de test complet"
	@echo "make clean"
