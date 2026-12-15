"use client";

import { BookA, BookOpen, ChartNoAxesColumn, ClipboardList, LayoutDashboard } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "./theme-toggle";

const links = [
  { href: "/", label: "Tổng quan", icon: LayoutDashboard },
  { href: "/exam", label: "Luyện thi", icon: ClipboardList },
  { href: "/review", label: "Ôn tập", icon: BookOpen },
  { href: "/dashboard", label: "Tiến độ", icon: ChartNoAxesColumn },
  { href: "/vocab", label: "Từ vựng", icon: BookA },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const current = pathname.startsWith("/forms") ? "/exam" : pathname.startsWith("/history") ? "/dashboard" : pathname;
  const wide = pathname === "/" || pathname === "/dashboard" || pathname === "/forms" || pathname === "/vocab";
  function navigation(mobile: boolean) {
    return links.map(({ href, label, icon: Icon }) => (
      <Link
        key={href}
        href={href}
        aria-current={current === href ? "page" : undefined}
        className={`flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-xl px-2 font-semibold hover:bg-muted md:px-3
          ${mobile ? "flex-col text-xs" : "text-base"}
          ${current === href ? "bg-primary-soft text-primary" : "text-muted-foreground"}`}
      >
        {mobile && <Icon size={20} strokeWidth={1.75} aria-hidden />}
        {label}
      </Link>
    ));
  }

  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-card focus:p-3">Đến nội dung chính</a>
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex min-h-16 max-w-[1024px] items-center justify-between gap-3 px-4 md:px-6">
          <Link href="/" className="flex min-h-11 items-center rounded-xl font-heading text-xl font-semibold hover:text-primary">TOCFL 練習</Link>
          <nav aria-label="Điều hướng chính" className="hidden gap-2 md:flex">{navigation(false)}</nav>
          <ThemeToggle />
        </div>
      </header>
      <main id="main" tabIndex={-1} className={`mx-auto min-w-0 px-4 pt-6 pb-[calc(6rem_+_env(safe-area-inset-bottom))] md:px-6 md:py-12 ${wide ? "max-w-[1024px]" : "max-w-[720px]"}`}>
        {children}
      </main>
      <nav aria-label="Điều hướng chính" className="mobile-nav fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card md:hidden">
        <div className="grid h-[63px] grid-cols-5 items-center gap-1 px-2">{navigation(true)}</div>
      </nav>
    </>
  );
}
