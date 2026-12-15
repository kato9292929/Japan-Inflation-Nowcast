// L402（bLIP-26）。402 に `WWW-Authenticate: L402 macaroon="…", invoice="…"` を足し、
// 再送の `Authorization: L402 <macaroon>:<preimage>` を確かめる。
//
// - 請求書は VPS 上の phoenixd の POST /createinvoice で作る（PHOENIXD_URL・PHOENIXD_PASSWORD。
//   パスワードは資金を動かせない limited access のもの）。phoenixd に届かなければ L402 を出さない。
// - macaroon は L402_MACAROON_SECRET で署名する（libmacaroons の V2 バイナリ形式・HMAC-SHA256）。
//   identifier は Aperture と同じ形（version 0・payment hash 32 バイト・token id 32 バイト）。
//   caveat は path・期限・（brief は）週。
// - preimage は sha256(preimage) == payment hash を確かめ、1 回だけ有効にする。使った payment hash は
//   売り手ログと同じ Upstash Redis（SALES_LOG_KV_REST_URL / _TOKEN）に SET NX で記録する。
//   保存先が無いと使い回しを止められないので、そのときは L402 を出さない（テストとローカルは
//   L402_REPLAY_STORE=memory で 1 プロセス内の記録にできる）。

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const PHOENIXD_TIMEOUT_MS = 3000;
const KV_TIMEOUT_MS = 2000;
/** macaroon の有効期限（請求書の有効期限と同じにする）。 */
export const L402_EXPIRY_SECONDS = 600;
const USED_TTL_SECONDS = 60 * 60 * 24 * 400;

// ---- 設定 ----------------------------------------------------------------------------

type PhoenixdConfig = { url: string; password: string };

function phoenixdConfig(): PhoenixdConfig | null {
  const url = process.env.PHOENIXD_URL?.trim().replace(/\/$/, "");
  const password = process.env.PHOENIXD_PASSWORD?.trim();
  return url && password && /^https?:\/\//.test(url) ? { url, password } : null;
}

function macaroonSecret(): Buffer | null {
  const v = process.env.L402_MACAROON_SECRET?.trim();
  return v && v.length >= 32 ? Buffer.from(v, "utf8") : null;
}

/** L402 を出せる設定がそろっているか（phoenixd・macaroon の鍵・使い回しの記録先）。 */
export function l402Configured(): boolean {
  return !!phoenixdConfig() && !!macaroonSecret() && !!replayStore();
}

// ---- 使い回し防止の記録 -----------------------------------------------------------------

export type ReplayStore = { claim(paymentHash: string): Promise<boolean> };

const memoryUsed = new Set<string>();
const memoryStore: ReplayStore = {
  async claim(hash) {
    if (memoryUsed.has(hash)) return false;
    memoryUsed.add(hash);
    return true;
  },
};

