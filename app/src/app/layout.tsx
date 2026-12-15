import type { Metadata, Viewport } from "next";
import { Lexend, Noto_Sans_TC, Source_Sans_3 } from "next/font/google";
import { AppShell } from "@/components/app-shell";
import { SwRegister } from "@/components/sw-register";
import { withBase } from "@/lib/base-path";
import { themeScript } from "@/lib/theme";
import "./globals.css";

const lexend = Lexend({ variable: "--font-lexend", subsets: ["latin", "vietnamese"], weight: ["500", "600"], preload: false });
const source = Source_Sans_3({ variable: "--font-source", subsets: ["latin", "vietnamese"], weight: ["400", "600"], preload: false });
const han = Noto_Sans_TC({ variable: "--font-han", subsets: ["latin", "vietnamese"], weight: ["400", "500"], preload: false });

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
    <html lang="vi" suppressHydrationWarning className={`${lexend.variable} ${source.variable} ${han.variable}`}>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body className="min-h-screen">
        <AppShell>{children}</AppShell>
        <SwRegister />
      </body>
    </html>
  );
}
