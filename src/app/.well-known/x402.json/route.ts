// x402 discovery（情報用）。実際の支払いチャレンジ（402 v2 / PAYMENT-REQUIRED ヘッダ）は
// 各 endpoint 自身が native withX402 で返す。ここは endpoint とネットワーク/価格の列挙のみで、
// 402 の wire 形は self-build しない（native に一本化）。
import { corsHeaders, l402PriceField, paymentMethods } from "@/lib/x402-route";
import { l402Configured } from "@/lib/l402";
import { BRIEF_ITEM_IDS } from "@/lib/weekly-brief";
import { PAY_TO, PUBLIC_BASE_URL, SOLANA_NETWORK, USDC_ASSET } from "@/lib/x402-config";
import { COUNTRIES } from "@/lib/inflation-data";
import { inflationPaymentsEnabled, INFLATION_PRICE } from "@/lib/inflation-payment";
import { JIN_BRIEF_ITEM_PRICE, JIN_BRIEF_PRICE, JIN_MOVERS_PRICE, JIN_SERIES_PRICE } from "@/lib/jin-prices";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export const GET = async (req: Request) => {
  const origin = new URL(req.url).origin;
  const inflationPaid = inflationPaymentsEnabled();
  return NextResponse.json(
    {
      source: "japan-inflation-nowcast",
      note: "Official CPI and the JIN store-front observation index. The store index is not an official index. No forecasts.",
      // Lightning（L402）の説明は、L402 を今出せるときだけ載せる（今は Solana USDC だけで運用）。
      x402:
        "native withX402 (v2). Payment challenge is served on each endpoint (402 with PAYMENT-REQUIRED header)." +
        (l402Configured() ? " Lightning (L402) is offered in the same 402 as WWW-Authenticate where payment_methods lists it." : ""),
      network: SOLANA_NETWORK,
      asset: USDC_ASSET,
      payTo: PAY_TO,
      endpoints: [
        {
          resource: `${origin}/api/jin/brief`, price: JIN_BRIEF_PRICE, free: false,
          ...l402PriceField("L402_PRICE_SATS_BRIEF"),
          payment_methods: paymentMethods({ base: true, l402PriceKey: "L402_PRICE_SATS_BRIEF" }),
        },
        { resource: `${origin}/api/jin/brief/items`, price: null, free: true },
        ...BRIEF_ITEM_IDS.map((id) => ({
          resource: `${origin}/api/jin/brief/${id}`, price: JIN_BRIEF_ITEM_PRICE, free: false,
          ...l402PriceField("L402_PRICE_SATS_BRIEF_ITEM"),
          payment_methods: paymentMethods({ base: true, l402PriceKey: "L402_PRICE_SATS_BRIEF_ITEM" }),
        })),
        {
          resource: `${origin}/api/jin/series`, price: JIN_SERIES_PRICE, free: false,
          ...l402PriceField("L402_PRICE_SATS_SERIES"),
          payment_methods: paymentMethods({ base: true, l402PriceKey: "L402_PRICE_SATS_SERIES" }),
        },
        {
          resource: `${origin}/api/jin/movers`, price: JIN_MOVERS_PRICE, free: false,
          ...l402PriceField("L402_PRICE_SATS_MOVERS"),
          payment_methods: paymentMethods({ base: true, l402PriceKey: "L402_PRICE_SATS_MOVERS" }),
        },
        { resource: `${origin}/api/jin/latest`, price: null, free: true },
        { resource: `${PUBLIC_BASE_URL}/api/inflation/latest`, price: null, free: true },
        ...COUNTRIES.map((country) => ({
          resource: `${PUBLIC_BASE_URL}/api/inflation/${country}`,
          price: inflationPaid ? INFLATION_PRICE : null,
          configured_price: INFLATION_PRICE,
          free: !inflationPaid,
        })),
      ],
    },
    { headers: corsHeaders() },
  );
};
