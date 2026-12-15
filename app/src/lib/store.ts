// Client-side store: static item bank + IndexedDB user state. No server, no SQLite.
// Everything here runs in the browser so the app is a static PWA that works offline.

import type { BankItem, Config, State } from "@tocfl-cat/cat-engine";
import type { Card, Grade } from "ts-fsrs";
import { withBase } from "./base-path";
import { idb } from "./idb";
import { groupIds, toBankItem, type Item } from "./items";
import { newCard, rate as rateCardFn } from "./review";
import { readBook, reviewIds } from "./study-book";
import { summarize } from "./score";
import { fixedOrder, FORM_ID, FORM_SECTION_SIZE, FORM_SECTIONS, type FixedForm } from "./form-order";

export const PLAY_LIMIT = Number(process.env.NEXT_PUBLIC_PLAY_LIMIT ?? 1);
export const ID_RE = /^[a-z0-9-]{1,100}$/;

export interface SessionConfig extends Config {
  readingDeadline?: number;
  form_id?: string;
  form_items?: string[];
}

export interface AudioPosition {
  index: number;
  seconds: number;
  ended: boolean;
}

export interface BreakState {
  selected: number | null;
  elapsed: number;
  remaining?: number;
  audio?: AudioPosition;
}

export interface SessionRecord {
  pause?: BreakState;
  id: string;
  state: State & { config: SessionConfig };
  chosen: Record<string, number>;
}

export interface StoredSession extends SessionRecord {
  createdAt: number;
  finishedAt: number | null;
}

export interface ResponseRow {
  id?: number;
  sessionId: string;
  seq: number;
  itemId: string;
  chosen: number;
  correct: boolean;
  ms: number;
  createdAt: number;
}

export interface Snapshot {
  id: number;
  sessionId: string;
  createdAt: number;
  theta: number;
  se: number;
  percent: number;
  nItems: number;
}

export interface DueCard {
  itemId: string;
  due: number;
  reason: string | null;
}

interface ReviewCardRow {
  itemId: string;
  card: string; // JSON of the ts-fsrs Card
  due: number;
  reason: string | null;
  createdAt: number;
}

// ---- static bundle (fetched once, cached in memory) ------------------------------------------------

interface Bundle {
  items: Item[];
  byId: Map<string, Item>;
  groups: Map<string, string | null>;
  forms: FixedForm[];
}

let bundlePromise: Promise<Bundle> | null = null;

