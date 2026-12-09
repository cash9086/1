# Script per rigenerare la copia offline

Servono se il sito cambia e la copia va aggiornata. Requisiti: Python 3 con Pillow,
Node.js con Playwright e Chromium, curl. Gli script sono scritti per hotel-avidea.com
(TYPO3): per un altro sito vanno adattati, soprattutto `build.py`.

Da una cartella di lavoro vuota:

```bash
T=/percorso/di/tools/offline-mirror
$T/fetch-page.sh raw                                             # 1. HTML, CSS/JS, manifest
mkdir capture && node $T/capture.js https://www.hotel-avidea.com/it/ capture   # 2. pagina in un browser vero, 4 risoluzioni
python3 -I $T/collect.py raw capture/requests.json urls.json     # 3. elenco di tutte le risorse
$T/download.sh urls.json site                                    # 4. scarica le risorse
python3 -I $T/build.py raw site out                              # 5. costruisce la copia in out/
```

Verifica:

```bash
mkdir verify
node $T/verify.js offline out/index.html verify                  # copia offline, rete bloccata
node $T/verify.js live https://www.hotel-avidea.com/it/ verify   # sito online, senza servizi esterni
python3 -I $T/compare.py verify                                  # confronto pixel per pixel
node $T/interact.js offline out/index.html verify                # menu e slider
```

`build.py` si ferma con un errore se il markup del sito cambia in un punto che modifica
(script di tracciamento, iframe Vimeo), invece di produrre una copia sbagliata.
