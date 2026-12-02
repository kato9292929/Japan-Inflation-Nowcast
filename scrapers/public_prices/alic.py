"""ALIC（農畜産業振興機構）野菜の小売価格調査（月次）の東京23区の値。

月ごとの PDF と同じ内容を、同じページで公表している年度分の Excel から読む（値は PDF と一致する
ことを確かめてある。PDF は整数に丸めて表示している）。各シート（N月調査結果）の調査日と、
品目ごとの東京23区の列（① 小売価格 円/kg、その前月比、特売店舗数/調査店舗数）を取る。
"""

from __future__ import annotations

import io
import re
import unicodedata

import httpx

from . import PublicPriceError

SURVEY_PAGE = "https://vegetan.alic.go.jp/retail-price-trends/price-trend-survey.html"
TOKYO = "東京23区"


def get(client: httpx.Client, url: str) -> httpx.Response:
    try:
        response = client.get(url, headers={"Accept": "*/*"}, follow_redirects=True)
        response.raise_for_status()
        return response
    except httpx.HTTPError:
        raise PublicPriceError("ALICの通信に失敗しました") from None


def find_xlsx(page: str) -> str:
    """調査のページから、最新年度の Excel（kouri_cyousa/kouricyousaNN.xlsx）を1件取る。"""
    found = set(
        re.findall(
            r'href="(https://vegetan\.alic\.go\.jp/kouri_cyousa/kouricyousa(\d{2})\.xlsx)"', page
        )
    )
    if not found:
        raise PublicPriceError("ALICの調査結果のExcelが見つかりません")
    return max(found, key=lambda x: int(x[1]))[0]


def _norm(value) -> str:
    return unicodedata.normalize("NFKC", str(value)).strip() if value is not None else ""


def survey_date(text: str) -> str:
    """「（調査日　令和８年１１月１３日）」→ 2026-11-13。"""
    m = re.search(r"調査日\s*令和(\d+)年(\d+)月(\d+)日", _norm(text))
    if not m:
        raise PublicPriceError("ALICの調査日を読めません")
    return f"{2018 + int(m[1])}-{int(m[2]):02d}-{int(m[3]):02d}"


def parse_book(content: bytes, items: set[str]) -> dict[str, list[dict]]:
    """Excel の全シートから、指定した品目の東京23区の値を月ごとに読む。"""
    try:
        import openpyxl

        book = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    except Exception:
        raise PublicPriceError("ALICのExcelを開けません") from None
    out: dict[str, list[dict]] = {name: [] for name in items}
    for sheet in book.worksheets:
        if not re.fullmatch(r"\d+月調査結果", _norm(sheet.title)):
            continue
        rows = list(sheet.iter_rows(values_only=True))
        texts = [" ".join(_norm(c) for c in r if c is not None) for r in rows]
        title = next((t for t in texts if "野菜の小売価格調査の結果" in t), "")
        period = re.search(r"令和(\d+)年(\d+)月分", title)
        if not period:
            raise PublicPriceError("ALICの調査月を読めません")
        month = f"{2018 + int(period[1])}-{int(period[2]):02d}"
        day = survey_date(next((t for t in texts if "調査日" in t), ""))
        for i, text in enumerate(texts):
            head = re.fullmatch(r"\d+\.(.+)", text)
            if not head or head[1] not in items:
                continue
            col = (
                [_norm(c) for c in rows[i + 1]].index(TOKYO)
                if TOKYO in [_norm(c) for c in rows[i + 1]]
                else None
            )
            if col is None:
                raise PublicPriceError("ALICの表に東京23区の列がありません")
            # 品目の表は次の品目の見出しまで（品目によって行数が違う）。
            end = next(
                (j for j in range(i + 1, len(texts)) if re.fullmatch(r"\d+\.(.+)", texts[j])),
                len(rows),
            )
            block = rows[i + 2 : end]

            # ①④ は NFKC で 1・4 に変わるので、正規化前の文字で比べる。列の位置は行の中を探す。
            def has(r, mark, label):
                cells = [str(c).strip() for c in r if c is not None]
                return mark in cells and any(label in _norm(c) for c in cells)

            price_row = next((r for r in block if has(r, "①", "小売価格")), None)
            # 特売店舗数の行の番号は品目で違う（キャベツは④、はくさいは③）ので、項目名で探す。
            promo_row = next(
                (
                    r
                    for r in block
                    if any("特売店舗数/調査店舗数" in _norm(c) for c in r if c is not None)
                ),
                None,
            )
            if price_row is None or promo_row is None:
                raise PublicPriceError("ALICの表の行（①小売価格・特売店舗数）が変わりました")
            if not any("円/kg" in _norm(c).replace(" ", "") for c in price_row if c is not None):
                raise PublicPriceError("ALICの小売価格の単位が円/kgではありません")
            mom_row = block[block.index(price_row) + 1]
            if "前月比" not in [_norm(c) for c in mom_row]:
                raise PublicPriceError("ALICの前月比の行が見つかりません")
            promo = re.fullmatch(r"(\d+)/(\d+)", _norm(promo_row[col]))
            price = price_row[col]
            out[head[1]].append(
                {
                    "period": month,
                    "survey_date": day,
                    "price_yen_per_kg": round(float(price))
                    if isinstance(price, int | float)
                    else None,
                    "mom_pct": round(float(mom_row[col]) * 100)
                    if isinstance(mom_row[col], int | float)
                    else None,
                    "promo_stores": int(promo[1]) if promo else None,
                    "surveyed_stores": int(promo[2]) if promo else None,
                }
            )
    for name, values in out.items():
        if not values:
            raise PublicPriceError(f"ALICの表に品目がありません: {name}")
        values.sort(key=lambda v: v["period"])
    return out


def fetch(client: httpx.Client, items: set[str]) -> dict:
    url = find_xlsx(get(client, SURVEY_PAGE).text)
    data = parse_book(get(client, url).content, items)
    return {
        "source": "農畜産業振興機構（ALIC）野菜の小売価格調査（東京23区）",
        "source_url": SURVEY_PAGE,
        "file_url": url,
        "items": data,
    }
