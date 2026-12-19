import { ArrowRight } from "lucide-react";

const USE_VIDEO =
  "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260423_183428_ab5e672a-f608-4dcb-b319-f3e040f02e2d.mp4";

export default function UseCases() {
  return (
    <section className="bg-[#F5F5F5] px-6 py-24">
      <div className="max-w-[88rem] mx-auto grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
        <div className="md:pr-12 md:pt-2">
          <p className="text-black/60 text-sm mb-2">JIN in Practice</p>
          <h2 className="text-black text-5xl md:text-6xl font-medium leading-none mb-6" style={{ letterSpacing: "-0.04em" }}>
            Use modes
          </h2>
          <p className="text-black/60 text-base leading-relaxed max-w-sm">
            JIN serves agents, researchers and builders who want a daily read on Japanese food prices before the
            official CPI is released, with every figure tied to its source.
          </p>
        </div>
        <div className="relative rounded-3xl overflow-hidden min-h-[720px]">
          <video className="object-cover absolute inset-0 w-full h-full" src={USE_VIDEO} autoPlay muted loop playsInline aria-hidden="true" />
          <div className="relative z-10 p-10 md:p-12">
            <h3 className="text-black text-4xl md:text-5xl font-medium leading-tight mb-5" style={{ letterSpacing: "-0.03em" }}>
              Agents
            </h3>
            <p className="text-black/70 text-base max-w-md mb-8">
              Point an AI agent at jin.x402jp.com. It finds the API through poppy.json and OpenAPI, pays per call in
              USDC, and gets figures together with their sources.
            </p>
            <a href="/openapi.json" className="group inline-flex items-center gap-3 text-black text-base font-medium no-underline">
              <span className="w-9 h-9 rounded-full bg-white/80 backdrop-blur flex items-center justify-center group-hover:bg-white transition-colors duration-200">
                <ArrowRight className="w-4 h-4 text-black" />
              </span>
              Know more
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
