# e-Gov Notice Downloader & Viewer

[English](../README.md) | [日本語](README_ja.md) | **Tiếng Việt** | [中文](README_cn.md) | [한국어](README_kr.md) | [Italiano](README_it.md) | [Español](README_es.md) | [Português](README_pt.md)

[![Version](https://img.shields.io/badge/version-1.0.0-14b8a6.svg)](../extension/manifest.json)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-2563eb.svg)](../extension/manifest.json)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-0f172a.svg)](../package.json)

![e-Gov Notice Downloader & Viewer Banner](../store-assets/promo-marquee-1400x560.png)

Tiện ích Chrome (Manifest V3) nhẹ và ưu tiên quyền riêng tư cho **`shinsei.e-gov.go.jp`**, giúp tải trực tiếp và xem trước thông báo điện tử (`電子送達`) cũng như công văn (`公文書`) e-Gov ngay trong Chrome — không cần mở trình xem rời bên ngoài và không bị chặn popup tải xuống.

---

## Tính năng nổi bật

- **Xem một chạm & tải trực tiếp không popup**: Thêm nút **Xem / View** bên cạnh nút tải trên e-Gov, tự tải gói `.zip` ngay trong trang, tự động xác nhận trạng thái đã nhận `取得済` và mở nội dung tức thì ở Sidebar bên phải.
- **Render XSLT & Thư kèm (`鑑`) tích hợp sẵn**: Tự phân tích stylesheet `.xsl` đính kèm ngay trên trình duyệt (hỗ trợ cả ZIP Store & Deflate) để hiển thị mẫu biểu hành chính Nhật Bản rõ ràng, kèm nút **In / Lưu PDF** và chuyển đổi **XML gốc**.
- **Bảng CSV tương tác & Trình duyệt file ZIP**: Tự động nhận diện và giải mã bảng CSV Shift-JIS (CP932) / UTF-8 không lỗi font, hỗ trợ lọc dòng tức thì và tải lẻ từng file trong gói ZIP.
- **Trình xem ZIP ngoại tuyến độc lập**: Mở `viewer.html` từ popup để kéo-thả file `.zip` thông báo e-Gov trên máy mà không cần truy cập `shinsei.e-gov.go.jp`.
- **Hỗ trợ 8 ngôn ngữ**: English, 日本語, Tiếng Việt, 中文, 한국어, Italiano, Español và Português (tự nhận diện theo trình duyệt hoặc chọn thủ công).
- **Thiết kế đặt quyền riêng tư & bảo mật lên hàng đầu**:
  - Xử lý 100% cục bộ trong bộ nhớ trình duyệt — không gửi dữ liệu ra máy chủ ngoài, không lưu gói tài liệu xuống đĩa (tự động xóa khi đóng tab hoặc sau 30 phút không thao tác).
  - HTML sau khi render XSLT được làm sạch qua whitelist nghiêm ngặt ([`extension/lib/html_sanitizer.js`](../extension/lib/html_sanitizer.js)) và cách ly trong `iframe` sandbox (tắt `allow-scripts`).
  - Luôn hiển thị cảnh báo chưa xác minh chữ ký số mỗi khi tài liệu có `XMLDSig`.
- **Chế độ tương thích cổng e-Gov (Tùy chọn)**: Tích hợp cấu hình tương thích trình duyệt cho `shinsei.e-gov.go.jp` trong tab Cài đặt của popup (tự kiểm tra phiên bản mới và cho phép tùy chỉnh chuỗi User-Agent khi cần).

---

## Ảnh chụp màn hình

| Xem một chạm & Thư kèm (`鑑`) | Biểu mẫu XML định dạng & Xuất PDF |
| :---: | :---: |
| ![One-Click View & Cover Letter](../store-assets/01-one-click-view-and-cover-letter-1280x800.png) | ![Formatted XML & PDF](../store-assets/02-formatted-xml-and-pdf-1280x800.png) |

| Lọc bảng CSV & Danh sách file ZIP | Chế độ tương thích & Popup 8 ngôn ngữ |
| :---: | :---: |
| ![CSV Table & ZIP Files](../store-assets/03-csv-table-and-zip-files-1280x800.png) | ![Portal Compatibility & Popup](../store-assets/04-portal-compatibility-and-popup-1280x800.png) |

| Trình xem ZIP độc lập ngoại tuyến |
| :---: |
| ![Standalone Offline ZIP Viewer](../store-assets/05-offline-zip-viewer-1280x800.png) |

---

## Cài đặt từ Developer Mode

Trong khi chờ duyệt trên Chrome Web Store, bạn có thể nạp trực tiếp extension vào Google Chrome (hoặc trình duyệt Chromium như Edge/Brave):

1. Clone hoặc tải mã nguồn về máy:
   ```bash
   git clone https://github.com/automize/e-gov-viewer-extension.git
   ```
2. Mở Chrome và truy cập **`chrome://extensions/`**.
3. Bật công tắc **Developer mode** (Chế độ dành cho nhà phát triển) ở góc trên bên phải.
4. Bấm **Load unpacked** (Tải tiện ích đã giải nén) ở góc trên bên trái và chọn thư mục [`extension/`](../extension) bên trong repo (thư mục chứa `manifest.json`).
5. Xác nhận **e-Gov Notice Downloader & Viewer** xuất hiện trong danh sách và đang ở trạng thái **Bật**.

![Hướng dẫn bật Developer mode và Load unpacked](../store-assets/install-developer-mode.png)

> **Mẹo:** Ghim biểu tượng extension lên thanh công cụ Chrome để mở nhanh **Sidebar**, **Trình đọc ZIP độc lập**, **cài đặt tương thích** và **chuyển đổi ngôn ngữ**.

---

## Hướng dẫn sử dụng

1. Truy cập **`https://shinsei.e-gov.go.jp/`** và đăng nhập bình thường (chế độ tương thích cổng e-Gov được bật mặc định).
2. Mở trang chi tiết **Thông báo điện tử (`電子送達`)** hoặc **Công văn (`公文書`)**, bấm nút **Xem / View** được gắn thêm (hoặc nút tải xuống mặc định) để mở ngay gói `.zip` trong Sidebar bên phải.
3. Chuyển đổi giữa các tab **Biểu mẫu chính**, **Thư kèm (`鑑`)**, **Bảng CSV** (lọc dữ liệu trực tiếp) và **Tệp**, hoặc bấm **Mở rộng** / **In / Lưu PDF**.
4. Để xem file `.zip` đã tải sẵn trên máy, bấm biểu tượng extension → **Mở trình đọc ZIP trong tab mới** rồi kéo-thả file vào.

---

## Kiểm thử

```bash
npm test
```

Chạy bộ test thuần Node.js (`node:test`, không cần cài thêm thư viện ngoài).

---

## Tuyên bố miễn trừ trách nhiệm

Đây là công cụ cộng đồng không chính thức, không liên kết với Cơ quan Kỹ thuật số Nhật Bản hay hệ thống e-Gov. Extension **không** xác minh chữ ký số XML (`XMLDSig`); hãy luôn sử dụng công cụ chính thức của e-Gov khi cần kiểm tra giá trị pháp lý của tài liệu.
