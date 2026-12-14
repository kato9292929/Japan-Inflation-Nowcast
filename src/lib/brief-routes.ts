// /api/jin/brief と /api/jin/brief/{item} の共通部分（価格・払い方・404 の判定）。
import { JIN_BRIEF_ITEM_PRICE, JIN_BRIEF_PRICE } from "./jin-prices";
import { withPoppyLog } from "./poppy";
import { getBriefItem, getWeeklyBrief, hasItem, findBrief } from "./weekly-brief";
import { corsHeaders, withPaywall, type PaidContext } from "./x402-route";
import { NextResponse, type NextRequest } from "next/server";

const weekParam = (req: Request) => new URL(req.url).searchParams.get("week");

/** 払った週：L402 で通ったときは macaroon の週、それ以外は ?week（無ければ最新）。 */
const servedWeek = (req: Request, ctx?: PaidContext) => weekParam(req) ?? ctx?.week ?? null;

/** macaroon と請求書に入れる週（?week か、今の最新週）。 */
const scopeWeek = (req: Request) => findBrief(weekParam(req))?.week_of;

export const notFound = (error: string) =>
  NextResponse.json({ error }, { status: 404, headers: corsHeaders() });

export const briefPath = "/api/jin/brief";
export const itemPath = (id: string) => `/api/jin/brief/${id}`;

export const BRIEF_DESCRIPTION =
  "Weekly Japan food-inflation brief, all items: this week's releases (BOJ CGPI, MIC household survey, MAFF vegetable " +
  "and rice prices, bankruptcies, Tankan, consumption tax), each figure with its source URL and whether it was checked " +
  "against the primary source, plus how they relate to the JIN store-front index and upcoming release dates. " +
  "Not the official CPI, not a forecast.";

export const itemDescription = (id: string) =>
  `Weekly Japan food-inflation brief, item "${id}": figures with source URLs, each marked as checked against the ` +
  "primary source or press-only. Not the official CPI, not a forecast.";

/** 全項目。無い週は 404（402 を出さない＝課金しない）。 */
export function briefHandler() {
  const paid = withPaywall(
    (req: NextRequest, ctx?: PaidContext) => {
      const body = getWeeklyBrief(servedWeek(req, ctx));
      return body ? NextResponse.json(body) : notFound("week_not_found");
    },
    {
      price: JIN_BRIEF_PRICE,
      description: BRIEF_DESCRIPTION,
      resourcePath: briefPath,
      base: true,
      l402: {
        priceKey: "L402_PRICE_SATS_BRIEF",
        scope: (req) => ({ path: briefPath, week: scopeWeek(req) }),
        invoiceDescription: (req) => `JIN brief all ${scopeWeek(req) ?? ""}`.trim(),
      },
    },
  );
  return withPoppyLog(briefPath, async (req: NextRequest) => {
    if (!findBrief(weekParam(req))) return notFound("week_not_found");
    return paid(req);
  });
}

/** 項目ごと。無い週・無い項目は 404（課金しない）。ペイウォールは項目ごとに作る（resource が項目の URL）。 */
const itemPaywalls = new Map<string, ReturnType<typeof withPaywall>>();
function itemPaywall(id: string) {
  let p = itemPaywalls.get(id);
  if (!p) {
    p = withPaywall(
      (req: NextRequest, ctx?: PaidContext) => {
        const body = getBriefItem(servedWeek(req, ctx), id);
        return body ? NextResponse.json(body) : notFound("item_not_found");
      },
      {
        price: JIN_BRIEF_ITEM_PRICE,
        description: itemDescription(id),
        resourcePath: itemPath(id),
        base: true,
        l402: {
          priceKey: "L402_PRICE_SATS_BRIEF_ITEM",
          scope: (req) => ({ path: itemPath(id), week: scopeWeek(req) }),
          invoiceDescription: (req) => `JIN brief ${id} ${scopeWeek(req) ?? ""}`.trim(),
        },
      },
    );
    itemPaywalls.set(id, p);
  }
  return p;
}

export function briefItemHandler() {
  return async (req: NextRequest, context: { params: Promise<{ item: string }> }) => {
    const { item } = await context.params;
    const week = weekParam(req);
    if (!findBrief(week)) return notFound("week_not_found");
    if (!/^[a-z0-9-]{1,40}$/.test(item) || !hasItem(week, item)) return notFound("item_not_found");
    return withPoppyLog(itemPath(item), itemPaywall(item))(req);
  };
}
