#!/usr/bin/env python3
"""
spread_monitor — JINのdaily出力に足す「上流CGPI vs 下流retail の乖離(gap)」ブロック生成。

思想:
  上流CGPI(企業物価)のYoYは既に高い。下流(店頭実勢=JIN index)がそこにどこまで
  追いついたか＝「転嫁の残り燃料」を毎日1ブロックで可視化する。
  lag/転嫁率の推定(cgpi_passthrough.py)はデータが約9ヶ月貯まるまで保留。こちらは初日から出せる。

誠実な設計上の注意:
  - CGPI YoY(12ヶ月変化) と JIN短期ドリフト(数日〜数週の年率換算)は本来 apples-to-oranges。
    なので gap は「精密な数値」ではなく方向性ウォッチ指標として maturity ラベル付きで出す。
  - JINが月次で貯まるほど downstream を MoM年率→YoY に格上げでき、gap が本物のYoY差に近づく。
  - short_window では数値gapを出さない(not_comparable)。上流YoYと base比実測の並置に留める。
  - incl(特売込)は secondary の観測添え。CGPI比較には excl のみ使う。

入力(列名は引数で上書き可):
  CGPI: date + value(YoY%想定。levelなら --cgpi-mode level)
  JIN : date + value(Jevons index level, base日=100想定)。--jin-incl-col で incl も。

出力: passthrough_gap ブロック(dict/JSON)。jin-export-public が JINのpublic JSON に merge する。
"""
import argparse
import json
import sys
from datetime import datetime, timezone
import numpy as np
import pandas as pd


def load_series(path, date_col, value_col, name):
    df = pd.read_csv(path)
    if date_col not in df.columns or value_col not in df.columns:
        sys.exit(f"[{name}] 列なし date='{date_col}' value='{value_col}' / 実列={list(df.columns)}")
    df[date_col] = pd.to_datetime(df[date_col])
    s = df[[date_col, value_col]].dropna().set_index(date_col)[value_col].sort_index()
    return s


def to_yoy(level_monthly):
    return level_monthly.pct_change(12) * 100.0


def _cum_since_base(series, base_date):
    """level系列 → (base_used, base_idx, latest_date, latest_idx, cum_pct, window_days)"""
    s = series.dropna()
    if s.empty:
        return None
    latest_date, latest_idx = s.index[-1], float(s.iloc[-1])
    if base_date is not None:
        bd = pd.to_datetime(base_date)
        prior = s[s.index <= bd]
        base_idx = float(prior.iloc[-1]) if len(prior) else float(s.iloc[0])
        base_used = bd
    else:
        base_idx, base_used = float(s.iloc[0]), s.index[0]
    window_days = int((latest_date - base_used).days)
    cum_pct = (latest_idx / base_idx - 1) * 100.0 if base_idx else np.nan
    return base_used, base_idx, latest_date, latest_idx, cum_pct, window_days


