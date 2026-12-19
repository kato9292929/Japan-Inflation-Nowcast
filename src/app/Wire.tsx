import type { ReactNode } from "react";
import styles from "./page.module.css";

// トップページの API 一覧と注記（週次の整理の 3 本）。マクロの記事の欄はやめた。
export default function Wire({
  payMethods,
  children,
}: {
  /** 今の設定で払える方法（例："Solana USDC"）。ページ側で決める。 */
  payMethods: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.shell}>
      <main id="top">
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
