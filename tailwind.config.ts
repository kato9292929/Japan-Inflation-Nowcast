import type { Config } from "tailwindcss";

// トップページの上半分（src/app/landing/）だけが Tailwind を使う。既存の欄は CSS Modules のまま。
export default {
  content: ["./src/app/**/*.{ts,tsx}"],
  theme: { extend: {} },
  plugins: [],
} satisfies Config;
