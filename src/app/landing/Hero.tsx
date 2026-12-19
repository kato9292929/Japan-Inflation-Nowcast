import { ArrowRight } from "lucide-react";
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

export default function Hero() {
  return (
    <section className="flex-1 px-6 pt-20 pb-6 flex items-end">
      <div className="relative w-full max-w-[88rem] mx-auto rounded-2xl overflow-hidden" style={{ height: "calc(100vh - 96px)" }}>
        <div
          className="absolute inset-0"
          aria-hidden="true"
          style={{ background: "radial-gradient(120% 90% at 80% 20%, #ffffff 0%, #ece9f6 45%, #d9d3ee 100%)" }}
        />
        <div className="relative z-10 flex flex-col items-start justify-start h-full p-6 pt-24 md:p-12 md:pt-36">
          <h1 className="text-black text-4xl md:text-6xl font-medium leading-tight max-w-xl mb-4" style={{ letterSpacing: "-0.04em" }}>
            Japan&apos;s Inflation,
            <br />
            Briefed Weekly
          </h1>
          <p
            className="text-black/70 text-base md:text-lg max-w-md mb-8 leading-relaxed"
          >
            The week&apos;s releases on Japanese prices, from the Bank of Japan to the press, with every figure marked as
            checked against its primary source or as reported. Pay per call, item by item.
          </p>
          <a
            href="#brief"
            className="inline-flex items-center gap-3 bg-black text-white text-base md:text-lg font-medium pl-8 pr-2 py-2 rounded-full hover:bg-gray-800 transition-colors duration-200 no-underline"
          >
            See this week
            <span className="bg-white rounded-full p-2">
              <ArrowRight className="w-5 h-5 text-black" />
            </span>
          </a>

          {/* 主役の URL（週次の整理）。x402 で払うと JSON が返る。 */}
          <div className="mt-8 md:mt-10 max-w-full">
            <p className="text-black/50 text-xs mb-2">The brief · {JIN_BRIEF_PRICE} per call · USDC on Solana (x402)</p>
            <code className="inline-flex flex-wrap items-center gap-x-3 gap-y-1 bg-white/80 backdrop-blur rounded-2xl px-5 py-3 text-sm md:text-base text-black select-all break-all">
              <span className="text-black/50">GET</span>
              {PUBLIC_BASE_URL}/api/jin/brief
            </code>
            <p className="text-black/50 text-xs mt-3">
              One item: <span className="text-black/70">/api/jin/brief/{"{item}"}</span> · {JIN_BRIEF_ITEM_PRICE} — free list:{" "}
              <a className="text-black/70 underline" href="/api/jin/brief/items">/api/jin/brief/items</a>
            </p>
          </div>

          <div className="mt-14 w-full max-w-md overflow-hidden hidden sm:block">
            <p className="text-black/50 text-xs mb-3">Figures checked against releases from</p>
            <Marquee items={SOURCES} track="marquee-track" keyframes="marquee" seconds={22} itemClass="mx-7 shrink-0 text-black/60 whitespace-nowrap" />
          </div>
        </div>
      </div>
    </section>
  );
}
