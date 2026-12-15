export interface Mark {
  itemId: string;
  number: number;
}

export interface Notebook {
  id: string;
  title: string;
  updated: number;
  marks: Mark[];
  words: string[];
}

export interface StudyBook {
  manual: string[];
  exams: Notebook[];
}

export const BOOK_KEY = "tocfl:study-book:1";

export function readBook(): StudyBook {
  const raw = localStorage.getItem(BOOK_KEY);
  if (raw) return JSON.parse(raw) as StudyBook;
  const old: unknown = JSON.parse(localStorage.getItem("tocfl:vocab-saved") ?? "[]");
  const manual = Array.isArray(old) ? old.filter((w): w is string => typeof w === "string") : [];
  return { manual: [...new Set(manual)], exams: [] };
}

export function savedWords(book: StudyBook) {
  return [...new Set([...book.exams.flatMap(exam => exam.words), ...book.manual])];
}

export function toggleMark(book: StudyBook, id: string, title: string, mark: Mark): StudyBook {
  const previous = book.exams.find(exam => exam.id === id);
  const marks = previous?.marks ?? [];
  const next = marks.some(m => m.itemId === mark.itemId)
    ? marks.filter(m => m.itemId !== mark.itemId)
    : [...marks, mark].sort((a, b) => a.number - b.number);
  const group = { id, title, updated: Date.now(), marks: next, words: previous?.words ?? [] };
  const rest = book.exams.filter(exam => exam.id !== id);
  return { ...book, exams: next.length || group.words.length ? [group, ...rest] : rest };
}

export function toggleWord(book: StudyBook, word: string, id?: string): StudyBook {
  const without = (words: string[]) => words.filter(w => w !== word);
  if (!id && !savedWords(book).includes(word)) return { ...book, manual: [word, ...book.manual] };
  // Removing a word from one test leaves the other sources intact.
  const exams = book.exams.map(group => {
    if (id && group.id !== id) return group;
    const words = id && !group.words.includes(word) ? [word, ...group.words] : without(group.words);
    return { ...group, words };
  }).filter(group => group.marks.length || group.words.length);
  return { manual: id ? book.manual : without(book.manual), exams };
}

// The same item can occur in several papers. Keep a pending bookmark ungraded
// even if it was also saved in an older, submitted attempt.
export function reviewIds(book: StudyBook, submitted: ReadonlySet<string>) {
  const ready = new Set<string>();
  const pending = new Set<string>();
  for (const group of book.exams) {
    const target = submitted.has(group.id) ? ready : pending;
    for (const mark of group.marks) target.add(mark.itemId);
  }
  for (const id of pending) ready.delete(id);
  return ready;
}
