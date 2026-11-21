# Sets character numbers in src/game/cast.ts: base stats, and an ability's value together with
# the same number in its English and Turkish texts, so a card never shows a stale number.
#   python3 tools/balance/tune.py anne hp=540 damage=44 value=190
from __future__ import annotations

import re
import sys

PATH = "src/game/cast.ts"


def main(unit: str, changes: list[str]) -> None:
    src = open(PATH).read()
    start = src.index(f'id: "{unit}"')
    end = src.index("\n  },", start)
    block = src[start:end]
    for change in changes:
        field, value = change.split("=")
        if field == "value":
            old = re.search(r"kind: \"\w+\", value: ([\d.]+)", block).group(1)
            block = block.replace(f"value: {old},", f"value: {value},", 1)
            if old != value and "." not in old:
                # the same number in both texts (230 damage / 230 hasar, 170 heals …)
                block = re.sub(rf"(?<![\d.,]){old}(?![\d])", value, block)
        else:
            if re.search(rf"\b{field}: [\d.]+", block):
                block = re.sub(rf"\b{field}: [\d.]+", f"{field}: {value}", block, count=1)
            else:  # a field the unit doesn't have yet (toughness)
                block = block.replace("height:", f"{field}: {value}, height:", 1)
    open(PATH, "w").write(src[:start] + block + src[end:])


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2:])
