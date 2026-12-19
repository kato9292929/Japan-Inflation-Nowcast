// ヒーローの背景：円の硬貨（1・5・10・50・100・500 円）が回りながら浮かぶ。CSS だけで動く（動画は使わない）。
// 硬貨は意匠をなぞらず、額面・「¥」・穴（5 円・50 円）だけで円の硬貨とわかる形にしている。
import type { CSSProperties } from "react";

type Coin = { value: string; metal: "silver" | "brass" | "bronze" | "nickel"; hole?: boolean; size: number; x: string; y: string; spin: number; delay: number };

const COINS: Coin[] = [
  { value: "500", metal: "nickel", size: 150, x: "68%", y: "16%", spin: 7.5, delay: 0 },
  { value: "100", metal: "silver", size: 118, x: "84%", y: "40%", spin: 6.2, delay: -1.4 },
  { value: "50", metal: "silver", hole: true, size: 92, x: "60%", y: "52%", spin: 5.4, delay: -2.2 },
  { value: "10", metal: "bronze", size: 120, x: "76%", y: "66%", spin: 8.4, delay: -3.1 },
  { value: "5", metal: "brass", hole: true, size: 100, x: "90%", y: "12%", spin: 6.8, delay: -0.7 },
  { value: "1", metal: "silver", size: 80, x: "54%", y: "24%", spin: 5.8, delay: -4.0 },
];

const FACE: Record<Coin["metal"], string> = {
  silver: "radial-gradient(circle at 32% 28%, #ffffff 0%, #e4e2ef 35%, #b9b5cc 70%, #8f8aa8 100%)",
  nickel: "radial-gradient(circle at 32% 28%, #fffaf0 0%, #ece3cf 38%, #c9bb9b 72%, #9f9174 100%)",
  brass: "radial-gradient(circle at 32% 28%, #fff6d6 0%, #f0d98f 38%, #cfae55 72%, #a08033 100%)",
  bronze: "radial-gradient(circle at 32% 28%, #ffe3cf 0%, #e2a27a 40%, #b36d45 74%, #85492b 100%)",
};

export default function YenCoins() {
  return (
    <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
      <style>{`
        @keyframes yen-spin { from { transform: rotateY(0deg); } to { transform: rotateY(360deg); } }
        @keyframes yen-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-14px); } }
        .yen-coin-wrap { position: absolute; perspective: 800px; animation: yen-float 6s ease-in-out infinite; }
        .yen-coin { position: relative; width: 100%; height: 100%; transform-style: preserve-3d; animation: yen-spin linear infinite; }
        .yen-face { position: absolute; inset: 0; border-radius: 9999px; display: flex; flex-direction: column; align-items: center; justify-content: center;
          backface-visibility: hidden; box-shadow: inset 0 0 0 3px rgba(255,255,255,.45), inset 0 0 0 7px rgba(0,0,0,.08), inset 0 -6px 14px rgba(0,0,0,.18), 0 18px 40px rgba(43,38,68,.22);
          color: rgba(43,38,68,.78); font-weight: 600; letter-spacing: -0.04em; }
        .yen-back { transform: rotateY(180deg); }
        .yen-hole { position: absolute; width: 26%; height: 26%; border-radius: 9999px; background: #e7e4f2; box-shadow: inset 0 3px 6px rgba(0,0,0,.25); }
        @media (prefers-reduced-motion: reduce) { .yen-coin, .yen-coin-wrap { animation: none; } }
        @media (max-width: 768px) { .yen-coin-wrap { opacity: .35; } }
      `}</style>
      <div
        className="absolute inset-0"
        style={{ background: "radial-gradient(120% 90% at 80% 20%, #ffffff 0%, #ece9f6 45%, #d9d3ee 100%)" }}
      />
      {COINS.map((c) => {
        const wrap: CSSProperties = { left: c.x, top: c.y, width: c.size, height: c.size, animationDelay: `${c.delay}s` };
        const face: CSSProperties = { background: FACE[c.metal] };
        const label = (
          <>
            {c.hole && <span className="yen-hole" />}
            <span style={{ fontSize: c.size * (c.value.length > 2 ? 0.26 : 0.32), lineHeight: 1, marginTop: c.hole ? c.size * 0.34 : 0 }}>
              {c.value}
            </span>
            {!c.hole && <span style={{ fontSize: c.size * 0.16, lineHeight: 1.2 }}>¥</span>}
          </>
        );
        return (
          <div key={c.value} className="yen-coin-wrap" style={wrap}>
            <div className="yen-coin" style={{ animationDuration: `${c.spin}s`, animationDelay: `${c.delay}s` }}>
              <div className="yen-face" style={face}>{label}</div>
              <div className="yen-face yen-back" style={face}>
                {c.hole && <span className="yen-hole" />}
                <span style={{ fontSize: c.size * 0.3, lineHeight: 1 }}>¥</span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