function upstashStore(url: string, token: string): ReplayStore {
  return {
    async claim(hash) {
      const res = await fetch(`${url.replace(/\/$/, "")}/pipeline`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify([["SET", `l402:used:${hash}`, new Date().toISOString(), "NX", "EX", USED_TTL_SECONDS]]),
        signal: AbortSignal.timeout(KV_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`l402 replay store: HTTP ${res.status}`);
      const [r] = (await res.json()) as { result: unknown }[];
      return r?.result === "OK";
    },
  };
}

function replayStore(): ReplayStore | null {
  if (process.env.L402_REPLAY_STORE === "memory") return memoryStore;
  const url = process.env.SALES_LOG_KV_REST_URL;
  const token = process.env.SALES_LOG_KV_REST_TOKEN;
  return url && token ? upstashStore(url, token) : null;
}

// ---- macaroon（V2 バイナリ） ----------------------------------------------------------

const hmac = (key: Buffer, data: Buffer | string) => createHmac("sha256", key).update(data).digest();
// libmacaroons と同じ鍵の派生（ルート鍵をそのまま HMAC の鍵にしない）
const deriveKey = (secret: Buffer) => hmac(Buffer.from("macaroons-key-generator"), secret);

function varint(n: number): Buffer {
  const out: number[] = [];
  while (n >= 0x80) {
    out.push((n & 0x7f) | 0x80);
    n >>>= 7;
  }
  out.push(n);
  return Buffer.from(out);
}

const field = (type: number, data: Buffer) => Buffer.concat([varint(type), varint(data.length), data]);
const EOS = Buffer.from([0]);
const LOCATION = 1;
const IDENTIFIER = 2;
const SIGNATURE = 6;

export type Macaroon = { location: string; identifier: Buffer; caveats: string[]; signature: Buffer };

function sign(secret: Buffer, identifier: Buffer, caveats: string[]): Buffer {
  let sig = hmac(deriveKey(secret), identifier);
  for (const c of caveats) sig = hmac(sig, c);
  return sig;
}

export function encodeMacaroon(m: Macaroon): string {
  const parts = [Buffer.from([2]), field(LOCATION, Buffer.from(m.location)), field(IDENTIFIER, m.identifier), EOS];
  for (const c of m.caveats) parts.push(field(IDENTIFIER, Buffer.from(c)), EOS);
  parts.push(EOS, field(SIGNATURE, m.signature));
  return Buffer.concat(parts).toString("base64");
}

export function decodeMacaroon(text: string): Macaroon | null {
  try {
    const b = Buffer.from(text.replace(/-/g, "+").replace(/_/g, "/"), "base64");
    if (b.length < 4 || b[0] !== 2) return null;
    let i = 1;
    const readVarint = () => {
      let n = 0;
      let shift = 0;
      for (;;) {
        if (i >= b.length || shift > 28) throw new Error("varint");
        const byte = b[i++];
        n |= (byte & 0x7f) << shift;
        if (!(byte & 0x80)) return n;
        shift += 7;
      }
    };
    // 1 つのセクション（EOS まで）のフィールドを読む
    const section = () => {
      const fields: [number, Buffer][] = [];
      for (;;) {
        const type = readVarint();
        if (type === 0) return fields;
        const len = readVarint();
        if (i + len > b.length) throw new Error("length");
        fields.push([type, b.subarray(i, i + len)]);
        i += len;
      }
    };
    const head = section();
    const location = head.find(([t]) => t === LOCATION)?.[1].toString() ?? "";
    const identifier = head.find(([t]) => t === IDENTIFIER)?.[1];
    if (!identifier) return null;
    const caveats: string[] = [];
    for (;;) {
      const c = section();
      if (c.length === 0) break;
      // third-party caveat（vid つき）は発行しないので受け付けない
      if (c.some(([t]) => t !== LOCATION && t !== IDENTIFIER)) return null;
      const id = c.find(([t]) => t === IDENTIFIER)?.[1];
      if (!id) return null;
      caveats.push(id.toString());
    }
    const type = readVarint();
    const len = readVarint();
    if (type !== SIGNATURE || len !== 32 || i + len !== b.length) return null;
    return { location, identifier: Buffer.from(identifier), caveats, signature: Buffer.from(b.subarray(i, i + len)) };
  } catch {
    return null;
  }
}

/** identifier：version(0, 2 バイト) + payment hash(32) + token id(32)。 */
function makeIdentifier(paymentHash: Buffer): Buffer {
  return Buffer.concat([Buffer.from([0, 0]), paymentHash, randomBytes(32)]);
}

function paymentHashOf(identifier: Buffer): string | null {
  return identifier.length === 66 && identifier[0] === 0 && identifier[1] === 0
    ? identifier.subarray(2, 34).toString("hex")
    : null;
}

// ---- 請求書（phoenixd） ----------------------------------------------------------------

export type Invoice = { serialized: string; paymentHash: string };

/** phoenixd の POST /createinvoice。届かない・形が違うときは null（L402 を外す）。 */
export async function createInvoice(amountSat: number, description: string): Promise<Invoice | null> {
  const cfg = phoenixdConfig();
  if (!cfg) return null;
  try {
    const body = new URLSearchParams({
      amountSat: String(amountSat),
      description: description.slice(0, 128),
      expirySeconds: String(L402_EXPIRY_SECONDS),
    });
    const res = await fetch(`${cfg.url}/createinvoice`, {
      method: "POST",
      headers: {
        authorization: `Basic ${Buffer.from(`:${cfg.password}`).toString("base64")}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body,
      signal: AbortSignal.timeout(PHOENIXD_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { serialized?: unknown; paymentHash?: unknown };
    if (typeof j.serialized !== "string" || !/^ln/i.test(j.serialized)) return null;
    if (typeof j.paymentHash !== "string" || !/^[0-9a-f]{64}$/i.test(j.paymentHash)) return null;
    return { serialized: j.serialized, paymentHash: j.paymentHash.toLowerCase() };
  } catch {
    return null;
  }
}

// ---- 402 に足すチャレンジ・再送の確認 ---------------------------------------------------

/** macaroon の caveat（すべて満たすときだけ有効）。week は brief だけ。 */
export type L402Scope = { path: string; week?: string };

function caveatsFor(scope: L402Scope, expiresAt: number): string[] {
  const c = [`path=${scope.path}`, `expires=${expiresAt}`];
  if (scope.week) c.push(`week=${scope.week}`);
  return c;
}

/** 402 に足す WWW-Authenticate の値。作れなければ null。 */
export async function l402Challenge(
  scope: L402Scope,
  amountSat: number,
  description: string,
  now = Date.now(),
): Promise<string | null> {
  const secret = macaroonSecret();
  if (!secret || !replayStore()) return null;
  const invoice = await createInvoice(amountSat, description);
  if (!invoice) return null;
  const identifier = makeIdentifier(Buffer.from(invoice.paymentHash, "hex"));
  const caveats = caveatsFor(scope, Math.floor(now / 1000) + L402_EXPIRY_SECONDS);
  const mac = encodeMacaroon({ location: "jin.x402jp.com", identifier, caveats, signature: sign(secret, identifier, caveats) });
  return `L402 macaroon="${mac}", invoice="${invoice.serialized}"`;
}

export type L402Result =
  | { ok: true; paymentHash: string; week?: string }
  | { ok: false; reason: string };

/** Authorization ヘッダが L402（または旧名 LSAT）か。 */
export function hasL402Authorization(req: Request): boolean {
  return /^\s*(L402|LSAT)\s/i.test(req.headers.get("authorization") ?? "");
}

/**
 * `Authorization: L402 <macaroon>:<preimage>` を確かめる。署名・caveat（path・期限・週）・
 * sha256(preimage) == payment hash を見てから、payment hash を 1 回だけ使える記録にする。
 * requestedWeek は URL の ?week（無ければ macaroon の週をそのまま使う）。
 */
export async function verifyL402(
  req: Request,
  path: string,
  requestedWeek: string | null,
  now = Date.now(),
): Promise<L402Result> {
  const secret = macaroonSecret();
  const store = replayStore();
  if (!secret || !store) return { ok: false, reason: "l402_not_configured" };
  const m = /^\s*(?:L402|LSAT)\s+([^:\s]+):([0-9a-fA-F]{64})\s*$/.exec(req.headers.get("authorization") ?? "");
  if (!m) return { ok: false, reason: "malformed_authorization" };
  const mac = decodeMacaroon(m[1]);
  if (!mac) return { ok: false, reason: "malformed_macaroon" };
  const expected = sign(secret, mac.identifier, mac.caveats);
  if (!timingSafeEqual(expected, mac.signature)) return { ok: false, reason: "bad_signature" };
  const paymentHash = paymentHashOf(mac.identifier);
  if (!paymentHash) return { ok: false, reason: "bad_identifier" };

  let pathOk = false;
  let expiresOk = false;
  let week: string | undefined;
  for (const c of mac.caveats) {
    const eq = c.indexOf("=");
    const key = c.slice(0, eq).trim();
    const value = c.slice(eq + 1).trim();
    if (key === "path") pathOk = value === path;
    else if (key === "expires") expiresOk = /^\d+$/.test(value) && Number(value) * 1000 > now;
    else if (key === "week") week = value;
    else return { ok: false, reason: "unknown_caveat" };
  }
  if (!pathOk) return { ok: false, reason: "path_mismatch" };
  if (!expiresOk) return { ok: false, reason: "expired" };
  if (requestedWeek && week && requestedWeek !== week) return { ok: false, reason: "week_mismatch" };

  const preimageHash = createHash("sha256").update(Buffer.from(m[2], "hex")).digest("hex");
  if (preimageHash !== paymentHash) return { ok: false, reason: "preimage_mismatch" };
  try {
    if (!(await store.claim(paymentHash))) return { ok: false, reason: "preimage_already_used" };
  } catch {
    // 記録できないときは通さない（使い回しを止められないため）
    return { ok: false, reason: "replay_store_unavailable" };
  }
  return { ok: true, paymentHash, week };
}
