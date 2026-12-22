import { ArrowRight } from "lucide-react";
import { JIN_BRIEF_ITEM_PRICE, JIN_BRIEF_PRICE } from "@/lib/jin-prices";
import { PUBLIC_BASE_URL } from "@/lib/x402-config";
import { Aurora, Gradient } from "./Brand";

export type BriefCard = {
  id: string;
  title: string;
  publisher: string;
  released_on: string;
  figures: number;
  checked: number;
};

// ファーストビュー：何のデータかを最初に見せる。左に見出しと主役の URL、右に今週の項目を全部。
// 項目の一覧は無料の /api/jin/brief/items と同じ情報。数字そのもの（有料）は載せない。
export default function Hero({ weekOf, items }: { weekOf: string; items: BriefCard[] }) {
  return (
    <section className="relative lg:min-h-screen px-6 pt-28 pb-16 lg:pb-20 flex items-center">
      <Aurora />
      <div className="relative z-10 w-full max-w-[88rem] mx-auto grid grid-cols-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] gap-12 items-center">
        <div className="min-w-0">
          <h1 className="text-5xl md:text-7xl font-medium leading-[1.02] mb-6 text-white" style={{ letterSpacing: "-0.035em" }}>
            Japan&apos;s inflation,
            <br />
            <Gradient>briefed weekly.</Gradient>
          </h1>
          <p className="font-mono text-sm md:text-base text-[#bff6ff]/80 mb-6">&gt; BOJ · MIC · MAFF · press × x402</p>
          <p className="text-[#a1a1a1] text-base md:text-lg max-w-md mb-10 leading-relaxed">
            The week&apos;s releases on Japanese prices, every figure marked as checked against its primary source or as
            reported. Agents pay per call, item by item.
          </p>

          <p className="text-[#6e6e73] text-xs tracking-[0.18em] uppercase mb-3">
            All items · {JIN_BRIEF_PRICE} · USDC on Solana (x402)
          </p>
          <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-5 py-3.5 max-w-full">
            <span className="font-mono text-xs text-[#6ee7a8]">GET</span>
            <code className="font-mono text-sm md:text-base text-[#ededed] select-all break-all">{PUBLIC_BASE_URL}/api/jin/brief</code>
          </div>
          <p className="text-[#6e6e73] text-xs mt-3">
            One item <span className="font-mono text-[#a1a1a1]">/api/jin/brief/{"{item}"}</span> · {JIN_BRIEF_ITEM_PRICE} — free list{" "}
            <a className="font-mono text-[#a1a1a1] underline underline-offset-2 hover:text-white" href="/api/jin/brief/items">
              /api/jin/brief/items
            </a>
          </p>
        </div>

        <div id="brief" className="min-w-0 rounded-2xl border border-white/[0.08] bg-[#151517]/80 backdrop-blur-xl p-5 md:p-6">
          <div className="flex items-baseline justify-between gap-4 mb-2 px-1">
            <p className="text-white text-base font-medium">This week · {weekOf}</p>
            <p className="text-[#6e6e73] text-xs whitespace-nowrap">
              {items.length} items · {JIN_BRIEF_ITEM_PRICE} each
            </p>
          </div>
          <ul className="divide-y divide-white/[0.06]">
            {items.map((it, i) => (
              <li key={it.id}>
                <a href={`/api/jin/brief/${it.id}`} className="group flex items-center gap-4 px-1 py-3 no-underline">
                  <span className="shrink-0 font-mono text-xs text-[#6e6e73] w-5">{String(i + 1).padStart(2, "0")}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] text-[#ededed] leading-snug line-clamp-2 lg:line-clamp-1 group-hover:text-white">{it.title}</p>
                    <p className="text-[#6e6e73] text-xs truncate mt-0.5">
                      {it.publisher} · {it.released_on}
                    </p>
                  </div>
                  <span className="hidden sm:inline shrink-0 rounded-full bg-[#6ee7a8]/[0.08] text-[#6ee7a8] text-[11px] px-2 py-0.5">
                    {it.checked}/{it.figures} checked
                  </span>
                  <span className="shrink-0 font-mono text-sm text-[#ededed]">{JIN_BRIEF_ITEM_PRICE}</span>
                  <ArrowRight className="shrink-0 w-4 h-4 text-[#6e6e73] group-hover:text-white transition-colors duration-200" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
