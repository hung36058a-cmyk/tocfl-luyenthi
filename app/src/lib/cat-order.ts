import { nextItem, type State } from "@tocfl-cat/cat-engine";

export const CAT_COUNT = 35;

// Each skill has its own ability estimate. Keep the full response list for history.
export function nextCatItem(state: State) {
  for (const section of ["listening", "reading"] as const) {
    const bank = state.bank.filter((item) => item.section === section);
    const ids = new Set(bank.map((item) => item.id));
    const responses = state.responses.filter((row) => ids.has(row.itemId));
    if (responses.length < Math.min(CAT_COUNT, bank.length)) {
      return nextItem({ ...state, bank, responses });
    }
  }
  return null;
}
