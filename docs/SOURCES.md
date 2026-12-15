# SOURCES

W1 điền. Mỗi nguồn: tên, URL, band, loại (PDF/audio), điều kiện sử dụng (trích nguyên văn ngắn + link), ngày kiểm tra, trạng thái (ok/blocked).

Danh sách từng file (URL, band, kind, sha256) nằm ở `data/sources.json`; nhật ký tải ở `data/raw/fetch-log.jsonl` (không commit). Chạy lại: `python -m pipeline.harvest` từ gốc repo.

## Điều kiện sử dụng

- Đơn vị phát hành: 國家華語測驗推動工作委員會 (SC-TOP), https://tocfl.edu.tw/tocfl/
- Trích nguyên văn (trang tab 題庫, mục 5): 「本題庫版權為華測會所有，僅供學習使用，不可作為營利用途。」 — https://tocfl.edu.tw/tocfl/index.php/exam/test/page/1?pressBtn=(%E9%A1%8C%E5%BA%AB)
  - Nghĩa: bản quyền thuộc SC-TOP, chỉ dùng để học, không dùng mục đích thương mại.
- Trang đề giấy ghi: 「本會免費提供模擬試題，歡迎下載各等級題目及音檔。」 (miễn phí tải đề và audio mọi cấp) — https://tocfl.edu.tw/tocfl/index.php/exam/test/page/1
- Không thấy điều khoản nào cho phép **phân phối lại**. Trang 隱私權聲明 (https://tocfl.edu.tw/tocfl/index.php/announ) chỉ nói về dữ liệu cá nhân, không nói về bản quyền nội dung.
- Kết luận: dùng cá nhân để học, phi thương mại → phù hợp. Không đưa file/text đề vào repo (giữ ADR 0002).

## Nguồn

| Nguồn | URL | Band | Loại | Điều kiện | Ngày | Trạng thái |
|---|---|---|---|---|---|---|
| SC-TOP 模擬試題 — đề giấy 聽力/閱讀 第1–5輯 (bản phồn thể; Band A lấy bản 中英) | https://tocfl.edu.tw/tocfl/index.php/exam/test/page/1?pressBtn=(%E9%A1%8C%E6%9C%AC) | A, B, C (C không có 第5輯) | pdf (đề, đáp án, văn bản nghe, bảng quy đổi điểm), audio (`.rar` chứa mp3) | 「僅供學習使用，不可作為營利用途」 (xem trên) | 2026-12-08 | ok |
| SC-TOP 模擬試題 — đề dạng ngân hàng 題庫 (từ 2024, theo dạng câu CAT) | https://tocfl.edu.tw/tocfl/index.php/exam/test/page/1?pressBtn=(%E9%A1%8C%E5%BA%AB) | A, B, C | archive (`_T.rar` đề phồn thể, `_Listening Script.rar`), audio (`_MP3.rar`), xlsx (đáp án) | 「本題庫版權為華測會所有，僅供學習使用，不可作為營利用途。」 | 2026-12-08 | ok |
| Âm thanh trực tuyến `eapi.sc-top.org.tw/video/NABC.php` | https://eapi.sc-top.org.tw/video/NABC.php?lv=A5&lang=AE | A | audio (phát trực tuyến) | như trên | 2026-12-08 | bỏ qua — trùng nội dung file `.rar` tải về |
| 華語文能力測驗模擬題庫網 (淡江大學製作) | liên kết trên trang 題本 | — | web | do 淡江大學 quản lý, không phải file tải | 2026-12-08 | bỏ qua — nền tảng web, không phải file công bố |

Không lấy: bản giản thể (`_s`, `_S`), bản các ngôn ngữ khác của Band A (ja/ko/fr/spa/ger/tha/vie/id — chỉ khác phần hướng dẫn), 準備級 Novice, CCCC, mẫu phiếu trả lời trống, trang hướng dẫn đa ngữ.

## Tổng kết lần chạy 2026-12-08

- Dò được 160 URL (Band A/B/C), tải 160/160 thành công (HTTP 200), 0 lỗi, 0 bị chặn. Tổng 3.275.366.216 byte; 156 file khác nhau (4 cặp URL trùng nội dung, cùng sha256).
- Đề giấy: A 33 pdf + 5 audio, B 35 pdf + 5 audio, C 28 pdf + 4 audio.
- Ngân hàng 題庫: A 13 archive + 4 audio + 9 xlsx, B 6 + 2 + 4, C 6 + 2 + 4.
- URL trùng nội dung: `Table4_*_A.pdf` = `Table5_*_A.pdf` (nghe và đọc), `3_rd_mock3_test_BandC_answer.pdf` = `rd_mock3_test_BandC_answer.pdf`, `3_Table3_Reading_C.pdf` = `mock/Table3_Reading_C.pdf`.
- Lưu ý cho W2: 6 file đuôi `.rar` thật ra là ZIP (`mock2_*_mp3*.rar`, `mock3_*_mp3*.rar`); số còn lại là RAR thật. Đáp án đề ngân hàng ở dạng `.xlsx`.
- Chạy lại lần 2: 0 file tải lại (~2 giây).
