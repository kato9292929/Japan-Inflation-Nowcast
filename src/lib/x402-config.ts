import type { Network } from "@x402/core/types";

// 402とdiscoveryで同じ設定を参照する。既存JINの経路・既定値を維持する。
export const SOLANA_NETWORK: Network = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";
export const PAY_TO = process.env.X402_RECIPIENT ?? "4s8XQC2WzRfgH8Xiep7ybnCW11VKRCMwxQF6jknx3VPf";
export const USDC_ASSET = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL ?? "https://jin.x402jp.com").replace(/\/$/, "");

// Base（EVM）の USDC。payTo は X402_BASE_RECIPIENT（運用者の EVM アドレス）。未設定・形が違えば Base は出さない。
export const BASE_NETWORK: Network = "eip155:8453";
export const BASE_USDC_ASSET = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
export function basePayTo(): string | null {
  const v = process.env.X402_BASE_RECIPIENT?.trim();
  return v && /^0x[0-9a-fA-F]{40}$/.test(v) ? v : null;
}
