# e-Gov Notice Downloader & Viewer

[English](../README.md) | [日本語](README_ja.md) | [Tiếng Việt](README_vi.md) | [中文](README_cn.md) | **한국어** | [Italiano](README_it.md) | [Español](README_es.md) | [Português](README_pt.md)

[![Version](https://img.shields.io/badge/version-1.0.0-14b8a6.svg)](../extension/manifest.json)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-2563eb.svg)](../extension/manifest.json)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-0f172a.svg)](../package.json)

![e-Gov Notice Downloader & Viewer 배너](../store-assets/promo-marquee-1400x560.png)

**`shinsei.e-gov.go.jp`** 용 경량·프라이버시 중심 Chrome 확장 프로그램(Manifest V3)입니다. 별도의 데스크톱 뷰어로 전환하거나 팝업 차단에 막히지 않고 Chrome 내부에서 바로 e-Gov 전자송달(`電子送達`) 및 공문서(`公文書`) `.zip` 파일을 다운로드하고 미리 볼 수 있습니다.

---

## 주요 기능

- **원클릭 보기 및 팝업 없는 직접 다운로드**: 통지 페이지에 **View** 버튼을 추가하여 페이지 내에서 `.zip` 을 바로 받아 `取得済` 상태를 자동 확인하고 오른쪽 사이드바에 즉시 표시합니다.
- **내장 XSLT 및 표지 문서(`鑑`) 렌더러**: 동봉된 `.xsl` 스타일시트를 로컬에서 처리(Store/Deflate ZIP 모두 지원)하여 일본 행정 서식과 표지 문서를 깔끔하게 렌더링하며 **인쇄 / PDF 저장** 및 **원본 XML** 전환을 지원합니다.
- **대화형 CSV 표 및 ZIP 탐색기**: Shift-JIS(CP932) / UTF-8 CSV 첨부 파일을 자동 감지·디코딩하고 실시간 행 필터링과 개별 파일 다운로드를 제공합니다.
- **오프라인 독립 실행 ZIP 뷰어**: 팝업에서 `viewer.html` 을 열어 e-Gov 사이트에 접속하지 않고도 PC의 `.zip` 파일을 드래그 앤 드롭으로 확인할 수 있습니다.
- **8개 언어 UI 지원**: English, 日本語, Tiếng Việt, 中文, 한국어, Italiano, Español, Português 지원.
- **프라이버시 및 보안 설계**:
  - 100% 브라우저 메모리 내 로컬 처리 — 외부 서버 전송이나 디스크 영구 저장 없음(탭 종료 또는 30분 유휴 시 자동 삭제).
  - 렌더링된 HTML은 엄격한 허용 목록 정화기([`extension/lib/html_sanitizer.js`](../extension/lib/html_sanitizer.js))를 거친 뒤 `allow-scripts` 가 비활성화된 샌드박스 `iframe` 에 격리됩니다.
  - XML 전자서명(`XMLDSig`) 포함 시 미검증 안내 배너를 표시합니다.
- **포털 호환 모드(선택 사항)**: `shinsei.e-gov.go.jp` 가 Chrome에서 원활하게 동작하도록 팝업 설정 탭에서 켜고 끌 수 있는 호환 모드(자동 버전 확인 및 사용자 지정 UA 지원)를 제공합니다.

---

## 스크린샷

| 원클릭 보기 및 표지 문서(`鑑`) | 서식 XML 보기 및 PDF 저장 |
| :---: | :---: |
| ![One-Click View & Cover Letter](../store-assets/01-one-click-view-and-cover-letter-1280x800.png) | ![Formatted XML & PDF](../store-assets/02-formatted-xml-and-pdf-1280x800.png) |

| CSV 표 검색 및 ZIP 파일 목록 | 포털 호환 모드 및 8개 언어 팝업 |
| :---: | :---: |
| ![CSV Table & ZIP Files](../store-assets/03-csv-table-and-zip-files-1280x800.png) | ![Portal Compatibility & Popup](../store-assets/04-portal-compatibility-and-popup-1280x800.png) |

| 오프라인 독립 ZIP 뷰어 |
| :---: |
| ![Standalone Offline ZIP Viewer](../store-assets/05-offline-zip-viewer-1280x800.png) |

---

## 개발자 모드 설치 방법

Chrome 웹 스토어 심사 완료 전에도 Chrome(또는 Edge/Brave 등 Chromium 기반 브라우저)에서 직접 불러와 사용할 수 있습니다:

1. 저장소를 복제하거나 다운로드합니다:
   ```bash
   git clone https://github.com/automize/e-gov-viewer-extension.git
   ```
2. Chrome에서 **`chrome://extensions/`** 로 이동합니다.
3. 오른쪽 상단의 **개발자 모드(Developer mode)** 스위치를 켭니다.
4. 왼쪽 상단의 **압축해제된 확장 프로그램을 로드합니다(Load unpacked)** 버튼을 클릭하고 저장소 내 [`extension/`](../extension) 폴더(`manifest.json` 이 있는 폴더)를 선택합니다.
5. 목록에 **e-Gov Notice Downloader & Viewer** 가 표시되고 활성화(**On**)되어 있는지 확인합니다.

![Chrome 개발자 모드에서 확장 프로그램 로드](../store-assets/install-developer-mode.png)

> **팁:** 확장 프로그램 아이콘을 툴바에 고정하면 사이드바 토글, 독립 ZIP 뷰어, 호환 설정, 언어 전환에 빠르게 접근할 수 있습니다.

---

## 사용 방법

1. **`https://shinsei.e-gov.go.jp/`** 에 접속해 평소처럼 로그인합니다(기본적으로 호환 모드가 활성화되어 있습니다).
2. **전자송달(`電子送達`)** 또는 **공문서(`公文書`)** 상세 페이지에서 추가된 **View** 버튼(또는 다운로드 버튼)을 클릭하면 오른쪽 사이드바에 `.zip` 내용이 바로 열립니다.
3. **서식 탭**, **표지 문서(`鑑`)**, **CSV 표**(실시간 검색), **파일 목록** 을 전환하거나 **확대 보기** / **인쇄 · PDF 저장** 을 사용합니다.
4. 이미 저장된 `.zip` 파일을 오프라인으로 보려면 확장 아이콘 → **새 탭에서 ZIP 뷰어 열기** 로 파일을 끌어다 놓으세요.

---

## 테스트

```bash
npm test
```

외부 패키지 없이 Node.js 기본 `node:test` 로 테스트를 실행합니다.

---

## 면책 조항

이 확장 프로그램은 비공식 커뮤니티 도구이며 일본 디지털청 및 e-Gov와 무관합니다. XML 전자서명(`XMLDSig`)은 검증하지 않으므로 법적 효력 확인에는 반드시 공식 e-Gov 도구를 사용하세요.
