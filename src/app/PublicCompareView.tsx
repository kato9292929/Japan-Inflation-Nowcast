"use client";

import styles from "./page.module.css";
import labelsEn from "@/data/item_labels_en.json";
import { useLang } from "./lang";

// 公的な小売価格と JIN の併載の表示側。値は出典のまま（公的は円、JIN は基準日比 %）。指数にしない。

type JinCell =
  | { kind: "value"; pct: number; promo: boolean }
  | { kind: "flat" }
  | { kind: "unobserved" }
  | { kind: "none" };
type AlicCell = {
  period: string;
  survey_date: string;
  price_yen_per_kg: number | null;
  mom_pct: number | null;
  promo_stores: number | null;
  surveyed_stores: number | null;
} | null;

export type CompareData = {
  months: string[];
  jinDates: (string | null)[];
  alicDates: (string | null)[];
  rows: {
    key: string;
    label_ja: string;
    label_en: string;
    kouri: { name: string; unit: string; cells: (number | null)[] } | null;
    alic: { cells: AlicCell[] } | null;
    jin: { name: string; cells: JinCell[] }[];
    jinQuiet: number;
  }[];
  promo: { alic: { stores: number; surveyed: number } | null; jinGap: number | null }[];
  sources: {
    kouri: { name: string; url: string; latest_period: string; released_at: string };
    alic: { name: string; url: string };
  };
  baseDate: string;
};

const METHOD_URL = "https://www.stat.go.jp/data/kouri/doukou/1.html";
const yen = (v: number | null) => (v === null ? "–" : `¥${Math.round(v).toLocaleString("ja-JP")}`);
const md = (d: string | null) => (d ? d.slice(5).replace("-", "/") : "–");

function pctCell(c: JinCell) {
  if (c.kind === "value") {
    const r = Math.round(c.pct);
    const sign = r > 0 ? "+" : r < 0 ? "−" : "±";
    const cls = c.pct >= 0.5 ? styles.up : c.pct <= -0.5 ? styles.down : styles.flat;
    return <span className={cls}>{`${sign}${Math.abs(r)}%${c.promo ? "*" : ""}`}</span>;
  }
  return <span className={styles.flat}>{c.kind === "unobserved" ? "—" : c.kind === "flat" ? "·" : "–"}</span>;
}

