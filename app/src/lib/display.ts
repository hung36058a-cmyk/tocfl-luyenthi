export const SECTION_LABEL = { listening: "Nghe", reading: "Đọc" } as const;
export const LETTERS = "ABCDEF";

const tags = new Map([
  ["vocab", "Từ vựng"],
  ["grammar", "Ngữ pháp"],
  ["idiom", "Thành ngữ"],
  ["inference", "Suy luận"],
  ["detail", "Chi tiết"],
  ["main-idea", "Ý chính"],
  ["hanzi", "Chữ Hán"],
  ["pragmatics", "Ngữ dụng"],
]);

export function tagLabel(tag: string) {
  return tags.get(tag) ?? tag;
}

export function confidence(se: number) {
  if (se < 0.35) return "chắc chắn";
  if (se < 0.6) return "khá chắc chắn";
  return "cần làm thêm câu";
}

/** PDF text keeps the page's hard line breaks; join single breaks, keep blank-line paragraph breaks. */
export function reflow(text: string) {
  return text.replace(/([^\n])\n(?!\n)/g, "$1");
}
