// CAT engine per docs/adr/0003-irt-cat.md: 3PL, EAP, constrained Fisher selection.
// Pure: no DOM, no I/O, no clock. Every state is plain JSON.

export type Section = 'listening' | 'reading';

export interface Irt {
  a: number;
  b: number;
  c: number;
}

/** Only the fields the engine needs from item.schema.json, plus optional testlet group. */
export interface BankItem {
  id: string;
  irt: Irt;
  section: Section;
  tags: string[];
  group_id?: string;
}

export interface Config {
  maxItems: number;
  seTarget: number;
  /** Total answer time budget in ms (sum of `ms` passed to answer). Omit for no limit. */
  timeLimitMs?: number;
  topK: number;
  seed: number;
}

export interface ResponseRec {
  itemId: string;
  correct: boolean;
  ms: number;
}

export interface State {
  bank: BankItem[];
  config: Config;
  responses: ResponseRec[];
}

export interface Estimate {
  theta: number;
  se: number;
}

export const D = 1.7;
export const DEFAULT_CONFIG: Config = { maxItems: 40, seTarget: 0.3, topK: 5, seed: 1 };

const LEVEL_BASE = [-2.0, -1.2, -0.4, 0.4, 1.2, 2.0];

/** Cold-start params. level 1..6, posInPart in [0,1] (relative position of the item in its part). */
export function coldStartIrt(level: number, posInPart: number): Irt {
  const base = LEVEL_BASE[level - 1];
  if (base === undefined) throw new Error(`level must be 1..6, got ${level}`);
  return { a: 1.0, b: base + 0.6 * (posInPart - 0.5), c: 0.25 };
}

export function prob(theta: number, { a, b, c }: Irt): number {
  return c + (1 - c) / (1 + Math.exp(-D * a * (theta - b)));
}

export function fisherInfo(theta: number, irt: Irt): number {
  const p = prob(theta, irt);
  const { a, c } = irt;
  return (D * a) ** 2 * ((1 - p) / p) * ((p - c) / (1 - c)) ** 2;
}

// 61 quadrature points on [-4, 4], N(0,1) prior (unnormalized; normalized in eap).
const GRID = Array.from({ length: 61 }, (_, i) => -4 + (8 * i) / 60);
const LOG_PRIOR = GRID.map((x) => -0.5 * x * x);

export function eap(obs: { irt: Irt; correct: boolean }[]): Estimate {
  const logPost = GRID.map((t, i) => {
    let s = LOG_PRIOR[i];
    for (const o of obs) {
      const p = prob(t, o.irt);
      s += Math.log(o.correct ? p : 1 - p);
    }
    return s;
  });
  const max = Math.max(...logPost);
  const w = logPost.map((l) => Math.exp(l - max));
  const sum = w.reduce((x, y) => x + y, 0);
  const theta = w.reduce((acc, wi, i) => acc + wi * GRID[i], 0) / sum;
  const v = w.reduce((acc, wi, i) => acc + wi * (GRID[i] - theta) ** 2, 0) / sum;
  return { theta, se: Math.sqrt(v) };
}

export function startSession(bank: BankItem[], config: Partial<Config> = {}): State {
  const ids = new Set<string>();
  for (const it of bank) {
    if (ids.has(it.id)) throw new Error(`duplicate item id ${it.id}`);
    ids.add(it.id);
  }
  return { bank, config: { ...DEFAULT_CONFIG, ...config }, responses: [] };
}

function itemMap(state: State): Map<string, BankItem> {
  return new Map(state.bank.map((it) => [it.id, it]));
}

export function answer(state: State, itemId: string, correct: boolean, ms: number): State {
  if (!itemMap(state).has(itemId)) throw new Error(`unknown item ${itemId}`);
  if (state.responses.some((r) => r.itemId === itemId)) throw new Error(`item ${itemId} already answered`);
  return { ...state, responses: [...state.responses, { itemId, correct, ms }] };
}

export function estimate(state: State): Estimate & { perTag: Record<string, Estimate & { n: number }> } {
  const map = itemMap(state);
  const obs = state.responses.map((r) => ({ item: map.get(r.itemId)!, correct: r.correct }));
  const perTag: Record<string, Estimate & { n: number }> = {};
  const tags = new Set(obs.flatMap((o) => o.item.tags));
  for (const tag of tags) {
    const sub = obs.filter((o) => o.item.tags.includes(tag));
    perTag[tag] = { ...eap(sub.map((o) => ({ irt: o.item.irt, correct: o.correct }))), n: sub.length };
  }
  return { ...eap(obs.map((o) => ({ irt: o.item.irt, correct: o.correct }))), perTag };
}

// mulberry32; seeded per step so nextItem is idempotent and resume-safe without mutable RNG state.
function rand(seed: number, step: number): number {
  let t = (seed + Math.imul(step + 1, 0x9e3779b9)) >>> 0;
  t = (t + 0x6d2b79f5) >>> 0;
  let r = Math.imul(t ^ (t >>> 15), t | 1);
  r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
  return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
}

/** Apply a filter only if it leaves something (constraints are soft when the bank runs out). */
function narrow<T>(xs: T[], pred: (x: T) => boolean): T[] {
  const ys = xs.filter(pred);
  return ys.length ? ys : xs;
}

export function nextItem(state: State): BankItem | null {
  const map = itemMap(state);
  const used = new Set(state.responses.map((r) => r.itemId));
  let cand = state.bank.filter((it) => !used.has(it.id));
  if (!cand.length) return null;

  // Testlet: once a group is started, finish it before anything else.
  const last = state.responses.length ? map.get(state.responses[state.responses.length - 1].itemId) : undefined;
  if (last?.group_id) {
    const rest = cand.filter((it) => it.group_id === last.group_id);
    if (rest.length) cand = rest;
  }

  // Section balance: keep |listening - reading| <= 1.
  let diff = 0;
  for (const r of state.responses) diff += map.get(r.itemId)!.section === 'listening' ? 1 : -1;
  if (diff >= 1) cand = narrow(cand, (it) => it.section === 'reading');
  if (diff <= -1) cand = narrow(cand, (it) => it.section === 'listening');

  // Tag coverage: prefer items that carry a tag not yet seen.
  const seen = new Set(state.responses.flatMap((r) => map.get(r.itemId)!.tags));
  cand = narrow(cand, (it) => it.tags.some((t) => !seen.has(t)));

  const { theta } = estimate(state);
  const ranked = cand
    .map((it) => ({ it, info: fisherInfo(theta, it.irt) }))
    .sort((x, y) => y.info - x.info || (x.it.id < y.it.id ? -1 : 1));
  const top = ranked.slice(0, Math.max(1, state.config.topK));
  return top[Math.floor(rand(state.config.seed, state.responses.length) * top.length)].it;
}

export type StopReason = 'se' | 'maxItems' | 'time' | 'bankExhausted';

export function stopReason(state: State): StopReason | null {
  const { config, responses } = state;
  if (responses.length >= config.maxItems) return 'maxItems';
  if (config.timeLimitMs !== undefined && responses.reduce((s, r) => s + r.ms, 0) >= config.timeLimitMs) return 'time';
  if (responses.length && estimate(state).se < config.seTarget) return 'se';
  if (responses.length >= state.bank.length) return 'bankExhausted';
  return null;
}

export function shouldStop(state: State): boolean {
  return stopReason(state) !== null;
}
