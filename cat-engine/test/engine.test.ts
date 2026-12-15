import { describe, expect, it } from 'vitest';
import {
  answer, BankItem, coldStartIrt, eap, estimate, fisherInfo, nextItem, prob, shouldStop, startSession, State, stopReason,
} from '../src/index';

const TAGS = ['vocab', 'grammar', 'idiom', 'inference', 'detail', 'main-idea', 'hanzi', 'pragmatics'];

function bank(n: number): BankItem[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `i${i}`,
    irt: { a: 0.8 + (i % 5) * 0.2, b: -2.5 + (5 * i) / n, c: 0.25 },
    section: i % 2 ? 'reading' : 'listening',
    tags: [TAGS[i % TAGS.length]],
  }));
}

describe('3PL + cold start', () => {
  it('P at theta=b is c + (1-c)/2', () => {
    expect(prob(0.3, { a: 1.4, b: 0.3, c: 0.25 })).toBeCloseTo(0.625, 12);
  });
  it('cold start follows the ADR formula', () => {
    expect(coldStartIrt(1, 0)).toEqual({ a: 1, b: -2.3, c: 0.25 });
    expect(coldStartIrt(6, 1).b).toBeCloseTo(2.3, 12);
    expect(() => coldStartIrt(7, 0)).toThrow();
  });
  it('Fisher info equals numerical -E[d2 logL]', () => {
    const irt = { a: 1.2, b: 0.5, c: 0.2 };
    const h = 1e-5, t = 0.1;
    const dp = (prob(t + h, irt) - prob(t - h, irt)) / (2 * h);
    const p = prob(t, irt);
    expect(fisherInfo(t, irt)).toBeCloseTo((dp * dp) / (p * (1 - p)), 6);
  });
});

describe('EAP', () => {
  it('no responses -> prior mean 0, SD ~1', () => {
    const e = eap([]);
    expect(e.theta).toBeCloseTo(0, 10);
    expect(e.se).toBeCloseTo(1, 2);
  });
  it('matches brute-force hand computation on 2 items', () => {
    const i1 = { a: 1, b: 0, c: 0.25 }, i2 = { a: 1.5, b: 1, c: 0.2 };
    // Hand: written out independently of the engine, 61 points, unnormalized N(0,1) weights.
    let num = 0, den = 0, sq = 0;
    for (let k = 0; k <= 60; k++) {
      const t = -4 + (8 * k) / 60;
      const p1 = 0.25 + 0.75 / (1 + Math.exp(-1.7 * 1 * (t - 0)));
      const p2 = 0.2 + 0.8 / (1 + Math.exp(-1.7 * 1.5 * (t - 1)));
      const w = Math.exp(-t * t / 2) * p1 * (1 - p2);
      num += w * t; den += w; sq += w * t * t;
    }
    const theta = num / den, se = Math.sqrt(sq / den - theta * theta);
    const e = eap([{ irt: i1, correct: true }, { irt: i2, correct: false }]);
    expect(e.theta).toBeCloseTo(theta, 10);
    expect(e.se).toBeCloseTo(se, 10);
  });
  it('all correct moves theta up, all wrong down', () => {
    const it3 = [0, 0.5, 1].map((b) => ({ irt: { a: 1, b, c: 0.25 } }));
    expect(eap(it3.map((x) => ({ ...x, correct: true }))).theta).toBeGreaterThan(0.3);
    expect(eap(it3.map((x) => ({ ...x, correct: false }))).theta).toBeLessThan(-0.3);
  });
});

function run(s: State, k: number, answerFn = (_: BankItem, i: number) => i % 3 !== 0): State {
  for (let i = 0; i < k && !shouldStop(s); i++) {
    const it = nextItem(s)!;
    s = answer(s, it.id, answerFn(it, i), 1000);
  }
  return s;
}

describe('selection constraints', () => {
  it('no repeats, section balance within 1, all tags covered early', () => {
    const b = bank(120);
    let s = startSession(b, { seed: 7, seTarget: 0 });
    const byId = new Map(b.map((x) => [x.id, x]));
    let diff = 0;
    for (let i = 0; i < 30; i++) {
      const it = nextItem(s)!;
      expect(s.responses.some((r) => r.itemId === it.id)).toBe(false);
      s = answer(s, it.id, i % 2 === 0, 500);
      diff += it.section === 'listening' ? 1 : -1;
      expect(Math.abs(diff)).toBeLessThanOrEqual(1);
    }
    const tagsSeen = new Set(s.responses.slice(0, 8).flatMap((r) => byId.get(r.itemId)!.tags));
    expect(tagsSeen.size).toBe(TAGS.length);
    expect(Object.keys(estimate(s).perTag).sort()).toEqual([...TAGS].sort());
  });
  it('keeps a testlet together', () => {
    const b = bank(40).map((x, i) => (i >= 10 && i < 14 ? { ...x, section: 'reading' as const, group_id: 'g1' } : x));
    let s = startSession(b, { seed: 3, seTarget: 0 });
    s = run(s, 40);
    const order = s.responses.map((r) => r.itemId);
    const pos = ['i10', 'i11', 'i12', 'i13'].map((id) => order.indexOf(id)).sort((x, y) => x - y);
    expect(pos[0]).toBeGreaterThanOrEqual(0);
    expect(pos[3] - pos[0]).toBe(3);
  });
  it('picks among top-K by information', () => {
    const b = bank(200);
    const s = startSession(b, { seed: 11, topK: 1 });
    // theta=0 at start; with K=1 and tag filter, choice is max-info among items with unseen tags.
    const best = [...b].sort((x, y) => fisherInfo(0, y.irt) - fisherInfo(0, x.irt))[0];
    expect(nextItem(s)!.id).toBe(best.id);
  });
  it('rejects bad answers', () => {
    const s = startSession(bank(10));
    expect(() => answer(s, 'nope', true, 1)).toThrow();
    const s2 = answer(s, 'i0', true, 1);
    expect(() => answer(s2, 'i0', true, 1)).toThrow();
  });
});

describe('stopping', () => {
  it('stops at maxItems', () => {
    const s = run(startSession(bank(100), { maxItems: 12, seTarget: 0 }), 100);
    expect(s.responses.length).toBe(12);
    expect(stopReason(s)).toBe('maxItems');
  });
  it('stops on time budget', () => {
    const s = run(startSession(bank(100), { timeLimitMs: 5000, seTarget: 0 }), 100);
    expect(s.responses.length).toBe(5);
    expect(stopReason(s)).toBe('time');
  });
  it('stops on SE when enough information', () => {
    const b = bank(300).map((x) => ({ ...x, irt: { ...x.irt, a: 2 } }));
    const s = run(startSession(b, { seed: 2 }), 100);
    expect(stopReason(s)).toBe('se');
    expect(estimate(s).se).toBeLessThan(0.3);
  });
});

describe('resume', () => {
  it('serialized state gives identical next steps', () => {
    let s = run(startSession(bank(150), { seed: 42, seTarget: 0 }), 10);
    const restored: State = JSON.parse(JSON.stringify(s));
    expect(nextItem(restored)).toEqual(nextItem(s));
    expect(nextItem(s)).toEqual(nextItem(s)); // idempotent
    const a = run(s, 10), b = run(restored, 10);
    expect(b.responses).toEqual(a.responses);
    expect(estimate(b)).toEqual(estimate(a));
  });
});
