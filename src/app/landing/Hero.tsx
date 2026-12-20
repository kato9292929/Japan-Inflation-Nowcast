import { ArrowRight } from "lucide-react";
import type { BriefCard } from "./BriefItems";
import Marquee, { type MarqueeItem } from "./Marquee";
import { JIN_BRIEF_ITEM_PRICE, JIN_BRIEF_PRICE } from "@/lib/jin-prices";
import { PUBLIC_BASE_URL } from "@/lib/x402-config";

// 週次の整理で数字を照らし合わせる出典（提携・出資の意味ではない）。
const SOURCES: MarqueeItem[] = [
  { name: "Bank of Japan", style: { fontWeight: 700, letterSpacing: "-0.02em", fontSize: 15 } },
  { name: "e-Stat", style: { fontWeight: 700, letterSpacing: "0.08em", fontSize: 13, textTransform: "uppercase" } },
  { name: "Statistics Bureau of Japan", style: { fontWeight: 600, letterSpacing: "0.01em", fontSize: 15, fontStyle: "italic" } },
  { name: "MAFF", style: { fontWeight: 700, letterSpacing: "0.12em", fontSize: 13, textTransform: "uppercase" } },
  { name: "ALIC", style: { fontWeight: 400, letterSpacing: "-0.01em", fontSize: 16 } },
  { name: "SingStat", style: { fontWeight: 400, letterSpacing: "0.04em", fontSize: 14 } },
  { name: "KOSTAT", style: { fontWeight: 700, letterSpacing: "-0.03em", fontSize: 13 } },
];

// ファーストビューに今週の項目を全部並べ、何のデータを売っているかを最初に見せる。
export default function Hero({ weekOf, items }: { weekOf: string; items: BriefCard[] }) {
  return (
    <section className="flex-1 px-6 pt-20 pb-6 flex items-end">
      <div className="relative w-full max-w-[88rem] mx-auto rounded-2xl overflow-hidden lg:h-[calc(100vh-96px)]">
        <div
          className="absolute inset-0"
          aria-hidden="true"
          style={{ background: "radial-gradient(120% 90% at 80% 20%, #ffffff 0%, #ece9f6 45%, #d9d3ee 100%)" }}
        />
        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] gap-10 h-full p-6 pt-24 md:p-12 lg:pt-28">
          <div className="flex flex-col items-start justify-start min-w-0">
            <h1 className="text-black text-4xl md:text-6xl font-medium leading-tight max-w-xl mb-4" style={{ letterSpacing: "-0.04em" }}>
              Japan&apos;s Inflation,
              <br />
              Briefed Weekly
            </h1>
            <p className="text-black/70 text-base md:text-lg max-w-md mb-8 leading-relaxed">
              The week&apos;s releases on Japanese prices, from the Bank of Japan to the press, with every figure marked as
              checked against its primary source or as reported. Pay per call, item by item.
            </p>

            {/* 主役の URL（週次の整理）。x402 で払うと JSON が返る。 */}
            <p className="text-black/50 text-xs mb-2">All items · {JIN_BRIEF_PRICE} per call · USDC on Solana (x402)</p>
            <code className="inline-flex flex-wrap items-center gap-x-3 gap-y-1 bg-white/80 backdrop-blur rounded-2xl px-5 py-3 text-sm md:text-base text-black select-all break-all max-w-full">
              <span className="text-black/50">GET</span>
              {PUBLIC_BASE_URL}/api/jin/brief
            </code>
            <p className="text-black/50 text-xs mt-3">
              One item: <span className="text-black/70">/api/jin/brief/{"{item}"}</span> · {JIN_BRIEF_ITEM_PRICE} — free list:{" "}
              <a className="text-black/70 underline" href="/api/jin/brief/items">/api/jin/brief/items</a>
            </p>

            <div className="mt-auto pt-10 w-full max-w-md overflow-hidden hidden lg:block">
              <p className="text-black/50 text-xs mb-3">Figures checked against releases from</p>
              <Marquee items={SOURCES} track="marquee-track" keyframes="marquee" seconds={22} itemClass="mx-7 shrink-0 text-black/60 whitespace-nowrap" />
            </div>
          </div>

          {/* 今週の項目（無料の /api/jin/brief/items と同じ情報。数字そのものは有料なので載せない） */}
          <div id="brief" className="min-w-0 lg:min-h-0 flex flex-col bg-white/75 backdrop-blur rounded-2xl p-5 md:p-6">
            <div className="flex items-baseline justify-between gap-4 mb-3">
              <p className="text-black text-lg font-medium" style={{ letterSpacing: "-0.02em" }}>
                This week · {weekOf}
              </p>
              <p className="text-black/50 text-sm whitespace-nowrap">
                {items.length} items · {JIN_BRIEF_ITEM_PRICE} each
              </p>
            </div>
            <ul className="lg:overflow-y-auto lg:min-h-0 divide-y divide-black/5">
              {items.map((it) => (
                <li key={it.id}>
                  <a
                    href={`/api/jin/brief/${it.id}`}
                    className="group flex items-center gap-4 py-2.5 no-underline text-black"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-medium leading-snug line-clamp-2 lg:line-clamp-1" style={{ letterSpacing: "-0.01em" }}>
                        {it.title}
                      </p>
                      <p className="text-black/50 text-xs truncate">
                        {it.publisher} · {it.released_on} · {it.figures} figures, {it.checked} checked
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-medium">{JIN_BRIEF_ITEM_PRICE}</span>
                    <span className="shrink-0 w-8 h-8 rounded-full bg-[#F5F5F5] flex items-center justify-center group-hover:bg-black group-hover:text-white transition-colors duration-200">
                      <ArrowRight className="w-4 h-4" />
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
