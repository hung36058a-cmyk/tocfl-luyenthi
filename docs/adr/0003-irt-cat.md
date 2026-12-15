# ADR 0003 — IRT 3PL + EAP + Fisher có ràng buộc

- Trạng thái: chấp nhận (2026-12-08)

## Quyết định
- Mô hình 3PL: P(θ) = c + (1−c) / (1 + e^(−1.7·a·(θ−b))).
- Cold start: a = 1.0, c = 0.25, b = f(band, level, vị trí câu trong đề gốc):
  b = base(level) + 0.6·(pos_in_part − 0.5), base(1..6) = [−2.0, −1.2, −0.4, 0.4, 1.2, 2.0].
- θ: EAP, prior N(0,1), 61 điểm trên [−4, 4]. Luôn trả kèm SE (độ lệch chuẩn hậu nghiệm).
- Chọn câu: lọc theo ràng buộc (tỉ lệ listening/reading mục tiêu 50/50 ±1 câu, mỗi tag tối thiểu 1 câu khi còn, không lặp, giữ testlet), rồi lấy top-5 theo Fisher info và chọn ngẫu nhiên 1 (exposure control).
- Dừng: SE < 0.3, hoặc 40 câu, hoặc hết giờ (config).
- θ theo tag: EAP riêng trên tập response có tag đó (đơn chiều, xấp xỉ; ghi rõ trong methodology).
- Hiệu chuẩn: khi một item có ≥ 30 response thật, ước lượng lại b (rồi a) bằng MML; trước đó giữ cold start.

## Kiểm chứng
Simulation 200 thí sinh θ ~ N(0,1): báo bias, RMSE, SE trung bình, số câu trung bình, độ phủ tag → docs/methodology.md.
