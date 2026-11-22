# Shop cards and portraits from a character's image, cut the way the cast's were:
#   - portrait: a square from just above the head, 28.5% of the figure's height a side, on
#     white (public/assets/portraits/<id>.webp, 320 px);
#   - card: the upper body, head to waist, with the background cut out (public/assets/cards/
#     <id>.webp, 472 × 400). The background is taken away by flooding in from the edges, so a
#     white shirt or apron inside the figure stays.
# Needs Pillow (with WebP) and numpy.
#
#   python3 tools/assets/cards.py tupcu sucu            # newest image of each
#   python3 tools/assets/cards.py sucu:003              # a given image
from __future__ import annotations

import os
import sys
from collections import deque

import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.join(os.path.dirname(__file__), "..", "..")
CARD = (472, 400)
PORTRAIT = 320
TOLERANCE = 14  # how close to the corner colour counts as background (light sleeves stay)


def newest(cid: str) -> str:
    folder = os.path.join(ROOT, "art", "characters", cid)
    images = sorted(f for f in os.listdir(folder) if f.startswith("image-") and f.endswith(".png"))
    return os.path.join(folder, images[-1])


def background_mask(rgb: np.ndarray) -> np.ndarray:
    """True where the plain background is: near the corner colour and joined to the edge."""
    h, w, _ = rgb.shape
    bg = np.median(np.concatenate([rgb[:8, :8].reshape(-1, 3), rgb[:8, -8:].reshape(-1, 3)]), axis=0)
    near = np.abs(rgb.astype(int) - bg).sum(2) < TOLERANCE
    seen = np.zeros((h, w), bool)
    todo = deque((y, x) for y in (0, h - 1) for x in range(w) if near[y, x])
    todo.extend((y, x) for x in (0, w - 1) for y in range(h) if near[y, x])
    for y, x in todo:
        seen[y, x] = True
    while todo:
        y, x = todo.popleft()
        for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
            if 0 <= ny < h and 0 <= nx < w and near[ny, nx] and not seen[ny, nx]:
                seen[ny, nx] = True
                todo.append((ny, nx))
    return seen


def cut(cid: str, image: str) -> None:
    src = Image.open(image).convert("RGB")
    rgb = np.asarray(src)
    bg = background_mask(rgb)
    ys, xs = np.where(~bg)
    top, bottom = ys.min(), ys.max()
    height = bottom - top
    head = xs[ys < top + height * 0.15]
    cx = float(np.median(head))
    # a soft edge: the mask blurred a little, so the cut-out doesn't look jagged
    alpha = Image.fromarray(((~bg) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))
    cutout = src.copy()
    cutout.putalpha(alpha)

    side = height * 0.285
    y0 = top - height * 0.02
    box = (cx - side / 2, y0, cx + side / 2, y0 + side)
    white = Image.new("RGB", src.size, "white")
    white.paste(cutout, (0, 0), cutout)
    white.crop(tuple(int(round(v)) for v in box)).resize((PORTRAIT, PORTRAIT), Image.LANCZOS).save(
        os.path.join(ROOT, "public", "assets", "portraits", f"{cid}.webp"), quality=88
    )

    ch = height * 0.47
    cw = ch * CARD[0] / CARD[1]
    box = (cx - cw / 2, y0, cx + cw / 2, y0 + ch)
    card = Image.new("RGBA", (int(round(cw)), int(round(ch))), (0, 0, 0, 0))
    card.paste(cutout.crop(tuple(int(round(v)) for v in box)), (0, 0))
    card.resize(CARD, Image.LANCZOS).save(os.path.join(ROOT, "public", "assets", "cards", f"{cid}.webp"), quality=88)
    print(f"{cid}: card and portrait from {os.path.basename(image)}")


if __name__ == "__main__":
    for arg in sys.argv[1:]:
        cid, _, number = arg.partition(":")
        image = os.path.join(ROOT, "art", "characters", cid, f"image-{number}.png") if number else newest(cid)
        cut(cid, image)
