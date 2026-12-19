import LogoIcon from "./LogoIcon";

const LINKS = [
  { label: "This week", href: "#brief" },
  { label: "Sources", href: "#sources" },
  { label: "API", href: "#api" },
];

export default function Navbar() {
  return (
    <nav className="absolute top-0 left-0 right-0 z-20 px-6 py-5">
      <div className="max-w-[88rem] mx-auto flex items-center justify-between gap-4">
        <a href="/" className="flex items-center gap-2 text-black no-underline">
          <LogoIcon className="w-7 h-7 text-black" />
          <span className="text-base sm:text-2xl font-medium tracking-tight text-black whitespace-nowrap">Japan Inflation Nowcall</span>
        </a>
        <div className="hidden md:flex items-center gap-8">
          {LINKS.map((l) => (
            <a
              key={l.label}
              href={l.href}
              className="text-base text-gray-700 hover:text-black font-medium transition-colors duration-200 no-underline"
            >
              {l.label}
            </a>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <a
            href="/openapi.json"
            className="bg-black text-white text-sm sm:text-base font-medium px-4 sm:px-7 py-2 sm:py-2.5 rounded-full hover:bg-gray-800 transition-colors duration-200 no-underline whitespace-nowrap"
          >
            Get the API
          </a>
        </div>
      </div>
    </nav>
  );
}
