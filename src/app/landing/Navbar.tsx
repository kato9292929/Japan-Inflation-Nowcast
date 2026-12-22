import { Gradient } from "./Brand";

const LINKS = [
  { label: "This week", href: "#brief" },
  { label: "How it works", href: "#how" },
  { label: "API", href: "#api" },
];

export default function Navbar() {
  return (
    <nav className="absolute top-0 left-0 right-0 z-20 px-6 py-5">
      <div className="max-w-[88rem] mx-auto flex items-center justify-between gap-4">
        <a href="/" className="no-underline text-base sm:text-xl font-medium tracking-tight whitespace-nowrap">
          <Gradient>Japan Inflation Nowcall</Gradient>
        </a>
        <div className="hidden md:flex items-center gap-8">
          {LINKS.map((l) => (
            <a key={l.label} href={l.href} className="text-sm text-[#a1a1a1] hover:text-white transition-colors duration-200 no-underline">
              {l.label}
            </a>
          ))}
        </div>
        <a
          href="/openapi.json"
          className="text-sm font-medium text-[#ededed] border border-white/15 rounded-full px-4 sm:px-5 py-2 hover:bg-white/10 transition-colors duration-200 no-underline whitespace-nowrap"
        >
          Get the API
        </a>
      </div>
    </nav>
  );
}
