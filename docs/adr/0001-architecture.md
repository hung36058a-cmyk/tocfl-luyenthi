# ADR 0001 — Kiến trúc monorepo, pipeline Python, engine TypeScript

- Trạng thái: chấp nhận (2026-12-08)

## Bối cảnh
Cần ngân hàng đề thật truy vết được, CAT chạy offline, app web dễ dựng lại.

## Quyết định
- Monorepo npm workspaces: `app/`, `packages/item-bank/`, `cat-engine/`. Python riêng ở `pipeline/`.
- Hợp đồng giữa pipeline và app = `packages/item-bank/item.schema.json`. Pipeline (Python, `jsonschema`) và app/CI (TS, `ajv`) cùng validate theo file này.
- CAT engine TypeScript thuần, không phụ thuộc DOM/DB.
- Next.js 15 App Router + Tailwind + shadcn/ui, SQLite + Drizzle, PWA (service worker cache audio).
- Tauri: hoãn.

## Hệ quả
- Đổi schema = đổi 1 file, cả hai phía fail CI nếu lệch.
- Pipeline cần Python + ffmpeg trên máy người dựng; ghi trong README.
