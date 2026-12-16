# e-Gov Notice Downloader & Viewer

[English](../README.md) | [日本語](README_ja.md) | [Tiếng Việt](README_vi.md) | [中文](README_cn.md) | [한국어](README_kr.md) | **Italiano** | [Español](README_es.md) | [Português](README_pt.md)

[![Version](https://img.shields.io/badge/version-1.0.0-14b8a6.svg)](../extension/manifest.json)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-2563eb.svg)](../extension/manifest.json)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-0f172a.svg)](../package.json)

![Banner e-Gov Notice Downloader & Viewer](../store-assets/promo-marquee-1400x560.png)

Un'estensione Chrome leggera e orientata alla privacy (Manifest V3) per **`shinsei.e-gov.go.jp`** che consente di scaricare e visualizzare in anteprima notifiche elettroniche (`電子送達`) e documenti ufficiali (`公文書`) e-Gov direttamente in Chrome, senza passare a un'app desktop esterna né subire blocchi dei popup.

---

## Funzionalità principali

- **Visualizzazione con un clic e download diretto senza popup**: Aggiunge il pulsante **View** accanto ai download e-Gov, scarica il file `.zip` nella pagina, conferma automaticamente lo stato `取得済` e apre subito il pacchetto nella barra laterale destra.
- **Renderer XSLT e lettera di accompagnamento (`鑑`) integrato**: Elabora localmente i fogli di stile `.xsl` inclusi (ZIP Store e Deflate) con supporto a **Stampa / Salva PDF** e vista **XML originale**.
- **Tabella CSV interattiva ed esploratore ZIP**: Rileva e decodifica automaticamente file CSV in Shift-JIS (CP932) / UTF-8 con filtro istantaneo e download dei singoli file.
- **Visualizzatore ZIP offline autonomo**: Apri `viewer.html` dal popup dell'estensione per trascinare pacchetti `.zip` locali senza accedere a `shinsei.e-gov.go.jp`.
- **Interfaccia in 8 lingue**: English, 日本語, Tiếng Việt, 中文, 한국어, Italiano, Español e Português.
- **Privacy e sicurezza by design**:
  - Elaborazione 100% locale in memoria — nessun server esterno né salvataggio persistente su disco (cancellazione automatica alla chiusura della scheda o dopo 30 minuti di inattività).
  - L'HTML generato da XSLT viene filtrato con whitelist rigorosa ([`extension/lib/html_sanitizer.js`](../extension/lib/html_sanitizer.js)) e isolato in un `iframe` sandbox (senza `allow-scripts`).
  - Mostra un avviso chiaro quando è presente una firma digitale XML (`XMLDSig`) non verificata.
- **Modalità compatibilità portale (opzionale)**: Include nelle impostazioni del popup un'opzione di compatibilità per `shinsei.e-gov.go.jp` con sincronizzazione della versione client e configurazione opzionale.

---

## Screenshot

| Visualizzazione con un clic e `鑑` | Moduli XML formattati ed export PDF |
| :---: | :---: |
| ![One-Click View & Cover Letter](../store-assets/01-one-click-view-and-cover-letter-1280x800.png) | ![Formatted XML & PDF](../store-assets/02-formatted-xml-and-pdf-1280x800.png) |

| Ricerca CSV e file nell'archivio ZIP | Compatibilità e popup in 8 lingue |
| :---: | :---: |
| ![CSV Table & ZIP Files](../store-assets/03-csv-table-and-zip-files-1280x800.png) | ![Portal Compatibility & Popup](../store-assets/04-portal-compatibility-and-popup-1280x800.png) |

| Visualizzatore ZIP offline autonomo |
| :---: |
| ![Standalone Offline ZIP Viewer](../store-assets/05-offline-zip-viewer-1280x800.png) |

---

## Installazione (Modalità sviluppatore)

Prima della pubblicazione sul Chrome Web Store puoi caricare l'estensione direttamente in Chrome (o su browser Chromium come Edge/Brave):

1. Clona o scarica questo repository:
   ```bash
   git clone https://github.com/automize/e-gov-viewer-extension.git
   ```
2. Apri Chrome e vai su **`chrome://extensions/`**.
3. Attiva l'interruttore **Modalità sviluppatore (Developer mode)** in alto a destra.
4. Fai clic su **Carica estensione non pacchettizzata (Load unpacked)** in alto a sinistra e seleziona la cartella [`extension/`](../extension) del repository (contenente `manifest.json`).
5. Verifica che **e-Gov Notice Downloader & Viewer** compaia nell'elenco e sia **attiva**.

![Caricamento dell'estensione in modalità sviluppatore](../store-assets/install-developer-mode.png)

> **Consiglio:** Fissa l'icona nella barra di Chrome per accedere rapidamente a **Sidebar**, **lettore ZIP autonomo**, **impostazioni di compatibilità** e **cambio lingua**.

---

## Utilizzo

1. Apri **`https://shinsei.e-gov.go.jp/`** ed effettua l'accesso normalmente.
2. In qualsiasi pagina di dettaglio **電子送達** o **公文書**, fai clic su **View** (o sul pulsante di download) per aprire il `.zip` nella barra laterale destra.
3. Passa tra modulo formattato, lettera di accompagnamento (`鑑`), tabella CSV con ricerca e lista file, oppure usa **Espandi** e **Stampa / Salva PDF**.
4. Per aprire un `.zip` già salvato offline, fai clic sull'icona dell'estensione → **Apri lettore ZIP in una nuova scheda** e trascina il file.

---

## Test

```bash
npm test
```

---

## Esclusione di responsabilità

Estensione non ufficiale della community, non affiliata alla Digital Agency del Giappone né a e-Gov. Non verifica firme digitali XML (`XMLDSig`); usa gli strumenti ufficiali e-Gov per la verifica legale.
