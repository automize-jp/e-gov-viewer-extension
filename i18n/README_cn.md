# e-Gov Notice Downloader & Viewer

[English](../README.md) | [日本語](README_ja.md) | [Tiếng Việt](README_vi.md) | **中文** | [한국어](README_kr.md) | [Italiano](README_it.md) | [Español](README_es.md) | [Português](README_pt.md)

[![Version](https://img.shields.io/badge/version-1.0.0-14b8a6.svg)](../extension/manifest.json)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-2563eb.svg)](../extension/manifest.json)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-0f172a.svg)](../package.json)

![e-Gov Notice Downloader & Viewer 横幅](../store-assets/promo-marquee-1400x560.png)

一款专为 **`shinsei.e-gov.go.jp`** 打造的轻量级、隐私优先的 Chrome 扩展程序（Manifest V3），无需切换到独立的桌面查看器或受限于弹窗拦截，即可直接在 Chrome 中下载并预览日本 e-Gov 电子送达通知（`電子送達`）与官方公文（`公文書`）。

---

## 核心功能

- **一键查看与无弹窗直接下载**：在通知详情页注入 **View（查看）** 按钮，页面内直接拉取 `.zip`、自动确认 `取得済` 状态，并在右侧边栏即时展开内容。
- **内置 XSLT 与封面信（`鑑`）渲染器**：纯本地解析压缩包内的 `.xsl` 样式表（支持 Store 与 Deflate 格式），还原日本行政文书排版，支持 **打印 / 保存 PDF** 与 **原始 XML** 切换。
- **交互式 CSV 表格与 ZIP 文件浏览器**：自动识别并解码 Shift-JIS（CP932）/ UTF-8 编码的 CSV 明细表，支持实时筛选搜索以及单个附件下载。
- **离线独立 ZIP 查看器**：可随时从扩展弹窗打开 `viewer.html`，无需访问 `shinsei.e-gov.go.jp`，直接拖放本地 `.zip` 通知包即可查看。
- **8 种语言界面**：支持 English、日本語、Tiếng Việt、中文、한국어、Italiano、Español、Português（支持自动检测或手动切换）。
- **隐私与安全设计**：
  - 100% 浏览器内存本地处理——不连接外部服务器，不将通知文档持久化写入磁盘（关闭标签页或闲置 30 分钟后自动清空内存）。
  - XSLT 渲染结果经严格白名单过滤（[`extension/lib/html_sanitizer.js`](../extension/lib/html_sanitizer.js)）后放入沙箱 `iframe`（禁用 `allow-scripts`）展示。
  - 若文档包含 XML 数字签名（`XMLDSig`），页面将显示明确的未验证提示横幅。
- **门户兼容模式（可选）**：在弹窗设置中内置 e-Gov 浏览器兼容选项（支持自动版本同步与自定义 User-Agent），帮助 `shinsei.e-gov.go.jp` 在 Chrome 中稳定运行。

---

## 界面预览

| 一键查看与封面信（`鑑`）预览 | 排版 XML 表单与 PDF 导出 |
| :---: | :---: |
| ![One-Click View & Cover Letter](../store-assets/01-one-click-view-and-cover-letter-1280x800.png) | ![Formatted XML & PDF](../store-assets/02-formatted-xml-and-pdf-1280x800.png) |

| CSV 表格检索与 ZIP 文件列表 | 兼容模式与 8 语言弹窗 |
| :---: | :---: |
| ![CSV Table & ZIP Files](../store-assets/03-csv-table-and-zip-files-1280x800.png) | ![Portal Compatibility & Popup](../store-assets/04-portal-compatibility-and-popup-1280x800.png) |

| 独立离线 ZIP 查看器 |
| :---: |
| ![Standalone Offline ZIP Viewer](../store-assets/05-offline-zip-viewer-1280x800.png) |

---

## 开发者模式安装指南

在 Chrome 网上应用店审核完成前，您可以按以下步骤直接加载本地扩展：

1. 克隆或下载本仓库：
   ```bash
   git clone https://github.com/automize/e-gov-viewer-extension.git
   ```
2. 在 Chrome 中打开 **`chrome://extensions/`**。
3. 打开右上角的 **开发者模式（Developer mode）** 开关。
4. 点击左上角的 **加载已解压的扩展程序（Load unpacked）**，选择仓库中的 [`extension/`](../extension) 目录（包含 `manifest.json` 的文件夹）。
5. 确认列表中出现 **e-Gov Notice Downloader & Viewer** 且开关处于 **开启** 状态。

![在 Chrome 开发者模式下加载扩展](../store-assets/install-developer-mode.png)

> **提示：** 建议将扩展图标固定到 Chrome 工具栏，方便随时切换侧边栏、打开独立 ZIP 查看器、调整兼容设置或切换语言。

---

## 使用方法

1. 访问 **`https://shinsei.e-gov.go.jp/`** 并正常登录（默认已启用兼容模式）。
2. 打开任意 **電子送達** 或 **公文書** 详情页，点击注入的 **View** 按钮（或原下载按钮），右侧边栏将立即显示 `.zip` 内容。
3. 在 **表单视图**、**封面信（`鑑`）**、**CSV 表格**（支持关键字筛选）和 **文件列表** 之间切换，或点击 **放大弹窗** 与 **打印 / 保存 PDF**。
4. 如需离线查看已下载的 `.zip` 文件，请点击工具栏扩展图标 → **在新标签页打开 ZIP 查看器**，然后拖放文件即可。

---

## 测试

```bash
npm test
```

使用 Node.js 内置 `node:test` 运行零依赖测试套件。

---

## 免责声明

本扩展为非官方社区工具，与日本数字厅及 e-Gov 官方无任何关联。本工具**不**验证 XML 数字签名（`XMLDSig`），如需核验文书的法律效力或完整性，请务必使用 e-Gov 官方工具。
