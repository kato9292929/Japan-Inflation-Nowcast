import { ArrowRight } from "lucide-react";
import { JIN_BRIEF_ITEM_PRICE, JIN_MOVERS_PRICE, JIN_SERIES_PRICE } from "@/lib/jin-prices";

const CARD_IMAGE =
  "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20260423_164207_f243351d-ed59-48ec-83a0-a5e996bdbe3c.png&w=1280&q=85";

export default function Info({
  asOf,
  baseDate,
  excl,
  incl,
}: {
  asOf: string;
  baseDate: string;
  excl: number;
  incl: number;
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
              href="#food"
              className="inline-flex items-center gap-3 bg-black text-white text-base font-medium pl-8 pr-2 py-2 rounded-full hover:bg-gray-800 transition-colors duration-200 no-underline"
            >
              Discover it
              <span className="bg-white rounded-full p-2">
                <ArrowRight className="w-5 h-5 text-black" />
              </span>
            </a>
          </div>
          <p className="text-black/70 text-2xl md:text-3xl leading-relaxed">
            JIN tracks the same products at one mid-tier supermarket in Tokyo every observation day, so a change in
            what is on the shelf does not move the index.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div
            className="lg:col-span-2 rounded-2xl p-7 min-h-80 flex flex-col justify-between"
            style={{ backgroundImage: `url("${CARD_IMAGE}")`, backgroundSize: "cover", backgroundPosition: "center" }}
          >
            <h3 className="text-black text-2xl font-medium leading-snug" style={{ letterSpacing: "-0.02em" }}>
              {excl.toFixed(2)} on {asOf}
            </h3>
            <p className="text-black/70 text-base max-w-xs">
              Excluding promotions, base {baseDate} = 100 ({incl.toFixed(2)} including promotions). One store, not
              nationally representative.
            </p>
          </div>
          <div className="bg-[#2B2644] rounded-2xl p-7 min-h-80 flex flex-col justify-between">
            <h3 className="text-white text-2xl font-medium leading-snug" style={{ letterSpacing: "-0.02em" }}>
              Promotions
              <br />
              in and out.
            </h3>
            <p className="text-white/60 text-base">
              Two series: excluding promotions is the headline; including promotions shows how much sales hide.
            </p>
          </div>
          <div className="bg-[#2B2644] rounded-2xl p-7 min-h-80 flex flex-col justify-between">
            <h3 className="text-white text-2xl font-medium leading-snug" style={{ letterSpacing: "-0.02em" }}>
              Pay
              <br />
              per call
            </h3>
            <p className="text-white/60 text-base">
              Weekly brief items {JIN_BRIEF_ITEM_PRICE}, full history {JIN_SERIES_PRICE}, item moves {JIN_MOVERS_PRICE}{" "}
              in USDC on Solana via x402. The latest value is free.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
