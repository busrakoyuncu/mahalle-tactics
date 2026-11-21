# Makes published GLBs lighter to download and to hold on the graphics card, without touching
# their geometry or skinning (grips, the tray on the Simit Seller's cap and the dev lab all
# measure vertices, so those stay exactly as modelled):
#   - every embedded texture is scaled down to at most --max pixels a side and stored as WebP
#     (EXT_texture_webp), which also cuts the memory it takes once uploaded;
#   - animation keyframes that the keys around them already give (within a small tolerance,
#     rotations compared along the same slerp three.js plays them with) are dropped.
# A published street texture (png or jpg) is turned into a .webp beside it, which is what the
# game loads. Running it again on an optimised file changes nothing. Needs Pillow (with WebP)
# and numpy.
#
#   npm run optimize -- --max 1024 public/assets/units/*.glb
#   python3 tools/assets/optimize.py --max 2048 public/assets/scenery/apartman.glb
from __future__ import annotations

import argparse
import io
import json
import os
import struct
import sys

import numpy as np
from PIL import Image

GLB_MAGIC, JSON_CHUNK, BIN_CHUNK = 0x46546C67, 0x4E4F534A, 0x004E4942
FLOAT = 5126
COMPONENTS = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def read_glb(path: str) -> tuple[dict, bytes]:
    data = open(path, "rb").read()
    magic, _, length = struct.unpack_from("<III", data, 0)
    assert magic == GLB_MAGIC, f"{path} is not a GLB"
    offset, doc, binary = 12, None, b""
    while offset < length:
        size, kind = struct.unpack_from("<II", data, offset)
        chunk = data[offset + 8 : offset + 8 + size]
        if kind == JSON_CHUNK:
            doc = json.loads(chunk)
        elif kind == BIN_CHUNK:
            binary = chunk
        offset += 8 + size
    return doc, binary


def write_glb(path: str, doc: dict, views: list[bytes]) -> None:
    """Writes the document with one buffer made of `views`, in order, 4-byte aligned."""
    blob = bytearray()
    for view, data in zip(doc["bufferViews"], views):
        blob += b"\0" * (-len(blob) % 4)
        view["buffer"] = 0
        view["byteOffset"] = len(blob)
        view["byteLength"] = len(data)
        blob += data
    blob += b"\0" * (-len(blob) % 4)
    doc["buffers"] = [{"byteLength": len(blob)}]
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    total = 12 + 8 + len(text) + 8 + len(blob)
    with open(path + ".tmp", "wb") as f:
        f.write(struct.pack("<III", GLB_MAGIC, 2, total))
        f.write(struct.pack("<II", len(text), JSON_CHUNK) + text)
        f.write(struct.pack("<II", len(blob), BIN_CHUNK) + bytes(blob))
    os.replace(path + ".tmp", path)


def view_bytes(doc: dict, binary: bytes, index: int) -> bytes:
    view = doc["bufferViews"][index]
    start = view.get("byteOffset", 0)
    return binary[start : start + view["byteLength"]]


def floats(doc: dict, views: list[bytes], accessor: int) -> np.ndarray | None:
    a = doc["accessors"][accessor]
    view = doc["bufferViews"][a["bufferView"]]
    n = COMPONENTS[a["type"]]
    if a["componentType"] != FLOAT or a.get("normalized") or view.get("byteStride", 4 * n) != 4 * n:
        return None
    data = views[a["bufferView"]]
    return np.frombuffer(data, np.float32, a["count"] * n, a.get("byteOffset", 0)).reshape(a["count"], n).astype(np.float64)


def add_accessor(doc: dict, views: list[bytes], values: np.ndarray, kind: str, bounds: bool) -> int:
    doc["bufferViews"].append({"buffer": 0, "byteLength": 0})
    views.append(values.astype(np.float32).tobytes())
    accessor = {"bufferView": len(doc["bufferViews"]) - 1, "componentType": FLOAT, "count": len(values), "type": kind}
    if bounds:
        accessor["min"] = values.min(0).astype(np.float32).tolist()
        accessor["max"] = values.max(0).astype(np.float32).tolist()
    doc["accessors"].append(accessor)
    return len(doc["accessors"]) - 1


