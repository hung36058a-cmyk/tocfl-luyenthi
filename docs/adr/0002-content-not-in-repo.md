# ADR 0002 — Nội dung đề không nằm trong repo public

- Trạng thái: chấp nhận (2026-12-08)

## Bối cảnh
Đề mô phỏng TOCFL thuộc bản quyền đơn vị ra đề. Được tải công khai không có nghĩa được phân phối lại.

## Quyết định
- Không commit PDF/audio (luật cứng) và **không commit text câu hỏi/đáp án**.
- Commit: script tải, `data/sources.json` (URL + sha256 kỳ vọng), `data/manifest.meta.json` (id, nguồn, hash, band, level, section, tag, verified — không stem/options/answer).
- `data/manifest.json` đầy đủ sinh ra trên máy người dùng bằng `npm run bank`.
- Demo công khai (nếu có) chỉ chạy với manifest rỗng + video/ảnh chụp màn hình.

## Hệ quả
- Người khác clone vẫn dựng được đúng ngân hàng (hash khớp) mà repo không phát tán đề.
- Nếu sau này có văn bản cho phép phân phối lại, đổi ADR này.
