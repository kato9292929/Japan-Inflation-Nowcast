// 週次の整理（一次資料で照合した数字と JIN の店頭観測の関係）。/api/jin/brief（有料）が返す。
// 中身は src/data/weekly_brief.json に週ごとに足す。JIN の最新値はリクエスト時に jin_public.json から付ける。
import brief from "@/data/weekly_brief.json";
import { getJinLatest } from "./jin-data";

const weeks = () => brief.briefs.map((b) => b.week_of).sort();

export function getWeeklyBrief(week?: string | null) {
  const available = weeks();
  const target = week ?? available[available.length - 1];
  const found = brief.briefs.find((b) => b.week_of === target);
  if (!found) return { error: "week_not_found" as const, available_weeks: available };
  return {
    source: "japan-inflation-nowcast",
    note: brief.note_ja,
    available_weeks: available,
    ...found,
    jin_latest: getJinLatest(),
  };
}
