# Sets a trait's values in src/game/cast.ts together with the numbers in its bonus texts.
#   python3 tools/balance/trait.py household 0.25 0.5
from __future__ import annotations

import sys

PATH = "src/game/cast.ts"


def show(value: float, unit: str, lang: str) -> str:
    if unit == "%":
        n = round(value * 100)
        return f"%{n}" if lang == "tr" else f"{n}%"
    if unit == "₺":
        return f"₺{value:g}"
    return f"{value:g}"


def main(trait: str, values: list[float]) -> None:
    src = open(PATH).read()
    start = src.index(f'id: "{trait}"')
    end = src.index("\n  },", start)
    block = src[start:end]
    unit = block.split('unit: "')[1].split('"')[0]
    old = [float(x) for x in block.split("values: [")[1].split("]")[0].split(",")]
    block = block.replace("values: [" + block.split("values: [")[1].split("]")[0] + "]", "values: [" + ", ".join(f"{v:g}" for v in values) + "]", 1)
    for lang in ("en", "tr"):
        before = "{" + " / ".join(show(v, unit, lang) for v in old) + "}"
        after = "{" + " / ".join(show(v, unit, lang) for v in values) + "}"
        assert before in block or after in block, (lang, before)
        block = block.replace(before, after, 1)
    open(PATH, "w").write(src[:start] + block + src[end:])


if __name__ == "__main__":
    main(sys.argv[1], [float(x) for x in sys.argv[2:]])
