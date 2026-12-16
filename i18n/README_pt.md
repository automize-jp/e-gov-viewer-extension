# e-Gov Notice Downloader & Viewer

[English](../README.md) | [日本語](README_ja.md) | [Tiếng Việt](README_vi.md) | [中文](README_cn.md) | [한국어](README_kr.md) | [Italiano](README_it.md) | [Español](README_es.md) | **Português**

[![Version](https://img.shields.io/badge/version-1.0.0-14b8a6.svg)](../extension/manifest.json)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-2563eb.svg)](../extension/manifest.json)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-0f172a.svg)](../package.json)

![Banner do e-Gov Notice Downloader & Viewer](../store-assets/promo-marquee-1400x560.png)

Uma extensão Chrome leve e focada em privacidade (Manifest V3) para **`shinsei.e-gov.go.jp`** que permite baixar e visualizar notificações eletrônicas (`電子送達`) e documentos oficiais (`公文書`) do e-Gov diretamente no Chrome — sem alternar para um aplicativo externo nem lidar com popups bloqueados.

---

## Principais recursos

- **Visualização em um clique e download direto sem popup**: Adiciona um botão **View** ao lado dos downloads do e-Gov, baixa o `.zip` na própria página, confirma automaticamente o status `取得済` e abre o pacote imediatamente na barra lateral direita.
- **Renderizador XSLT e carta anexa (`鑑`) integrado**: Processa localmente folhas de estilo `.xsl` incluídas (ZIP Store e Deflate) com suporte a **Imprimir / Salvar PDF** e alternância para **XML original**.
- **Tabela CSV interativa e explorador ZIP**: Detecta e decodifica automaticamente CSVs em Shift-JIS (CP932) / UTF-8 com filtragem instantânea e download individual dos arquivos.
- **Leitor ZIP offline independente**: Abra `viewer.html` pelo popup da extensão para arrastar e soltar pacotes `.zip` locais sem acessar `shinsei.e-gov.go.jp`.
- **Interface em 8 idiomas**: English, 日本語, Tiếng Việt, 中文, 한국어, Italiano, Español e Português.
- **Privacidade e segurança por padrão**:
  - Processamento 100% local na memória do navegador — sem servidores externos nem gravação persistente em disco (limpeza automática ao fechar a aba ou após 30 minutos de inatividade).
  - O HTML renderizado via XSLT passa por um sanitizador rigoroso de lista permitida ([`extension/lib/html_sanitizer.js`](../extension/lib/html_sanitizer.js)) e é isolado em um `iframe` sandbox (sem `allow-scripts`).
  - Exibe um aviso claro quando há assinatura digital XML (`XMLDSig`) não verificada.
- **Modo de compatibilidade com o portal (opcional)**: Inclui nas configurações do popup uma opção de compatibilidade para `shinsei.e-gov.go.jp` com verificação automática de versão e ajuste opcional.

---

## Capturas de tela

| Visualização em um clique e `鑑` | Formulários XML e exportação PDF |
| :---: | :---: |
| ![One-Click View & Cover Letter](../store-assets/01-one-click-view-and-cover-letter-1280x800.png) | ![Formatted XML & PDF](../store-assets/02-formatted-xml-and-pdf-1280x800.png) |

| Pesquisa em tabela CSV e arquivos ZIP | Compatibilidade e popup em 8 idiomas |
| :---: | :---: |
| ![CSV Table & ZIP Files](../store-assets/03-csv-table-and-zip-files-1280x800.png) | ![Portal Compatibility & Popup](../store-assets/04-portal-compatibility-and-popup-1280x800.png) |

| Leitor ZIP offline independente |
| :---: |
| ![Standalone Offline ZIP Viewer](../store-assets/05-offline-zip-viewer-1280x800.png) |

---

## Instalação (Modo do desenvolvedor)

Enquanto a análise da Chrome Web Store não termina, você pode carregar a extensão diretamente no Google Chrome (ou em navegadores Chromium como Edge/Brave):

1. Clone ou baixe este repositório:
   ```bash
   git clone https://github.com/automize/e-gov-viewer-extension.git
   ```
2. Abra o Chrome e acesse **`chrome://extensions/`**.
3. Ative a chave **Modo do desenvolvedor (Developer mode)** no canto superior direito.
4. Clique em **Carregar sem compactação (Load unpacked)** no canto superior esquerdo e selecione a pasta [`extension/`](../extension) do repositório (onde está `manifest.json`).
5. Confirme que **e-Gov Notice Downloader & Viewer** aparece na lista e está **ativada**.

![Carregar extensão no Modo do desenvolvedor](../store-assets/install-developer-mode.png)

> **Dica:** Fixe o ícone da extensão na barra do Chrome para acessar rapidamente a barra lateral, o leitor ZIP independente, as configurações de compatibilidade e a troca de idioma.

---

## Como usar

1. Acesse **`https://shinsei.e-gov.go.jp/`** e faça login normalmente.
2. Em qualquer página de detalhe de **電子送達** ou **公文書**, clique em **View** (ou no botão de download) para abrir o `.zip` na barra lateral direita.
3. Alterne entre formulário formatado, carta anexa (`鑑`), tabela CSV com busca e lista de arquivos, ou use **Expandir** e **Imprimir / Salvar PDF**.
4. Para inspecionar um `.zip` já salvo offline, clique no ícone da extensão → **Abrir leitor ZIP em nova aba** e arraste o arquivo.

---

## Testes

```bash
npm test
```

---

## Aviso legal

Ferramenta comunitária não oficial, sem vínculo com a Agência Digital do Japão nem com o e-Gov. Não verifica assinaturas digitais XML (`XMLDSig`); utilize sempre as ferramentas oficiais do e-Gov para validação jurídica.
