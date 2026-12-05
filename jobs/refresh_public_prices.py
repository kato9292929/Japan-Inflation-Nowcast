"""公的な小売価格（総務省 東京都区部・ALIC 東京23区）を取り、src/data/public_prices.json に書く。

JIN の指数には混ぜない。フロントの併載専用で、配信（latest / series / movers / MCP）には載せない。
前回の保存分と月ごとに合わせて履歴を残す（公表ファイルは13か月分・年度分しか持たないため）。
出力は値が変わらなければ同じ内容になる（取得日時を入れない）ので、差分があるときだけコミットされる。
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import httpx
import yaml

from jobs.refresh_inflation import atomic_write
from scrapers.public_prices import alic, kouri_tokyo

MAP_PATH = Path("config/public_price_map.yaml")
OUT_PATH = Path("src/data/public_prices.json")


def load_map(path: Path = MAP_PATH) -> list[dict]:
    items = yaml.safe_load(path.read_text(encoding="utf-8"))["items"]
    keys = [i["key"] for i in items]
    if len(keys) != len(set(keys)):
        raise ValueError("public_price_map.yaml の key が重複しています")
    return items


def merge_kouri(old: dict | None, new: dict) -> dict:
    """月ごとの値を、前回の保存分に新しい公表値を上書きして合わせる。"""
    values = dict((old or {}).get("values", {}))
    values.update({k: v for k, v in new["values"].items() if v is not None})
    return {"name": new["name"], "unit": new["unit"], "values": dict(sorted(values.items()))}


def merge_alic(old: list | None, new: list) -> list:
    by_period = {v["period"]: v for v in old or []}
    by_period.update({v["period"]: v for v in new})
    return [by_period[k] for k in sorted(by_period)]


def build(mapping: list[dict], kouri: dict, alic_data: dict, previous: dict | None) -> dict:
    prev_items = {i["key"]: i for i in (previous or {}).get("items", [])}
    items = []
    for m in mapping:
        prev = prev_items.get(m["key"], {})
        entry = {
            "key": m["key"],
            "label_ja": m["label_ja"],
            "label_en": m["label_en"],
            "jin_items": m["jin_items"],
        }
        if "kouri" in m:
            entry["kouri"] = {
                "code": m["kouri"],
                **merge_kouri(prev.get("kouri"), kouri["items"][str(m["kouri"])]),
            }
        if "alic" in m:
            entry["alic"] = {
                "item": m["alic"],
                "values": merge_alic(
                    (prev.get("alic") or {}).get("values"), alic_data["items"][m["alic"]]
                ),
            }
        items.append(entry)
    return {
        "note": "公的統計の値をそのまま載せる（指数ではない）。JIN の指数には混ぜない。"
        " 小売物価統計調査は短期間の特売価格を原則として調査しないので、"
        "比べる相手は JIN の特売除く系列。",
        "sources": {
            "kouri": {
                "name": kouri["source"],
                "url": kouri["source_url"],
                "latest_period": kouri["latest_period"],
                "released_at": kouri["released_at"],
            },
            "alic": {"name": alic_data["source"], "url": alic_data["source_url"]},
        },
        "items": items,
    }


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="公的な小売価格の併載用 JSON を更新します")
    parser.add_argument("--output", type=Path, default=OUT_PATH)
    args = parser.parse_args(argv)
    mapping = load_map()
    previous = json.loads(args.output.read_text(encoding="utf-8")) if args.output.exists() else None
    try:
        with httpx.Client(timeout=60, headers={"User-Agent": "JIN-public-prices/1.0"}) as client:
            kouri = kouri_tokyo.fetch(client, {m["kouri"] for m in mapping if "kouri" in m})
            alic_data = alic.fetch(client, {m["alic"] for m in mapping if "alic" in m})
    except Exception as exc:
        # 失敗したときは前回の保存分をそのまま残す（古い値を最新として書き換えない）。
        print(f"取得失敗（{type(exc).__name__}: {exc}）。前回の保存分を残します。", file=sys.stderr)
        return 1
    atomic_write(args.output, build(mapping, kouri, alic_data, previous))
    print(f"保存しました（小売物価統計 {kouri['latest_period']}、品目 {len(mapping)}）")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
