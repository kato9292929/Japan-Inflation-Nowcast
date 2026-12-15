// JIN の有料 API の価格。402 の応答・/.well-known/x402.json・OpenAPI・項目一覧がここを読む。
// USDC（x402）は Solana・Base とも同額。環境変数で上書きでき、無ければ下の既定値。
// Lightning（L402）の sats は環境変数だけで決める（未設定のエンドポイントは L402 を出さない）。

function usd(env: string, fallback: string): string {
  const v = process.env[env]?.trim();
  return v && /^\$\d+(\.\d{1,6})?$/.test(v) ? v : fallback;
}

export const JIN_SERIES_PRICE = usd("JIN_PRICE_SERIES", "$0.01");
export const JIN_MOVERS_PRICE = usd("JIN_PRICE_MOVERS", "$0.02");
export const JIN_BRIEF_PRICE = usd("JIN_PRICE_BRIEF", "$0.05");
export const JIN_BRIEF_ITEM_PRICE = usd("JIN_PRICE_BRIEF_ITEM", "$0.01");

export type L402PriceKey =
  | "L402_PRICE_SATS_SERIES"
  | "L402_PRICE_SATS_MOVERS"
  | "L402_PRICE_SATS_BRIEF"
  | "L402_PRICE_SATS_BRIEF_ITEM";

/** L402 の価格（sats）。未設定・正の整数でなければ null（そのエンドポイントは L402 を出さない）。 */
export function l402PriceSats(key: L402PriceKey): number | null {
  const v = process.env[key]?.trim();
  if (!v || !/^\d+$/.test(v)) return null;
  const n = Number(v);
  return n > 0 && Number.isSafeInteger(n) ? n : null;
}
