// Monte Carlo check of the CAT engine. Synthetic numeric parameters only: no item content, nothing written to disk.
import { answer, BankItem, coldStartIrt, estimate, Irt, nextItem, prob, startSession, stopReason } from '../src/index';

const TAGS = ['vocab', 'grammar', 'idiom', 'inference', 'detail', 'main-idea', 'hanzi', 'pragmatics'];
const N_SIMULEES = 200;
const SEED = 20261208;

function mulberry32(seed: number) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), t | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
const normal = (u: () => number) => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());

interface SimItem { item: BankItem; truth: Irt }

/** coldStart=true: engine sees ADR cold-start params, responses come from perturbed "true" params. */
function makeBank(n: number, coldStart: boolean, u: () => number): SimItem[] {
  const out: SimItem[] = [];
  let group = 0;
  for (let i = 0; out.length < n; i++) {
    const section = i % 2 ? 'reading' : 'listening';
    const level = 1 + Math.floor(u() * 6);
    const cold = coldStartIrt(level, u());
    // ~1/3 of reading slots become a 3-item testlet sharing level.
    const size = section === 'reading' && u() < 1 / 3 ? Math.min(3, n - out.length) : 1;
    const gid = size > 1 ? `g${group++}` : undefined;
    for (let k = 0; k < size; k++) {
      const c0 = k === 0 ? cold : coldStartIrt(level, u());
      const truth: Irt = { a: 0.6 + 1.2 * u(), b: c0.b + 0.5 * normal(u), c: 0.15 + 0.15 * u() };
      const tags = [TAGS[Math.floor(u() * 8)]];
      if (u() < 0.4) { const t = TAGS[Math.floor(u() * 8)]; if (!tags.includes(t)) tags.push(t); }
      out.push({
        item: { id: `s${out.length}`, irt: coldStart ? c0 : truth, section, tags, ...(gid ? { group_id: gid } : {}) },
        truth,
      });
    }
  }
  return out;
}

function simulate(n: number, coldStart: boolean) {
  const u = mulberry32(SEED + n * 10 + (coldStart ? 1 : 0));
  const sim = makeBank(n, coldStart, u);
  const truth = new Map(sim.map((s) => [s.item.id, s.truth]));
  const bank = sim.map((s) => s.item);
  let errSum = 0, sqSum = 0, seSum = 0, itemsSum = 0, bySe = 0, byMax = 0, other = 0, tagFrac = 0, allTags = 0, maxDiff = 0;
  for (let j = 0; j < N_SIMULEES; j++) {
    const theta = normal(u);
    let s = startSession(bank, { seed: SEED + j });
    while (!stopReason(s)) {
      const it = nextItem(s)!;
      s = answer(s, it.id, u() < prob(theta, truth.get(it.id)!), 30000);
    }
    const e = estimate(s);
    errSum += e.theta - theta; sqSum += (e.theta - theta) ** 2; seSum += e.se; itemsSum += s.responses.length;
    const r = stopReason(s);
    if (r === 'se') bySe++; else if (r === 'maxItems') byMax++; else other++;
    const covered = Object.keys(e.perTag).length;
    tagFrac += covered / TAGS.length; if (covered === TAGS.length) allTags++;
    let d = 0; const sec = new Map(bank.map((b) => [b.id, b.section]));
    for (const x of s.responses) { d += sec.get(x.itemId) === 'listening' ? 1 : -1; maxDiff = Math.max(maxDiff, Math.abs(d)); }
  }
  const N = N_SIMULEES, pct = (x: number) => ((100 * x) / N).toFixed(1);
  return {
    bank: n, params: coldStart ? 'cold-start (misspecified)' : 'true',
    bias: (errSum / N).toFixed(3), rmse: Math.sqrt(sqSum / N).toFixed(3), meanSE: (seSum / N).toFixed(3),
    meanItems: (itemsSum / N).toFixed(1), stopSE: pct(bySe), stopMax: pct(byMax), stopOther: pct(other),
    tagCoverage: (100 * tagFrac / N).toFixed(1), allTags: pct(allTags), maxSectionGap: maxDiff,
  };
}

const rows = [150, 400].flatMap((n) => [simulate(n, false), simulate(n, true)]);
const cols = Object.keys(rows[0]) as (keyof (typeof rows)[0])[];
console.log(`simulees=${N_SIMULEES} theta~N(0,1) seed=${SEED} maxItems=40 seTarget=0.3 topK=5`);
console.log(`| ${cols.join(' | ')} |\n|${cols.map(() => '---').join('|')}|`);
for (const r of rows) console.log(`| ${cols.map((c) => r[c]).join(' | ')} |`);
