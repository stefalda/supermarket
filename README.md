# Supermarket — Iso Rush

Mini gioco arcade isometrico in un solo file HTML: fai la spesa prima che scada il tempo,
schivando clienti e operatori che riforniscono le corsie.

**Gioca:** https://stefalda.github.io/supermarket/

## Come si gioca

- **WASD** o **frecce** su desktop.
- **D-pad a schermo** su touch (compare da solo sui dispositivi con puntatore grosso).
- **Tilt** (accelerometro): bottone in basso a sinistra, `Tilt: OFF` → `Tilt: ON`. Il primo
  evento di orientamento diventa la posizione neutra: inclina il device di ~15° nella direzione
  voluta. Su iOS il permesso sensori viene chiesto al primo tocco; serve HTTPS (Pages lo è).
- **R** ricomincia il livello, **Enter/Spazio** conferma le schermate.

Raccogli i prodotti della lista passando accanto allo scaffale giusto (il badge colorato con la
sigla indica dove si trova), poi raggiungi la cassa. Ogni prodotto vale 150 punti; alla fine del
livello il tempo rimasto diventa bonus.

## Imprevisti

- **Offerta pollo** — la folla corre al banco pollo: se arrivi prima tu, +10 secondi e +500 punti.
- **Rifornimento in corsia** — un operatore spinge una gabbia lungo la corsia: telegrafo di 1,3 s,
  poi la corsia si chiude. Se ti prende, −3 secondi.

Gli urti con i clienti costano 2 secondi e mezzo secondo di stordimento.

## Struttura

```
index.html          redirect alla radice (il sito può restare puntato a /)
docs/index.html     il gioco completo (CSS e JS inline, zero dipendenze)
tests/headless.mjs  harness Node: DOM finto, 41 check su logica, eventi, touch, tilt, fuzz
```

Test:

```bash
node tests/headless.mjs
```

## Note

Tempi, velocità, soglie del tilt e penalità sono tarati a occhio nella prima versione: vanno
rifiniti con un playtest reale. I livelli sono dati (`LEVELS` in `docs/index.html`): mappa ASCII,
prodotti, tempo, clienti e schedulazione degli eventi.
