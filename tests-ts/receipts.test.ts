import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  appendTransactionMessageInstruction, compileTransaction, createTransactionMessage, generateKeyPairSigner,
  getBase58Decoder, getBase64EncodedWireTransaction, partiallySignTransaction, signBytes, type KeyPairSigner, pipe, setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash, type Address, type Blockhash,
} from "@solana/kit";

// Delivery Receipt: 合成決済で /api/jin/series を買い、レシートを検証し、決済なしで再取得できることを見る。
// facilitator は合成応答、支払いの tx は使い捨ての鍵でその場で署名したもの（送信しない）。
const facilitator = vi.hoisted(() => ({ getSupported: vi.fn(), verify: vi.fn(), settle: vi.fn() }));
const network = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";
const recipient = "11111111111111111111111111111111";
const txId = "5VERv8NMvzbJMEkV8xnrLkEaWRtSz9CosKDYjCJjBRnbJLgp8uirBgmQpjKhoR4tjF3ZpRzrFmBV6UjKdiSZkQUW";

vi.mock("@/lib/x402-server", async () => {
  const { x402ResourceServer } = await import("@x402/core/server");
  const { registerExactSvmScheme } = await import("@x402/svm/exact/server");
  const x402Server = new x402ResourceServer([facilitator]);
  registerExactSvmScheme(x402Server);
  return { x402Server };
});

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.stubEnv("X402_RECIPIENT", recipient);
  vi.stubEnv("PUBLIC_BASE_URL", "https://jin.test");
  facilitator.getSupported.mockResolvedValue({
    kinds: [{ x402Version: 2, scheme: "exact", network, extra: { feePayer: recipient } }],
    extensions: [], signers: { [network]: [recipient] },
  });
  facilitator.verify.mockResolvedValue({ isValid: true, payer: recipient });
  facilitator.settle.mockResolvedValue({ success: true, payer: recipient, network, transaction: txId });
});
afterEach(() => vi.unstubAllEnvs());

async function signedTx(payer: KeyPairSigner): Promise<string> {
  const msg = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(recipient as Address, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash({ blockhash: "11111111111111111111111111111111" as Blockhash, lastValidBlockHeight: 0n }, m),
    (m) => appendTransactionMessageInstruction(
      { programAddress: "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr" as Address, accounts: [{ address: payer.address, role: 3 }], data: new Uint8Array([1]) }, m),
  );
  const tx = await partiallySignTransaction([payer.keyPair], compileTransaction(msg));
  return getBase64EncodedWireTransaction(tx);
}

/** 支払ったウォレットの再取得の署名（ed25519・base58）。 */
const proofBy = (s: KeyPairSigner) => async (m: Uint8Array) => getBase58Decoder().decode(await signBytes(s.keyPair.privateKey, m));

