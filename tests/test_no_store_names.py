"""観測店舗の名前がリポジトリ（公開）に出ていないことを確かめる。

リポジトリの追跡ファイルは、そのまま公開面（GitHub・本番のフロント・配信・MCP）になる。
照合する語は lib/store_privacy.py に SHA-256 で持つ（名前そのものはどこにも書かない）。
"""

import subprocess
from pathlib import Path

from lib.store_privacy import PB_LABEL, find_store_names, public_item_name

ROOT = Path(__file__).resolve().parent.parent
# 依存のロックファイル（base64 の integrity 文字列に偶然の一致が出る）とバイナリは見ない。
SKIP_NAMES = {"package-lock.json", "uv.lock"}
SKIP_SUFFIXES = {
    ".png",
    ".ico",
    ".jpg",
    ".jpeg",
    ".webp",
    ".parquet",
    ".xlsx",
    ".pdf",
    ".wasm",
    ".bin",
}


def tracked_text_files():
    out = subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True, text=True, check=True)
    for rel in out.stdout.splitlines():
        path = ROOT / rel
        skipped = path.name in SKIP_NAMES or path.suffix.lower() in SKIP_SUFFIXES
        if skipped or not path.is_file():
            continue
        try:
            yield rel, path.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            continue


def test_no_store_names_in_tracked_files():
    found = []
    for rel, text in tracked_text_files():
        for start, length in find_store_names(text):
            found.append(f"{rel}: 位置 {start}（{length} 文字）")
    # 名前そのものは出さず、場所だけを出す。
    assert not found, "観測店舗の名前が公開ファイルに入っています:\n" + "\n".join(found[:50])


def test_benign_words_are_not_flagged():
    assert find_store_names("SKU のライフサイクル（lifecycle）と blockhash の Lifetime") == []


def test_public_item_name_keeps_other_words():
    assert public_item_name("全農 白たまご 10個入") == "全農 白たまご 10個入"
    assert public_item_name("PB 絹とうふ 150g×3") == "PB 絹とうふ 150g×3"
    assert public_item_name("") == ""
    assert PB_LABEL == "PB"
