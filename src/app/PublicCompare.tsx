import jin from "@/data/jin_public.json";
import pub from "@/data/public_prices.json";
import PublicCompareView, { type CompareData } from "./PublicCompareView";

// 公的な小売価格（総務省 東京都区部・ALIC 東京23区）と JIN を品目ごとに並べる（併載。JIN の指数には混ぜない）。
// 公的統計は出典の値（円）をそのまま、JIN は基準日比 %（店の価格そのものは公開しない。CLAUDE.md §8）。
// JIN は月ごとに、公的統計の調査日（12日を含む週）に最も近い観測日の値を使う。
// ここ（サーバ側）は集計だけを行い、表示と日英の切り替えは PublicCompareView（クライアント側）に任せる。

type Mover = { category: string; item: string; pct: number; promo_tag: boolean };
type SeriesRow = { date: string; excl: number; incl: number; imputed_categories_incl?: string[] };
type AlicValue = {
  period: string;
  survey_date: string;
  price_yen_per_kg: number | null;
  mom_pct: number | null;
  promo_stores: number | null;
  surveyed_stores: number | null;
};
type PubItem = {
  key: string;
  label_ja: string;
  label_en: string;
  jin_items: string[];
  kouri?: { code: number; name: string; unit: string; values: Record<string, number | null> };
  alic?: { item: string; values: AlicValue[] };
};

const START = "2026-06"; // JIN の基準月から

function buildCompare(): CompareData {
  const items = pub.items as unknown as PubItem[];
  const series = jin.series as unknown as SeriesRow[];
  const movers = jin.movers_by_date as unknown as Record<string, Mover[]>;

  const periods = new Set<string>();
  for (const it of items) {
    for (const [p, v] of Object.entries(it.kouri?.values ?? {})) if (v !== null && p >= START) periods.add(p);
    for (const v of it.alic?.values ?? []) if (v.period >= START) periods.add(v.period);
  }
  const months = [...periods].sort();

  // 月ごとに、12日に最も近い JIN の観測日（基準日は除く）。
  const jinDates: Record<string, string | null> = {};
  for (const m of months) {
    const inMonth = series.map((r) => r.date).filter((d) => d.startsWith(m) && d !== jin.base_date);
    const target = Date.parse(`${m}-12`);
    inMonth.sort((a, b) => Math.abs(Date.parse(a) - target) - Math.abs(Date.parse(b) - target));
    jinDates[m] = inMonth[0] ?? null;
  }

  const categoryOf = new Map<string, string>();
  for (const list of Object.values(movers)) for (const mv of list) categoryOf.set(mv.item, mv.category);

  const jinCell = (item: string, date: string | null) => {
    if (!date) return { kind: "none" as const };
    const mv = (movers[date] ?? []).find((m) => m.item === item);
    if (mv) return { kind: "value" as const, pct: mv.pct, promo: mv.promo_tag };
    const row = series.find((r) => r.date === date);
    const cat = categoryOf.get(item);
    if (cat && row?.imputed_categories_incl?.includes(cat)) return { kind: "unobserved" as const };
    return { kind: "flat" as const };
  };

  const rows = items.map((it) => {
    const jinRows = it.jin_items.map((name) => ({ name, cells: months.map((m) => jinCell(name, jinDates[m])) }));
    const moved = jinRows.filter((r) => r.cells.some((c) => c.kind === "value"));
    return {
      key: it.key,
      label_ja: it.label_ja,
      label_en: it.label_en,
      kouri: it.kouri
        ? { name: it.kouri.name, unit: it.kouri.unit, cells: months.map((m) => it.kouri!.values[m] ?? null) }
        : null,
      alic: it.alic
        ? {
            cells: months.map((m) => it.alic!.values.find((v) => v.period === m) ?? null),
          }
        : null,
      jin: moved,
      jinQuiet: jinRows.length - moved.length,
    };
  });

  // 特売: ALIC の東京23区の特売店舗の割合（対応づけた野菜の合計）と、JIN の特売込み − 特売除く（指数の差）。
  const promo = months.map((m) => {
    let stores = 0;
    let surveyed = 0;
    for (const it of items) {
      const v = it.alic?.values.find((x) => x.period === m);
      if (v?.promo_stores != null && v.surveyed_stores) {
        stores += v.promo_stores;
        surveyed += v.surveyed_stores;
      }
    }
    const date = jinDates[m];
    const row = date ? series.find((r) => r.date === date) : undefined;
    return {
      alic: surveyed ? { stores, surveyed } : null,
      jinGap: row ? Math.round((row.incl - row.excl) * 100) / 100 : null,
    };
  });

  return {
    months,
    jinDates: months.map((m) => jinDates[m]),
    alicDates: months.map((m) => items.find((it) => it.alic)?.alic?.values.find((v) => v.period === m)?.survey_date ?? null),
    rows,
    promo,
    sources: pub.sources,
    baseDate: jin.base_date,
  };
}

export default function PublicCompare() {
  const data = buildCompare();
  if (data.months.length === 0) return null;
  return <PublicCompareView data={data} />;
}
