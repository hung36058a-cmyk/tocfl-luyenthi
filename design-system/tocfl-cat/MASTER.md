# tocfl-cat — Design System (MASTER)

Chốt với người dùng 2026-12-09 (phỏng vấn). Nguồn gợi ý: UI/UX Pro Max v2.15.0 (style "Minimalism & Swiss"); bảng màu jade và font do lead đặt (kho không có bảng jade phù hợp).

## Hướng chung
- **Cảm giác:** gọn, yên tĩnh, tập trung vào câu hỏi (kiểu Notion/Linear). Một màu nhấn (jade). Nhiều khoảng trắng, ít viền, không gradient, không emoji làm icon.
- **Thiết bị:** mobile-first; điện thoại có thanh điều hướng dưới đáy, ≥ md có thanh trên cùng. Kiểm ở 375 / 768 / 1024 / 1440 px, không cuộn ngang.
- **Sáng/tối:** theo máy (prefers-color-scheme) + nút đổi tay (lưu localStorage, không nháy khi tải).
- **Số liệu kỹ thuật:** nói bằng lời ("Trình độ ước tính: Band B · khá chắc chắn"); θ, SE, EAP, IRT chỉ nằm trong khối "Chi tiết" (`<details>`) mở ra.
- **Phản hồi đúng/sai:** thi CAT và đề cố định: KHÔNG báo đúng/sai giữa bài, chỉ ở màn hình kết quả cuối; Ôn tập: báo ngay + đáp án.
- **Trang chủ:** bảng tổng quan (nhiều thẻ).

## Màu (CSS variables, Tailwind v4 `@theme inline`)
| Token | Sáng | Tối | Dùng cho |
|---|---|---|---|
| `--background` | `#F7F8F6` | `#0E1513` | nền trang |
| `--card` | `#FFFFFF` | `#151E1B` | thẻ |
| `--foreground` | `#14201C` | `#E6EEEA` | chữ chính |
| `--muted` | `#EFF2F0` | `#1C2724` | nền phụ, thanh tiến độ trống |
| `--muted-foreground` | `#55635E` | `#9AABA4` | chữ phụ (≥4.5:1 trên nền) |
| `--border` | `#E2E7E4` | `#26332F` | viền mảnh |
| `--primary` | `#0F7A62` | `#34B892` | jade: nút chính, link, lựa chọn đang chọn |
| `--primary-hover` | `#0B624F` | `#4CC9A3` | |
| `--primary-foreground` | `#FFFFFF` | `#04140F` | chữ trên nút chính |
| `--primary-soft` | `#E6F4EF` | `#123029` | nền nhạt của lựa chọn đang chọn, badge |
| `--success` | `#15803D` | `#4ADE80` | đúng (Ôn tập, kết quả) |
| `--destructive` | `#DC2626` | `#F87171` | sai |
| `--warning` | `#B45309` | `#FBBF24` | "chưa đối chiếu bản gốc" |
| `--ring` | `#0F7A62` | `#34B892` | focus ring 2px + offset 2px |
Không dùng màu hex trực tiếp trong component; chỉ token. Đúng/sai luôn kèm icon + chữ, không chỉ màu.

## Chữ
- Tiêu đề: **Lexend** (500/600). Thân: **Source Sans 3** (400/600). Chữ Hán (câu hỏi, lựa chọn, đoạn văn): **Noto Sans TC** 400/500, cỡ lớn hơn thân 1 bậc (18px mobile / 20px desktop), line-height 1.8.
- Nạp bằng `next/font/google` (tự host lúc build, không gọi Google lúc chạy); Noto Sans TC `preload: false`.
- Thang cỡ: 12 (chú thích) / 14 (phụ) / 16 (thân, tối thiểu) / 18 / 20 / 24 / 30 (tiêu đề trang). Số dùng `tabular-nums`.

## Khoảng cách, bo góc, đổ bóng
- Thang 4/8/12/16/24/32/48. Thẻ: padding 20–24, bo 16px (`rounded-2xl`), viền 1px `--border`, không bóng hoặc bóng rất nhẹ.
- Nút: cao ≥ 44px, bo 12px. Nút chính đặc jade; nút phụ viền; nút chữ.
- Vùng chạm ≥ 44×44, cách nhau ≥ 8px.

## Chuyển động
- 150–200ms ease-out cho hover/focus/chọn đáp án; không animate width/height; tôn trọng `prefers-reduced-motion`. Không cần GSAP.

## Icon
- `lucide-react`, 20px, stroke 1.75; icon trang trí `aria-hidden`; nút chỉ có icon phải có `aria-label`.

