# Hotel Avidea: copia offline della landing page

Copia 1:1 di https://www.hotel-avidea.com/it/, catturata il 9 dicembre 2026.
Funziona senza connessione internet.

## Come aprirla

Fai doppio clic su `index.html`. Si apre in Chrome, Edge, Firefox e Safari 16 o successivi.
La cartella va tenuta intera: `index.html` usa i file di `fileadmin/`, `redakteure/`,
`typo3temp/` e `media/`. Puoi copiarla su una chiavetta USB, metterla in uno ZIP o
caricarla su qualsiasi hosting statico.

## Contenuto

| Cartella | Contenuto |
|---|---|
| `index.html` | La pagina, con il markup originale |
| `redakteure/` | 337 immagini, tutte le varianti di dimensione usate dal sito (da 320 a 3840 px) |
| `fileadmin/` | Font Raleway, icone, pittogrammi, favicon |
| `typo3temp/` | Il CSS e il JavaScript originali del sito |
| `media/` | Spazio per il video dell'intestazione (vedi sotto) |

Dimensione totale: circa 17 MB.

## Verifiche fatte

La copia è stata aperta in Chromium con l'accesso alla rete completamente bloccato e
confrontata pixel per pixel con il sito online, a 4 risoluzioni (1920, 1366, tablet 1024,
smartphone 390):

- schermate identiche al 100% (pagina intera, dall'alto al piè di pagina)
- 0 richieste di rete, 0 immagini mancanti, 0 errori JavaScript, i 4 font caricati
- menu, slider delle suite, delle offerte e delle recensioni identici all'originale

## Differenze volute rispetto al sito online

1. **Video dell'intestazione.** Online è un video Vimeo, che non può funzionare offline.
   Al suo posto si vede l'immagine di copertina che il sito stesso usa sotto il video.
   Per avere il video, chiedi il file originale all'hotel o all'agenzia (TT-Consulting),
   salvalo come `media/hero-video.mp4` (formato MP4/H.264) e ricarica la pagina: parte da solo,
   muto e in loop, a tutto schermo, come online.
2. **Banner cookie e tracciamento rimossi:** consenso tarteaucitron, Google Tag Manager,
   Google Analytics, Microsoft Clarity, Facebook Pixel. Offline non servono a nulla e
   tenterebbero di collegarsi a internet.
3. **Link alle altre pagine** (suite, offerte, richiesta, prenota, DE/EN...) puntano al
   sito online: è stata copiata solo la landing page. Il logo e "IT" tornano a `index.html`.
4. **Iscrizione alla newsletter:** il modulo invia i dati al sito online, quindi richiede
   internet.

## Modifiche tecniche ai file originali

Solo quelle necessarie per il funzionamento offline:
- percorsi da assoluti (`/fileadmin/...`) a relativi (`fileadmin/...`), anche nel CSS
- i file `.css.gzip` / `.js.gzip` rinominati in `.css` / `.js`
- nel JavaScript, il precaricamento immagini non costruisce più l'URL con `https://` + dominio
