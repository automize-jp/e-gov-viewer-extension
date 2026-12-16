# e-Gov Notice Downloader & Viewer

[English](../README.md) | **日本語** | [Tiếng Việt](README_vi.md) | [中文](README_cn.md) | [한국어](README_kr.md) | [Italiano](README_it.md) | [Español](README_es.md) | [Português](README_pt.md)

[![Version](https://img.shields.io/badge/version-1.0.0-14b8a6.svg)](../extension/manifest.json)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-2563eb.svg)](../extension/manifest.json)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-0f172a.svg)](../package.json)

![e-Gov Notice Downloader & Viewer バナー](../store-assets/promo-marquee-1400x560.png)

**`shinsei.e-gov.go.jp`** 向けの軽量・プライバシー重視の Chrome 拡張機能（Manifest V3）です。専用デスクトップアプリへの切り替えやポップアップブロックに悩まされることなく、電子送達や公文書の `.zip` 通知を Chrome 内で直接ダウンロード・プレビューできます。

---

## 主な機能

- **ワンクリック表示＆ポップアップなし直接ダウンロード**: 通知ページに **View（表示）** ボタンを追加し、ページ内で `.zip` を直接取得して「取得済」ステータスを自動更新し、右側サイドバーで即座に開きます。
- **XSLT・鑑（かがみ）自動整形表示**: 同封の `.xsl` スタイルシートをブラウザ内でローカル解析（Store / Deflate 両対応）して日本向け行政様式・鑑文書を見やすく表示し、**印刷 / PDF保存** および **XML原文** 切替に対応します。
- **CSV明細検索＆ZIPファイル一覧**: Shift-JIS（CP932）/ UTF-8 の CSV 明細を文字化けなく自動デコードしてリアルタイム検索でき、ZIP 内の全添付ファイルを個別に保存できます。
- **オフライン独立 ZIP ビューア**: ポップアップから `viewer.html` を開けば、e-Gov に接続しなくてもローカルの `.zip` 通知ファイルをドラッグ＆ドロップで閲覧できます。
- **8言語UI対応**: English、日本語、Tiếng Việt、中文、한국어、Italiano、Español、Português に対応（ブラウザ言語の自動検出または手動切替）。
- **プライバシー・セキュリティ設計**:
  - すべてブラウザのメモリ内で完結し、外部サーバーへの送信やディスクへの文書永続保存は一切行いません（タブを閉じるか30分間操作がないとメモリから自動消去されます）。
  - 整形済み HTML は厳格なホワイトリスト方式のサニタイザー（[`extension/lib/html_sanitizer.js`](../extension/lib/html_sanitizer.js)）でスクリプト除去後、サンドボックス `iframe`（`allow-scripts` 無効）で表示します。
  - XML 電子署名（`XMLDSig`）が含まれる文書では未検証である旨の注意バナーを表示します。
- **ポータル互換モード（任意設定）**: Chrome 上で `shinsei.e-gov.go.jp` を快適に利用できるよう、ポップアップの設定タブから切り替え可能な互換モード（バージョン自動確認・カスタム設定対応）を備えています。

---

## スクリーンショット

| ワンクリック表示＆鑑文書プレビュー | 様式XML整形表示＆PDF保存 |
| :---: | :---: |
| ![One-Click View & Cover Letter](../store-assets/01-one-click-view-and-cover-letter-1280x800.png) | ![Formatted XML & PDF](../store-assets/02-formatted-xml-and-pdf-1280x800.png) |

| CSVテーブル検索＆ZIPファイル一覧 | 互換設定＆8言語ポップアップ |
| :---: | :---: |
| ![CSV Table & ZIP Files](../store-assets/03-csv-table-and-zip-files-1280x800.png) | ![Portal Compatibility & Popup](../store-assets/04-portal-compatibility-and-popup-1280x800.png) |

| オフライン独立 ZIP ビューア |
| :---: |
| ![Standalone Offline ZIP Viewer](../store-assets/05-offline-zip-viewer-1280x800.png) |

---

## インストール方法（デベロッパーモード）

Chrome Web Store 公開前でも、Google Chrome（または Edge / Brave などの Chromium 系ブラウザ）へ直接読み込んで利用できます：

1. このリポジトリを取得します：
   ```bash
   git clone https://github.com/automize/e-gov-viewer-extension.git
   ```
2. Chrome で **`chrome://extensions/`** を開きます。
3. 右上の **デベロッパー モード（Developer mode）** トグルをオンにします。
4. 左上の **パッケージ化されていない拡張機能を読み込む（Load unpacked）** をクリックし、リポジトリ内の [`extension/`](../extension) フォルダ（`manifest.json` があるディレクトリ）を選択します。
5. 一覧に **e-Gov Notice Downloader & Viewer** が表示され、スイッチが **オン** になっていることを確認します。

![Chromeデベロッパーモードでの読み込み手順](../store-assets/install-developer-mode.png)

> **ヒント:** 拡張機能アイコンをツールバーにピン留めしておくと、サイドバー開閉・独立 ZIP ビューア・互換設定・言語切替に素早くアクセスできます。

---

## 使い方

1. **`https://shinsei.e-gov.go.jp/`** にアクセスして通常通りログインします（互換設定はデフォルトで有効です）。
2. **電子送達** または **公文書** の詳細画面で追加された **表示 / View** ボタン（または標準のダウンロードボタン）をクリックすると、右側サイドバーに `.zip` 内容が即時展開されます。
3. **様式タブ**、**鑑文書**、**CSV明細**（キーワード絞り込み対応）、**ファイル一覧** を切り替えたり、**拡大表示** や **印刷 / PDF保存** を利用できます。
4. すでに PC に保存済みの `.zip` を開く場合は、ツールバーの拡張機能アイコン → **新しいタブでZIPビューアを開く** からファイルをドロップしてください。

---

## 構成とテスト

```bash
npm test
```

外部依存ライブラリなしの Node.js 標準 `node:test` でサニタイザー・ZIP デコード・Manifest/プライバシー要件を検証できます。

---

## 免責事項

本拡張機能は非公式のコミュニティツールであり、デジタル庁および e-Gov 公式とは関係ありません。XML 電子署名（`XMLDSig`）の検証機能は備えていないため、法的効力や真正性の確認には e-Gov 公式ツールをご使用ください。
