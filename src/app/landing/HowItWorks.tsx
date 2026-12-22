import { JIN_BRIEF_ITEM_PRICE, JIN_BRIEF_PRICE } from "@/lib/jin-prices";
import { Card, Eyebrow, Gradient } from "./Brand";
import Marquee, { type MarqueeItem } from "./Marquee";

const SOURCES: MarqueeItem[] = [
  "Bank of Japan",
  "Statistics Bureau of Japan",
  "Ministry of Agriculture, Forestry and Fisheries",
  "ALIC",
  "e-Stat",
  "Cabinet Office",
].map((name) => ({ name, style: { fontSize: 15, letterSpacing: "-0.01em" } }));

export default function HowItWorks({ figureCount, checkedCount }: { figureCount: number; checkedCount: number }) {
  const steps = [
    {
      n: "01",
      title: "Read the list for free",
      body: "GET /api/jin/brief/items returns this week's items with titles, sources, release dates and prices. No payment.",
    },
    {
      n: "02",
      title: "Pay per item",
      body: `Each item answers HTTP 402 with x402 terms: ${JIN_BRIEF_ITEM_PRICE} per item, ${JIN_BRIEF_PRICE} for the whole week, in USDC on Solana. A missing week or item is a 404 and is never charged.`,
    },
    {
      n: "03",
      title: "Get figures with sources",
      body: `Every figure carries its source URL and verification: primary_checked or press_only. This week: ${checkedCount} of ${figureCount} figures checked against the primary source.`,
    },
  ];
  return (
    <section id="how" className="px-6 py-24">
      <div className="max-w-[88rem] mx-auto">
        <Eyebrow>How it works</Eyebrow>
        <h2 className="text-4xl md:text-5xl font-medium mb-12" style={{ letterSpacing: "-0.03em" }}>
          <Gradient>Agents buy only the figures they need.</Gradient>
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {steps.map((s) => (
            <Card key={s.n} className="p-6 md:p-7 min-h-56">
              <p className="font-mono text-xs text-[#6e6e73] mb-6">{s.n}</p>
              <h3 className="text-lg text-white font-medium mb-3">{s.title}</h3>
              <p className="text-[#a1a1a1] text-[15px] leading-relaxed">{s.body}</p>
            </Card>
          ))}
        </div>
        <div className="mt-16 grid grid-cols-1 md:grid-cols-4 gap-6 items-center">
          <p className="text-[#6e6e73] text-sm">Figures checked against releases from</p>
          <div className="md:col-span-3 overflow-hidden">
            <Marquee items={SOURCES} track="backers-track" keyframes="backers-marquee" seconds={30} itemClass="mx-8 shrink-0 text-[#a1a1a1] whitespace-nowrap" />
          </div>
        </div>
      </div>
    </section>
  );
}
