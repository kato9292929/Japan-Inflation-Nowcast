import type { CSSProperties } from "react";

// 2 回並べて 0 → -50% に流すと、つなぎ目なく回り続ける。
export type MarqueeItem = { name: string; style: CSSProperties };

export default function Marquee({
  items,
  track,
  keyframes,
  seconds,
  itemClass,
}: {
  items: MarqueeItem[];
  track: string;
  keyframes: string;
  seconds: number;
  itemClass: string;
}) {
  return (
    <>
      <style>{`
        @keyframes ${keyframes} { from { transform: translateX(0); } to { transform: translateX(-50%); } }
        .${track} { display: flex; width: max-content; animation: ${keyframes} ${seconds}s linear infinite; }
        @media (prefers-reduced-motion: reduce) { .${track} { animation: none; } }
      `}</style>
      <div className={track}>
        {[...items, ...items].map((b, i) => (
          <span key={i} className={itemClass} style={b.style} aria-hidden={i >= items.length}>
            {b.name}
          </span>
        ))}
      </div>
    </>
  );
}