# ---- textures --------------------------------------------------------------------------


def shrink_textures(doc: dict, views: list[bytes], limit: int, quality: int) -> int:
    saved = 0
    for i, image in enumerate(doc.get("images", [])):
        if "bufferView" not in image:
            continue
        data = views[image["bufferView"]]
        picture = Image.open(io.BytesIO(data))
        if image.get("mimeType") == "image/webp" and max(picture.size) <= limit:
            continue
        if max(picture.size) > limit:
            scale = limit / max(picture.size)
            picture = picture.resize((round(picture.width * scale), round(picture.height * scale)), Image.LANCZOS)
        out = io.BytesIO()
        picture.convert("RGBA" if picture.mode in ("RGBA", "LA", "P") else "RGB").save(out, "WEBP", quality=quality, method=6)
        saved += len(data) - out.tell()
        views[image["bufferView"]] = out.getvalue()
        image["mimeType"] = "image/webp"
    # point every texture at its image through the WebP extension, as the spec asks
    if any(im.get("mimeType") == "image/webp" for im in doc.get("images", [])):
        for texture in doc.get("textures", []):
            source = texture.pop("source", None)
            if source is not None:
                texture.setdefault("extensions", {})["EXT_texture_webp"] = {"source": source}
        for key in ("extensionsUsed", "extensionsRequired"):
            if "EXT_texture_webp" not in doc.setdefault(key, []):
                doc[key].append("EXT_texture_webp")
    return saved


# ---- animation -------------------------------------------------------------------------


def slerp(a: np.ndarray, b: np.ndarray, k: float) -> np.ndarray:
    if np.dot(a, b) < 0:
        b = -b
    cos = min(1.0, float(np.dot(a, b)))
    if cos > 0.9995:
        q = a + (b - a) * k
        return q / np.linalg.norm(q)
    angle = np.arccos(cos)
    return (np.sin((1 - k) * angle) * a + np.sin(k * angle) * b) / np.sin(angle)


def error(path: str, got: np.ndarray, want: np.ndarray) -> float:
    if path == "rotation" and np.dot(got, want) < 0:
        want = -want
    return float(np.abs(got - want).max())


def reduce_keys(times: np.ndarray, values: np.ndarray, path: str, tolerance: float) -> list[int]:
    """Keys to keep: a key goes when the kept keys around it give every dropped key in between
    within the tolerance."""
    n = len(times)
    keep = [0]
    for i in range(1, n - 1):
        a, b = keep[-1], i + 1
        span = times[b] - times[a]
        for j in range(a + 1, b):  # every key that would be skipped between a and b
            k = (times[j] - times[a]) / span if span > 0 else 0.0
            got = slerp(values[a], values[b], k) if path == "rotation" else values[a] + (values[b] - values[a]) * k
            if error(path, got, values[j]) > tolerance:
                keep.append(i)
                break
    if n > 1:
        keep.append(n - 1)
    return keep


def thin_animations(doc: dict, views: list[bytes]) -> tuple[int, int]:
    before = after = 0
    for animation in doc.get("animations", []):
        for channel in animation["channels"]:
            sampler = animation["samplers"][channel["sampler"]]
            if sampler.get("interpolation", "LINEAR") != "LINEAR":
                continue
            times = floats(doc, views, sampler["input"])
            values = floats(doc, views, sampler["output"])
            if times is None or values is None or len(times) < 3:
                continue
            path = channel["target"]["path"]
            if path == "weights":
                continue
            scale = max(1.0, float(np.abs(values).max()))
            keep = reduce_keys(times[:, 0], values, path, 1e-4 * scale)
            before += len(times)
            after += len(keep)
            output_type = doc["accessors"][sampler["output"]]["type"]
            sampler["input"] = add_accessor(doc, views, times[keep], "SCALAR", bounds=True)
            sampler["output"] = add_accessor(doc, views, values[keep], output_type, bounds=False)
    return before, after


# ---- tidy up ---------------------------------------------------------------------------


