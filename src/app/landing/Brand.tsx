// x402 Inc. のサイト（x402jp.com・agentpay.x402jp.com）と同じ見た目の部品。
// 暗い地・ぼかした色のグラデーション・虹色のパステルの見出し・薄い枠の半透明カード。
import type { ReactNode } from "react";

/** 虹色のパステルの文字（agentpay の見出しと同じ系統）。 */
export function Gradient({ children }: { children: ReactNode }) {
  return (
    <span
      className="bg-clip-text text-transparent"
      style={{ backgroundImage: "linear-gradient(90deg, #f9b4d8 0%, #f6e7a6 30%, #b6f0b0 55%, #a8ecf5 80%, #c9b8ff 100%)" }}
    >
      {children}
    </span>
  );
}

/** ぼかした色の帯（x402jp のヒーローと同じ系統）。中身の後ろに置く。 */
export function Aurora({ className = "" }: { className?: string }) {
  return (
    <div className={`absolute inset-0 overflow-hidden ${className}`} aria-hidden="true">
      <div className="absolute -left-[10%] top-[35%] w-[55%] h-[70%] rounded-full blur-[110px] opacity-60" style={{ background: "#d36bd8" }} />
      <div className="absolute left-[25%] -top-[20%] w-[45%] h-[60%] rounded-full blur-[120px] opacity-50" style={{ background: "#2a3bd6" }} />
      <div className="absolute right-[-5%] top-[-10%] w-[40%] h-[60%] rounded-full blur-[110px] opacity-45" style={{ background: "#2fae5a" }} />
      <div className="absolute right-[15%] bottom-[-25%] w-[45%] h-[55%] rounded-full blur-[130px] opacity-35" style={{ background: "#0e8f9c" }} />
      <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, rgba(18,18,20,0) 55%, #121214 100%)" }} />
    </div>
  );
}

/** 見出しの上の小さなラベル（HOW TO PAY のような大文字）。 */
export function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="text-[#6e6e73] text-xs tracking-[0.18em] uppercase mb-4">{children}</p>;
}

/** 薄い枠の半透明カード。 */
export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-2xl border border-white/[0.08] bg-white/[0.03] ${className}`}>{children}</div>
  );
}