def compute_spread(cgpi, jin, jin_incl=None, cgpi_mode="yoy", base_date=None, jin_monthly="mean"):
    # ---- upstream: CGPI 最新YoY ----
    cgpi_m = cgpi.resample("MS").last()
    cgpi_yoy = cgpi_m if cgpi_mode == "yoy" else to_yoy(cgpi_m)
    cgpi_yoy = cgpi_yoy.dropna()
    if cgpi_yoy.empty:
        up = None
    else:
        up = {"source": "CGPI", "as_of_month": str(cgpi_yoy.index[-1].date())[:7],
              "yoy_pct": round(float(cgpi_yoy.iloc[-1]), 2)}

    # ---- downstream: JIN retail ----
    jin = jin.dropna()
    if jin.empty:
        return {"passthrough_gap": {"error": "no_jin_data"}}
    latest_date, latest_idx = jin.index[-1], float(jin.iloc[-1])
    if base_date is not None:
        base_date = pd.to_datetime(base_date)
        prior = jin[jin.index <= base_date]
        base_idx = float(prior.iloc[-1]) if len(prior) else float(jin.iloc[0])
        base_used = base_date
    else:
        base_idx, base_used = float(jin.iloc[0]), jin.index[0]
    window_days = int((latest_date - base_used).days)

    cum_pct = (latest_idx / base_idx - 1) * 100.0 if base_idx else np.nan

    # JINが十分長ければ YoY / MoM年率。短窓では年率gapを出さない(ノイズで嘘になる)
    jin_m = jin.resample("MS").mean() if jin_monthly == "mean" else jin.resample("MS").last()
    n_months = jin_m.dropna().shape[0]
    if n_months >= 13:
        down_rate = round(float(to_yoy(jin_m).dropna().iloc[-1]), 2)
        basis, maturity = "yoy", "full_yoy"
    elif n_months >= 2:
        mom = jin_m.pct_change().dropna()
        down_rate = round(float(((1 + mom.iloc[-1]) ** 12 - 1) * 100.0), 2)
        basis, maturity = "mom_annualized", "maturing"
    else:
        # 短窓: 年率換算は嘘になるので rate は出さず、base比実測だけを主指標にする
        down_rate = None
        basis, maturity = "cum_since_base_only", "short_window"

    down = {"source": "JIN", "base_date": str(base_used.date()), "base_index": round(base_idx, 3),
            "latest_date": str(latest_date.date()), "latest_index": round(latest_idx, 3),
            "window_days": window_days,
            "cum_pct_since_base": round(cum_pct, 3) if not np.isnan(cum_pct) else None,
            "rate_pct": down_rate, "basis": basis}

    # ---- incl secondary（特売込）と promo_absorption ----
    # excl=基調(特売除外, 主軸) / incl=特売込。特売が動くと incl <= excl になり、
    # excl_cum - incl_cum = 「特売が基調上昇を店頭でどれだけ吸収/隠しているか」(pt)。
    # 主軸はexclのまま。inclはあくまで観測用の添え。CGPI比較にはinclを使わない。
    promo = None
    if jin_incl is not None:
        r = _cum_since_base(jin_incl, base_date)
        if r is not None:
            _, _, i_date, i_idx, i_cum, _ = r
            down["incl_secondary"] = {
                "latest_index": round(i_idx, 3),
                "cum_pct_since_base": round(i_cum, 3) if not np.isnan(i_cum) else None,
                "basis": "cum_since_base_only",
            }
            if not np.isnan(cum_pct) and not np.isnan(i_cum):
                absorb = round(cum_pct - i_cum, 2)  # excl_cum - incl_cum
                promo = {
                    "excl_minus_incl_pt": absorb,
                    "as_of": str(i_date.date()),
                    # 配信は英語のみ（API 英語化）
                    "reading": ("How much promotions absorb or hide the rise of the core (excl) series at the store. "
                                "The larger the positive value, the more promotions mask pass-through "
                                "(a private, promotion-driven analogue of subsidies obscuring prices)."),
                    "caveat": ("Over a short window this swings with daily promotions switching on and off. "
                               "Use it to observe direction only."),
                }

    # ---- gap ----
    if not up:
        gap = None
    elif maturity == "short_window":
        # 数値gapは出さない。上流YoYと「base比実測」を並置するに留める。
        gap = {
            "status": "not_comparable",
            "upstream_minus_downstream_pt": None,
            "maturity": "short_window",
            "reading": (f"Upstream CGPI YoY {up['yoy_pct']:+.1f}% versus store prices "
                        f"{down['cum_pct_since_base']:+.2f}% vs base ({window_days} days). "
                        "The window is too short for an annualized comparison; "
                        "track pass-through with cum_pct_since_base."),
            "caveat": ("Automatically upgrades to an annualized MoM gap (maturing) "
                       "once two monthly points are available."),
        }
    elif down_rate is not None:
        gap_pt = round(up["yoy_pct"] - down_rate, 2)
        gap = {
            "status": "ok",
            "upstream_minus_downstream_pt": gap_pt,
            "maturity": maturity,
            "reading": ("Upstream CGPI YoY minus the downstream inflation rate. The larger the positive value, "
                        "the more pass-through is still to come (store prices have not caught up yet)."),
            "caveat": ("maturing: downstream is an annualized MoM rate; beware of single-month swings."
                       if maturity == "maturing"
                       else "full_yoy: both upstream and downstream are YoY and comparable."),
        }
    else:
        gap = None

    block = {"passthrough_gap": {
        "as_of": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "upstream": up, "downstream": down, "gap": gap,
    }}
    if promo is not None:
        block["passthrough_gap"]["promo_absorption"] = promo
    return block


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cgpi", required=True)
    ap.add_argument("--jin", required=True)
    ap.add_argument("--cgpi-date-col", default="date")
    ap.add_argument("--cgpi-col", default="value")
    ap.add_argument("--jin-date-col", default="date")
    ap.add_argument("--jin-col", default="value")
    ap.add_argument("--cgpi-mode", choices=["yoy", "level"], default="yoy")
    ap.add_argument("--base-date", default=None, help="JINのbase日(例 2026-06-04)。未指定なら最初の観測")
    ap.add_argument("--jin-monthly", choices=["last", "mean"], default="mean")
    ap.add_argument("--jin-incl-col", default=None,
                    help="同じ--jinファイル内のincl(特売込)列名。指定でpromo_absorptionを追加")
    ap.add_argument("--pretty", action="store_true")
    a = ap.parse_args()

    cgpi = load_series(a.cgpi, a.cgpi_date_col, a.cgpi_col, "cgpi")
    jin = load_series(a.jin, a.jin_date_col, a.jin_col, "jin")
    jin_incl = load_series(a.jin, a.jin_date_col, a.jin_incl_col, "jin_incl") if a.jin_incl_col else None
    block = compute_spread(cgpi, jin, jin_incl=jin_incl, cgpi_mode=a.cgpi_mode,
                           base_date=a.base_date, jin_monthly=a.jin_monthly)
    print(json.dumps(block, ensure_ascii=False, indent=2 if a.pretty else None))


if __name__ == "__main__":
    main()
