// JIN の公開 API の OpenAPI 3.1 定義（/openapi.json で配る。poppy.json の apis から参照する）。
// 価格・ネットワーク・資産・payTo は実際の 402 と同じ設定から入れる（手で書き写さない）。
import {
  JIN_BRIEF_ITEM_PRICE,
  JIN_BRIEF_PRICE,
  JIN_MOVERS_PRICE,
  JIN_SERIES_PRICE,
  l402PriceSats,
  type L402PriceKey,
} from "./jin-prices";
import { BRIEF_ITEM_IDS } from "./weekly-brief";
import { BASE_NETWORK, BASE_USDC_ASSET, basePayTo, PAY_TO, SOLANA_NETWORK, USDC_ASSET } from "./x402-config";
import { l402Configured } from "./l402";

const NOTICE =
  "JIN is an independent store-front observation nowcast, not the official CPI. It covers food only, " +
  "from a single mid-tier supermarket in Tokyo, and is not nationally representative. Values are observations, not forecasts.";

// 説明と x-x402 は今の設定で出せる払い方だけを書く（Base は X402_BASE_RECIPIENT、L402 は phoenixd 等と sats の価格）。
function paid(price: string, l402Key: L402PriceKey) {
  const base = basePayTo();
  const sats = l402PriceSats(l402Key);
  const lightning = sats && l402Configured() ? sats : null;
  const legs = [`USDC on Solana (network ${SOLANA_NETWORK}, asset ${USDC_ASSET}, payTo ${PAY_TO})`];
  if (base) legs.push(`USDC on Base (network ${BASE_NETWORK}, asset ${BASE_USDC_ASSET}, payTo ${base})`);
  let text =
    `Paid with x402 (v2, scheme "exact"): ${price} per call in ${legs.join(" or ")}. ` +
    "A request without payment gets HTTP 402 with a base64 JSON PAYMENT-REQUIRED header (x402Version 2, accepts[] with " +
    "one entry per network, amount in atomic units). Retry the same request with the signed payment in the " +
    "PAYMENT-SIGNATURE header; a settled 200 carries PAYMENT-RESPONSE.";
  if (lightning) {
    text +=
      ` Or pay ${lightning} sats over Lightning (L402): the same 402 carries WWW-Authenticate: L402 macaroon="…", ` +
      'invoice="…"; pay the invoice and retry with Authorization: L402 <macaroon>:<preimage>. A preimage is valid once.';
  }
  return text;
}

function x402Ext(price: string, l402Key: L402PriceKey) {
  const base = basePayTo();
  const sats = l402PriceSats(l402Key);
  return {
    price,
    network: SOLANA_NETWORK,
    asset: USDC_ASSET,
    payTo: PAY_TO,
    accepts: [
      { network: SOLANA_NETWORK, asset: USDC_ASSET, payTo: PAY_TO },
      ...(base ? [{ network: BASE_NETWORK, asset: BASE_USDC_ASSET, payTo: base }] : []),
    ],
    ...(sats && l402Configured() ? { l402: { price_sats: sats } } : {}),
  };
}

const WEEK_PARAM = { name: "week", in: "query", required: false, schema: { type: "string", format: "date" } };
const NOT_FOUND = { description: "No such week or item (no 402, not charged)." };

const BAD_DATE = {
  description:
    'Malformed date (not a real YYYY-MM-DD) → {"error":"invalid_date"}, or from > to → {"error":"invalid_range"}. ' +
    "Returned before any 402; a request carrying a payment is not settled.",
};