it("有料の 200 にレシートが付き、検証が通る。再取得は決済なしで同じ本文を返す", async () => {
  const route = await import("@/app/api/jin/series/route");
  const wk = await import("@/app/.well-known/x402-receipt.json/route");
  const { verifyReceipt, refetch, parseWellKnown } = await import("@x402jp/delivery-receipt-verify");
  const url = "https://jin.test/api/jin/series";

  const buyer = await generateKeyPairSigner();
  const stranger = await generateKeyPairSigner();
  const challenge = await route.GET(new NextRequest(url));
  expect(challenge.status).toBe(402);
  const payment = JSON.parse(Buffer.from(challenge.headers.get("PAYMENT-REQUIRED")!, "base64").toString());
  const signature = Buffer.from(JSON.stringify({
    x402Version: 2, resource: payment.resource, accepted: payment.accepts[0], payload: { transaction: await signedTx(buyer) },
  })).toString("base64");

  const paid = await route.GET(new NextRequest(url, { headers: { "PAYMENT-SIGNATURE": signature } }));
  expect(paid.status).toBe(200);
  const body = new Uint8Array(await paid.arrayBuffer());
  const wellKnown = parseWellKnown(await (await wk.GET()).json());
  expect(wellKnown.keys).toHaveLength(1);
  const v = verifyReceipt({ header: paid.headers.get("X-Delivery-Receipt"), body, wellKnown, expect: { payment_id: txId, resource: url } });
  expect(v.ok).toBe(true);
  expect(paid.headers.get("access-control-expose-headers")).toContain("X-Delivery-Receipt");
  expect(facilitator.settle).toHaveBeenCalledTimes(1);

  // 再取得：元の支払いヘッダ＋X-Payment-Refetch。route を fetch の代わりに使う。
  const viaRoute = (async (input: RequestInfo | URL, init?: RequestInit) =>
    route.GET(new NextRequest(String(input), init as never))) as typeof fetch;
  const r = await refetch({ url, paymentHeaders: { "PAYMENT-SIGNATURE": signature }, paymentId: txId, wellKnown, fetch: viaRoute, signProof: proofBy(buyer) });
  expect(r.ok).toBe(true);
  if (r.ok) {
    expect(Buffer.from(r.body).equals(Buffer.from(body))).toBe(true);
    expect(r.receipt.delivery).toBe("refetch");
  }
  expect(facilitator.verify).toHaveBeenCalledTimes(1);
  expect(facilitator.settle).toHaveBeenCalledTimes(1);

  // 別の支払いヘッダでは再取得できない
  const other = Buffer.from(JSON.stringify({
    x402Version: 2, resource: payment.resource, accepted: payment.accepts[0], payload: { transaction: await signedTx(stranger) },
  })).toString("base64");
  const bad = await refetch({ url, paymentHeaders: { "PAYMENT-SIGNATURE": other }, paymentId: txId, wellKnown, fetch: viaRoute, signProof: proofBy(stranger) });
  expect(bad).toMatchObject({ ok: false, reason: "refetch_refused" });

  // 決済時のヘッダを写しただけの第三者（Proof なし・別の鍵の Proof）には返さない
  const bare = await route.GET(new NextRequest(url, { headers: { "PAYMENT-SIGNATURE": signature, "X-Payment-Refetch": txId } }));
  expect(bare.status).toBe(402);
  expect(await bare.json()).toEqual({ error: "refetch_refused", detail: "proof_missing" });
  const copied = await refetch({ url, paymentHeaders: { "PAYMENT-SIGNATURE": signature }, paymentId: txId, wellKnown, fetch: viaRoute, signProof: proofBy(stranger) });
  expect(copied).toMatchObject({ ok: false, reason: "refetch_refused" });
});

it("RECEIPT_SIGNING_KEY が無ければ起動時に止まる", async () => {
  vi.stubEnv("RECEIPT_SIGNING_KEY", "");
  const { register } = await import("@/instrumentation");
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  await expect(register()).rejects.toThrow(/RECEIPT_SIGNING_KEY/);
});

