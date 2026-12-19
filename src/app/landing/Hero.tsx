import { ArrowRight } from "lucide-react";
import Marquee, { type MarqueeItem } from "./Marquee";
import YenCoins from "./YenCoins";

// 週次の整理で数字を照らし合わせる出典（提携・出資の意味ではない）。
const SOURCES: MarqueeItem[] = [
  { name: "Bank of Japan", style: { fontFamily: "Georgia, serif", fontWeight: 700, letterSpacing: "-0.02em", fontSize: 15 } },
  { name: "e-Stat", style: { fontFamily: "Arial, sans-serif", fontWeight: 900, letterSpacing: "0.08em", fontSize: 13, textTransform: "uppercase" } },
  { name: "Statistics Bureau of Japan", style: { fontFamily: "'Trebuchet MS', sans-serif", fontWeight: 600, letterSpacing: "0.01em", fontSize: 15, fontStyle: "italic" } },
  { name: "MAFF", style: { fontFamily: "'Courier New', monospace", fontWeight: 700, letterSpacing: "0.12em", fontSize: 13, textTransform: "uppercase" } },
  { name: "ALIC", style: { fontFamily: "Palatino, 'Book Antiqua', serif", fontWeight: 400, letterSpacing: "-0.01em", fontSize: 16 } },
  { name: "SingStat", style: { fontFamily: "Impact, 'Arial Narrow', sans-serif", fontWeight: 400, letterSpacing: "0.04em", fontSize: 14 } },
  { name: "KOSTAT", style: { fontFamily: "Verdana, sans-serif", fontWeight: 700, letterSpacing: "-0.03em", fontSize: 13 } },
];

export default function Hero() {
  return (
    <section className="flex-1 px-6 pt-20 pb-6 flex items-end">
      <div className="relative w-full max-w-[88rem] mx-auto rounded-2xl overflow-hidden" style={{ height: "calc(100vh - 96px)" }}>
        <YenCoins />
        <div className="relative z-10 flex flex-col items-start justify-start h-full p-12 pt-36">
          <h1 className="text-black text-5xl md:text-6xl font-medium leading-tight max-w-xl mb-4" style={{ letterSpacing: "-0.04em" }}>
            Japan&apos;s Inflation,
            <br />
            Briefed Weekly
          </h1>
          <p
            className="text-black/70 text-base md:text-lg max-w-md mb-8 leading-relaxed"
            style={{ fontFamily: "'Inter', ui-sans-serif, system-ui, sans-serif" }}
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

          <div className="mt-24 w-full max-w-md overflow-hidden">
            <p className="text-black/50 text-xs mb-3">Figures checked against releases from</p>
            <Marquee items={SOURCES} track="marquee-track" keyframes="marquee" seconds={22} itemClass="mx-7 shrink-0 text-black/60 whitespace-nowrap" />
          </div>
        </div>
      </div>
    </section>
  );
}
