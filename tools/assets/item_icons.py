# Cuts the painted item sheet (tools/assets/item-sheet.ts: 14 items in a 4 × 4 grid) into one
# picture per item, public/assets/items/<id>.webp: the background taken away by flooding in from
# each cell's edges (so the handkerchief's cream and the glasses' highlights stay), the item
# trimmed, centred in a square with a little room round it, 160 px a side. Needs Pillow (with
# WebP) and numpy.
#
#   python3 tools/assets/item_icons.py                 the newest sheet
#   python3 tools/assets/item_icons.py art/items/sheet-001.png
from __future__ import annotations

import os
import sys
from collections import deque

import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.join(os.path.dirname(__file__), "..", "..")
# row by row, as tools/assets/item-sheet.ts asks for them
ORDER = ["tea", "slipper", "quilt", "cologne", "semaver", "kaynana", "ceyiz", "kolonya80", "tabla", "demlik", "mendil", "supurge", "kantar", "ihlamur"]
SIZE = 160
TOLERANCE = 18  # how close to the paper colour counts as background
# items with real holes (a mug's handle, the gaps in a scale, round handles, between simits): the
# paper inside them goes too. Not the glass bottles, whose pale highlights are paper-coloured.
HOLES = {"kantar", "ihlamur", "semaver", "demlik", "tabla"}


def enclosed_paper(cell: np.ndarray, bg: np.ndarray) -> np.ndarray:
    """Paper-coloured areas the edge flood didn't reach (holes inside the item), at least 40 px."""
    paper = np.median(np.concatenate([cell[:6].reshape(-1, 3), cell[-6:].reshape(-1, 3)]), axis=0)
    near = (np.abs(cell.astype(int) - paper).sum(2) < TOLERANCE) & ~bg
    h, w = near.shape
    seen = np.zeros((h, w), bool)
    out = np.zeros((h, w), bool)
    for y0, x0 in zip(*np.where(near)):
        if seen[y0, x0]:
            continue
        part = []
        todo = deque([(y0, x0)])
        seen[y0, x0] = True
        while todo:
            y, x = todo.popleft()
            part.append((y, x))
            for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= ny < h and 0 <= nx < w and near[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True
                    todo.append((ny, nx))
        if len(part) >= 40:
            ys, xs = zip(*part)
            out[list(ys), list(xs)] = True
    return out


def background(cell: np.ndarray) -> np.ndarray:
    h, w, _ = cell.shape
    paper = np.median(np.concatenate([cell[:6].reshape(-1, 3), cell[-6:].reshape(-1, 3)]), axis=0)
    near = np.abs(cell.astype(int) - paper).sum(2) < TOLERANCE
    seen = np.zeros((h, w), bool)
    todo = deque()
    for y in range(h):
        for x in (0, w - 1):
            if near[y, x] and not seen[y, x]:
                seen[y, x] = True
                todo.append((y, x))
    for x in range(w):
        for y in (0, h - 1):
            if near[y, x] and not seen[y, x]:
                seen[y, x] = True
                todo.append((y, x))
    while todo:
        y, x = todo.popleft()
        for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
            if 0 <= ny < h and 0 <= nx < w and near[ny, nx] and not seen[ny, nx]:
                seen[ny, nx] = True
                todo.append((ny, nx))
    return seen


def cut(sheet_path: str) -> None:
    sheet = Image.open(sheet_path).convert("RGB")
    out_dir = os.path.join(ROOT, "public", "assets", "items")
    os.makedirs(out_dir, exist_ok=True)
    w, h = sheet.size
    cw, ch = w // 4, h // 4
    for i, item in enumerate(ORDER):
        x0, y0 = (i % 4) * cw, (i // 4) * ch
        cell = sheet.crop((x0, y0, x0 + cw, y0 + ch))
        rgb = np.asarray(cell)
        bg = background(rgb)
        if item in HOLES:
            bg = bg | enclosed_paper(rgb, bg)
        # flecks of paper texture the flood didn't reach go: only what is near the item itself
        # (what survives a small opening, grown back a little) is kept
        raw = Image.fromarray(((~bg) * 255).astype(np.uint8))
        solid = raw.filter(ImageFilter.MinFilter(7)).filter(ImageFilter.MaxFilter(7))
        near = np.asarray(solid.filter(ImageFilter.MaxFilter(21))) > 0
        keep = (~bg) & near
        ys, xs = np.where(np.asarray(solid) > 0)
        if not len(ys):
            sys.exit(f"{item}: nothing found in its cell")
        alpha = Image.fromarray((keep * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.0))
        cell.putalpha(alpha)
        box = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)
        item_img = cell.crop(box)
        side = int(max(item_img.size) * 1.08)  # a little room round it
        square = Image.new("RGBA", (side, side), (0, 0, 0, 0))
        square.paste(item_img, ((side - item_img.width) // 2, (side - item_img.height) // 2))
        square.resize((SIZE, SIZE), Image.LANCZOS).save(os.path.join(out_dir, f"{item}.webp"), quality=90)
        print(f"{item}: {item_img.width}×{item_img.height} from cell {i + 1}")


if __name__ == "__main__":
    if len(sys.argv) > 1:
        path = sys.argv[1]
    else:
        folder = os.path.join(ROOT, "art", "items")
        path = os.path.join(folder, sorted(f for f in os.listdir(folder) if f.startswith("sheet-") and f.endswith(".png"))[-1])
    cut(path)
