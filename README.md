# TOCFL 練習 · Luyện Nghe và Đọc

[**Mở bản web**](https://hung36058a-cmyk.github.io/tocfl-luyenthi/) · [Hướng dẫn điện thoại](docs/MOBILE.md) · [Báo lỗi](https://github.com/hung36058a-cmyk/tocfl-luyenthi/issues)

Ứng dụng tiếng Việt dành cho người học tiếng Trung phồn thể. Chọn đề cố định để thi thử hoặc chọn bài thi thích ứng để ứng dụng điều chỉnh độ khó theo câu trả lời.

- **2.706 câu** gồm 1.363 câu Nghe và 1.343 câu Đọc, chia thành ba band A, B, C.
- **240 đề cố định**, mỗi đề có 50 câu Nghe và 50 câu Đọc.
- Xem lại câu sai, theo dõi tiến độ, bật pinyin và bản dịch máy, lưu từ để ôn bằng flashcard.

Điểm và band chỉ để tham khảo. Lịch sử lưu trong trình duyệt trên thiết bị đang dùng. Muốn học khi mất mạng, mở trang chủ khi có Wi-Fi và chọn **Tải dữ liệu ngoại tuyến**.

<img src="docs/screenshots/home.png" alt="Trang tổng quan luyện thi" width="46%"> <img src="docs/screenshots/exam.png" alt="Màn hình làm bài" width="46%">

## Chạy trên máy

Cài Node.js 24 và chạy ở thư mục gốc của repo.

```sh
npm ci
npm run build
npm run serve -w app
```

Mở [localhost:3100](http://localhost:3100). Next.js xuất trang tĩnh vào `app/out/`. Đề, ảnh và audio đã có trong `app/public/`. Không cần chạy pipeline Python.

## GitHub Pages

Trong **Settings → Pages**, chọn **GitHub Actions**. Mỗi lần đẩy lên `main`, [workflow Pages](.github/workflows/pages.yml) đặt `NEXT_PUBLIC_BASE_PATH` theo tên repo (ở đây là `/tocfl-luyenthi`), build, triển khai và kiểm tra trang bằng Chromium. Khi chạy ở thư mục gốc hoặc đóng gói APK, để trống biến này.

## Cài APK trên Android

Chép APK từ nguồn tin cậy sang điện thoại, mở tệp và chọn **Cài đặt**. Nếu Android yêu cầu, cấp quyền cài ứng dụng cho trình quản lý tệp rồi tắt quyền sau khi cài xong.

Để tự tạo APK thử nghiệm, cài JDK 21 và Android SDK 35. Sau khi build web ở đường dẫn gốc, chạy trên Windows.

```powershell
cd app
npx cap sync android
cd android
.\gradlew.bat assembleDebug
```

APK nằm ở `app/android/app/build/outputs/apk/debug/app-debug.apk`. Xem [hướng dẫn cho iPhone](docs/MOBILE.md) nếu dùng iOS.

## Giấy phép và đóng góp

Mã nguồn dùng [MIT](LICENSE). Đề, ảnh và bản ghi âm thuộc [SC-TOP](https://tocfl.edu.tw/tocfl/), chỉ dùng cho học tập phi thương mại và nằm ngoài MIT. Từ điển rút gọn từ [CVDICT của Phong Phan](https://github.com/ph0ngp/CVDICT) theo [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Xem [ghi công](docs/CREDITS.md).

Khi báo lỗi, ghi mã đề, số câu và các bước gặp lỗi. Khi sửa mã, tạo nhánh riêng, chạy `npm test` và `npm run build`, rồi gửi pull request vào `main`. Không gửi khóa ký, dữ liệu cá nhân hoặc tài liệu chưa được phép chia sẻ.