export default function PublicCompareView({ data }: { data: CompareData }) {
  const ja = useLang() === "ja";
  const month = (m: string) => (ja ? `${Number(m.slice(5))}月` : new Date(`${m}-01T00:00:00Z`).toLocaleString("en", { month: "short", timeZone: "UTC" }));
  const itemName = (n: string) => (ja ? n : (labelsEn.items as Record<string, string>)[n] ?? n);
  const { kouri, alic } = data.sources;
  const cols = data.months.length + 1;
  const vegCount = data.rows.filter((r) => r.alic).length;

  return (
    <section id="public" className={styles.trails} lang={ja ? "ja" : "en"}>
      <span className={`${styles.tag} ${styles.tagGold}`}>OFFICIAL RETAIL PRICES ／ 公的統計と並べる</span>
      <h2 className={styles.trailsHead}>
        {ja ? "東京の公的な小売価格と JIN を並べる" : "Tokyo official retail prices next to JIN"}
      </h2>
      <p className={`${styles.jinMeta} mono`}>
        {ja
          ? `公的統計は出典の値（円）をそのまま、JIN は基準日（${data.baseDate}）比 %。JIN の指数には混ぜない。`
          : `Official figures as published (yen); JIN as % vs base (${data.baseDate}). Not mixed into the JIN index.`}
      </p>

      <div className={styles.trailsScroll}>
        <table className={`${styles.trailsTable} mono`}>
          <thead>
            <tr>
              <th className={styles.trailsItem}>{ja ? "品目・出典" : "Item / source"}</th>
              {data.months.map((m) => (
                <th key={m}>{month(m)}</th>
              ))}
            </tr>
            <tr>
              <th className={styles.trailsItem}>{ja ? "JIN の観測日" : "JIN obs. date"}</th>
              {data.jinDates.map((d, i) => (
                <th key={i}>{md(d)}</th>
              ))}
            </tr>
            <tr>
              <th className={styles.trailsItem}>{ja ? "ALIC の調査日" : "ALIC survey date"}</th>
              {data.alicDates.map((d, i) => (
                <th key={i}>{md(d)}</th>
              ))}
            </tr>
          </thead>
          {data.rows.map((r) => (
            <tbody key={r.key}>
              <tr className={styles.trailsCat}>
                <th colSpan={cols}>
                  <span className={styles.trailsCatLabel}>{ja ? r.label_ja : r.label_en}</span>
                </th>
              </tr>
              {r.kouri && (
                <tr>
                  <th className={styles.trailsItem}>
                    {ja ? `総務省 東京都区部 ${r.kouri.unit}` : `MIC Tokyo wards ${r.kouri.unit}`}
                  </th>
                  {r.kouri.cells.map((v, i) => (
                    <td key={i}>{yen(v)}</td>
                  ))}
                </tr>
              )}
              {r.alic && (
                <tr>
                  <th className={styles.trailsItem}>{ja ? "ALIC 東京23区 (1kg)" : "ALIC Tokyo 23 wards (1kg)"}</th>
                  {r.alic.cells.map((v, i) => (
                    <td key={i}>
                      {v ? yen(v.price_yen_per_kg) : "–"}
                      {v && v.promo_stores !== null && (
                        <span className={styles.pubPromo}>
                          {ja ? ` 特売${v.promo_stores}/${v.surveyed_stores}` : ` promo ${v.promo_stores}/${v.surveyed_stores}`}
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              )}
              {r.jin.map((j) => (
                <tr key={j.name}>
                  <th className={styles.trailsItem}>JIN: {itemName(j.name)}</th>
                  {j.cells.map((c, i) => (
                    <td key={i}>{pctCell(c)}</td>
                  ))}
                </tr>
              ))}
              {r.jinQuiet > 0 && (
                <tr>
                  <td colSpan={cols} className={styles.pubQuiet}>
                    {ja
                      ? `JIN のほか ${r.jinQuiet} 品目は、表の観測日に基準日から動いていない（または未観測）`
                      : `${r.jinQuiet} other JIN item(s): no move vs base on these dates (or not observed)`}
                  </td>
                </tr>
              )}
            </tbody>
          ))}
        </table>
      </div>

      <h3 className={styles.pubSub}>
        {ja ? "特売の多さ：ALIC の特売店舗の割合と JIN の特売込み − 特売除く" : "Promotions: ALIC promo-store share vs JIN incl − excl"}
      </h3>
      <div className={styles.trailsScroll}>
        <table className={`${styles.trailsTable} mono`}>
          <thead>
            <tr>
              <th className={styles.trailsItem}>{ja ? "系列" : "Series"}</th>
              {data.months.map((m) => (
                <th key={m}>{month(m)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th className={styles.trailsItem}>{ja ? `ALIC 特売店舗の割合（野菜${vegCount}品目）` : `ALIC promo-store share (${vegCount} veg.)`}</th>
              {data.promo.map((p, i) => (
                <td key={i}>{p.alic ? `${Math.round((p.alic.stores / p.alic.surveyed) * 100)}%` : "–"}</td>
              ))}
            </tr>
            <tr>
              <th className={styles.trailsItem}>{ja ? "JIN 特売込み − 特売除く（pt）" : "JIN incl − excl (pt)"}</th>
              {data.promo.map((p, i) => (
                <td key={i}>{p.jinGap === null ? "–" : `${p.jinGap > 0 ? "+" : p.jinGap < 0 ? "−" : "±"}${Math.abs(p.jinGap).toFixed(2)}`}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      <ul className={styles.notes}>
        <li>
          {ja ? "総務省 " : "MIC "}
          <a className={styles.goldLink} href={kouri.url} target="_blank" rel="noreferrer">
            {ja ? "小売物価統計調査（動向編）第2表 主要品目の東京都区部小売価格" : "Retail Price Survey, Table 2 (Tokyo wards)"}
          </a>
          {ja
            ? `（最新 ${kouri.latest_period}、公表 ${kouri.released_at}）。調査日は毎月12日を含む週の水〜金曜日のいずれか1日で、生鮮食品の約40品目は5日・12日・22日を含む週の3回。特売価格は原則として調査しないので、比べる相手は JIN の特売除く。生鮮品の最新月は、旬ごとの調査がそろってから載る。`
            : ` (latest ${kouri.latest_period}, released ${kouri.released_at}). Surveyed on one day (Wed–Fri) of the week containing the 12th; about 40 fresh items three times a month. Promotional prices are in principle not surveyed, so compare with JIN excl_promo.`}{" "}
          <a className={styles.goldLink} href={METHOD_URL} target="_blank" rel="noreferrer">
            {ja ? "調査の方法" : "Method"}
          </a>
        </li>
        <li>
          <a className={styles.goldLink} href={alic.url} target="_blank" rel="noreferrer">
            {ja ? "農畜産業振興機構（ALIC）野菜の小売価格調査" : "ALIC vegetable retail price survey"}
          </a>
          {ja
            ? "（東京23区、月1回。調査日は表の2行目）。「特売 6/20」は特売していた店舗数／調査店舗数。"
            : " (Tokyo 23 wards, monthly; survey date in the header). “promo 6/20” = stores on promotion / stores surveyed."}
        </li>
        <li>
          {ja
            ? `JIN は東京の中堅スーパー 1 店舗の同じ商品の基準日比 %（店の価格そのものは公開しない）。月ごとに、12日に最も近い観測日の値。「·」は基準日と同じ価格か未観測、「—」はその分類を観測できなかった日、* は特売。規格（内容量・産地・銘柄）は公的統計と同じではないので、比べるのは値の動き。`
            : `JIN: % change vs base for the same product at one mid-tier supermarket in Tokyo (store prices themselves are not republished); per month, the observation nearest the 12th. “·” unchanged or not observed, “—” category not observed, * promo. Specs differ from the official items; compare the direction of moves.`}
        </li>
      </ul>
    </section>
  );
}
