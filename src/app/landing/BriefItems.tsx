import { ArrowRight } from "lucide-react";
import { JIN_BRIEF_ITEM_PRICE } from "@/lib/jin-prices";

export type BriefCard = {
  id: string;
  title: string;
  publisher: string;
  released_on: string;
  figures: number;
  checked: number;
};

// 今週の項目一覧（無料の /api/jin/brief/items と同じ情報）。数字そのものは有料なので載せない。
export default function BriefItems({ weekOf, items }: { weekOf: string; items: BriefCard[] }) {
  return (
    <section id="brief" className="bg-[#F5F5F5] px-6 py-24">
      <div className="max-w-[88rem] mx-auto">
        <p className="text-black/60 text-sm mb-2">This week · {weekOf}</p>
        <h2 className="text-black text-5xl md:text-6xl font-medium leading-none mb-12" style={{ letterSpacing: "-0.04em" }}>
          The brief
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((it) => (
            <a
              key={it.id}
              href={`/api/jin/brief/${it.id}`}
              className="group bg-white rounded-2xl p-7 min-h-64 flex flex-col justify-between no-underline text-black hover:bg-white/70 transition-colors duration-200"
            >
              <div>
                <p className="text-black/50 text-sm mb-3">
                  {it.publisher} · {it.released_on}
                </p>
                <h3 className="text-xl font-medium leading-snug" style={{ letterSpacing: "-0.02em" }}>
                  {it.title}
                </h3>
              </div>
              <div className="flex items-center justify-between gap-4 mt-6">
                <span className="text-black/60 text-sm">
                  {it.figures} figures · {it.checked} checked
                </span>
                <span className="inline-flex items-center gap-2 text-sm font-medium">
                  {JIN_BRIEF_ITEM_PRICE}
                  <span className="w-8 h-8 rounded-full bg-[#F5F5F5] flex items-center justify-center group-hover:bg-black group-hover:text-white transition-colors duration-200">
                    <ArrowRight className="w-4 h-4" />
                  </span>
                </span>
              </div>
            </a>
          ))}
        </div>
        <p className="text-black/50 text-sm mt-6">
          Item URLs answer HTTP 402 with x402 payment terms. Free list: <a className="underline" href="/api/jin/brief/items">/api/jin/brief/items</a>.
        </p>
      </div>
    </section>
  );
}
