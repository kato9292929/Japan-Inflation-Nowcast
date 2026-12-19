"use client";

import LogoIcon from "./LogoIcon";
import { useLang, useSetLang } from "../lang";

const LINKS = [
  { label: "This week", href: "#brief" },
  { label: "Sources", href: "#sources" },
  { label: "Macro", href: "#macro" },
  { label: "API", href: "#api" },
];

export default function Navbar() {
  const lang = useLang();
  const setLang = useSetLang();
  const seg = (l: "ja" | "en", label: string) => (
    <button
      type="button"
      aria-pressed={lang === l}
      onClick={() => setLang(l)}
      className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors duration-200 ${
        lang === l ? "bg-black text-white" : "text-gray-700 hover:text-black"
      }`}
    >
      {label}
    </button>
  );
  return (
    <nav className="absolute top-0 left-0 right-0 z-20 px-6 py-5">
      <div className="max-w-[88rem] mx-auto flex items-center justify-between gap-4">
        <a href="/" className="flex items-center gap-2 text-black no-underline">
          <LogoIcon className="w-7 h-7 text-black" />
          <span className="text-2xl font-medium tracking-tight text-black">JIN</span>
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
          <div className="hidden sm:flex items-center bg-white/70 rounded-full p-1" role="group" aria-label="language">
            {seg("ja", "JP")}
            {seg("en", "EN")}
          </div>
          <a
            href="/openapi.json"
            className="bg-black text-white text-base font-medium px-7 py-2.5 rounded-full hover:bg-gray-800 transition-colors duration-200 no-underline"
          >
            Get the API
          </a>
        </div>
      </div>
    </nav>
  );
}
