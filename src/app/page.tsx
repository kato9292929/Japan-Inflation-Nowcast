import styles from "./page.module.css";
import Wire from "./Wire";
import upstream from "@/data/upstream.json";
import Navbar from "./landing/Navbar";
import { LangProvider } from "./lang";
import Hero from "./landing/Hero";
import Info from "./landing/Info";
import BriefItems, { type BriefCard } from "./landing/BriefItems";
import Sources from "./landing/Sources";
import UseCases from "./landing/UseCases";
import { findBrief, itemIdsOf } from "@/lib/weekly-brief";
import { basePayTo } from "@/lib/x402-config";
import { l402Configured } from "@/lib/l402";
import { l402PriceSats } from "@/lib/jin-prices";

// トップページは週次の整理（per-call の項目）が中心。店頭の食品指数の欄は載せない（API は残っている）。

// 載せるのは今の設定で出せる払い方だけ（Base は受取アドレス、Lightning は phoenixd 等と sats の価格がそろったとき）。
function payMethodsLabel(): string {
  const m = ["Solana USDC"];
  if (basePayTo()) m.push("Base USDC");
  if (l402Configured() && l402PriceSats("L402_PRICE_SATS_BRIEF_ITEM")) m.push("Lightning (L402)");
  return m.join(", ");
}

type Fig = { verification?: string };
type Item = { title: string; publisher: string; released_on: string; figures?: Fig[]; points?: unknown[]; events?: unknown[] };

function briefCards() {
  const b = findBrief(null)!;
  const items = b.items as unknown as Record<string, Item>;
  const cards: BriefCard[] = itemIdsOf(b).map((id) => {
    const it = items[id];
    const figs = it.figures ?? [];
    return {
      id,
      title: it.title,
      publisher: it.publisher,
      released_on: it.released_on,
      figures: figs.length || it.points?.length || it.events?.length || 0,
      checked: figs.filter((f) => f.verification === "primary_checked").length,
    };
  });
  const figures = Object.values(items).flatMap((it) => it.figures ?? []);
  return {
    weekOf: b.week_of,
    cards,
    figureCount: figures.length,
    checkedCount: figures.filter((f) => f.verification === "primary_checked").length,
  };
}

export default function Home() {
  const brief = briefCards();
  return (
    <LangProvider>
      <div className="flex flex-col bg-[#F5F5F5]">
        <div className="h-screen flex flex-col overflow-hidden relative">
          <Navbar />
          <Hero />
        </div>
        <Info weekOf={brief.weekOf} itemCount={brief.cards.length} figureCount={brief.figureCount} checkedCount={brief.checkedCount} />
        <BriefItems weekOf={brief.weekOf} items={brief.cards} />
        <Sources />
        <UseCases />
        {/* 既存の欄は普通のブロックの中に置く（flex の子に直接置くと、margin:auto の shell が中身の幅まで広がる） */}
        <div className="w-full">
          <Wire items={upstream.items} ticker={upstream.ticker} payMethods={payMethodsLabel()}>
            <footer className={styles.footer}>
              <span>x402 Inc. — Tokyo</span>
              <a href="https://note.com/x402inc">note.com/x402inc</a>
            </footer>
          </Wire>
        </div>
      </div>
    </LangProvider>
  );
}
