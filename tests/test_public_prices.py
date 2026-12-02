"""公的な小売価格（総務省 東京都区部・ALIC 東京23区）の取得。

合成の HTML・Excel で検証し、実通信はしない。
"""

import io

import httpx
import openpyxl
import pytest

from jobs import refresh_public_prices
from scrapers.public_prices import PublicPriceError, alic, kouri_tokyo

# --- 総務省 小売物価統計 第2表 ---------------------------------------------------------


def kouri_book(codes, rows, title="主要品目の東京都区部小売価格"):
    book = openpyxl.Workbook()
    sheet = book.active
    blank = [None] * (5 + len(codes))
    head = [list(blank) for _ in range(14)]
    head[3][0:2] = ["統計名：", "小売物価統計調査（動向編）"]
    head[4][0:2] = ["表番号：", "第２表"]
    head[5][0:2] = ["表題：", title]
    head[9] = ["銘柄符号", None, None, None, None, *[c for c, _, _ in codes]]
    head[10] = ["品目", None, None, None, None, *[n for _, n, _ in codes]]
    head[11] = ["単位", None, None, None, None, *[u for _, _, u in codes]]
    head[13] = [None, None, "時間軸（月）", "旬別", "表章単位", *["円"] * len(codes)]
    for r in head:
        sheet.append(r)
    for month, jun, values in rows:
        sheet.append([None, None, month, jun, None, *values])
    buffer = io.BytesIO()
    book.save(buffer)
    return buffer.getvalue()


FRESH = kouri_book(
    [(1401, "キャベツ", "(1kg)"), (1436, "トマト", "(1kg)")],
    [
        ("2026年9月", None, [199, 997]),
        ("2026年9月", "上旬", [193, 990]),
        ("2026年10月", None, [339, "-"]),
    ],
)
OTHER = kouri_book(
    [(1001, "うるち米(単一原料米,｢コシヒカリ｣)", "(1袋･5kg)")],
    [("2026年10月", None, [3698]), ("2026年11月", None, [3544])],
)
ROOT = (
    '<a href="/stat-search/files?year=20260&amp;month=24101210&amp;result_back=1">10月</a>'
    '<a href="/stat-search/files?year=20260&amp;month=24101211&amp;result_back=1">11月</a>'
    '<a href="/stat-search/files?year=20250&amp;month=24101212&amp;result_back=1">12月</a>'
)


def kouri_listing(n=2, period="2026年11月"):
    def item(rng, sid):
        return (
            '<li class="stat-dataset_list-item"> 表番号 2 '
            f"主要品目の東京都区部小売価格【2025年11月～{period}】"
            f" 「{rng} ほげ」～「x」 調査年月 {period} 公開（更新）日 2026-11-27"
            f' <a href="/stat-search/file-download?statInfId={sid}&amp;fileKind=0">EXCEL</a></li>'
        )

    parts = [item("1101", "1"), item("1001", "2"), item("3001", "3")]
    return "".join(parts[:n] + parts[2:])


def kouri_client(listing=None):
    def handler(request):
        url = str(request.url)
        if "month=24101211" in url:
            return httpx.Response(200, text=listing or kouri_listing())
        if "file-download" in url:
            return httpx.Response(200, content=FRESH if "statInfId=1&" in url else OTHER)
        if "stat-search/files" in url:
            return httpx.Response(200, text=ROOT)
        return httpx.Response(404)

    return httpx.Client(transport=httpx.MockTransport(handler))


def test_kouri_reads_monthly_rows_only_from_latest_folder():
    result = kouri_tokyo.fetch(kouri_client(), {1401, 1436, 1001})
    assert result["latest_period"] == "2026-11"
    assert result["released_at"] == "2026-11-27"
    cabbage = result["items"]["1401"]
    assert cabbage["values"] == {"2026-09": 199.0, "2026-10": 339.0}  # 旬別の 193 は使わない
    assert result["items"]["1436"]["values"]["2026-10"] is None  # 「-」は欠測
    assert result["items"]["1001"]["values"]["2026-11"] == 3544.0


def test_kouri_rejects_missing_code_and_changed_title():
    with pytest.raises(PublicPriceError):
        kouri_tokyo.fetch(kouri_client(), {1401, 9999})
    with pytest.raises(PublicPriceError):
        kouri_tokyo.parse_table(kouri_book([(1401, "キャベツ", "(1kg)")], [], title="全国"), {1401})


def test_kouri_requires_both_food_files():
    with pytest.raises(PublicPriceError):
        kouri_tokyo.fetch(kouri_client(listing=kouri_listing(n=1)), {1401})


