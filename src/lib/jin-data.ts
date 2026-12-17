// jin_public.json を読んで返すだけ（計算は Python 側の責務。ここは配信のみ）。
// 観測値 + 方法論 + movers のみ。予測・確率は一切含めない。
// 配信は英語だけ：分類名・品名はここで英語に置き換える（src/lib/en.ts）。

import jin from "@/data/jin_public.json";
import { categoriesEn, categoryEn, categoryGroupsEn, itemEn } from "./en";

type SeriesRow = (typeof jin.series)[number] & {
  imputed_categories_excl?: string[];
  imputed_categories_incl?: string[];
};
type Mover = { category: string; item: string; pct: number; promo_tag: boolean; note?: string };

export function getJinLatest() {
  // latest は観測値 + coverage_note + methodology を内包。source_timestamp を併記。
  // passthrough_gap は追加のみ・nullable（上流CGPI↔下流JIN の観測ブロック。
  // 数値gapは not_comparable で非公開＝予測publishにならない）。欠けても応答は成立する。
  const latest = jin.latest as typeof jin.latest & { imputed_categories?: unknown };
  return {
    ...latest,
    imputed_categories: categoryGroupsEn(latest.imputed_categories ?? null),
    source_timestamp: jin.generated_at,
    passthrough_gap: jin.passthrough_gap ?? null,
  };
}

function seriesRowEn(r: SeriesRow) {
  return {
    ...r,
    ...(r.imputed_categories_excl ? { imputed_categories_excl: categoriesEn(r.imputed_categories_excl) } : {}),
    ...(r.imputed_categories_incl ? { imputed_categories_incl: categoriesEn(r.imputed_categories_incl) } : {}),
  };
}

export function getJinSeries(from?: string | null, to?: string | null) {
  const series = (jin.series as SeriesRow[])
    .filter((r) => (!from || r.date >= from) && (!to || r.date <= to))
    .map(seriesRowEn);
  return {
    source: jin.source,
    base_date: jin.base_date,
    methodology: jin.methodology,
    coverage_note: jin.coverage_note,
    series,
  };
}

export const moverEn = (m: Mover) => ({ ...m, category: categoryEn(m.category), item: itemEn(m.item) });

export function getJinMovers(date?: string | null) {
  const as_of = date || jin.latest?.as_of;
  const byDate = jin.movers_by_date as Record<string, Mover[]>;
  const movers = ((as_of && byDate[as_of]) || []).map(moverEn);
  return {
    source: jin.source,
    as_of,
    movers,
    methodology: jin.methodology,
    coverage_note: jin.coverage_note,
  };
}
