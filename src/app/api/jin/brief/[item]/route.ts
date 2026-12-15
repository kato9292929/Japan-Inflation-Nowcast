// GET /api/jin/brief/{item} — 週次の整理の 1 項目（$0.01）。x402（Solana USDC・Base USDC）と L402（Lightning）。
// 項目 ID は /api/jin/brief/items（無料）で一覧できる。無い週・無い項目は 404（課金しない）。
import { briefItemHandler } from "@/lib/brief-routes";
import { corsPreflight } from "@/lib/x402-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = briefItemHandler();
export const OPTIONS = () => corsPreflight();
