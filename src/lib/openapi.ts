// JIN の公開 API の OpenAPI 3.1 定義（/openapi.json で配る。poppy.json の apis から参照する）。
// 価格・ネットワーク・資産・payTo は実際の 402 と同じ設定から入れる（手で書き写さない）。
import { JIN_BRIEF_PRICE, JIN_MOVERS_PRICE, JIN_SERIES_PRICE } from "./jin-prices";
import { PAY_TO, SOLANA_NETWORK, USDC_ASSET } from "./x402-config";

const NOTICE =
  "JIN is an independent store-front observation nowcast, not the official CPI. It covers food only, " +
  "from a single mid-tier supermarket in Tokyo, and is not nationally representative. Values are observations, not forecasts.";

function paid(price: string) {
  return (
    `Paid with x402 (v2, scheme "exact") in USDC on Solana mainnet: ${price} per call. ` +
    "A request without payment gets HTTP 402 with a base64 JSON PAYMENT-REQUIRED header (x402Version 2, accepts[]: " +
    `network ${SOLANA_NETWORK}, asset ${USDC_ASSET} (USDC), payTo ${PAY_TO}, amount in atomic units, extra.feePayer). ` +
    "Retry the same request with the signed payment in the PAYMENT-SIGNATURE header; a settled 200 carries PAYMENT-RESPONSE."
  );
}

const PAYMENT_REQUIRED = {
  description:
    "Payment required (x402). The PAYMENT-REQUIRED header holds the payment requirements as base64-encoded JSON.",
  headers: {
    "PAYMENT-REQUIRED": {
      description: "Base64-encoded JSON: { x402Version: 2, resource, accepts: [ { scheme, network, asset, amount, payTo, maxTimeoutSeconds, extra } ] }",
      schema: { type: "string" },
    },
  },
  content: { "application/json": { schema: { type: "object" } } },
};

const PAID_OK_HEADERS = {
  "PAYMENT-RESPONSE": {
    description: "Base64-encoded JSON settlement result (success, transaction, network, payer).",
    schema: { type: "string" },
  },
};

const SERVICE_UNAVAILABLE = {
  description: "The payment service (facilitator) is unavailable. No data is returned and nothing is charged.",
  content: {
    "application/json": {
      schema: { type: "object", properties: { error: { type: "string", const: "payment_service_unavailable" } } },
    },
  },
};

const SERIES_ROW = {
  type: "object",
  properties: {
    date: { type: "string", format: "date" },
    excl: { type: "number", description: "Index excluding promotional prices (headline), base date = 100" },
    incl: { type: "number", description: "Index including promotional prices, base date = 100" },
    m_excl: { type: ["integer", "null"], description: "Matched SKUs, excl_promo" },
    m_incl: { type: ["integer", "null"], description: "Matched SKUs, incl_promo" },
  },
  required: ["date", "excl", "incl"],
};

