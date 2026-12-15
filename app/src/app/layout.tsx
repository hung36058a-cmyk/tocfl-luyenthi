import type { Metadata, Viewport } from "next";
import { AppShell } from "@/components/app-shell";
import { SwRegister } from "@/components/sw-register";
import { withBase } from "@/lib/base-path";
import { themeScript } from "@/lib/theme";
import "./globals.css";

// Use device fonts so static exports work without a build-time font download.
const fonts = {
  "--font-lexend": '"Lexend", system-ui',
  "--font-source": '"Source Sans 3", system-ui',
  "--font-han": '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui',
} as React.CSSProperties;

export const metadata: Metadata = {
  title: "TOCFL 練習",
  applicationName: "TOCFL 練習",
  description: "Luyện Nghe và Đọc TOCFL: đề cố định, thi thích ứng, ôn tập, từ vựng, phiên âm và dịch câu — dùng ngoại tuyến trên điện thoại.",
  manifest: withBase("/manifest.webmanifest"),
  icons: { icon: withBase("/icon.svg"), apple: withBase("/apple-touch-icon.png") },
  appleWebApp: { capable: true, title: "TOCFL 練習", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F7F8F6" },
    { media: "(prefers-color-scheme: dark)", color: "#0E1513" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" suppressHydrationWarning style={fonts}>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body className="min-h-screen">
        <AppShell>{children}</AppShell>
        <SwRegister />
      </body>
    </html>
  );
}
