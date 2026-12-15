// 週次の整理（一次資料で照合した数字と JIN の店頭観測の関係）。
// /api/jin/brief（全項目）・/api/jin/brief/{item}（項目ごと）・/api/jin/brief/items（無料の一覧）が使う。
// 中身は src/data/weekly_brief.json に週ごとに足す。項目 ID は週をまたいで同じ名前を使う。
// jin-relation には、リクエスト時の JIN の最新値（jin_public.json）を付ける。
import brief from "@/data/weekly_brief.json";
import { getJinLatest } from "./jin-data";

type Brief = (typeof brief.briefs)[number];
type Items = Record<string, Record<string, unknown>>;

export const BRIEF_ITEM_IDS: readonly string[] = brief.item_ids;
const WEEK_RE = /^\d{4}-\d{2}-\d{2}$/;

export function availableWeeks(): string[] {
  return brief.briefs.map((b) => b.week_of).sort();
}

/** week を指定しなければ最新の週。無い週・形の違う値は null。 */
export function findBrief(week?: string | null): Brief | null {
  const weeks = availableWeeks();
  const target = week ?? weeks[weeks.length - 1];
  if (!target || !WEEK_RE.test(target)) return null;
  return brief.briefs.find((b) => b.week_of === target) ?? null;
}

function itemsOf(b: Brief): Items {
  return b.items as unknown as Items;
}

/** その週にある項目 ID（item_ids の順）。 */
export function itemIdsOf(b: Brief): string[] {
  const items = itemsOf(b);
  return BRIEF_ITEM_IDS.filter((id) => id in items);
}

export function hasItem(week: string | null | undefined, id: string): boolean {
  const b = findBrief(week);
  return !!b && itemIdsOf(b).includes(id);
}

function itemBody(id: string, item: Record<string, unknown>) {
  return id === "jin-relation" ? { ...item, jin_latest: getJinLatest() } : item;
}

function header(b: Brief) {
  return {
    source: "japan-inflation-nowcast",
    note: brief.note_ja,
    week_of: b.week_of,
    period: b.period,
    prepared_at: b.prepared_at,
    available_weeks: availableWeeks(),
  };
}

/** 全項目（/api/jin/brief）。無い週は null。 */
export function getWeeklyBrief(week?: string | null) {
  const b = findBrief(week);
  if (!b) return null;
  const items = itemsOf(b);
  return {
    ...header(b),
    items: Object.fromEntries(itemIdsOf(b).map((id) => [id, itemBody(id, items[id])])),
  };
}

/** 1 項目（/api/jin/brief/{item}）。無い週・無い項目は null。 */
export function getBriefItem(week: string | null | undefined, id: string) {
  const b = findBrief(week);
  if (!b || !itemIdsOf(b).includes(id)) return null;
  return { ...header(b), item_id: id, item: itemBody(id, itemsOf(b)[id]) };
}

/** 無料の一覧（/api/jin/brief/items）の項目部分。URL・価格・払える方法は呼び出し側で付ける。 */
export function listBriefItems(week?: string | null) {
  const b = findBrief(week);
  if (!b) return null;
  const items = itemsOf(b);
  return {
    ...header(b),
    items: itemIdsOf(b).map((id) => ({
      id,
      title: items[id].title as string,
      released_on: items[id].released_on as string,
    })),
  };
}
