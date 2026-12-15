# BLOCKERS

| Ngày | Việc | Bị chặn bởi | Fallback | Trạng thái |
|---|---|---|---|---|
| 2026-12-08 | W2: audio đề giấy không map được theo tên file | B mock3 (`1-01..2-63`, 63 số), C mock3 (64 số), B mock4/mock5, C mock4 (`001..071` đánh số liên tục) ≠ 50 câu | `segments.json` ghi `method: "unmatched"` + lý do; cần người/agent nghe đối chiếu với `transcripts.json` để lập bảng map | mở |
| 2026-12-09 | OCR trang ảnh | Đã cài Tesseract 5.4 + chi_tra, OCR 761 trang (median độ tin cậy 54). Codex đối chiếu cả 77 câu OCR với ảnh gốc: 77/77 sai chữ → loại hết | Đã làm (Phase 1f–1h): mọi câu không dùng được chữ hiển thị ảnh cắt trang gốc, 934 câu ảnh đã kiểm vào ngân hàng, không còn ảnh trượt kiểm | xong |
