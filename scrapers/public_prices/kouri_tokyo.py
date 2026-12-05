"""総務省 小売物価統計調査（動向編）第2表「主要品目の東京都区部小売価格」（月次）。

e-Stat のファイル一覧（統計コード 00200571）から最新月のフォルダをたどり、第2表の2つの
Excel（生鮮品 1101〜、それ以外 1001〜）を読む。表の統計名・表番号・表題を照合し、
指定した銘柄符号の月次の値（旬別の行は使わない）だけを取り出す。
"""

from __future__ import annotations

import html
import io
import re

import httpx

from . import PublicPriceError

ESTAT = "https://www.e-stat.go.jp"
LIST_ROOT = (
    f"{ESTAT}/stat-search/files?page=1&layout=datalist&toukei=00200571"
    "&tstat=000000680001&cycle=1&tclass1val=0"
)
SOURCE_URL = f"{ESTAT}/stat-search/files?toukei=00200571&tstat=000000680001"
TABLE_RE = re.compile(
    r"表番号\s*2\s*主要品目の東京都区部小売価格【(\d{4})年(\d{1,2})月～(\d{4})年(\d{1,2})月】"
)


def get(client: httpx.Client, url: str) -> httpx.Response:
    try:
        response = client.get(url, headers={"Accept": "*/*"}, follow_redirects=True)
        response.raise_for_status()
        return response
    except httpx.HTTPError:
        raise PublicPriceError("e-Statの通信に失敗しました") from None


def latest_month_url(page: str) -> str:
    """一覧のトップから、いちばん新しい調査月のフォルダの URL を取る。"""
    found = {}
    for year, code in re.findall(r"year=(\d{4})0&(?:amp;)?month=(\d{8})", page):
        found[(int(year), int(code[-2:]))] = (year, code)
    if not found:
        raise PublicPriceError("小売物価統計の月別フォルダが見つかりません")
    year, code = found[max(found)]
    return f"{LIST_ROOT}&year={year}0&month={code}&result_back=1"


def find_tables(listing: str) -> tuple[list[str], str, str]:
    """フォルダの一覧から第2表（東京都区部）の食料の Excel 2 つを取る。

    返すのは (statInfIds, 最新月, 公開日)。
    """
    ids, latest, released = [], set(), set()
    for block in listing.split("stat-dataset_list-item")[1:]:
        text = html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", block)))
        matched = TABLE_RE.search(text)
        if not matched or not re.search(r"「1(001|101) ", text):
            continue
        stat_ids = set(re.findall(r"statInfId=(\d+)&(?:amp;)?fileKind=0", block))
        day = re.search(r"公開（更新）日\s*(\d{4}-\d{2}-\d{2})", text)
        if len(stat_ids) != 1 or not day:
            raise PublicPriceError("第2表のファイルを特定できません")
        ids.append(stat_ids.pop())
        latest.add(f"{matched[3]}-{int(matched[4]):02d}")
        released.add(day[1])
    if len(ids) != 2 or len(latest) != 1 or len(released) != 1:
        raise PublicPriceError("第2表（食料の2ファイル）がそろっていません")
    return ids, latest.pop(), released.pop()


def _num(value):
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, int | float):
        return float(value)
    text = str(value).strip().replace(",", "")
    return float(text) if re.fullmatch(r"\d+(\.\d+)?", text) else None


def parse_table(content: bytes, codes: set[int]) -> dict[int, dict]:
    """第2表の Excel から、指定した銘柄符号の月次の値を読む。

    返すのは {符号: {name, unit, values{YYYY-MM: 円}}}。
    """
    try:
        import openpyxl

        book = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    except Exception:
        raise PublicPriceError("第2表のExcelを開けません") from None
    rows = list(book.worksheets[0].iter_rows(values_only=True))
    header = " ".join(str(c) for r in rows[:8] for c in r if c is not None)
    if not all(
        k in header
        for k in ("小売物価統計調査（動向編）", "第２表", "主要品目の東京都区部小売価格")
    ):
        raise PublicPriceError("第2表の統計名・表番号・表題が変わりました")
    code_row = next((r for r in rows[:14] if r and "銘柄符号" in r), None)
    head_row = next((r for r in rows[:16] if r and "時間軸（月）" in r), None)
    if code_row is None or head_row is None:
        raise PublicPriceError("第2表の見出しが見つかりません")
    name_row, unit_row = rows[rows.index(code_row) + 1], rows[rows.index(code_row) + 2]
    month_col, jun_col = head_row.index("時間軸（月）"), head_row.index("旬別")
    columns = {c: i for i, c in enumerate(code_row) if isinstance(c, int) and c in codes}
    out = {c: {"name": name_row[i], "unit": unit_row[i], "values": {}} for c, i in columns.items()}
    for row in rows[rows.index(head_row) + 1 :]:
        if not row or row[month_col] is None or row[jun_col] is not None:
            continue  # 旬別の行は使わない（月次だけ）
        label = re.fullmatch(r"(\d{4})年(\d{1,2})月", str(row[month_col]).strip())
        if not label:
            raise PublicPriceError("第2表の時間軸が月次ではありません")
        period = f"{label[1]}-{int(label[2]):02d}"
        for code, i in columns.items():
            out[code]["values"][period] = _num(row[i])
    return out


def fetch(client: httpx.Client, codes: set[int]) -> dict:
    """最新の第2表から、指定した銘柄符号の東京都区部の月次小売価格を返す。"""
    month_url = latest_month_url(get(client, LIST_ROOT).text)
    ids, latest, released = find_tables(get(client, month_url).text)
    items: dict[int, dict] = {}
    for stat_id in ids:
        url = f"{ESTAT}/stat-search/file-download?statInfId={stat_id}&fileKind=0"
        items.update(parse_table(get(client, url).content, codes))
    missing = sorted(codes - set(items))
    if missing:
        raise PublicPriceError(f"第2表に無い銘柄符号があります: {missing}")
    return {
        "source": "総務省 小売物価統計調査（動向編）第2表 主要品目の東京都区部小売価格",
        "source_url": SOURCE_URL,
        "latest_period": latest,
        "released_at": released,
        "items": {str(c): v for c, v in sorted(items.items())},
    }
