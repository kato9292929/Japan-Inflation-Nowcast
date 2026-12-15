// GET /api/jin/brief — 週次の整理の全項目（$0.05）。x402（Solana USDC・Base USDC）と L402（Lightning）。
// 既定は最新の週、?week=YYYY-MM-DD で過去の週。無い週は 404（課金しない）。予測は含まない。
import { briefHandler } from "@/lib/brief-routes";
import { corsPreflight } from "@/lib/x402-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = briefHandler();
export const OPTIONS = () => corsPreflight();