// 1 回の決済で本文を返すのは 1 回だけ。facilitator は同じ支払いに何度でも「成立」と返す（合成）。
describe("同じ支払いを同時に送る", () => {
  const url = "https://jin.test/api/jin/series";
  const kvUrl = "https://kv.test";
  let redis: Map<string, string>;
  let commands: string[][];
  let kvDown: boolean;

  beforeEach(() => {
    redis = new Map();
    commands = [];
    kvDown = false;
    vi.stubEnv("SALES_LOG_KV_REST_URL", kvUrl);
    vi.stubEnv("SALES_LOG_KV_REST_TOKEN", "test-token");
    vi.stubGlobal("fetch", vi.fn(async (u: string | URL, init?: RequestInit) => {
      if (!String(u).startsWith(kvUrl)) throw new Error(`unexpected fetch ${u}`);
      if (kvDown) throw new Error("kv down");
      const cmds = JSON.parse(String(init?.body)) as string[][];
      return Response.json(cmds.map((c) => {
        commands.push(c.map(String));
        if (c[0] !== "SET") return { result: 1 };
        if (c.includes("NX") && redis.has(c[1])) return { result: null };
        redis.set(c[1], c[2]);
        return { result: "OK" };
      }));
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  async function payTen() {
    const route = await import("@/app/api/jin/series/route");
    const buyer = await generateKeyPairSigner();
    const challenge = await route.GET(new NextRequest(url));
    const payment = JSON.parse(Buffer.from(challenge.headers.get("PAYMENT-REQUIRED")!, "base64").toString());
    const signature = Buffer.from(JSON.stringify({
      x402Version: 2, resource: payment.resource, accepted: payment.accepts[0], payload: { transaction: await signedTx(buyer) },
    })).toString("base64");
    const all = await Promise.all(Array.from({ length: 10 }, () => route.GET(new NextRequest(url, { headers: { "PAYMENT-SIGNATURE": signature } }))));
    return { route, buyer, signature, all };
  }

  it("本文は 1 本だけ。残りは 409 で再取得の方法を返し、売り手ログも 1 件。Proof つきの再取得は通る", async () => {
    const { route, buyer, signature, all } = await payTen();
    expect(all.filter((r) => r.status === 200)).toHaveLength(1);
    const refused = all.filter((r) => r.status === 409);
    expect(refused).toHaveLength(9);
    const j = await refused[0].json();
    expect(j).toMatchObject({ error: "payment_already_used", refetch: { url, headers: { "X-Payment-Refetch": txId } } });
    expect(JSON.stringify(j)).not.toContain('"series"');
    expect(refused[0].headers.get("cache-control")).toBe("no-store");
    expect(refused[0].headers.get("X-Delivery-Receipt")).toBeNull();
    expect(commands.filter((c) => c[0] === "RPUSH")).toHaveLength(1);
    expect(commands.filter((c) => c[1]?.startsWith("receipt:"))).toHaveLength(0); // 保存先はテストではファイル

    // 409 の案内どおりに署名して、何度でも取り直せる（登録の制限に数えない）
    const { encodeRefetchProof } = await import("@x402jp/delivery-receipt-verify");
    const body = await all.find((r) => r.status === 200)!.text();
    for (let i = 0; i < 2; i++) {
      const ts = Math.floor(Date.now() / 1000);
      const sig = await proofBy(buyer)(new TextEncoder().encode(j.refetch.sign_message.replace("<ts>", String(ts))));
      const again = await route.GET(new NextRequest(j.refetch.url, {
        headers: { "PAYMENT-SIGNATURE": signature, "X-Payment-Refetch": txId, "X-Payment-Refetch-Proof": encodeRefetchProof({ ts, sig }) },
      }));
      expect(again.status).toBe(200);
      expect(await again.text()).toBe(body);
    }
    expect(commands.filter((c) => c.includes("NX"))).toHaveLength(10);
  });

  it("Upstash につながらないときは、決済した人を断らず本文を返す", async () => {
    kvDown = true;
    const { all } = await payTen();
    expect(all.every((r) => r.status === 200)).toBe(true);
  });

  it("Base の支払いでは、再取得の ID に authorization の nonce を案内する", async () => {
    const { alreadyDelivered } = await import("@/lib/delivery-once");
    const h = Buffer.from(JSON.stringify({ payload: { authorization: { nonce: "0xabc" } } })).toString("base64");
    const j = await alreadyDelivered(new Request(`${url}?from=2026-10-19`, { headers: { "PAYMENT-SIGNATURE": h } }), "0xtx", url).json();
    expect(j.refetch.headers["X-Payment-Refetch"]).toBe("0xabc");
    expect(j.refetch.url).toBe(`${url}?from=2026-10-19`);
    expect(j.refetch.sign_message).toBe(`x402-refetch-v1\n0xabc\n${url}\n<ts>`);
  });
});