def drop_unused(doc: dict, views: list[bytes]) -> list[bytes]:
    """Removes accessors and buffer views nothing refers to any more, renumbering the rest."""
    used_accessors: set[int] = set()

    def walk(node: object) -> None:
        if isinstance(node, dict):
            for key, value in node.items():
                if key in ("indices", "input", "output", "inverseBindMatrices") and isinstance(value, int):
                    used_accessors.add(value)
                elif key == "attributes" and isinstance(value, dict):
                    used_accessors.update(v for v in value.values() if isinstance(v, int))
                elif key == "targets" and isinstance(value, list):
                    for target in value:
                        used_accessors.update(v for v in target.values() if isinstance(v, int))
                else:
                    walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    walk({k: v for k, v in doc.items() if k not in ("accessors", "bufferViews", "buffers")})
    accessor_map = {old: new for new, old in enumerate(sorted(used_accessors))}
    accessors = [doc["accessors"][old] for old in sorted(used_accessors)]
    used_views = sorted({a["bufferView"] for a in accessors if "bufferView" in a} | {im["bufferView"] for im in doc.get("images", []) if "bufferView" in im})
    view_map = {old: new for new, old in enumerate(used_views)}

    def renumber(node: object) -> None:
        if isinstance(node, dict):
            for key, value in node.items():
                if key in ("indices", "input", "output", "inverseBindMatrices") and isinstance(value, int):
                    node[key] = accessor_map[value]
                elif key == "attributes" and isinstance(value, dict):
                    for name, v in value.items():
                        value[name] = accessor_map[v]
                elif key == "targets" and isinstance(value, list):
                    for target in value:
                        for name, v in target.items():
                            target[name] = accessor_map[v]
                else:
                    renumber(value)
        elif isinstance(node, list):
            for value in node:
                renumber(value)

    renumber({k: v for k, v in doc.items() if k not in ("accessors", "bufferViews", "buffers")})
    for a in accessors:
        if "bufferView" in a:
            a["bufferView"] = view_map[a["bufferView"]]
    for im in doc.get("images", []):
        if "bufferView" in im:
            im["bufferView"] = view_map[im["bufferView"]]
    doc["accessors"] = accessors
    kept = [views[old] for old in used_views]
    doc["bufferViews"] = [doc["bufferViews"][old] for old in used_views]
    return kept


def optimize_image(path: str, limit: int, quality: int) -> None:
    """A published texture (png/jpg) becomes a .webp beside it; the game loads the .webp."""
    picture = Image.open(path)
    if max(picture.size) > limit:
        scale = limit / max(picture.size)
        picture = picture.resize((round(picture.width * scale), round(picture.height * scale)), Image.LANCZOS)
    target = os.path.splitext(path)[0] + ".webp"
    picture.convert("RGB").save(target, "WEBP", quality=quality, method=6)
    size = os.path.getsize(path)
    os.remove(path)
    print(f"{os.path.basename(path)}: {size / 1e6:.2f} MB -> {os.path.basename(target)} {os.path.getsize(target) / 1e6:.2f} MB")


def optimize(path: str, limit: int, quality: int) -> None:
    if not path.lower().endswith(".glb"):
        return optimize_image(path, limit, quality)
    doc, binary = read_glb(path)
    size = os.path.getsize(path)
    assert not any("sparse" in a for a in doc["accessors"]), f"{path}: sparse accessors aren't handled"
    views = [view_bytes(doc, binary, i) for i in range(len(doc["bufferViews"]))]
    shrink_textures(doc, views, limit, quality)
    extras = doc.setdefault("asset", {}).setdefault("extras", {})
    keys = ""
    if not extras.get("thinned"):
        before, after = thin_animations(doc, views)
        extras["thinned"] = True
        if before:
            keys = f", keyframes {before} -> {after}"
    views = drop_unused(doc, views)
    write_glb(path, doc, views)
    print(f"{os.path.basename(path)}: {size / 1e6:.2f} MB -> {os.path.getsize(path) / 1e6:.2f} MB{keys}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--max", type=int, default=1024, help="largest texture side in pixels")
    parser.add_argument("--quality", type=int, default=85, help="WebP quality")
    parser.add_argument("files", nargs="+")
    args = parser.parse_args()
    for file in args.files:
        optimize(file, args.max, args.quality)
    sys.exit(0)
