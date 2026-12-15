// x402 native server 配線（OSD PR #16 と同型）。self-build を廃し SDK に委譲する。
// facilitator（既定は PayAI）が getSupported() で v2 kind + live feePayer を供給する
// （＝自前 feePayer fallback は不要。stale-feePayer 問題は native では消える）。
import { createFacilitatorConfig as createPayAIFacilitatorConfig } from "@payai/facilitator";
import { HTTPFacilitatorClient, x402ResourceServer } from "@x402/core/server";
import { registerExactEvmScheme } from "@x402/evm/exact/server";
import { registerExactSvmScheme } from "@x402/svm/exact/server";

// Solana の facilitator。SOLANA_FACILITATOR_URL が設定されていればそれを使う
// （kato9292929/x402-facilitator：Phantom の Lighthouse 確認命令も受け付ける）。
// 未設定なら PayAI。API キーは任意（無くても free tier）。
const solanaFacilitatorUrl = process.env.SOLANA_FACILITATOR_URL?.trim();
const facilitatorClient = solanaFacilitatorUrl
  ? new HTTPFacilitatorClient({ url: solanaFacilitatorUrl })
  : new HTTPFacilitatorClient(
      createPayAIFacilitatorConfig(
        process.env.PAYAI_API_KEY_ID,
        process.env.PAYAI_API_KEY_SECRET,
      ),
    );

// Solana だけのサーバ（公的 CPI の /api/inflation/* と、Base を出さないときの JIN の API）。
export const x402Server = new x402ResourceServer([facilitatorClient]);

// solana:* (CAIP-2 / v2) を登録。bare "solana" v1 は手動 register しない。
registerExactSvmScheme(x402Server);

// Solana と Base（eip155:8453）を並べるサーバ。Base の facilitator は PayAI。
// Solana の facilitator が PayAI でなければ、PayAI を 2 つ目に足す（Solana は先に並べた方が使われる）。
// PayAI に届かなくても Solana の facilitator が応答すれば初期化は通り、Base だけが使えなくなる
// （そのときの 402 は呼び出し側が Solana だけのサーバでやり直す）。初回の要求で作る。
let multiClients: HTTPFacilitatorClient[] | null = null;
function baseClients(): HTTPFacilitatorClient[] {
  if (multiClients) return multiClients;
  multiClients = [facilitatorClient];
  if (solanaFacilitatorUrl) {
    multiClients.push(
      new HTTPFacilitatorClient(
        createPayAIFacilitatorConfig(process.env.PAYAI_API_KEY_ID, process.env.PAYAI_API_KEY_SECRET),
      ),
    );
  }
  return multiClients;
}

/**
 * facilitator が今 Base（eip155:8453・exact・v2）を受け付けるか。
 * @x402/core は、ルートに載せたネットワークを facilitator が受け付けないと初期化でプロセスを終了する
 * （process.exit(1)）。Base を 402 に載せる前にここで確かめ、受け付けなければ Solana だけにする。
 */
export async function baseSupported(): Promise<boolean> {
  for (const client of baseClients()) {
    try {
      const s = await client.getSupported();
      if (s.kinds.some((k) => k.x402Version === 2 && k.scheme === "exact" && k.network === "eip155:8453")) return true;
    } catch {
      // 届かない facilitator は飛ばす
    }
  }
  return false;
}

let multiServer: x402ResourceServer | null = null;
export function x402MultiServer(): x402ResourceServer {
  if (multiServer) return multiServer;
  multiServer = new x402ResourceServer(baseClients());
  registerExactSvmScheme(multiServer);
  registerExactEvmScheme(multiServer);
  return multiServer;
}