# --- ALIC 野菜の小売価格調査 ------------------------------------------------------------


def alic_book(promo_mark="④"):
    book = openpyxl.Workbook()
    book.remove(book.active)
    for month, day, price, mom, promo in [
        ("10", "９", 317.2, 1.87, "2/20"),
        ("11", "１３", 225.56, 0.71, "6/20"),
    ]:
        sheet = book.create_sheet(f"{month}月調査結果")
        rows = [
            [None, None, f"（調査日　令和８年{month}月{day}日）"],
            [None, None, f"野菜の小売価格調査の結果（令和8年{month}月分）"],
            [None, None, "１．キャベツ"],
            [None, None, None, None, None, "札幌市", "東京23区"],
            [None, None, "①", "小売価格 （円/kg）", None, 210.7, price],
            [None, None, None, None, "前月比", 1.09, mom],
            [None, None, None, None, "平年比", 0.95, 1.1],
            [None, None, promo_mark, "特売店舗数/調査店舗数", None, "4/10", promo],
            [None, None, "２．はくさい"],
            [None, None, None, None, None, "札幌市", "東京23区"],
            [None, None, "①", "小売価格 （円/kg）", None, 205.6, 232.4],
            [None, None, None, None, "前月比", 0.82, 0.53],
            [None, None, "③", "特売店舗数/調査店舗数", None, "5/10", "11/20"],
        ]
        for r in rows:
            sheet.append(r)
    buffer = io.BytesIO()
    book.save(buffer)
    return buffer.getvalue()


def test_alic_reads_tokyo_column_per_month():
    data = alic.parse_book(alic_book(), {"キャベツ", "はくさい"})
    assert data["キャベツ"] == [
        {
            "period": "2026-10",
            "survey_date": "2026-10-09",
            "price_yen_per_kg": 317,
            "mom_pct": 187,
            "promo_stores": 2,
            "surveyed_stores": 20,
        },
        {
            "period": "2026-11",
            "survey_date": "2026-11-13",
            "price_yen_per_kg": 226,
            "mom_pct": 71,
            "promo_stores": 6,
            "surveyed_stores": 20,
        },
    ]
    assert data["はくさい"][-1]["promo_stores"] == 11  # 特売店舗数の行が③でも読む


def test_alic_rejects_missing_item():
    with pytest.raises(PublicPriceError):
        alic.parse_book(alic_book(), {"キャベツ", "れんこん"})


def test_alic_finds_latest_fiscal_year_file():
    page = (
        '<a href="https://vegetan.alic.go.jp/kouri_cyousa/kouricyousa07.xlsx">7</a>'
        '<a href="https://vegetan.alic.go.jp/kouri_cyousa/kouricyousa08.xlsx">8</a>'
    )
    assert alic.find_xlsx(page).endswith("kouricyousa08.xlsx")


# --- 併載用 JSON ------------------------------------------------------------------------


def test_build_keeps_history_and_overwrites_with_new_values():
    mapping = [
        {
            "key": "cabbage",
            "label_ja": "キャベツ",
            "label_en": "Cabbage",
            "jin_items": ["国内産 キャベツ 1玉"],
            "kouri": 1401,
            "alic": "キャベツ",
        }
    ]
    kouri = {
        "source": "s",
        "source_url": "u",
        "latest_period": "2026-11",
        "released_at": "2026-11-27",
        "items": {
            "1401": {
                "name": "キャベツ",
                "unit": "(1kg)",
                "values": {"2026-10": 339.0, "2026-11": None},
            }
        },
    }
    alic_data = {
        "source": "a",
        "source_url": "v",
        "items": {"キャベツ": [{"period": "2026-11", "survey_date": "2026-11-13"}]},
    }
    previous = {
        "items": [
            {
                "key": "cabbage",
                "kouri": {"values": {"2025-10": 250.0, "2026-10": 300.0}},
                "alic": {"values": [{"period": "2026-04", "survey_date": "2026-04-10"}]},
            }
        ]
    }
    out = refresh_public_prices.build(mapping, kouri, alic_data, previous)
    item = out["items"][0]
    assert item["kouri"]["values"] == {
        "2025-10": 250.0,
        "2026-10": 339.0,
    }  # 古い月は残し、新しい公表値で上書き
    assert [v["period"] for v in item["alic"]["values"]] == ["2026-04", "2026-11"]


def test_map_names_exist_in_base_basket():
    import csv

    base = {
        r["品名"]
        for r in csv.DictReader(open("tests/fixtures/life_basket_20260604.csv", encoding="utf-8"))
    }
    for item in refresh_public_prices.load_map():
        assert set(item["jin_items"]) <= base, item["key"]
