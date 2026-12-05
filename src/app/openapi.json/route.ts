// GET /openapi.json — JIN の公開 API の OpenAPI 3.1 定義（poppy.json の apis から参照）。
import { openApiDocument } from "@/lib/openapi";
import { logPoppyRequest } from "@/lib/poppy";
import { PUBLIC_BASE_URL } from "@/lib/x402-config";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  logPoppyRequest(req, "/openapi.json");
  return NextResponse.json(openApiDocument(PUBLIC_BASE_URL), {
    headers: { "cache-control": "public, max-age=300", "access-control-allow-origin": "*" },
  });
}
