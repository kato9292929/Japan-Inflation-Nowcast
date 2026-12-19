import { ArrowRight } from "lucide-react";
import Marquee, { type MarqueeItem } from "./Marquee";

const HERO_VIDEO =
  "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260423_161253_c72b1869-400f-45ed-ac0c-52f68c2ed5bd.mp4";

// JIN が数字を照らし合わせる公的統計の出典（提携・出資の意味ではない）。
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
        <video
          className="object-cover absolute inset-0 w-full h-full"
          src={HERO_VIDEO}
          autoPlay
          muted
          loop
          playsInline
          aria-hidden="true"
        />
        <div className="relative z-10 flex flex-col items-start justify-start h-full p-12 pt-36">
          <h1 className="text-black text-5xl md:text-6xl font-medium leading-tight max-w-xl mb-4" style={{ letterSpacing: "-0.04em" }}>
            Japan&apos;s Food Prices,
            <br />
            Observed Daily
          </h1>
          <p
            className="text-black/70 text-base md:text-lg max-w-md mb-8 leading-relaxed"
            style={{ fontFamily: "'Inter', ui-sans-serif, system-ui, sans-serif" }}
          >
            An independent store-front nowcast of food prices in Tokyo, published as open data and a pay-per-call API.
            Not the official CPI.
          </p>
          <a
            href="#food"
            className="inline-flex items-center gap-3 bg-black text-white text-base md:text-lg font-medium pl-8 pr-2 py-2 rounded-full hover:bg-gray-800 transition-colors duration-200 no-underline"
          >
            See the index
            <span className="bg-white rounded-full p-2">
              <ArrowRight className="w-5 h-5 text-black" />
            </span>
          </a>

          <div className="mt-24 w-full max-w-md overflow-hidden">
            <p className="text-black/50 text-xs mb-3">Checked against public statistics from</p>
            <Marquee items={SOURCES} track="marquee-track" keyframes="marquee" seconds={22} itemClass="mx-7 shrink-0 text-black/60 whitespace-nowrap" />
          </div>
        </div>
      </div>
    </section>
  );
}
