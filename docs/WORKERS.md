# WORKERS — hợp đồng từng worker

Mỗi worker: đọc `CLAUDE.md` (luật cứng) + mục của mình. Chỉ sửa thư mục được giao. Xong: test + lint + cập nhật `docs/PROGRESS.md` (1 mục ngắn, số thật).

## W1 Harvester — `pipeline/harvest/`
- Input: không (tự dò). Bắt đầu từ trang 模擬試題 của tocfl.edu.tw (SC-TOP).
- Output: `data/sources.json` [{id, url, band, kind: pdf|audio, license_note, expected_sha256}], file tải về `data/raw/<sha256[:12]>-<tên>`, `data/raw/fetch-log.jsonl` {url, file, sha256, bytes, fetched_at, status}. Ghi `docs/SOURCES.md` kèm điều kiện sử dụng (trích ngắn + link).
- Fallback: quét `data/inbox/` → hash → coi như nguồn `inbox://<tên file>`.
- DoD: `python -m pipeline.harvest` chạy lại không tải trùng (so hash); test cho hàm hash + inbox; mọi chặn ghi `docs/BLOCKERS.md`.

## W2 Parser — `pipeline/parse/`
- Input: `data/raw/*`, `data/sources.json`.
- Output: `data/pages/<sha>/p<NNN>.txt` + `.png` (render 150dpi để QA), `data/pages/<sha>/questions.json` (khối câu thô: số câu, stem, options, trang), `data/audio/<exam_id>/<qno>.mp3` + `segments.json` {qno, start, end, method}.
- PDF: PyMuPDF text → pdfplumber → OCR `chi_tra` (chỉ khi trang không có text). Đáp án: lấy từ trang 解答/答案 trong chính PDF hoặc file đáp án chính thức; không có → để trống.
- Audio: nếu 1 file liền → ffmpeg silencedetect; số đoạn ≠ số câu → ghi `method: "unmatched"`, không cắt đoán.
- DoD: test trên ít nhất 1 đề thật; báo số trang/câu/đoạn audio tách được.

## W3 Item-builder + QA — `pipeline/qa/`, `packages/item-bank/`
- Input: output W2 + `sources.json`.
- Output: `data/manifest.json` (đầy đủ, gitignored), `data/manifest.meta.json` (commit, không stem/options/answer), `data/stats.json` (đếm theo band × section × tag × verified).
- QA lớp (a): script `python -m pipeline.qa.check` — schema, answer_index trong range, đủ 5 trường nguồn, trùng lặp (hash stem+options), audio tồn tại cho listening. Fail → exit 1.
- QA lớp (b): agent mở ảnh trang PDF gốc, đối chiếu stem/options/answer từng item → `verified=true, verified_by="agent:<model>@<date>"`, sai → sửa từ nguồn hoặc verified=false + lý do.
- Validator TS (ajv) trong `packages/item-bank` dùng chung schema; CI gọi cả hai.
- DoD: con số thật item verified theo band/section; 0 item thiếu nguồn.

## W4 CAT engine — `cat-engine/`
- Input: ADR 0003, schema (chỉ dùng irt/section/tags/id).
- Output: API `startSession(bank, config)`, `nextItem(state)`, `answer(state, itemId, correct, ms)`, `estimate(state) → {theta, se, perTag}`, `shouldStop(state)`. Thuần TS, không I/O.
- Simulation: `npm run sim` 200 thí sinh θ~N(0,1) trên bank tham số giả lập (chỉ số a,b,c, không nội dung) và trên `manifest.meta.json` nếu có → bias, RMSE, SE TB, số câu TB, độ phủ tag → `docs/methodology.md`.
- DoD: vitest pass; EAP khớp tính tay ở 1 ca nhỏ.

## W5 Frontend thi — `app/`
- Input: engine API, manifest, schema DB (Drizzle: sessions, responses, snapshots).
- Output: `/exam` CAT; autosave mỗi câu (localStorage ngay + POST DB); nút Nộp/Dừng chốt θ+SE+% vào history; trang chủ hiện "điểm hiện tại + Tiếp tục" khi có phiên dở; listening preload, phát 1 lần (config), transcript sau khi nộp; PWA cache audio.
- DoD: Playwright test: làm 3 câu → đóng tab → mở lại → đúng câu thứ 4, điểm tạm hiển thị.

## W6 Dashboard + FSRS — `app/(dashboard)`
- Output: θ tổng → band/level + SE; bảng θ theo tag + thanh tin cậy + top 3 yếu; heatmap band × section; timeline; sổ lỗi + ôn FSRS (`ts-fsrs`); chi tiết từng lượt (câu, đúng/sai, thời gian, b, Δθ).
- DoD: test component với dữ liệu response mẫu; FSRS lên lịch đúng sau 1 lần ôn.

## W7 Docs — `README.md`, `docs/`, `CONTRIBUTING.md`
- Output: README (screenshot, sơ đồ, 3 lệnh, methodology tóm tắt, giới hạn thật), CONTRIBUTING, kiểm tra link.
- DoD: người lạ làm theo README dựng được trên máy sạch.

## Thứ tự chạy
W1 ∥ W4 → W2 → W3 → W5 → W6 → W7. Lead review + merge sau mỗi worker.
