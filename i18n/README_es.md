# e-Gov Notice Downloader & Viewer

[English](../README.md) | [日本語](README_ja.md) | [Tiếng Việt](README_vi.md) | [中文](README_cn.md) | [한국어](README_kr.md) | [Italiano](README_it.md) | **Español** | [Português](README_pt.md)

[![Version](https://img.shields.io/badge/version-1.0.0-14b8a6.svg)](../extension/manifest.json)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-2563eb.svg)](../extension/manifest.json)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-0f172a.svg)](../package.json)

![Banner de e-Gov Notice Downloader & Viewer](../store-assets/promo-marquee-1400x560.png)

Una extensión de Chrome ligera y centrada en la privacidad (Manifest V3) para **`shinsei.e-gov.go.jp`** que permite descargar y previsualizar notificaciones electrónicas (`電子送達`) y documentos oficiales (`公文書`) de e-Gov directamente dentro de Chrome, sin cambiar a una aplicación externa ni sufrir bloqueos de ventanas emergentes.

---

## Características principales

- **Vista en un clic y descarga directa sin popups**: Añade un botón **View** junto a las descargas de e-Gov, obtiene el `.zip` en la propia página, confirma automáticamente el estado `取得済` y abre el paquete al instante en la barra lateral derecha.
- **Renderizador XSLT y carta adjunta (`鑑`) integrado**: Procesa localmente hojas `.xsl` incluidas (ZIP Store y Deflate) con opciones de **Imprimir / Guardar PDF** y **XML original**.
- **Tabla CSV interactiva y explorador de ZIP**: Detecta y decodifica automáticamente archivos CSV en Shift-JIS (CP932) / UTF-8 con filtrado en tiempo real y descarga individual de cada archivo.
- **Visor ZIP independiente sin conexión**: Abre `viewer.html` desde el popup para arrastrar y soltar paquetes `.zip` locales sin entrar en `shinsei.e-gov.go.jp`.
- **Interfaz en 8 idiomas**: English, 日本語, Tiếng Việt, 中文, 한국어, Italiano, Español y Português.
- **Privacidad y seguridad por diseño**:
  - Procesamiento 100% local en la memoria del navegador — sin servidores externos ni almacenamiento persistente en disco (se borra automáticamente al cerrar la pestaña o tras 30 minutos de inactividad).
  - El HTML generado por XSLT se limpia con una lista blanca estricta ([`extension/lib/html_sanitizer.js`](../extension/lib/html_sanitizer.js)) y se aísla en un `iframe` sandbox (sin `allow-scripts`).
  - Muestra un aviso visible cuando el documento incluye firma digital XML (`XMLDSig`) no verificada.
- **Modo de compatibilidad con el portal (opcional)**: Incluye una opción de compatibilidad para `shinsei.e-gov.go.jp` en la pestaña de ajustes del popup (con comprobación automática de versión y configuración opcional).

---

## Capturas de pantalla

| Vista en un clic y carta adjunta (`鑑`) | Formularios XML y exportación PDF |
| :---: | :---: |
| ![One-Click View & Cover Letter](../store-assets/01-one-click-view-and-cover-letter-1280x800.png) | ![Formatted XML & PDF](../store-assets/02-formatted-xml-and-pdf-1280x800.png) |

| Búsqueda en tabla CSV y archivos ZIP | Compatibilidad y popup en 8 idiomas |
| :---: | :---: |
| ![CSV Table & ZIP Files](../store-assets/03-csv-table-and-zip-files-1280x800.png) | ![Portal Compatibility & Popup](../store-assets/04-portal-compatibility-and-popup-1280x800.png) |

| Visor ZIP independiente sin conexión |
| :---: |
| ![Standalone Offline ZIP Viewer](../store-assets/05-offline-zip-viewer-1280x800.png) |

---

## Instalación (Modo de desarrollador)

Mientras se completa la publicación en Chrome Web Store, puedes cargar la extensión directamente en Google Chrome (o en navegadores Chromium como Edge/Brave):

1. Clona o descarga este repositorio:
   ```bash
   git clone https://github.com/automize/e-gov-viewer-extension.git
   ```
2. Abre Chrome y ve a **`chrome://extensions/`**.
3. Activa el interruptor **Modo de desarrollador (Developer mode)** en la esquina superior derecha.
4. Haz clic en **Cargar descomprimida (Load unpacked)** en la barra superior izquierda y selecciona la carpeta [`extension/`](../extension) del repositorio (donde se encuentra `manifest.json`).
5. Comprueba que **e-Gov Notice Downloader & Viewer** aparece en la lista y está **activada**.

![Cargar la extensión en Modo de desarrollador](../store-assets/install-developer-mode.png)

> **Consejo:** Fija el icono de la extensión en la barra de Chrome para acceder rápido a la barra lateral, el visor ZIP independiente, los ajustes de compatibilidad y el selector de idioma.

---

## Uso

1. Accede a **`https://shinsei.e-gov.go.jp/`** e inicia sesión con normalidad.
2. En cualquier detalle de **電子送達** o **公文書**, haz clic en **View** (o en el botón de descarga) para ver el `.zip` en la barra lateral derecha.
3. Cambia entre formulario formateado, carta adjunta (`鑑`), tabla CSV con buscador y lista de archivos, o usa **Ampliar** e **Imprimir / Guardar PDF**.
4. Para inspeccionar un `.zip` local sin conexión, haz clic en el icono de la extensión → **Abrir visor ZIP en nueva pestaña** y arrastra el archivo.

---

## Pruebas

```bash
npm test
```

---

## Aviso legal

Herramienta comunitaria no oficial, sin afiliación con la Agencia Digital de Japón ni con e-Gov. No verifica firmas digitales XML (`XMLDSig`); utiliza siempre las herramientas oficiales de e-Gov para verificar la validez legal.