async function fetchJson(url: string): Promise<unknown | null> {
  try {
    const res = await fetch(url, { cache: "force-cache" });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/** Load /data/bank.json + /data/forms.json once. Missing files = empty bank (public content-free demo). */
export function loadBundle(): Promise<Bundle> {
  bundlePromise ??= (async () => {
    const [bankRaw, formsRaw] = await Promise.all([fetchJson(withBase("/data/bank.json")), fetchJson(withBase("/data/forms.json"))]);
    const items = ((bankRaw as { items?: Item[] } | null)?.items ?? []) as Item[];
    const rawForms = ((formsRaw as { forms?: FixedForm[] } | null)?.forms ?? []) as FixedForm[];
    const forms = rawForms.filter(
      (form) =>
        form &&
        typeof form.id === "string" &&
        FORM_ID.test(form.id) &&
        form.band === form.id[0] &&
        FORM_SECTIONS.every(
          (section) =>
            Array.isArray(form.sections?.[section]) &&
            form.sections[section].length === FORM_SECTION_SIZE &&
            form.sections[section].every((id) => typeof id === "string" && ID_RE.test(id)),
        ),
    );
    return { items, byId: new Map(items.map((it) => [it.id, it])), groups: groupIds(items), forms };
  })();
  return bundlePromise;
}

export async function getItem(id: string): Promise<Item | null> {
  const { byId } = await loadBundle();
  return byId.get(id) ?? null;
}

export async function itemsById(ids: string[]): Promise<Map<string, Item>> {
  const { byId } = await loadBundle();
  return new Map([...new Set(ids)].map((id) => [id, byId.get(id)]).filter((entry): entry is [string, Item] => entry[1] !== undefined));
}

export async function bankItems(): Promise<BankItem[]> {
  const { items, groups } = await loadBundle();
  return items
    .slice()
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((it) => toBankItem(it, groups.get(it.id) ?? null));
}

export async function getForms(): Promise<FixedForm[]> {
  const { forms } = await loadBundle();
  return forms;
}

export interface FixedFormMeta {
  id: string;
  band: "A" | "B" | "C";
}

export async function listFixedForms(): Promise<FixedFormMeta[]> {
  const { forms, byId } = await loadBundle();
  return forms.flatMap((form) => {
    const ordered = fixedOrder(form, byId);
    if (!ordered || ordered.some((item) => item.band !== form.band)) return [];
    return [{ id: form.id, band: form.band }];
  });
}

export async function getForm(id: string): Promise<{ form: FixedForm; bank: BankItem[] } | null> {
  const { forms, byId, groups } = await loadBundle();
  const form = forms.find((f) => f.id === id);
  if (!form) return null;
  const ordered = fixedOrder(form, byId);
  if (!ordered || ordered.some((item) => item.band !== form.band)) return null;
  return { form, bank: ordered.map((it) => toBankItem(it, groups.get(it.id) ?? null)) };
}

// ---- localStorage session (instant resume; IDB is the durable copy) --------------------------------

const KEY = "tocfl:session";
const LATEST = `${KEY}:latest`;
const storageKey = (formId?: string | null) => (formId ? `${KEY}:${formId}` : KEY);

export function saveLocal(rec: SessionRecord) {
  const key = storageKey(rec.state.config.form_id);
  localStorage.setItem(key, JSON.stringify(rec));
  localStorage.setItem(LATEST, key);
}

export function clearLocal(formId?: string | null) {
  const key = storageKey(formId);
  localStorage.removeItem(key);
  if (localStorage.getItem(LATEST) === key) localStorage.removeItem(LATEST);
}

function loadLocal(formId?: string | null): SessionRecord | null {
  try {
    const key = formId === undefined ? localStorage.getItem(LATEST) ?? KEY : storageKey(formId);
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as SessionRecord) : null;
  } catch {
    return null;
  }
}

export function localFormSession(formId: string | null): SessionRecord | null {
  return loadLocal(formId);
}

// ---- session persistence (IndexedDB) ---------------------------------------------------------------

/** Persist the full record (idempotent) and its flattened responses for dashboard/history. */
export async function persistSession(rec: SessionRecord): Promise<void> {
  const existing = await idb.get<StoredSession>("sessions", rec.id);
  const now = Date.now();
  const stored: StoredSession = { ...rec, createdAt: existing?.createdAt ?? now, finishedAt: existing?.finishedAt ?? null };
  await idb.put("sessions", stored);

  const rows = await idb.all<ResponseRow>("responses");
  for (const row of rows) if (row.sessionId === rec.id && row.id !== undefined) await idb.del("responses", row.id);
  for (let seq = 0; seq < rec.state.responses.length; seq++) {
    const r = rec.state.responses[seq];
    await idb.put("responses", {
      sessionId: rec.id, seq, itemId: r.itemId, chosen: rec.chosen[r.itemId] ?? -1, correct: r.correct, ms: r.ms, createdAt: now + seq,
    } satisfies ResponseRow);
  }
}

export async function loadSession(id: string): Promise<(SessionRecord & { finished: boolean }) | null> {
  const s = await idb.get<StoredSession>("sessions", id);
  if (!s) return null;
  return { ...s, finished: s.finishedAt !== null, state: s.state, chosen: s.chosen };
}

/** The unfinished session for a scope: localStorage first, else the newest unfinished one in IDB. */
export async function resume(formId?: string | null): Promise<SessionRecord | null> {
  const local = loadLocal(formId);
  if (local) {
    return local;
  }
  const sessions = await idb.all<StoredSession>("sessions");
  const unfinished = sessions
    .filter((s) => s.finishedAt === null)
    .filter((s) => {
      const configForm = s.state.config.form_id;
      if (formId === undefined) return true;
      if (formId === null) return !configForm;
      return configForm === formId;
    })
    .sort((a, b) => b.createdAt - a.createdAt);
  const found = unfinished[0];
  if (!found) return null;
  const rec: SessionRecord = { pause: found.pause, id: found.id, state: found.state, chosen: found.chosen };
  saveLocal(rec);
  return rec;
}

export type FinishResult =
  | { ok: true; snapshot: Omit<Snapshot, "id"> & { band: "A" | "B" | "C"; level: number } }
  | { ok: false; reason: "not found" | "finished" | "form incomplete" };

export async function finishSession(id: string): Promise<FinishResult> {
  const s = await idb.get<StoredSession>("sessions", id);
  if (!s) return { ok: false, reason: "not found" };
  if (s.finishedAt !== null) return { ok: false, reason: "finished" };
  if (s.state.config.form_items && s.state.responses.length !== s.state.config.form_items.length) {
    return { ok: false, reason: "form incomplete" };
  }
  const sum = summarize(s.state);
  const now = Date.now();
  const snap: Omit<Snapshot, "id"> = { sessionId: id, createdAt: now, theta: sum.theta, se: sum.se, percent: sum.percent, nItems: sum.n };
  await idb.put("snapshots", snap);
  await idb.put("sessions", { ...s, finishedAt: now });
  return { ok: true, snapshot: { ...snap, band: sum.band, level: sum.level } };
}

// ---- history / dashboard ---------------------------------------------------------------------------

async function submittedIds() {
  const sessions = await idb.all<StoredSession>("sessions");
  return new Set(sessions.filter(s => typeof s.finishedAt === "number").map(s => s.id));
}

export async function listSnapshots(): Promise<Snapshot[]> {
  const [rows, submitted] = await Promise.all([idb.all<Snapshot>("snapshots"), submittedIds()]);
  return rows.filter(s => submitted.has(s.sessionId)).sort((a, b) => b.createdAt - a.createdAt);
}

// Only a submitted attempt can contribute to scores, history or the mistake log.
export async function listResponses(sessionId?: string): Promise<ResponseRow[]> {
  const submitted = await submittedIds();
  if (sessionId && !submitted.has(sessionId)) return [];
  const rows = await idb.all<ResponseRow>("responses");
  return rows
    .filter(r => submitted.has(r.sessionId) && (!sessionId || r.sessionId === sessionId))
    .sort((a, b) => (sessionId ? a.seq - b.seq : (a.createdAt ?? 0) - (b.createdAt ?? 0)));
}

// ---- review (explicitly saved questions only) ------------------------------------------------------

// Keep previous scheduling data, but never surface an old automatic card without a bookmark.
async function reviewRows(now = new Date()): Promise<ReviewCardRow[]> {
  const book = readBook();
  if (!book.exams.some(group => group.marks.length)) return [];
  const ids = reviewIds(book, await submittedIds());
  if (!ids.size) return [];
  const [{ byId }, stored] = await Promise.all([loadBundle(), idb.all<ReviewCardRow>("reviewCards")]);
  const existing = new Map(stored.map(row => [row.itemId, row]));
  const card = newCard(now);
  return Array.from(ids).filter(id => byId.has(id)).map(itemId => existing.get(itemId) ?? {
    itemId, card: JSON.stringify(card), due: now.getTime(), reason: null, createdAt: now.getTime(),
  });
}

export async function listDueCards(dueBefore = Date.now()): Promise<DueCard[]> {
  const rows = await reviewRows(new Date(dueBefore));
  return rows
    .filter((c) => c.due <= dueBefore)
    .sort((a, b) => a.due - b.due)
    .map((c) => ({ itemId: c.itemId, due: c.due, reason: c.reason }));
}

export async function listAllCards(): Promise<Map<string, DueCard>> {
  const rows = await reviewRows();
  return new Map(rows.map((c) => [c.itemId, { itemId: c.itemId, due: c.due, reason: c.reason }]));
}

export async function rateCard(itemId: string, grade: Grade, reason: string | null): Promise<DueCard | null> {
  const row = (await reviewRows()).find((c) => c.itemId === itemId);
  if (!row) return null;
  const card = rateCardFn(JSON.parse(row.card) as Card, grade, new Date());
  const next: ReviewCardRow = { ...row, card: JSON.stringify(card), due: card.due.getTime(), reason };
  await idb.put("reviewCards", next);
  return { itemId, due: next.due, reason };
}

// ---- forms progress --------------------------------------------------------------------------------

export interface FormStatus {
  answered?: number;
  latest?: { sessionId: string; percent: number };
}

export async function fixedFormProgress(): Promise<Record<string, FormStatus>> {
  const sessions = await idb.all<StoredSession>("sessions");
  const result: Record<string, FormStatus> = {};
  for (const s of sessions.sort((a, b) => (b.finishedAt ?? b.createdAt) - (a.finishedAt ?? a.createdAt))) {
    const id = s.state.config.form_id;
    if (!id) continue;
    const status: FormStatus = result[id] ??= {};
    const rows = s.state.responses;
    if (s.finishedAt === null) status.answered ??= rows.length;
    else if (!status.latest) {
      const percent = rows.length ? (100 * rows.filter(r => r.correct).length) / rows.length : 0;
      status.latest = { sessionId: s.id, percent };
    }
  }
  return result;
}
