import Marquee, { type MarqueeItem } from "./Marquee";

// 週次の整理と公的統計の併載で使う出典。出資・提携を示すものではない。
const SOURCES: MarqueeItem[] = [
  { name: "Bank of Japan", style: { fontFamily: "'Times New Roman', serif", fontWeight: 400, letterSpacing: "0.02em", fontSize: 14 } },
  { name: "STATISTICS BUREAU OF JAPAN", style: { fontFamily: "'Arial Black', sans-serif", fontWeight: 900, letterSpacing: "0.08em", fontSize: 16 } },
  { name: "MAFF", style: { fontFamily: "Impact, sans-serif", fontWeight: 700, letterSpacing: "0.05em", fontSize: 18 } },
  { name: "ALIC", style: { fontFamily: "Georgia, serif", fontWeight: 600, letterSpacing: "-0.02em", fontSize: 17 } },
  { name: "e-Stat", style: { fontFamily: "Helvetica, Arial, sans-serif", fontWeight: 700, letterSpacing: "-0.01em", fontSize: 15 } },
  { name: "Cabinet Office", style: { fontFamily: "Verdana, sans-serif", fontWeight: 700, letterSpacing: "0.06em", fontSize: 14, textTransform: "uppercase" } },
  { name: "SINGSTAT", style: { fontFamily: "'Courier New', monospace", fontWeight: 700, letterSpacing: "0.18em", fontSize: 14 } },
  { name: "KOSTAT", style: { fontFamily: "Palatino, serif", fontWeight: 500, letterSpacing: "0.03em", fontSize: 15 } },
];

export default function Sources() {
  return (
    <section id="sources" className="bg-[#F5F5F5] px-6">
      <div className="max-w-[88rem] mx-auto grid grid-cols-1 md:grid-cols-4 gap-8 items-center">
        <p className="text-black/70 text-base leading-relaxed">
          Figures checked against
          <br />
          official releases.
        </p>
        <div className="md:col-span-3 overflow-hidden">
          <Marquee items={SOURCES} track="backers-track" keyframes="backers-marquee" seconds={30} itemClass="mx-10 shrink-0 text-black/50 whitespace-nowrap" />
        </div>
      </div>
    </section>
  );
}
