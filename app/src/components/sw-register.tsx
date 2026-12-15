"use client";
import { useEffect } from "react";
import { withBase } from "@/lib/base-path";

export function SwRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register(withBase("/sw.js")).catch(() => {});
    }
  }, []);
  return null;
}