const ALREADY_USED = {
  description:
    'This payment was already used for one response → {"error":"payment_already_used","refetch":{…}}. ' +
    "Do not pay again: the paying wallet can fetch the body for 7 days with X-Payment-Refetch and X-Payment-Refetch-Proof.",
};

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
            "and others), each figure with its source URL. verification = primary_checked means the figure was " +
            "checked against the primary source; press_only means they come from press reports and were not checked. Also returns " +
            "how the releases relate to the JIN store-front index (with caveats such as observation dates), upcoming release dates, " +
            `and the latest JIN values. Default: the latest week; ?week=YYYY-MM-DD for an earlier one. ${paid(JIN_BRIEF_PRICE, "L402_PRICE_SATS_BRIEF")}`,
          parameters: [WEEK_PARAM],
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
                        type: "object",
                        description: "Keyed by item ID. Each item has title, released_on, publisher, source_kind and figures[] " +
                          "(label, value, unit, source_url, verification: primary_checked | press_only); jin-relation has " +
                          "points[] and jin_latest, calendar has events[].",
                        additionalProperties: { type: "object" },
                      },
                    },
                  },
                },
              },
            },
            "402": PAYMENT_REQUIRED,
            "409": ALREADY_USED,
            "404": NOT_FOUND,
            "503": SERVICE_UNAVAILABLE,
          },
          "x-x402": x402Ext(JIN_BRIEF_PRICE, "L402_PRICE_SATS_BRIEF"),
        },
      },
      "/api/jin/brief/items": {
        get: {
          operationId: "listWeeklyBriefItems",
          summary: "Items of the weekly brief, with URLs, prices and payment methods (free)",
          description:
            `Item IDs (${BRIEF_ITEM_IDS.join(", ")}; only those present that week), titles, release dates, the URL of each ` +
            "item, its price and the payment methods available now. Default: the latest week; ?week=YYYY-MM-DD for an earlier one.",
          parameters: [WEEK_PARAM],
          responses: {
            "200": { description: "Item list", content: { "application/json": { schema: { type: "object" } } } },
            "404": NOT_FOUND,
          },
        },
      },
      "/api/jin/brief/{item}": {
        get: {
          operationId: "getWeeklyBriefItem",
          summary: `One item of the weekly brief (paid, ${JIN_BRIEF_ITEM_PRICE} via x402)`,
          description:
            "The figures of one item, each with its source URL and verification (primary_checked or press_only). " +
            "jin-relation also carries the latest JIN values; calendar carries upcoming release dates. " +
            `${paid(JIN_BRIEF_ITEM_PRICE, "L402_PRICE_SATS_BRIEF_ITEM")}`,
          parameters: [
            { name: "item", in: "path", required: true, schema: { type: "string", enum: [...BRIEF_ITEM_IDS] } },
            WEEK_PARAM,
          ],
          responses: {
            "200": {
              description: "One item (after payment)",
              headers: PAID_OK_HEADERS,
              content: { "application/json": { schema: { type: "object" } } },
            },
            "402": PAYMENT_REQUIRED,
            "409": ALREADY_USED,
            "404": NOT_FOUND,
            "503": SERVICE_UNAVAILABLE,
          },
          "x-x402": x402Ext(JIN_BRIEF_ITEM_PRICE, "L402_PRICE_SATS_BRIEF_ITEM"),
        },
      },
      "/api/jin/series": {
        get: {
          operationId: "getSeries",
          summary: `Full daily JIN index series (paid, ${JIN_SERIES_PRICE} via x402)`,
          description: `Every observation date of the JIN food index (excl_promo / incl_promo, matched SKU counts). ${paid(JIN_SERIES_PRICE, "L402_PRICE_SATS_SERIES")}`,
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
            "400": BAD_DATE,
            "402": PAYMENT_REQUIRED,
            "409": ALREADY_USED,
            "404": {
              description:
                'No rows in the range → {"error":"no_data_in_range","available_from":…,"available_to":…}. ' +
                "Returned before any 402; not charged.",
            },
            "503": SERVICE_UNAVAILABLE,
          },
          "x-x402": x402Ext(JIN_SERIES_PRICE, "L402_PRICE_SATS_SERIES"),
        },
      },
      "/api/jin/movers": {
        get: {
          operationId: "getMovers",
          summary: `Item-level moves on an observation date (paid, ${JIN_MOVERS_PRICE} via x402)`,
          description:
            "Items whose price on the date differs from the same product on the base date, as % change with a promo flag " +
            `(default: latest date). ${paid(JIN_MOVERS_PRICE, "L402_PRICE_SATS_MOVERS")}`,
          parameters: [{ name: "date", in: "query", required: false, schema: { type: "string", format: "date" } }],
          responses: {
            "200": {
              description: "Item-level moves (after payment)",
              headers: PAID_OK_HEADERS,
              content: { "application/json": { schema: { type: "object" } } },
            },
            "400": BAD_DATE,
            "402": PAYMENT_REQUIRED,
            "409": ALREADY_USED,
            "404": {
              description:
                'No moves for the date → {"error":"no_movers_for_date","available_dates":[…]}. ' +
                "Returned before any 402; not charged.",
            },
            "503": SERVICE_UNAVAILABLE,
          },
          "x-x402": x402Ext(JIN_MOVERS_PRICE, "L402_PRICE_SATS_MOVERS"),
        },
      },
    },
  };
}
