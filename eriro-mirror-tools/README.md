# Pipeline per la copia offline di eriro.at/en/

Rigenera `eriro-en-offline/` da zero (per esempio quando il sito live cambia).
Requisiti: Node 18+ con Playwright e Chromium, Python 3 con `requests` e `Pillow`, esbuild.

```bash
npm install esbuild@0.24 playwright
```

## 1. Cattura dal vivo (`crawl.js`)
Apre la pagina in Chromium a 6 risoluzioni (1920, 1440, 1280, 1024, 768, 390 px), scorre fino in fondo,
apre il menu e clicca le frecce degli slider, e salva ogni risposta del sito (HTML, JS, CSS, font, immagini).
I tracker sono bloccati.

```bash
node crawl.js work/store work/orig-shots
```

## 2. Raccolta completa (`harvest.py`)
Ricostruisce l'albero dei file con gli stessi percorsi del sito e scarica tutto ciò che è referenziato ma non
è stato caricato durante la visita: tutti i chunk JS/CSS dell'app (ricorsivamente), ogni variante `srcset`
delle immagini, i font di Adobe Fonts, le favicon, i dati iniziali TYPO3 (`/en?type=834`).

```bash
python3 -I harvest.py work/store work/mirror      # scrive anche work/url-map.json
```

## 3. Build (`build.py` + `offline.js`)
- unisce i moduli ES dell'app Nuxt in un unico script classico (`_nuxt/offline-app.js`, esbuild),
  così la pagina funziona anche aperta da disco (`file://`), dove i browser bloccano i moduli ES;
- attiva il routing via hash e fa risolvere immagini e chunk rispetto alla cartella della copia;
- serve dalla memoria il manifest di build e i dati iniziali TYPO3;
- riscrive gli URL di HTML e CSS in percorsi relativi, toglie i tracker;
- i link alle altre pagine puntano al sito live.

```bash
python3 -I build.py work/mirror work/url-map.json . ../eriro-en-offline
```
La cartella di destinazione viene ricreata da zero: dopo la build va ricopiato `LEGGIMI.txt`.

## 4. Verifica
```bash
node offline_check.js file://$PWD/../eriro-en-offline/index.html work/check 1440 900   # internet bloccato: nessuna richiesta esterna
node compare.js file://$PWD/../eriro-en-offline/index.html work/cmp 390 844 3 mobile  # schermate live vs offline, stessi scroll
node interact.js file://$PWD/../eriro-en-offline/index.html                           # slider, menu, link
```

Esito al 9 dicembre 2026: zero richieste esterne e zero errori a 390, 768, 1024, 1280, 1440, 1920 e 2560 px;
schermate identiche al pixel al sito live (1440 px e smartphone retina). L'unica differenza è la posizione della
fascia di loghi, che scorre di continuo. Slider e menu si comportano come sul sito live.
