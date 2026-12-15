# PROGRESS

## Phase 0 — 2026-12-08
- Tạo repo, khung thư mục, .gitignore (chặn PDF/audio/raw), LICENSE MIT, item.schema.json.
- Docs: BRAINSTORM, ADR 0001–0003, DECISIONS, LICENSE-NOTES, SOURCES (rỗng), BLOCKERS, WORKERS.
- Số item: 0 (chưa chạy pipeline).
- Tiếp theo: Phase 1 (W1 → W2 → W3), W4 chạy song song.

## Phase 2 (W4) — 2026-12-08
- cat-engine: 3PL, EAP 61 điểm, chọn câu Fisher có ràng buộc + top-5, dừng SE<0.3/40 câu/giờ. 14/14 test pass, tsc sạch.
- Simulation 200 thí sinh (bank giả lập số học): RMSE 0.29 ở mọi cấu hình; trung bình 17 câu với tham số đúng, 29–30 câu với tham số cold-start. Chi tiết: docs/methodology.md.
- Chưa chạy trên bank thật (chưa có manifest.meta.json).

## Phase 1a (W1) — 2026-12-08
- 160 URL chính thức SC-TOP (đề giấy 第1–5輯 + 題庫 2024), tải 160/160, 0 bị chặn, 156 file khác nhau, 3.275.366.216 byte (gitignored).
- 6 file đuôi .rar thật ra là ZIP. Điều kiện: chỉ dùng học tập, phi thương mại, không cho phân phối lại → ADR 0002 giữ nguyên.
- pytest harvest 3/3 pass. Chưa có lint (máy không có ruff).

## Phase 1b (W2) — 2026-12-08
- Giải nén 47 archive (0 đường dẫn nguy hiểm), 2.378 PDF, 3.193 trang render PNG.
- 3.063 câu tách được: 2.187 ok, 876 uncertain (ảnh, lựa chọn bằng hình, không nhãn). Không điền bù câu nào.
- 3.770 đáp án (28 PDF + 17 xlsx), 4 lỗi in số ở key Band A bị loại. Transcript: 1.836 câu.
- Audio: 1.623 đoạn map theo tên file, 250 câu unmatched (5 đề giấy B/C).
- Chặn: 761 trang chỉ có ảnh cần OCR (Tesseract chưa cài). pytest pipeline 19/19 pass.

## Phase 1c (W3) — 2026-12-09
- Ngân hàng: 1.451 item (A: 160 nghe / 117 đọc; B: 430 / 241; C: 290 / 213). Loại 1.612 (864 parse uncertain, 322 trùng, 250 không audio, 98 bản đề trùng, 48 đoạn văn là ảnh, 30 mất chỗ trống).
- QA (a): 0 lỗi; pytest 25/25; validator TS 3/3. manifest.meta.json không chứa nội dung đề.
- QA (b): 141 item đối chiếu ảnh trang gốc, 0 sai sau 3 lần sửa builder → verified=true; 1.310 item còn verified=false.
- 322 cặp trùng đề giấy/題庫 có đáp án khớp nhau (kiểm chéo độc lập).
- Còn: 5 lỗi parser W3 báo lại, OCR 761 trang chờ cài Tesseract.

## Phase 3 (W5) — 2026-12-09
- App Next.js 15 + SQLite/Drizzle: /exam chạy CAT trong trình duyệt, autosave localStorage + DB, resume đúng câu, Nộp/Dừng chốt θ±SE vào history, trang chủ hiện điểm hiện tại + Tiếp tục, PWA cache audio.
- Seed thật: 1.451 item (141 verified). Route audio chặn path traversal.
- Test: e2e Playwright 2/2, cat-engine 14/14, item-bank 3/3; tsc + lint sạch.
- Còn: offline chỉ cache audio; câu điền chỗ trống trong 題庫 không rõ chỗ trống nào; chưa nghe thử audio thật trên trình duyệt.

