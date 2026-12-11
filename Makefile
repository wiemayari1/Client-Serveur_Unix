# Makefile du mini-projet Programmation Systeme et Reseaux sous UNIX
#   make              : compile tout
#   make udp          : partie UDP
#   make mono         : TCP monoclient / monoserveur
#   make multi        : TCP multiclient/monoserveur + multiclient/multiserveur
#   make one SRC=chemin/prog.c [OUT=nom]   : compilation parametree par le nom du source
#   make clean

CC      = gcc
CFLAGS  = -Wall -Wextra -g
BIN     = bin

UDP_BIN   = $(BIN)/serveurUDP $(BIN)/clientUDP
MONO_BIN  = $(BIN)/serveur_mono $(BIN)/client_mono
MULTI_BIN = $(BIN)/serveur_multiclient $(BIN)/client_multiclient \
            $(BIN)/serveur_multiserveur $(BIN)/client_multiserveur

.PHONY: all udp mono multi one clean

all: udp mono multi

udp:   $(UDP_BIN)
mono:  $(MONO_BIN)
multi: $(MULTI_BIN)

$(BIN):
	mkdir -p $(BIN)

# --- UDP ---
$(BIN)/serveurUDP: UDP/serveurUDP.c | $(BIN)
	$(CC) $(CFLAGS) -o $@ $<
$(BIN)/clientUDP: UDP/clientUDP.c | $(BIN)
	$(CC) $(CFLAGS) -o $@ $<

# --- TCP monoclient / monoserveur ---
$(BIN)/serveur_mono: TCP/Mono/serveur.c | $(BIN)
	$(CC) $(CFLAGS) -o $@ $<
$(BIN)/client_mono: TCP/Mono/client.c | $(BIN)
	$(CC) $(CFLAGS) -o $@ $<

# --- TCP multiclient / monoserveur ---
$(BIN)/serveur_multiclient: TCP/MultiClient_MonoServeur/serveur_multiclient.c | $(BIN)
	$(CC) $(CFLAGS) -o $@ $<
$(BIN)/client_multiclient: TCP/MultiClient_MonoServeur/client_multiclient.c | $(BIN)
	$(CC) $(CFLAGS) -o $@ $<

# --- TCP multiclient / multiserveur ---
$(BIN)/serveur_multiserveur: TCP/MultiClient_MultiServeur/serveur_multiserveur.c | $(BIN)
	$(CC) $(CFLAGS) -o $@ $<
$(BIN)/client_multiserveur: TCP/MultiClient_MultiServeur/client_multiserveur.c | $(BIN)
	$(CC) $(CFLAGS) -o $@ $<

# --- Compilation parametree par le nom du source ---
OUT ?= $(basename $(notdir $(SRC)))
one: | $(BIN)
	$(CC) $(CFLAGS) -o $(BIN)/$(OUT) $(SRC)

clean:
	rm -rf $(BIN)