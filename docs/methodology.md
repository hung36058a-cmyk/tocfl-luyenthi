# Phương pháp CAT (cat-engine)

Hiện thực ADR 0003. Code: `cat-engine/src/index.ts`. Chạy: `cd cat-engine && npm install && npm test && npm run sim`.

## Mô hình
- 3PL: P(θ) = c + (1−c) / (1 + e^(−1.7·a·(θ−b))).
- Cold start (chưa có dữ liệu thật): a = 1.0, c = 0.25, b = base(level) + 0.6·(pos_in_part − 0.5), base(1..6) = [−2.0, −1.2, −0.4, 0.4, 1.2, 2.0]. `pos_in_part` ∈ [0,1] là vị trí tương đối của câu trong phần (hàm `coldStartIrt`).
- θ: EAP, prior N(0,1), 61 điểm cách đều trên [−4, 4]. SE = độ lệch chuẩn hậu nghiệm.
- θ theo tag: EAP riêng (cùng prior) trên các response có tag đó. Đây là xấp xỉ đơn chiều: coi mỗi tag đo cùng một năng lực θ, chỉ dùng ít dữ liệu hơn. Với ít câu/tag, θ theo tag bị kéo mạnh về 0 và SE lớn — app phải hiện SE kèm theo.

## Chọn câu
Mỗi bước, trên các câu chưa làm, áp lần lượt các bộ lọc (bộ lọc nào làm rỗng tập ứng viên thì bỏ qua):
1. Testlet: câu vừa làm có `group_id` và nhóm còn câu → chỉ chọn trong nhóm đó.
2. Cân bằng: lệch nghe − đọc ≥ 1 thì chỉ lấy phần đang thiếu.
3. Phủ tag: ưu tiên câu có tag chưa gặp.
4. Xếp theo Fisher information tại θ EAP hiện tại, lấy top-5, chọn ngẫu nhiên 1 (kiểm soát phơi nhiễm).

Ngẫu nhiên lấy từ mulberry32 với hạt = `seed` + số câu đã làm, nên `nextItem` không đổi state, gọi lại cho cùng kết quả, và state JSON khôi phục cho đúng câu kế tiếp (có test).

Giới hạn: testlet được giữ trọn nên độ lệch nghe/đọc có thể vượt ±1 trong lúc làm testlet (mô phỏng: lệch tối đa 3 = một testlet 3 câu).

## Dừng
SE < 0.3, hoặc 40 câu, hoặc tổng thời gian trả lời (tổng `ms` truyền vào `answer`) ≥ `timeLimitMs`, hoặc hết câu. Engine không đọc đồng hồ; thời gian do app truyền vào.

## Mô phỏng
- 200 thí sinh, θ ~ N(0,1), seed 20261208, maxItems 40, SE mục tiêu 0.3, top-5.
- Bank giả lập chỉ có số (a, b, c, section, tags, group_id) — không có nội dung câu hỏi, không ghi file nào. Hai cỡ bank: 150 và 400 câu. Nghe/đọc xen kẽ; khoảng 1/3 vị trí đọc là testlet 3 câu; mỗi câu 1–2 tag trong 8 tag.
- Tham số "thật": a ~ U(0.6, 1.8), b = b cold-start + N(0, 0.5²), c ~ U(0.15, 0.30).
- Hai kịch bản:
  - **true**: engine dùng đúng tham số thật (giới hạn trên khi đã hiệu chuẩn).
  - **cold-start**: engine dùng tham số cold-start của ADR, còn câu trả lời sinh từ tham số thật — gần tình huống lúc ra mắt.
- Chưa có `manifest.meta.json` thật nên chưa chạy trên bank thật.

## Kết quả (chạy `npm run sim`, 2026-12-08)

| Bank | Tham số engine | Bias | RMSE | SE TB | Số câu TB | Dừng do SE | Dừng do 40 câu | Phủ tag TB | Đủ 8 tag | Lệch nghe/đọc tối đa |
|---|---|---|---|---|---|---|---|---|---|---|
| 150 | true | 0.016 | 0.292 | 0.294 | 17.6 | 99.5% | 0.5% | 100% | 100% | 3 |
| 150 | cold-start | −0.029 | 0.295 | 0.298 | 30.3 | 98.0% | 2.0% | 100% | 100% | 3 |
| 400 | true | 0.045 | 0.288 | 0.292 | 16.4 | 100% | 0% | 100% | 100% | 3 |
| 400 | cold-start | −0.106 | 0.293 | 0.297 | 28.5 | 99.0% | 1.0% | 100% | 100% | 3 |

Đọc kết quả:
- RMSE ≈ SE TB ở cả 4 dòng → SE báo ra là trung thực trong mô phỏng, kể cả khi tham số cold-start lệch.
- Cold start cần nhiều câu hơn (~29–30 so với ~17) vì a = 1.0 thấp hơn a thật trung bình (1.2) và c = 0.25 khác c thật; bias tăng lên −0.1 ở bank 400. Hiệu chuẩn lại (ADR 0003, ≥ 30 response/câu) sẽ rút ngắn bài.
- Bank 150 câu vẫn đủ cho bài dừng ở SE 0.3; không thấy hết câu.
- Đây là mô phỏng đúng mô hình đơn chiều; dữ liệu thật có thể vi phạm giả định (đa chiều, đoán, testlet phụ thuộc cục bộ), nên số thật sẽ kém hơn.
