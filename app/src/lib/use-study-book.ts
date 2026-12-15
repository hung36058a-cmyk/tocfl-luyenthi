"use client";

import { useEffect, useState } from "react";
import { BOOK_KEY, readBook, type StudyBook } from "./study-book";

export function useStudyBook() {
  const [book, setBook] = useState<StudyBook>({ manual: [], exams: [] });
  const [error, setError] = useState("");
  useEffect(() => {
    function refresh() {
      try { setBook(readBook()); } catch { setError("Không đọc được sổ từ trên thiết bị."); }
    }
    refresh();
    window.addEventListener("storage", refresh);
    window.addEventListener("pageshow", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("pageshow", refresh);
    };
  }, []);

  function update(change: (book: StudyBook) => StudyBook) {
    try {
      const next = change(readBook());
      localStorage.setItem(BOOK_KEY, JSON.stringify(next));
      setBook(next);
      setError("");
    } catch {
      setError("Chưa lưu được. Kiểm tra dung lượng hoặc quyền lưu dữ liệu của trình duyệt.");
    }
  }
  return { book, update, error };
}