## Thành phần dùng chung
- **AppShell:** thanh trên (logo "tocfl-cat" + 4 mục: Tổng quan, Luyện thi, Ôn tập, Tiến độ + nút sáng/tối) ở ≥ md; dưới md: thanh trên chỉ logo + nút sáng/tối, thanh dưới đáy 4 mục (icon + nhãn), mục hiện tại tô jade, `aria-current="page"`. Nội dung max-w 1024 (tổng quan/tiến độ), max-w 720 (màn làm bài).
- **StatCard:** nhãn nhỏ (muted) + giá trị to (Lexend) + dòng giải thích.
- **ProgressBar:** thanh mảnh 6px, nền `--muted`, phần đầy jade; có `role="progressbar"` + aria-valuenow.
- **OptionButton:** cả hàng bấm được; ô chữ cái A–F tròn bên trái; chọn → viền + nền `--primary-soft`; phím tắt 1–6 / A–F trên máy tính; focus ring rõ.
- **Badge:** pill nhỏ: Nghe / Đọc / Band / "Chưa đối chiếu bản gốc" (warning, có tooltip giải thích).
- **Details "Chi tiết kỹ thuật":** `<details>` gập sẵn, chứa θ ± SE, EAP, ghi chú cold-start IRT.

## Trang
1. **Tổng quan `/`:** lưới thẻ — (a) thẻ lớn "Tiếp tục bài đang làm" hoặc "Bắt đầu thi thích ứng" (CTA chính duy nhất màu đặc); (b) Trình độ ước tính (Band + mức chắc chắn bằng lời); (c) Ôn tập hôm nay (số thẻ đến hạn + nút); (d) Đề cố định (lối vào 240 đề); (e) Kỹ năng yếu nhất (top 3, nói bằng lời); (f) Lịch sử gần đây (5 dòng, dạng danh sách gọn trên mobile). Ghi chú phương pháp ở chân trang, chữ nhỏ.
2. **Luyện thi `/exam` (màn bắt đầu):** tiêu đề + 3 dòng giải thích CAT (khoảng 20–40 câu, dừng khi đủ chắc, ~20–30 phút, chỉ báo kết quả cuối bài) + công tắc "Chỉ dùng câu đã đối chiếu bản gốc" có mô tả + nút Bắt đầu. Liên kết sang Đề cố định.
3. **Màn làm bài (CAT + đề cố định, chung component Exam):** thanh trên gọn: phần (Nghe/Đọc) · "Câu 7/100" hoặc "Câu 7" (CAT) · ProgressBar · nút Tạm dừng. Thẻ câu hỏi: audio player rõ (nút play to, số lần nghe còn lại), ảnh đề gốc (bấm để phóng to, nền trắng cả ở chế độ tối vì ảnh scan), câu hỏi chữ Hán (Noto Sans TC lớn), lựa chọn OptionButton. Nút "Trả lời"/"Câu tiếp" cố định dưới đáy trên mobile. Không báo đúng/sai giữa bài.
4. **Kết quả (cuối CAT / đề cố định):** Band ước tính to, câu đúng/sai theo Nghe/Đọc (x/50), kỹ năng mạnh/yếu bằng lời, nút "Xem lại câu sai" và "Về tổng quan"; θ/SE trong Chi tiết.
5. **Đề cố định `/forms`:** tab Band A/B/C (segmented control), lưới thẻ đề nhỏ: mã đề, % câu đã đối chiếu (thanh mảnh), trạng thái (chưa làm / đang làm / điểm gần nhất nếu có dữ liệu sẵn). Trang `/forms/[id]` màn bắt đầu: 50 Nghe + 50 Đọc, ~100–120 phút, nút Bắt đầu.
6. **Ôn tập `/review`:** một thẻ một lúc, báo đúng/sai ngay (icon + màu + chữ), hiện đáp án đúng, nút đánh giá độ nhớ (Again/Hard/Good/Easy → nhãn tiếng Việt), số thẻ còn lại; trạng thái rỗng thân thiện khi hết thẻ.
7. **Tiến độ `/dashboard`:** trình độ tổng bằng lời; bảng kỹ năng → danh sách thanh ngang (mạnh → yếu) với nhãn tiếng Việt cho tag; ma trận Band × Nghe/Đọc dạng lưới thẻ nhỏ % đúng (không màu-chỉ-có-nghĩa); biểu đồ tiến bộ qua các lần (đường đơn giản SVG, không thêm thư viện); sổ lỗi (danh sách câu sai, mở lại xem). θ ± SE trong Chi tiết.
8. **Lịch sử `/history/[id]`:** tóm tắt lần làm + danh sách câu (đúng/sai icon + chữ, đáp án đã chọn và đúng A–F).

## Trạng thái bắt buộc mọi trang
Đang tải (skeleton, giữ chỗ để không nhảy layout), rỗng (lời mời hành động), lỗi (thông báo + thử lại).

## Pre-delivery checklist
- [ ] Không emoji làm icon; icon lucide, `aria-hidden` khi trang trí
- [ ] cursor-pointer + hover 150–200ms trên mọi thứ bấm được
- [ ] Tương phản chữ ≥ 4.5:1 cả sáng lẫn tối
- [ ] Focus ring nhìn thấy, điều hướng bàn phím đủ (Tab, Enter, phím 1–6)
- [ ] prefers-reduced-motion
- [ ] 375 / 768 / 1024 / 1440 không cuộn ngang; vùng chạm ≥ 44px
- [ ] Nhãn hiển thị cho mọi input, không chỉ placeholder