## Phase 1d (W2 vòng 2) — 2026-12-09
- Sửa 5 lỗi parser + ghép audio 5 đề giấy theo thứ tự file (method sequence, kiểm bằng số file + thời lượng).
- Ngân hàng: 1.451 → 1.824 item (A 160/143, B 464/370, C 401/286 nghe/đọc). Loại 1.612 → 1.239; không còn câu nghe thiếu audio.
- verified: 141 → 137 (4 item đổi nội dung sau khi sửa parser nên mất dấu verified, cần đối chiếu lại).
- QA check 0 lỗi; pytest 36/36. Chưa nghe thử audio ghép theo thứ tự.

## Phase 4 (W6) — 2026-12-09
- /dashboard: θ tổng ± SE → band, θ theo tag + thanh tin cậy, top 3 lỗ hổng (n ≥ 3), heatmap band × section, timeline snapshot, sổ lỗi.
- /review: ôn câu sai theo FSRS (ts-fsrs), chọn lý do cố định. /history/[id]: từng câu, thời gian, b, Δθ.
- Test: app unit 6/6, e2e 3/3, cat-engine 14/14, item-bank 3/3; tsc + lint sạch.

## Phase 5 (W7 + lead) — 2026-12-09
- README (EN + phần tiếng Việt), CONTRIBUTING, 4 ảnh chụp chỉ dùng dữ liệu giả TEST ITEM, kiểm 26 link tương đối đều tồn tại.
- Lead sửa: thêm jsonschema vào requirements; tìm 7z qua PATH; commit data/verification.jsonl (chỉ id + cờ, không nội dung) để clone mới giữ 137 verified; nhãn đổi thành "chưa đối chiếu bản gốc" (người kiểm là agent AI, không phải người); thêm CI GitHub Actions (test, validate meta, pytest, lint).
- Chưa chạy thử trên máy sạch; CI chưa chạy vì repo chưa push.

