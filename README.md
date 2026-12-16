# e-Gov Notice Downloader & Viewer

**English** | [日本語](i18n/README_ja.md) | [Tiếng Việt](i18n/README_vi.md) | [中文](i18n/README_cn.md) | [한국어](i18n/README_kr.md) | [Italiano](i18n/README_it.md) | [Español](i18n/README_es.md) | [Português](i18n/README_pt.md)

[![Version](https://img.shields.io/badge/version-1.0.0-14b8a6.svg)](extension/manifest.json)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-2563eb.svg)](extension/manifest.json)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-0f172a.svg)](package.json)

![e-Gov Notice Downloader & Viewer Banner](store-assets/promo-marquee-1400x560.png)

A lightweight, privacy-first Chrome Extension (Manifest V3) for **`shinsei.e-gov.go.jp`** that lets you download and preview e-Gov electronic notices (`電子送達`) and official documents (`公文書`) directly inside Chrome—without switching to a separate desktop viewer or dealing with blocked download popups.

---

## Key Features

- **One-Click View & Popup-Free Direct Download**: Adds a **View** button next to e-Gov notice downloads, downloads the `.zip` in-page, automatically confirms the `取得済` receipt status, and opens the package immediately in the right-hand Sidebar.
- **Built-In XSLT & Cover Letter (`鑑`) Renderer**: Parses bundled `.xsl` stylesheets locally (supporting both Store and Deflate ZIP entries) to display formatted Japanese administrative forms and cover letters, with **Print / Save PDF** and **Raw XML** toggle.
- **Interactive CSV Table & ZIP Explorer**: Automatically detects and decodes Shift-JIS (CP932) / UTF-8 CSV attachments, provides instant row filtering, and lists every file in the archive for individual download.
- **Offline Standalone ZIP Viewer**: Open `viewer.html` from the extension popup at any time to drag and drop local `.zip` notice packages without visiting `shinsei.e-gov.go.jp`.
- **8-Language UI**: Supports English, 日本語, Tiếng Việt, 中文, 한국어, Italiano, Español, and Português (`Auto` browser detection or manual selection).
- **Privacy & Security by Design**:
  - 100% local processing in browser memory—zero external servers, telemetry, or persistent disk storage of notice documents (automatically cleared on tab close or after a 30-minute idle timeout).
  - Rendered XSLT HTML is stripped by a strict allowlist sanitizer (`extension/lib/html_sanitizer.js`) and isolated inside a sandboxed `iframe` (`sandbox="allow-same-origin allow-modals"`, no `allow-scripts`).
  - Displays a clear non-verification notice whenever an XML digital signature (`XMLDSig`) is present.
- **Portal Compatibility Mode (Optional)**: Includes a toggleable e-Gov browser compatibility setting in the popup (with automatic client version check and optional custom User-Agent configuration) so `shinsei.e-gov.go.jp` works smoothly in Chrome.

---

## Screenshots

| One-Click View & Cover Letter (`鑑`) | Formatted XML Forms & PDF Export |
| :---: | :---: |
| ![One-Click View & Cover Letter](store-assets/01-one-click-view-and-cover-letter-1280x800.png) | ![Formatted XML & PDF](store-assets/02-formatted-xml-and-pdf-1280x800.png) |

| Interactive CSV Search & ZIP Files | Portal Compatibility & 8-Language Popup |
| :---: | :---: |
| ![CSV Table & ZIP Files](store-assets/03-csv-table-and-zip-files-1280x800.png) | ![Portal Compatibility & Popup](store-assets/04-portal-compatibility-and-popup-1280x800.png) |

| Standalone Offline ZIP Viewer |
| :---: |
| ![Standalone Offline ZIP Viewer](store-assets/05-offline-zip-viewer-1280x800.png) |

---

## Installation (Developer Mode)

Until Chrome Web Store review is complete, you can load the extension directly in Google Chrome (or any Chromium-based browser such as Edge/Brave):

1. Clone or download this repository:
   ```bash
   git clone https://github.com/automize/e-gov-viewer-extension.git
   ```
2. Open Chrome and navigate to **`chrome://extensions/`**.
3. Enable **Developer mode** using the toggle in the top-right corner.
4. Click **Load unpacked** in the top-left toolbar and select the [`extension/`](extension) directory inside this repository (the folder containing `manifest.json`).
5. Confirm that **e-Gov Notice Downloader & Viewer** appears in the list and its toggle is turned **On**.

![Load extension in Chrome Developer Mode](store-assets/install-developer-mode.png)

> **Tip:** Pin the extension icon to your Chrome toolbar for quick access to the **Sidebar toggle**, **Standalone ZIP Viewer**, **Compatibility settings**, and **Language switcher**.

---

## Usage

1. Visit **`https://shinsei.e-gov.go.jp/`** and log in as usual (built-in portal compatibility is enabled by default).
2. Open any **Electronic Delivery (`電子送達`)** or **Official Document (`公文書`)** detail page and click the injected **View** button (or the standard download button) to preview the `.zip` package immediately in the right Sidebar.
3. Switch between **Formatted Form**, **Cover Letter (`鑑`)**, **CSV Table** (with live search), and **Files** tabs, or click **Expand** for full-dialog viewing and **Print / Save PDF**.
4. To inspect an already-downloaded `.zip` file offline, click the extension toolbar icon → **Open standalone ZIP viewer tab** and drag & drop your file.

---

## Project Structure & Testing

```text
extension/
├── manifest.json                 # Chrome Extension Manifest V3 configuration
├── _locales/                     # Localized extension store & browser descriptions
├── background/service_worker.js  # Compatibility header rules & background version check
├── content/
│   ├── page_bridge.js            # In-page download bridge & portal compatibility helper
│   └── sidebar.js                # Shadow DOM Sidebar & standalone ZIP viewer UI
├── lib/
│   ├── html_sanitizer.js         # Strict HTML/CSS allowlist sanitizer + CSP
│   ├── i18n.js                   # 8-language UI translations
│   ├── xslt_engine.js            # Local XSLT processor + XMLDSig detection
│   └── zip_reader.js             # Zero-dependency ZIP parser & CP932/UTF-8 decoder
└── pages/
    ├── popup/                    # Extension popup (Main & Compatibility/Language Settings)
    └── viewer/                   # Standalone offline ZIP viewer page
tests/                            # Zero-dependency Node.js test suite (node:test)
```

Run the unit tests locally with Node.js (no `npm install` needed):

```bash
npm test
```

---

## Disclaimer

This extension is an unofficial community tool and is not affiliated with the Digital Agency of Japan or e-Gov. It does **not** verify XML digital signatures (`XMLDSig`); always use official e-Gov tools when legal verification of signed documents is required.
