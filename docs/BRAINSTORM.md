# BRAINSTORM — tocfl-cat (Phase 0)

App mã nguồn mở (MIT, phi thương mại) để tự luyện TOCFL Listening + Reading theo kiểu CAT.
Ngày: 2026-12-08. Trạng thái: chờ người dùng xem 1 lần, sau đó tự chạy Phase 1 → 5.

## 1. Kiến trúc

```
                 ┌──────────────── pipeline/ (Python 3.12) ────────────────┐
nguồn công khai ─▶ harvest ─▶ data/raw (gitignored) ─▶ parse ─▶ build items ─▶ qa ─▶ data/manifest.json
data/inbox/ ─────┘   (hash sha256, fetched_at)   (PyMuPDF/pdfplumber/OCR, ffmpeg)  (schema+dup+agent)   (commit được)
                                                                                         │
packages/item-bank/  ── item.schema.json + validator (TS, dùng chung CI + app) ◀────────┘
cat-engine/          ── IRT 3PL, EAP, chọn câu, dừng, simulation (TS thuần, không phụ thuộc UI)
app/                 ── Next.js 15 App Router + Tailwind + shadcn/ui + Drizzle/SQLite + PWA
                         /exam (thi CAT, autosave, resume)  /dashboard (θ theo tag, FSRS)
```

- **Một nguồn sự thật cho item**: `data/manifest.json` (chỉ metadata + text đã parse, không binary). App import manifest vào SQLite lúc `npm run seed`.
- **cat-engine viết bằng TypeScript** chạy được cả trên server và trong trình duyệt → chọn câu tiếp theo offline được, simulation chạy bằng `vitest`/node.
- **Binary (PDF, mp3)** nằm ở `data/raw` + `data/audio` trên máy người dùng, app đọc qua route `/api/audio/[id]` (dev) hoặc copy vào `public/audio` khi build local. Repo public không chứa binary.

## 2. Đánh đổi chính

| Quyết định | Chọn | Bỏ | Lý do |
|---|---|---|---|
| Ngôn ngữ CAT engine | TypeScript | Python (girth/catsim) | Chạy được trong browser/offline, một stack với app. Python chỉ dùng cho pipeline. |
| Mô hình IRT | 3PL (c cố định = 0.25 lúc cold start) | 1PL/Rasch | Trắc nghiệm 4 lựa chọn có đoán mò. a cố định 1.0 tới khi đủ log để hiệu chuẩn. |
| Ước lượng θ | EAP, prior N(0,1), quadrature 61 điểm | MLE | MLE không xác định khi toàn đúng/toàn sai (hay gặp ở vài câu đầu). |
| Chọn câu | Max Fisher info + shadow test đơn giản (ràng buộc tỉ lệ section/tag bằng tham lam) + randomesque top-5 | MIP solver đầy đủ | Bank nhỏ (vài trăm câu), tham lam đủ tốt, không cần solver. |
| DB | SQLite + Drizzle | Postgres | Chạy local 1 file, clone là chạy. |
| Lưu tiến trình | localStorage (tức thì) + DB (mỗi câu) | chỉ DB | Thoát/mất mạng không mất câu. |
| Item đọc 1 đoạn nhiều câu | Mỗi câu 1 item, chung `group_id` trong notes; CAT giữ nguyên nhóm (testlet) | tách rời | Không thể hỏi câu 3 của đoạn mà không đọc đoạn. |

## 3. Rủi ro (xếp theo mức nguy hiểm)

1. **Bản quyền đề** — Đề mô phỏng của 國家華語測驗推動工作委員會 (SC-TOP) phát hành công khai để thí sinh tải, nhưng "công khai để tải" ≠ "được phân phối lại". → Repo KHÔNG chứa câu hỏi/audio; chỉ chứa script tải + manifest metadata. `data/manifest.json` có text câu hỏi → **gitignore bản đầy đủ**, chỉ commit `manifest.meta.json` (id, nguồn, hash, band, tag, không stem/options). Chi tiết: `docs/LICENSE-NOTES.md`.
2. **Ngân hàng nhỏ** — Ước tính sơ bộ mỗi band có 1–2 bộ mô phỏng (mỗi bộ ~50 nghe + ~50 đọc). Có thể chỉ được vài trăm item. SE < 0.3 có thể không đạt trước khi hết câu → dừng theo max items, báo SE thật, không che. Con số thật sẽ có sau Phase 1.
3. **Tham số IRT chưa hiệu chuẩn** — Cold start bằng công thức level/band/vị trí, không phải dữ liệu thật. θ ban đầu chỉ là ước lượng tương đối; ghi rõ trên UI và methodology.
4. **Map audio ↔ câu** — Audio có thể là 1 file liền. Cắt bằng phát hiện khoảng lặng (ffmpeg silencedetect) + đếm số câu; số đoạn ≠ số câu → item đó verified=false, không đoán.
5. **Nguồn bị chặn** (403/captcha/đổi URL) → `docs/BLOCKERS.md` + fallback `data/inbox/`.
6. **OCR chữ phồn thể** — Tesseract `chi_tra` chưa cài trên máy. PDF của SC-TOP thường có text layer → OCR chỉ là fallback. Nếu cần sẽ cài qua winget/UB-Mannheim.
7. **Tag kiến thức** — tag (vocab/grammar/inference…) không có sẵn trong đề gốc. Gán tag là *phân loại*, không phải *sinh nội dung* → cho phép, nhưng ghi `tags_by` (rule/agent) trong notes và cho người sửa.

## 4. Kế hoạch & ước lượng

| Phase | Việc | Worker | Song song? | Ước lượng |
|---|---|---|---|---|
| 0 | Docs, skeleton, ADR, hợp đồng worker | lead | — | xong |
| 1a | Dò nguồn, tải, hash | W1 | song song với 2a | 0.5 ngày |
| 1b | Parse PDF/audio | W2 | sau 1a (1 bộ đầu là đủ để bắt đầu) | 1 ngày |
| 1c | Build item + QA 2 lớp | W3 | sau 1b | 1–1.5 ngày |
| 2 | CAT engine + simulation 200 thí sinh | W4 | song song Phase 1 (dùng bank giả lập trong test, không vào bank thật) | 1 ngày |
| 3 | Frontend thi + autosave/resume | W5 | sau khi có schema + engine API | 1.5 ngày |
| 4 | Dashboard + FSRS | W6 | sau W5 (dùng chung bảng response) | 1 ngày |
| 5 | README, screenshot, methodology, CONTRIBUTING | W7 | cuối | 0.5 ngày |

Lưu ý: "bank giả lập" trong test của W4 là tham số số học (a, b, c) để mô phỏng, KHÔNG có stem/đáp án, KHÔNG bao giờ vào manifest.

## 5. Định nghĩa "chạy bằng 3 lệnh"

```
git clone <repo> && cd tocfl-cat
npm run setup        # npm install + pip install -r pipeline/requirements.txt
npm run bank && npm run dev   # tải+parse+QA+seed, rồi mở app
```