## Phase 1e (OCR, Codex + lead) — 2026-12-09
- Cài Tesseract 5.4 + chi_tra. OCR 761 trang ảnh: median độ tin cậy 54; 482 trang dưới 80 → câu trên đó bị đánh dấu uncertain.
- 77 câu đọc qua được ngưỡng; Codex (chỉ đọc) đối chiếu cả 77 với ảnh gốc: 77/77 sai chữ → loại hết (DECISIONS #43). Ngân hàng giữ nguyên 1.824 item, 137 verified.
- pytest 42/42, QA check 0 lỗi. Kết luận: OCR Tesseract không đủ chính xác cho đề phồn thể này; câu chỉ có ảnh cần hiển thị ảnh trang gốc thay vì OCR.

## Phase 1f (câu hình bằng ảnh cắt trang gốc, Codex W8 + lead) — 2026-12-09
- Codex viết: parser ghi khung (trang, y0, y1) cho mỗi câu; `pipeline/parse/crops.py` cắt PNG 150 dpi vào `data/pages/<sha12>/crops/` (gitignore); build.py nhận câu hình có ảnh cắt + đáp án; schema `image_paths`; cột SQLite; route `/api/image/[id]`; hiển thị ảnh trong trang thi và ôn tập (DECISIONS #44–49).
- Cắt 740 câu → 386 câu đủ điều kiện. Codex (chỉ đọc) soi cả 386 ảnh: 331 đạt, 55 trượt (37 cắt mất lựa chọn, 14 ảnh trống, …) → loại. Lead xem tay 6 ảnh: các ảnh đạt đều đúng; 2/3 ảnh trượt được xem thực ra ổn (Codex chấm khắt khe) → có thể mất vài chục câu tốt, chấp nhận; kiểm lại nhóm 55 là việc sau. Kiểm gắn với sha256 ảnh (DECISIONS #50).
- Ngân hàng: 1.824 → 2.155 item (A 261/310, B 464/427, C 401/292 nghe/đọc); verified 137 → 468. Loại 1.380 (322 câu hình không rõ số lựa chọn).
- Test: pytest 49/49; item-bank + app unit pass; tsc, lint sạch; e2e 3/3; QA check 0 lỗi; seed 2.155 item.
- Chưa làm: mở thử câu hình trên trình duyệt thật (e2e dùng dữ liệu mẫu không có câu hình).
- Kiểm lại 55 ảnh trượt (Codex, tiêu chí rõ hơn: chạm mép/vài điểm ảnh không tính lỗi): 37 đạt; 14 chỉ lỗi dải trắng giữa hai đoạn cắt → bỏ dải trắng khi hiển thị (DECISIONS #51), phần còn lại đạt; 4 hỏng thật (thiếu lựa chọn/thiếu nửa đoạn văn) → loại. Lead xem tay 2 câu mới đạt: đúng.
- Sau kiểm lại: 2.206 item (A 293/315, B 464/435, C 401/298 nghe/đọc), verified 519 (382 câu hình). Loại 1.329. pytest 50/50, QA check 0 lỗi, seed 2.206.

## Phase 1g (tăng câu + 80 đề cố định/band, Codex W9–W11 + lead) — 2026-12-09
- W9 (Codex): mọi câu không dùng được chữ (chưa chắc khi parse, OCR sai, mất chỗ trống, thiếu đoạn văn) chuyển sang hiển thị ảnh cắt trang gốc; lọc trùng gần giống (difflib ≥ 0,85) với câu đã có (DECISIONS #52–54).
- W11 (Codex, chỉ đọc, 2 luồng song song): soi 658 ảnh mới, đếm nhãn lựa chọn. Lead xem tay 2 nhóm lạ: 0 nhãn = Band A nghe nhìn tranh (lựa chọn đọc trong audio), 6 nhãn = bảng chọn A–F → #55.
- Lead sửa: lọc trùng loại nhầm câu cùng đoạn văn (#56); hàm kiểm ảnh trắng chậm (61 s → C-speed); cắt khoảng trắng ảnh, chuyển kết quả kiểm (#57); test ghép đề chạy 9 phút → 10 đề/band (11 s).
- W10 (Codex): `pipeline/forms` ghép đề + trang `/forms`, `/forms/[id]` (làm tuyến tính 50 Nghe + 50 Đọc, điểm thô /50 + theta EAP). Lead sửa: câu ảnh bị coi là một câu khi ghép (mỗi đề chỉ được 1 câu ảnh); thêm "picture description" Band A Nghe → phần 1 (#58–59).
- Ngân hàng: 2.206 → 2.643 item (A 500/525, B 464/455, C 401/298 nghe/đọc); verified 519 → 956 (819 câu ảnh). Loại 1.329 → 892.
- Đề: 240 (80/band), mỗi đề 50 + 50; trùng lặp tối đa 30% (C Đọc 34%), trung bình 10–17%; độ khó mọi đề trong ±0,15; A Đọc phần 4 thiếu 2 câu/đề (bù từ phần khác). Ghép mất 8 s.
- Test: pytest 78/78; item-bank 4/4; app unit 8/8; tsc, lint sạch; e2e 3/3; QA check 0 lỗi; seed 2.643. Xem tay trên trình duyệt: /forms, đề A-01/A-02 hiện ảnh + A/B/C.
- Chưa làm: làm hết một đề tới màn hình kết quả trên trình duyệt; 158 ảnh cắt trượt kiểm (82 do số câu nằm ngoài khung).


## Phase 1h (sửa khung cắt 題庫, Codex W12–W14 + lead) — 2026-12-09
- 158 ảnh trượt đều là file 題庫 (1 câu hoặc 1 cụm câu/file); khung dừng quá sớm (vd. file 1 câu cắt 0–137 pt, mất lựa chọn).
- W12 (Codex): file 題庫 1 câu → cả tài liệu; cụm câu → phần đề chung + từ số câu này tới số câu kế; không định vị được số câu → cả tài liệu (DECISIONS #63). Đề giấy giữ nguyên.
- Cắt lại 244 câu. W13 (Codex, 2 luồng) soi 220 ảnh mới: 220 đạt. W14 soi lại 81 ảnh file 1 câu chỉ trượt vì "thiếu số câu" (tiêu chí cũ): 81 đạt. Lead xem tay 3 ảnh: đúng.
- Ngân hàng: 2.643 → 2.758 item (A 563/550, B 464/476, C 401/304 nghe/đọc); verified 956 → 1.071 (934 câu ảnh). Loại 892 → 777; không còn ảnh trượt kiểm.
- Đề: ghép lại 240 đề; trùng lặp tối đa 30% (C Đọc 36%); độ khó mọi đề trong ±0,15; A Đọc phần 4 thiếu 2 câu/đề.
- Test: pytest 84/84; app unit 8/8; item-bank pass; tsc, lint sạch; QA check 0 lỗi; seed 2.758.

## Phase 4b (làm lại giao diện, Codex W15 + lead) — 2026-12-09
- Phỏng vấn người dùng (8 câu) → `design-system/tocfl-cat/MASTER.md` (UI/UX Pro Max: Minimalism & Swiss; bảng jade + font do lead đặt, tương phản mọi cặp ≥ 4,66:1) (DECISIONS #64).
- W15 (Codex): token sáng/tối, Lexend + Source Sans 3 + Noto Sans TC (next/font), AppShell (thanh trên ≥ md, thanh dưới trên điện thoại), làm lại mọi trang + màn kết quả; thi không báo đúng/sai giữa bài; phím tắt 1–6/A–F; ảnh đề phóng to; nhãn kỹ năng tiếng Việt; lucide-react.
- Lead sửa: lỗi kiểu ở exam.tsx; cảnh báo React <title>; trang chủ ghi rõ ước tính lấy từ bài đang làm hay lần làm gần nhất; nối dòng ngắt cứng của PDF trong đoạn văn chữ Hán (`reflow`, có test).
- Kiểm trên trình duyệt: 1280 px sáng, 375 px tối; không cuộn ngang ở /, /dashboard, /forms, /review; phím tắt chọn đáp án chạy.
- Test: typecheck, lint sạch; app unit 9/9; e2e 3/3; ảnh docs/screenshots chụp lại (dữ liệu mẫu).


## Phase 6 (bản hoàn chỉnh 2026-12-15) — đưa nội dung vào repo + mobile + tiếng Việt

- Tải lại 160 nguồn SC-TOP trên môi trường Linux (3,1 GB), chạy đủ pipeline: extract → pages (2.378 PDF, 3.193 trang) → OCR (761 trang, tesseract chi_tra) → questions → crops (1.089 câu) → audio (1.873 đoạn).
- `pipeline/qa/restore_audit.py`: audit lại 978 crop (OCR nhãn lựa chọn + loại nguồn) vì `data/verification.jsonl` gốc không có trong zip → ngân hàng 2.706 câu, 884 câu ảnh, 1.326 transcript, 1.363 audio; `qa check` 0 lỗi.
- `pipeline/forms`: 240 đề (80/band), 50 Nghe + 50 Đọc; chỉ Band A reading part 4 thiếu 2 câu/đề.
- `pipeline/vocab.py` + `app/scripts/build-vocab.mjs`: 9.695 từ Trung–Việt từ CVDICT (CC BY-SA 4.0), có pinyin.
- `pipeline/translate.py`: 2.331 item có bản dịch tiếng Việt offline (Opus zt→en→vi, CTranslate2, ~2,5 phút).
- `pipeline/shrink_media.py`: ảnh PNG → WebP q80 (160 MB → 30 MB), audio 192 kbps → 32 kbps mono (2,35 GB → 292 MB).
- App: đổi tên **TOCFL 練習**, thêm nút Phiên âm (pinyin-pro + opencc-js), Dịch (translations.json), Từ vựng (trang `/vocab` + danh sách từ trong câu), sửa allow-list audio có thư mục con + webp, bật `trailingSlash: true`.
- Đóng gói: Capacitor 7 Android (APK debug 334 MB, cài trực tiếp), wrapper SwiftUI + WKWebView build bằng xtool (IPA 309 MB, chưa ký), deploy PWA lên https://tocfl-luyenthi.web.zaka.live.
- Kiểm thử: Chromium thật (thi, audio phát, pinyin, dịch, từ vựng, offline cache 2.607 tệp, không tràn ngang); APK/IPA kiểm cấu trúc; site online 200 ở các route chính.
