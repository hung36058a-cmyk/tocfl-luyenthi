"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect } from "react";
import { DARK_QUERY, THEME_KEY } from "@/lib/theme";
import { Button } from "./ui/button";

export function ThemeToggle() {
  useEffect(() => {
    const media = window.matchMedia(DARK_QUERY);
    function followSystem() {
      try {
        const preference = localStorage.getItem(THEME_KEY);
        if (preference === "light" || preference === "dark") return;
      } catch {}
      document.documentElement.classList.toggle("dark", media.matches);
    }
    media.addEventListener("change", followSystem);
    return () => media.removeEventListener("change", followSystem);
  }, []);

  function toggle() {
    const dark = document.documentElement.classList.toggle("dark");
    try {
      localStorage.setItem(THEME_KEY, dark ? "dark" : "light");
    } catch {}
  }

  return (
    <Button variant="ghost" className="px-0" aria-label="Đổi giao diện sáng hoặc tối" onClick={toggle}>
      <Moon size={20} strokeWidth={1.75} aria-hidden className="dark:hidden" />
      <Sun size={20} strokeWidth={1.75} aria-hidden className="hidden dark:block" />
    </Button>
  );
}
