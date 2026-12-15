import type { BankItem, Section, State } from "@tocfl-cat/cat-engine";

export const FORM_SECTIONS = ["listening", "reading"] as const;
export const FORM_SECTION_SIZE = 50;
export const FORM_ID = /^[ABC]-(0[1-9]|[1-7][0-9]|80)$/;

export interface FixedForm {
  id: string;
  band: "A" | "B" | "C";
  sections: Record<Section, string[]>;
}

export function formItemIds(form: FixedForm) {
  return FORM_SECTIONS.flatMap((section) => form.sections[section]);
}

export function fixedOrder<T extends { id: string; section: string }>(form: FixedForm, bank: Map<string, T>): T[] | null {
  const ordered: T[] = [];
  const seen = new Set<string>();
  for (const section of FORM_SECTIONS) {
    const ids = form.sections?.[section];
    if (!Array.isArray(ids) || ids.length !== FORM_SECTION_SIZE) return null;
    for (const id of ids) {
      const item = bank.get(id);
      if (!item || item.section !== section || seen.has(id)) return null;
      ordered.push(item);
      seen.add(id);
    }
  }
  return ordered;
}

export function nextFixedItem(state: State): BankItem | null {
  return state.bank[state.responses.length] ?? null;
}

export function rawFormScores(state: State) {
  const correct = new Set(state.responses.filter((response) => response.correct).map((response) => response.itemId));
  const scores = { listening: 0, reading: 0 };
  for (const item of state.bank) {
    if (correct.has(item.id)) scores[item.section]++;
  }
  return scores;
}
