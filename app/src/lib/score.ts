import { estimate, type State } from "@tocfl-cat/cat-engine";

// ADR 0003 cold-start level bases; level 1-2 = Band A, 3-4 = B, 5-6 = C.
const LEVEL_BASE = [-2.0, -1.2, -0.4, 0.4, 1.2, 2.0];

export function bandOf(theta: number): { band: "A" | "B" | "C"; level: number } {
  let level = 1;
  for (let i = 1; i < LEVEL_BASE.length; i++) if (Math.abs(theta - LEVEL_BASE[i]) < Math.abs(theta - LEVEL_BASE[level - 1])) level = i + 1;
  return { band: level <= 2 ? "A" : level <= 4 ? "B" : "C", level };
}

export interface Summary {
  theta: number;
  se: number;
  /** % correct of answered items. */
  percent: number;
  n: number;
  band: "A" | "B" | "C";
  level: number;
}

export function summarize(state: State): Summary {
  const { theta, se } = estimate(state);
  const n = state.responses.length;
  const percent = n ? (100 * state.responses.filter((r) => r.correct).length) / n : 0;
  return { theta, se, percent, n, ...bandOf(theta) };
}