export function openApiDocument(origin: string) {
  return {
    openapi: "3.1.0",
    info: {
      title: "Japan Inflation Nowcall (JIN) API",
      version: "1.0.0",
      summary: "Daily store-front food price index for Tokyo (not the official CPI).",
      description: NOTICE,
    },
    servers: [{ url: origin }],
    paths: {
      "/api/jin/latest": {
        get: {
          operationId: "getLatest",
          summary: "Latest JIN food index (free)",
          description:
            "Latest observation date, excl_promo (headline) and incl_promo index (base date = 100), matched SKU counts, " +
            "the share of basket weight not observed that day, coverage note and methodology. Free; no payment.",
          responses: {
            "200": {
              description: "Latest index",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      as_of: { type: "string", format: "date" },
                      base_date: { type: "string", format: "date" },
                      index: {
                        type: "object",
                        properties: { excl_promo: { type: "number" }, incl_promo: { type: "number" } },
                      },
                      matched_sku: { type: "object" },
                      imputed_weight_share: { type: ["object", "null"] },
                      coverage_note: { type: "string" },
                      methodology: { type: "string" },
                    },
                  },
                },
              },
            },
          },
        },
      },
      "/api/jin/brief": {
        get: {
          operationId: "getWeeklyBrief",
          summary: `Weekly Japan food-inflation brief (paid, ${JIN_BRIEF_PRICE} via x402)`,
          description:
            "This week's releases relevant to Japanese food prices (BOJ CGPI, MIC household survey, MAFF vegetable and rice prices, " +
            "and others), each with its figures, publisher and source URL. verification = primary_checked means the figures were " +
            "checked against the primary source; press_only means they come from press reports and were not checked. Also returns " +
            "how the releases relate to the JIN store-front index (with caveats such as observation dates), upcoming release dates, " +
            `and the latest JIN values. Default: the latest week; ?week=YYYY-MM-DD for an earlier one. ${paid(JIN_BRIEF_PRICE)}`,
          parameters: [{ name: "week", in: "query", required: false, schema: { type: "string", format: "date" } }],
          responses: {
            "200": {
              description: "Weekly brief (after payment)",
              headers: PAID_OK_HEADERS,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      week_of: { type: "string", format: "date" },
                      period: { type: "object", properties: { from: { type: "string" }, to: { type: "string" } } },
                      available_weeks: { type: "array", items: { type: "string", format: "date" } },
                      items: {
                        type: "array",
                        items: {
                          type: "object",
                          properties: {
                            id: { type: "string" },
                            topic: { type: "string" },
                            released_on: { type: "string", format: "date" },
                            publisher: { type: "string" },
                            source_kind: { type: "string", enum: ["official", "private", "press"] },
                            source_url: { type: "string" },
                            verification: { type: "string", enum: ["primary_checked", "press_only"] },
                            figures: { type: "array", items: { type: "object" } },
                          },
                        },
                      },
                      jin_relation: { type: "object" },
                      upcoming: { type: "array", items: { type: "object" } },
                      jin_latest: { type: "object" },
                    },
                  },
                },
              },
            },
            "402": PAYMENT_REQUIRED,
            "404": { description: "No brief for that week (not charged); the body lists available_weeks." },
            "503": SERVICE_UNAVAILABLE,
          },
          "x-x402": { price: JIN_BRIEF_PRICE, network: SOLANA_NETWORK, asset: USDC_ASSET, payTo: PAY_TO },
        },
      },
      "/api/jin/series": {
        get: {
          operationId: "getSeries",
          summary: `Full daily JIN index series (paid, ${JIN_SERIES_PRICE} via x402)`,
          description: `Every observation date of the JIN food index (excl_promo / incl_promo, matched SKU counts). ${paid(JIN_SERIES_PRICE)}`,
          parameters: [
            { name: "from", in: "query", required: false, schema: { type: "string", format: "date" } },
            { name: "to", in: "query", required: false, schema: { type: "string", format: "date" } },
          ],
          responses: {
            "200": {
              description: "Index series (after payment)",
              headers: PAID_OK_HEADERS,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      base_date: { type: "string", format: "date" },
                      coverage_note: { type: "string" },
                      methodology: { type: "string" },
                      series: { type: "array", items: SERIES_ROW },
                    },
                  },
                },
              },
            },
            "402": PAYMENT_REQUIRED,
            "503": SERVICE_UNAVAILABLE,
          },
          "x-x402": { price: JIN_SERIES_PRICE, network: SOLANA_NETWORK, asset: USDC_ASSET, payTo: PAY_TO },
        },
      },
      "/api/jin/movers": {
        get: {
          operationId: "getMovers",
          summary: `Item-level moves on an observation date (paid, ${JIN_MOVERS_PRICE} via x402)`,
          description:
            "Items whose price on the date differs from the same product on the base date, as % change with a promo flag " +
            `(default: latest date). ${paid(JIN_MOVERS_PRICE)}`,
          parameters: [{ name: "date", in: "query", required: false, schema: { type: "string", format: "date" } }],
          responses: {
            "200": {
              description: "Item-level moves (after payment)",
              headers: PAID_OK_HEADERS,
              content: { "application/json": { schema: { type: "object" } } },
            },
            "402": PAYMENT_REQUIRED,
            "503": SERVICE_UNAVAILABLE,
          },
          "x-x402": { price: JIN_MOVERS_PRICE, network: SOLANA_NETWORK, asset: USDC_ASSET, payTo: PAY_TO },
        },
      },
    },
  };
}
