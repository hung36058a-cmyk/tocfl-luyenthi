# Đưa app lên điện thoại

App có 3 cách dùng trên điện thoại, tất cả đều **offline** sau lần tải đầu:

| Cách | Android | iPhone | Ghi chú |
|---|---|---|---|
| PWA (link web) | ✅ Chrome → Cài đặt ứng dụng | ✅ Safari → Chia sẻ → Thêm vào MH chính | Nhanh nhất, không cần ký |
| APK | ✅ cài trực tiếp `app-debug.apk` | — | Đã có sẵn toàn bộ dữ liệu trong APK |
| IPA | — | ⚠️ cần tự ký bằng Apple ID | Build sẵn: `TOCFL-juetzu-ios.ipa` (chưa ký) |

## 1. PWA (khuyên dùng cho iPhone)

1. Mở <https://tocfl-luyenthi.web.zaka.live> bằng Safari (iPhone) hoặc Chrome (Android).
2. iPhone: nút **Chia sẻ** → **Thêm vào màn hình chính**. Android: menu → **Cài đặt ứng dụng / Thêm vào màn hình chính**.
3. Mở app từ biểu tượng vừa thêm → ở trang Tổng quan bấm **Tải dữ liệu ngoại tuyến**, đợi đến khi báo xong (~320 MB).
4. Bật chế độ máy bay để kiểm tra: app vẫn mở, làm đề, nghe audio, xem ảnh, xem từ vựng.

> Nếu tự host: build `npm run build`, copy toàn bộ `app/out/` lên bất kỳ static host nào (GitHub Pages / Cloudflare Pages / nginx có `try_files $uri $uri/ $uri.html =404;`). Next đã bật `trailingSlash` nên `/forms/` là thư mục có `index.html`.

## 2. Android APK

APK trong gói giao là bản `assembleDebug` (đã ký bằng debug key, cài được ngay):

1. Chép `TOCFL-juetzu-android.apk` sang điện thoại.
2. Mở file → cho phép **Cài đặt từ nguồn không xác định** nếu được hỏi → Cài đặt.
3. Mở app **TOCFL 練習** — toàn bộ 2.706 câu, 240 đề, audio, hình, từ điển đã nằm sẵn trong app, không cần mạng.

Build lại từ nguồn:

```sh
cd app
npx cap sync android
cd android
# cần JDK 21 và Android SDK 35 (biến môi trường ANDROID_HOME)
gradle assembleDebug
# → app/build/outputs/apk/debug/app-debug.apk
```

Muốn bản release có chữ ký riêng: tạo keystore (`keytool -genkey -v -keystore tocfl.keystore -alias tocfl -keyalg RSA -keysize 2048 -validity 10000`), thêm `signingConfigs` vào `app/android/app/build.gradle` rồi `gradle assembleRelease`.

## 3. iPhone (.ipa)

`TOCFL-juetzu-ios.ipa` là app SwiftUI bọc WKWebView, đọc toàn bộ site đã build sẵn trong bundle (không cần server). File **chưa được ký** bằng chứng nhận Apple nên chưa cài trực tiếp được lên iPhone thường. Có 2 đường:

### A. Tự ký bằng Apple ID (nhanh, khuyên dùng)

- Dùng **Sideloadly** (Windows/Mac) hoặc **AltStore** trên máy tính: kéo file IPA vào, đăng nhập Apple ID của bạn, cắm iPhone → Start. App dùng 7 ngày, hết hạn cắm lại ký (AltStore tự gia hạn khi cùng Wi-Fi).
- Hoặc mở bằng **Xcode** trên Mac: `Window → Devices and Simulators` → kéo IPA vào? Xcode không cài trực tiếp IPA lạ; hãy dùng cách build từ project Capacitor bên dưới rồi Run vào máy.

### B. Build lại bằng Xcode từ project Capacitor (cần Mac + Apple ID free)

```sh
cd app
npx cap sync ios          # copy web vào ios/App/App/public
cd ios/App
open App.xcodeproj        # hoặc: xcodebuild -workspace App.xcworkspace -scheme App
```

Trong Xcode: chọn team (Apple ID cá nhân), đổi **Bundle Identifier** thành thứ duy nhất (ví dụ `com.tencua.tocfl`), cắm iPhone → Run. Bản free signing hết hạn sau 7 ngày, phải Run lại.

### C. Build IPA bằng xtool (Linux, không cần Xcode)

Wrapper nằm ở `mobile/ios/` (SwiftUI + WKWebView + URL scheme `tocfl://` phục vụ file trong bundle):

```sh
cd mobile/ios
rm -rf Sources/TOCFLApp/web && cp -a ../../app/out Sources/TOCFLApp/web
export PATH=/opt/deepbot-toolchain/ios-sdk-26.5-1130/bin:/opt/deepbot-toolchain/ios-1130-r1/swift/usr/bin:$PATH
xtool dev build --configuration release --ipa --triple arm64-apple-ios
# sửa Info.plist (tên hiển thị "TOCFL 練習", icon) rồi đóng gói bằng ipa-tool (xem build.sh)
```

> Chỉ dùng khi có toolchain xtool/Darwin SDK. Trên máy thường, cách A/B là nhanh nhất.

## iOS có gì khác không?

- Cả 3 cách đều dùng chung một bản web build: thi CAT, 240 đề, ôn tập, dashboard, từ vựng, phiên âm, dịch — giống hệt nhau.
- Bản IPA offline 100% từ lúc mở (file nằm trong app). Bản PWA cần bấm **Tải dữ liệu ngoại tuyến** một lần.
- Dữ liệu học (lịch sử, thẻ ôn tập, từ đã lưu) lưu trong máy; không có tài khoản, không đồng bộ giữa thiết bị.
- Chưa test bản IPA trên iPhone thật trong môi trường build này (không có thiết bị Apple ở đây). Phần web build đã được kiểm bằng trình duyệt thật (Chromium 390×844): audio phát, ảnh hiện, thi/ôn tập/từ vựng chạy, cache offline 2.607 tệp. Nếu IPA trắng màn hình khi mở, hãy dùng PWA hoặc báo lại để sửa handler tài nguyên.
