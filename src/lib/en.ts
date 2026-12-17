// API の配信は英語だけ（2026-12-17 の方針）。jin_public.json の分類名・品名は日本語のまま持ち
// （トップページの日本語表示が使う）、API に出すときにここで英語に置き換える。
// 英語名は src/data/item_labels_en.json（トップページの英語表示と同じ名前）。
// 載っていない名前は API に出さない：品名は "unlabeled item"、分類名は "unlabeled category" にし、
// tests-ts/english.test.ts が「全部の品名・分類名に英語名がある」ことを確かめる（観測日を足すときに英語名も足す）。
import labels from "@/data/item_labels_en.json";

const CATEGORIES = labels.categories as Record<string, string>;
const ITEMS = labels.items as Record<string, string>;

export const categoryEn = (c: string): string => CATEGORIES[c] ?? "unlabeled category";
export const itemEn = (i: string): string => ITEMS[i] ?? "unlabeled item";
export const hasCategoryEn = (c: string) => c in CATEGORIES;
export const hasItemEn = (i: string) => i in ITEMS;

/** 分類名の配列（imputed_categories など）を英語にする。null・配列以外はそのまま。 */
export function categoriesEn<T>(v: T): T {
  return (Array.isArray(v) ? v.map((c) => (typeof c === "string" ? categoryEn(c) : c)) : v) as T;
}

/** { excl_promo: [...], incl_promo: [...] } の形の分類名を英語にする。 */
export function categoryGroupsEn<T>(v: T): T {
  if (!v || typeof v !== "object" || Array.isArray(v)) return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, categoriesEn(x)])) as T;
}
