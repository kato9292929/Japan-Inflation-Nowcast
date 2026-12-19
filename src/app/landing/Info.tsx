import { ArrowRight } from "lucide-react";
import { JIN_BRIEF_ITEM_PRICE, JIN_BRIEF_PRICE } from "@/lib/jin-prices";

export default function Info({
  weekOf,
  itemCount,
  figureCount,
  checkedCount,
}: {
  weekOf: string;
  itemCount: number;
  figureCount: number;
  checkedCount: number;
}) {
  return (
    <section className="bg-[#F5F5F5] px-6 py-24">
      <div className="max-w-[88rem] mx-auto">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-12 mb-16 items-start">
          <div>
            <h2 className="text-black text-4xl md:text-5xl font-medium leading-tight mb-8" style={{ letterSpacing: "-0.03em" }}>
              Meet JIN.
            </h2>
            <a
              href="#brief"
              className="inline-flex items-center gap-3 bg-black text-white text-base font-medium pl-8 pr-2 py-2 rounded-full hover:bg-gray-800 transition-colors duration-200 no-underline"
            >
              Discover it
              <span className="bg-white rounded-full p-2">
                <ArrowRight className="w-5 h-5 text-black" />
              </span>
            </a>
          </div>
          <p className="text-black/70 text-2xl md:text-3xl leading-relaxed">
            JIN gathers each week&apos;s inflation news in Japan into short items an agent can buy one at a time, every
            figure with its source.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="relative lg:col-span-2 rounded-2xl overflow-hidden min-h-80">
            <div
              className="absolute inset-0"
              aria-hidden="true"
              style={{ background: "radial-gradient(120% 90% at 80% 20%, #ffffff 0%, #ece9f6 45%, #d9d3ee 100%)" }}
            />
            <div className="relative z-10 p-7 min-h-80 flex flex-col justify-between">
              <h3 className="text-black text-2xl font-medium leading-snug" style={{ letterSpacing: "-0.02em" }}>
                Week of {weekOf}
              </h3>
              <p className="text-black/70 text-base max-w-xs">
                {itemCount} items, {figureCount} figures, {checkedCount} of them checked against the primary source.
              </p>
            </div>
          </div>
          <div className="bg-[#2B2644] rounded-2xl p-7 min-h-80 flex flex-col justify-between">
            <h3 className="text-white text-2xl font-medium leading-snug" style={{ letterSpacing: "-0.02em" }}>
              Checked,
              <br />
              or flagged.
            </h3>
            <p className="text-white/60 text-base">
              Each figure says whether it was checked against the primary source or is as reported in the press.
            </p>
          </div>
          <div className="bg-[#2B2644] rounded-2xl p-7 min-h-80 flex flex-col justify-between">
            <h3 className="text-white text-2xl font-medium leading-snug" style={{ letterSpacing: "-0.02em" }}>
              Pay
              <br />
              per call
            </h3>
            <p className="text-white/60 text-base">
              {JIN_BRIEF_ITEM_PRICE} per item or {JIN_BRIEF_PRICE} for the whole week, in USDC on Solana via x402. The item
              list is free.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
