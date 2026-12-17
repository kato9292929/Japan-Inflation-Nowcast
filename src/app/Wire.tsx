"use client";

import { useEffect, useState, type ReactNode } from "react";
import styles from "./page.module.css";
import { LangContext, type Lang } from "./lang";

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

type Mover = { label_ja: string; label_en: string; pct: number; tag: string };
type FoodBrief = {
  as_of: string;
  window_label_ja: string;
  window_label_en: string;
  headline_ja: string;
  headline_en: string;
  summary_ja: string;
  summary_en: string;
  movers: Mover[];
};

// _ja が無い / 空文字なら英語に落とす。データ欠けで空表示にしない。
function pickText(item: Item, key: "headline" | "summary", lang: Lang): string {
  const jaVal = key === "headline" ? item.headline_ja : item.summary_ja;
  const enVal = key === "headline" ? item.headline : item.summary;
  return (lang === "ja" ? jaVal ?? "" : "") || enVal || "";
}

export default function Wire({
  items,
  ticker,
  baseDate,
  coverageNote,
  foodBrief,
  payMethods,
  children,
}: {
  items: Item[];
  ticker: Tick[];
  baseDate: string;
  coverageNote: string;
  foodBrief: FoodBrief;
  /** 今の設定で払える方法（例："Solana USDC・Base USDC・Lightning"）。ページ側で決める。 */
  payMethods: string;
  children: ReactNode;
}) {
  // SSR は必ず "en" で描く（hydration mismatch を出さない）。
  const [lang, setLang] = useState<Lang>("en");

  // localStorage の読み出しは mount 後にのみ行う。
  useEffect(() => {
    const saved = window.localStorage.getItem("jin.lang");
    if (saved === "ja" || saved === "en") setLang(saved);
  }, []);

  // <html lang> をトグルに追従（任意）。
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const pick = (l: Lang) => {
    setLang(l);
    window.localStorage.setItem("jin.lang", l);
  };

  const ja = lang === "ja";
  const jaCls = ja ? ` ${styles.jaText}` : "";
  const hero = items[0];
  const left = items.slice(1, 4);
  const right = items.slice(4);

  return (
    <div className={styles.shell}>
      {/* マストヘッド */}
      <header className={styles.masthead}>
        <a className={styles.logo} href="#top" aria-label="Japan Inflation Nowcall">
          JIN
        </a>
        <span className={styles.wordmark}>Japan Inflation Nowcall</span>
        <nav className={styles.nav}>
          <a href="#macro">MACRO WIRE</a>
          <a href="#food">FOOD INDEX</a>
          <a href="#api">API</a>
        </nav>
        <div className={styles.langToggle} role="group" aria-label="language">
          <button
            type="button"
            className={ja ? styles.langOn : styles.langOff}
            aria-pressed={ja}
            onClick={() => pick("ja")}
          >
            JP
          </button>
          <span className={styles.langSep}>|</span>
          <button
            type="button"
            className={!ja ? styles.langOn : styles.langOff}
            aria-pressed={!ja}
            onClick={() => pick("en")}
          >
            EN
          </button>
        </div>
      </header>

      {/* 市況ティッカー */}
      <div className={`${styles.ticker} mono`} aria-label="market snapshot">
        {ticker.map((tk) => (
          <span key={tk.label} className={styles.tick}>
            <span className={styles.tickLabel}>{tk.label}</span>
            <span className={styles.tickVal}>{tk.value}</span>
          </span>
        ))}
      </div>

      <main id="top">
        {/* 1. マクロ・ニュースのグリッド（WIRED 風）。見出し・本文のみ言語切替。 */}
        <section id="macro" className={styles.grid}>
          {/* 左レール */}
          <div className={styles.colL}>
            <span className={styles.tag}>TODAY&apos;S PICKS</span>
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

            <article id="api" className={styles.cArticle}>
              <span className={styles.kicker}>API ENDPOINTS</span>
              <ul className={styles.eps}>
                <li className={styles.epRow}>
                  <div className={styles.epTop}>
                    <code className={`${styles.epPath} mono`}>GET /api/jin/latest</code>
                    <span className={`${styles.badge} ${styles.badgeFree} mono`}>200 ✓ free</span>
                  </div>
                  <span className={styles.epDesc}>Index on the latest observation date: values, matched SKUs and methodology.</span>
                </li>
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
                <li className={styles.epRow}>
                  <div className={styles.epTop}>
                    <code className={`${styles.epPath} mono`}>GET /api/jin/series</code>
                    <span className={`${styles.badge} mono`}>HTTP/1.1 402 ✓ $0.01</span>
                  </div>
                  <span className={styles.epDesc}>Daily index series, for machines.</span>
                </li>
                <li className={styles.epRow}>
                  <div className={styles.epTop}>
                    <code className={`${styles.epPath} mono`}>GET /api/jin/movers</code>
                    <span className={`${styles.badge} mono`}>HTTP/1.1 402 ✓ $0.02</span>
                  </div>
                  <span className={styles.epDesc}>Items that moved on a date, with promo tags, for machines.</span>
                </li>
                <li className={styles.epRow}>
                  <div className={styles.epTop}>
                    <code className={`${styles.epPath} mono`}>MCP /mcp</code>
                    <span className={`${styles.badge} ${styles.badgeFree} mono`}>200 ✓ free</span>
                  </div>
                  <span className={styles.epDesc}>
                    Read-only MCP server. Agents such as Claude can query the index, item moves and official CPI.
                  </span>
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

            <article className={styles.cArticle}>
              <span className={styles.kicker}>METHOD / NOTES</span>
              <ul className={styles.notes}>
                <li>
                  日次・固定基準（{baseDate} = 100）の Jevons 指数。マッチした同一 SKU の幾何平均。
                </li>
                <li>{coverageNote}</li>
                <li>excl_promo は基準日・当日いずれかで特売タグの付いた SKU を除外した基調系列。</li>
                <li>これは観測であって予測ではない。確率値や見通しは返さない。</li>
              </ul>
            </article>
          </div>

          {/* 右レール */}
          <div className={styles.colR}>
            <span className={styles.tag}>MARKETS</span>
            {right.map((it) => (
              <article key={it.headline} className={styles.railRItem}>
                <span className={styles.kicker}>{it.category}</span>
                <h3 className={`${styles.railRHead}${jaCls}`}>{pickText(it, "headline", lang)}</h3>
              </article>
            ))}
          </div>
        </section>

        {/* 食品の観測記事（自動生成・観測のみ・予測なし）。JP/EN トグルに追従。 */}
        <section className={styles.brief}>
          <span className={`${styles.tag} ${styles.tagGold}`}>
            FOOD OBSERVATION ／ 観測記事
          </span>
          <h2 className={`${styles.jinHead}${jaCls}`}>
            {ja ? foodBrief.headline_ja : foodBrief.headline_en}
          </h2>
          <p className={`${styles.briefDek}${jaCls}`}>
            {ja ? foodBrief.summary_ja : foodBrief.summary_en}
          </p>
          <span className={`${styles.byline} mono`}>
            {ja ? foodBrief.window_label_ja : foodBrief.window_label_en} · as of {foodBrief.as_of}
          </span>
          <ul className={styles.moverList}>
            {foodBrief.movers.map((m) => {
              const up = m.pct > 0;
              const cls = up ? styles.up : styles.down;
              return (
                <li key={m.label_en} className={styles.mover}>
                  <span className={ja ? styles.jaText : undefined}>{ja ? m.label_ja : m.label_en}</span>
                  <span className={`${cls} mono`}>
                    {up ? "+" : ""}
                    {m.pct.toFixed(0)}%{m.tag === "promo" ? (ja ? " ·特売" : " ·promo") : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>

        {/* food パネル・footer（ドメイン言語固定・切替対象外）は page.tsx から children で受ける。
            品目別の推移（ItemTrails）は useLang でトグルに追従する。 */}
        <LangContext.Provider value={lang}>{children}</LangContext.Provider>
      </main>
    </div>
  );
}
