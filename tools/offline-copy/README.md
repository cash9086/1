# Copia offline 1:1 di una landing page (record & replay)

Pipeline usata per creare la copia offline di `https://www.johannis.it/it/`.
Invece di ricostruire la pagina, registra ogni risorsa che un browser reale carica e la
ri-serve in locale agli stessi percorsi, così gira il codice originale (Nuxt/Vue, GSAP, Swiper).

| Passo | Comando | Cosa fa |
|---|---|---|
| 1. Cattura | `node capture.js <cap>` | Chromium headless su 8 viewport (desktop, iPad, iPhone, Android): scroll, chiude il popup, apre il menu, usa gli slider; salva ogni risposta e raccoglie tutti gli URL di `src`/`srcset`/`poster`/background. |
| 2. Completa | `python3 fetch_missing.py <cap>` | Scarica ciò che il browser non ha ancora chiesto: tutta la build Nuxt (chunk lazy inclusi), tutte le varianti responsive `/_ipx/`, video interi, favicon, font (woff2/woff/otf). |
| 3. Build | `python3 build.py <cap> <out>/sito` | Scrive i file agli stessi percorsi URL, rende locali Typekit, video e favicon, disattiva il tracking e inserisce `offline-helper.js` (i link a pagine non copiate aprono il sito live). |
| 4. Server | `cd ../offline-server && go build` | Server statico senza dipendenze (Range per i video, MIME corretti, porta automatica, apre il browser). Si compila per Windows/macOS/Linux con `GOOS`/`GOARCH`. |
| 5. Verifica | `node verify.js http://127.0.0.1:8080/it/ off` | Apre la copia con internet bloccato e riporta richieste fallite, 404, errori JS, video, font, menu; `live` come secondo argomento fa lo stesso sul sito originale per confrontare gli screenshot. |

Le immagini **non** vanno riscritte nel payload Nuxt: Nuxt Image ricalcola gli URL `/_ipx/.../page//fileadmin/...`
dall'alias `/page -> https://typo3.johannis.it`, quindi si servono quei percorsi così come sono.
