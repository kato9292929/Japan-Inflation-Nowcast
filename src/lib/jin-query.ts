// 有料の series・movers の入力チェック。中身の無い 200 で決済させないよう、402 を出す前（＝支払いの前）に
// 形の違う日付・逆順の範囲・データの無い範囲や日付を 4xx で返す。返す本文は jin_public.json の値だけ。
import jin from "@/data/jin_public.json";
import { NextResponse } from "next/server";
import { corsHeaders } from "./x402-route";

/** 実在する YYYY-MM-DD だけ true（2026-02-30 や 2026-1-5 は false）。 */
export function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const reply = (status: number, body: Record<string, unknown>) =>
  NextResponse.json(body, { status, headers: corsHeaders() });

const seriesDates = () => jin.series.map((r) => r.date).sort();

/** series の from / to。問題が無ければ null。 */
export function checkSeriesQuery(q: URLSearchParams): NextResponse | null {
  const from = q.get("from");
  const to = q.get("to");
  for (const [param, v] of [["from", from], ["to", to]] as const) {
    if (v !== null && !isIsoDate(v)) {
      return reply(400, { error: "invalid_date", param, expected: "YYYY-MM-DD" });
    }
  }
  if (from && to && from > to) return reply(400, { error: "invalid_range", from, to });
  const dates = seriesDates();
  const hit = dates.some((d) => (!from || d >= from) && (!to || d <= to));
  if (!hit) {
    return reply(404, {
      error: "no_data_in_range",
      available_from: dates[0] ?? null,
      available_to: dates[dates.length - 1] ?? null,
    });
  }
  return null;
}

/** movers の date（無ければ最新日）。問題が無ければ null。 */
export function checkMoversQuery(q: URLSearchParams): NextResponse | null {
  const date = q.get("date");
  if (date !== null && !isIsoDate(date)) {
    return reply(400, { error: "invalid_date", param: "date", expected: "YYYY-MM-DD" });
  }
  const byDate = jin.movers_by_date as Record<string, unknown[]>;
  const target = date ?? jin.latest?.as_of;
  if (!target || !Array.isArray(byDate[target]) || byDate[target].length === 0) {
    return reply(404, {
      error: "no_movers_for_date",
      available_dates: Object.keys(byDate).filter((d) => byDate[d].length > 0).sort(),
    });
  }
  return null;
}
