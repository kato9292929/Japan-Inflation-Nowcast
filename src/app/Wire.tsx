"use client";

import type { ReactNode } from "react";
import styles from "./page.module.css";
import { useLang, type Lang } from "./lang";

// upstream.json の item 形。_ja は optional（欠けても英語に落とす）。
type Item = {
  category: string;
  headline: string;
  headline_ja?: string;
  summary: string;
  summary_ja?: string;
  date: string;
};
type Tick = { label: string; value: string };

// _ja が無い / 空文字なら英語に落とす。データ欠けで空表示にしない。
function pickText(item: Item, key: "headline" | "summary", lang: Lang): string {
  const jaVal = key === "headline" ? item.headline_ja : item.summary_ja;
  const enVal = key === "headline" ? item.headline : item.summary;
  return (lang === "ja" ? jaVal ?? "" : "") || enVal || "";
}

export default function Wire({
  items,
  ticker,
  payMethods,
  children,
}: {
  items: Item[];
  ticker: Tick[];
  /** 今の設定で払える方法（例："Solana USDC・Base USDC・Lightning"）。ページ側で決める。 */
  payMethods: string;
  children: ReactNode;
}) {
  // 言語はページ全体の LangProvider（ナビのトグル）から読む。
  const lang = useLang();

  const ja = lang === "ja";
  const jaCls = ja ? ` ${styles.jaText}` : "";
  const hero = items[0];
  const left = items.slice(1, 4);
  const right = items.slice(4);

  return (
    <div className={styles.shell}>
      <main id="top">
        {/* 1. マクロ・ニュースのグリッド（WIRED 風）。見出し・本文のみ言語切替。 */}
        <section id="macro" className={styles.macro}>
          <span className={styles.tag}>Macro wire</span>
          <h2 className={styles.sectionHead}>{ja ? "日本経済の今週" : "The macro picture"}</h2>
          {/* 市況ティッカー */}
          <div className={`${styles.ticker} mono`} aria-label="market snapshot">
            {ticker.map((tk) => (
              <span key={tk.label} className={styles.tick}>
                <span className={styles.tickLabel}>{tk.label}</span>
                <span className={styles.tickVal}>{tk.value}</span>
              </span>
            ))}
          </div>
          <div className={styles.grid}>
          {/* 左レール */}
          <div className={styles.colL}>
            <span className={styles.colTag}>Today&apos;s picks</span>
            {left.map((it) => (
              <article key={it.headline} className={styles.railItem}>
                <span className={styles.kicker}>{it.category}</span>
                <h3 className={`${styles.railHead}${jaCls}`}>{pickText(it, "headline", lang)}</h3>
                <p className={`${styles.railDek}${jaCls}`}>{pickText(it, "summary", lang)}</p>
                <span className={`${styles.byline} mono`}>{it.date}</span>
              </article>
            ))}
          </div>

          {/* 中央リード + API/NOTES を記事として */}
          <div className={styles.colC}>
            <article className={styles.lead}>
              <span className={`${styles.kicker} ${styles.kickerC}`}>{hero.category}</span>
              <h1
                className={`${styles.heroHead}${ja ? ` ${styles.heroHeadJa}${jaCls}` : ""}`}
              >
                {pickText(hero, "headline", lang)}
              </h1>
              <p className={`${styles.heroDek}${jaCls}`}>{pickText(hero, "summary", lang)}</p>
              <span className={`${styles.byline} mono`}>MACRO WIRE · {hero.date}</span>
            </article>

          </div>

          {/* 右レール */}
          <div className={styles.colR}>
            <span className={styles.colTag}>Markets</span>
            {right.map((it) => (
              <article key={it.headline} className={styles.railRItem}>
                <span className={styles.kicker}>{it.category}</span>
                <h3 className={`${styles.railRHead}${jaCls}`}>{pickText(it, "headline", lang)}</h3>
              </article>
            ))}
          </div>
          </div>
        </section>

        {/* API と方法の注記 */}
        <section className={styles.apiSection}>
        <article id="api" className={styles.apiCard}>
          <span className={styles.tag}>API endpoints</span>
          <ul className={styles.eps}>
            <li className={styles.epRow}>
              <div className={styles.epTop}>
                <code className={`${styles.epPath} mono`}>GET /api/jin/brief/items</code>
                <span className={`${styles.badge} ${styles.badgeFree} mono`}>200 ✓ free</span>
              </div>
              <span className={styles.epDesc}>Items of the weekly food-inflation brief, with each item&apos;s URL, price and payment method.</span>
            </li>
            <li className={styles.epRow}>
              <div className={styles.epTop}>
                <code className={`${styles.epPath} mono`}>GET /api/jin/brief/{"{item}"}</code>
                <span className={`${styles.badge} mono`}>HTTP/1.1 402 ✓ $0.01</span>
              </div>
              <span className={styles.epDesc}>
                One item of the weekly brief (cgpi, vegetables, rice, household, bankruptcy, tankan, consumption-tax,
                jin-relation, calendar). Each figure carries its source and whether it was checked against the primary
                source or is as reported in the press.
              </span>
            </li>
            <li className={styles.epRow}>
              <div className={styles.epTop}>
                <code className={`${styles.epPath} mono`}>GET /api/jin/brief</code>
                <span className={`${styles.badge} mono`}>HTTP/1.1 402 ✓ $0.05</span>
              </div>
              <span className={styles.epDesc}>All items of the weekly brief.</span>
            </li>
          </ul>
          <p className={styles.epNote}>
            Payment: {payMethods}. Discovery:{" "}
            <a className={`${styles.goldLink} mono`} href="/.well-known/x402.json">
              /.well-known/x402.json
            </a>
            .
          </p>
        </article>

        <article className={styles.notesCard}>
          <span className={styles.tag}>Method / notes</span>
          <ul className={styles.notes}>
            <li>Each figure carries verification: primary_checked (checked against the primary source) or press_only (as reported in the press).</li>
            <li>Only figures and source links. No article text.</li>
            <li>Default is the latest week; ?week=YYYY-MM-DD returns an earlier one. A missing week or item is a 404 and is not charged.</li>
            <li>Not the official CPI, and no forecasts.</li>
          </ul>
        </article>
        </section>

        {/* food パネル・footer（ドメイン言語固定・切替対象外）は page.tsx から children で受ける。
            品目別の推移（ItemTrails）は useLang でトグルに追従する。 */}
        {children}
      </main>
    </div>
  );
}
