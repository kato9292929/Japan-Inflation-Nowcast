"use client";

// JP/EN トグルの状態をページ全体に配る（ナビのトグルが切り替え、各欄が useLang で読む）。
// SSR は必ず "en" で描き（hydration mismatch を出さない）、保存値は mount 後に読む。
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Lang = "en" | "ja";

export const LangContext = createContext<Lang>("en");
const SetLangContext = createContext<(l: Lang) => void>(() => {});

export function useLang(): Lang {
  return useContext(LangContext);
}

export function useSetLang(): (l: Lang) => void {
  return useContext(SetLangContext);
}

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>("en");
  useEffect(() => {
    const saved = window.localStorage.getItem("jin.lang");
    if (saved === "ja" || saved === "en") setLang(saved);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const pick = (l: Lang) => {
    setLang(l);
    window.localStorage.setItem("jin.lang", l);
  };
  return (
    <SetLangContext.Provider value={pick}>
      <LangContext.Provider value={lang}>{children}</LangContext.Provider>
    </SetLangContext.Provider>
  );
}
