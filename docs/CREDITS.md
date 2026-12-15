# Ghi công & giấy phép dữ liệu

## Nội dung đề thi

- **Nguồn:** 國家華語測驗推動工作委員會 (SC-TOP) — <https://tocfl.edu.tw/tocfl/>
  160 file đề mẫu (PDF, MP3, XLSX) tải ngày 2026-12-15; danh sách URL + sha256 ở `data/sources.json`.
- **Điều kiện của SC-TOP:** 「本題庫版權為華測會所有，僅供學習使用，不可作為營利用途。」
  (Bản quyền thuộc SC-TOP, chỉ dùng để học, không dùng cho mục đích thương mại.)
- **Trạng thái trong repo:** chủ repo yêu cầu đưa toàn bộ nội dung vào repo để dùng offline. Các file đề/audio/hình sau khi xử lý nằm ở `app/public/data/` và `app/public/media/`; **không** nằm trong giấy phép MIT của mã nguồn. Nếu đưa repo lên công khai, tự cân nhắc rủi ro bị takedown theo yêu cầu của SC-TOP.
- Không có câu hỏi/đáp án/lời thoại nào do AI tự viết. Mọi câu đều trích từ file gốc.

## Từ điển

- **CVDICT** — <https://github.com/ph0ngp/CVDICT> (Phong Phan), giấy phép **CC BY-SA 4.0**, chuyển ngữ từ **CC-CEDICT** (© 1997-1998 Paul Andrew Denisowski).
  `data/vocab.json` là tập con các từ xuất hiện trong đề (9.695 từ), giữ nguyên định nghĩa tiếng Việt, phân phối theo CC BY-SA 4.0.
  Bản gốc đầy đủ: `data/CVDICT.u8` (không bắt buộc để chạy app).

## Dịch máy

- Model dịch: **Argos Translate** / Opus-MT (`zt→en`, `en→vi`), MIT.
- Chạy batch bằng **CTranslate2** (MIT). Bản dịch lưu trong `data/translations.json` (2.331 câu có bản dịch).

## Mã nguồn & thư viện

- Next.js 15, React 19 (MIT) · Tailwind CSS v4 (MIT) · lucide-react (ISC) · ts-fsrs (MIT) · pinyin-pro (MIT) · opencc-js (Apache-2.0) · Capacitor (MIT) · PyMuPDF (AGPL-3.0, chỉ dùng trong pipeline offline, không phân phối trong app) · pypdf/pdfplumber (BSD) · openpyxl (MIT).
- Phát triển ban đầu: repo `tocfl-cat` (MIT).
