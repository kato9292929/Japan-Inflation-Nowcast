"""観測店舗の名前を公開面に出さないための照合と置き換え。

JIN が観測している店舗のチェーン名・店名・ネットスーパー名・運営会社名・
プライベートブランド（PB）名は、リポジトリ・配信・フロントのどこにも出さない
（表示は「東京の中堅スーパー 1 店舗」）。このリポジトリは公開なので、名前そのものは
ここにも書かず、正規化（NFKC・小文字）した語の SHA-256 で照合する。

- find_store_names(text): 公開してはいけない語が含まれている位置を返す（検査用）。
- public_item_name(name): 品名の中の PB 名を「PB」に置き換える（書き出し用）。
"""

from __future__ import annotations

import hashlib
import unicodedata

# (正規化後の文字数, SHA-256)。チェーン名（日本語・英語）、配信基盤名、運営会社名。
# 短い語で、それを含む長い名前（ネットスーパー名・会社名・PB 名など）もまとめて拾う。
_FORBIDDEN: frozenset[tuple[int, str]] = frozenset(
    {
        (3, "1581ff5a600f2e00ddca00b5b24515038d2bd73e46bcf2cf7fb7980607431ce0"),
        (4, "63bd7065ef1e165a04255d4048836ce126dfe2b6a0777722ad3a5c6013129d19"),
        (7, "955d81c09c8e14ee8e8c857e51e16d8cfed9a254524c1dd32e4cc52ead961fe4"),
        (3, "687f5e475cbdfc4d637cc19369c8e0ba4731aadb1b01002c1f1342f1f8c93131"),
    }
)
# 品名に入る PB 名（空白で区切られた1語）。書き出すときに「PB」に置き換える。
_PB_TOKENS: frozenset[str] = frozenset(
    {"27c30b203ee4952b15f51e328c264a97f119e14902236780bd3b387e394834e3"}
)
PB_LABEL = "PB"

# 照合の前に取り除く一般語（店舗名とは関係ないが、同じ文字列を含むもの）。
_BENIGN = ("ライフサイクル", "lifecycle", "lifetime", "life cycle")


def _norm(text: str) -> str:
    return unicodedata.normalize("NFKC", text).lower()


def _sha(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def find_store_names(text: str) -> list[tuple[int, int]]:
    """公開してはいけない語の位置 (開始, 文字数) を返す。位置は正規化後の文字列での位置。"""
    normalized = _norm(text)
    for word in _BENIGN:
        normalized = normalized.replace(word, " " * len(word))
    hits = []
    lengths = {n for n, _ in _FORBIDDEN}
    for i in range(len(normalized)):
        for n in lengths:
            if (n, _sha(normalized[i : i + n])) in _FORBIDDEN:
                hits.append((i, n))
    return hits


def public_item_name(name: str) -> str:
    """品名の中の PB 名を「PB」に置き換える（空白で区切られた語ごとに照合）。"""
    if not name:
        return name
    return " ".join(PB_LABEL if _sha(_norm(t)) in _PB_TOKENS else t for t in name.split(" "))
