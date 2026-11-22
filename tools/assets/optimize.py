# Makes published GLBs lighter to download and to hold on the graphics card, without touching
# their geometry or skinning (grips, the tray on the Simit Seller's cap and the dev lab all
# measure vertices, so those stay exactly as modelled):
#   - every embedded texture is scaled down to at most --max pixels a side and stored as WebP
#     (EXT_texture_webp), which also cuts the memory it takes once uploaded;
#   - animation keyframes that the keys around them already give (within a small tolerance,
#     rotations compared along the same slerp three.js plays them with) are dropped;
#   - tracks that never move a bone off its rest place (every bone's but the hips' position, which
#     the rig keys all the same) go, since three.js keeps the rest value without one;
#   - tracks with the same keyframe times share one list of times;
#   - a second set of bone influences (JOINTS_1/WEIGHTS_1) goes: three.js skins with four per
#     vertex and normalises them when it loads, so it never read them;
#   - triangle indices are stored in 16 bits when there are fewer than 65,535 vertices;
#   - bone turns in the clips, skin weights and texture coordinates are stored as 16-bit
#     normalised integers rather than 32-bit floats (all allowed by glTF itself; three.js turns
#     them back into floats). Shapes and bone positions stay floats, exactly as modelled.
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


NORMALISED = {5120: ("<i1", 127), 5121: ("<u1", 255), 5122: ("<i2", 32767), 5123: ("<u2", 65535)}


def decode(doc: dict, views: list[bytes], accessor: int) -> np.ndarray:
    """An accessor's values as floats, whether stored as floats or as normalised integers."""
    a = doc["accessors"][accessor]
    got = floats(doc, views, accessor)
    if got is not None:
        return got
    dtype, scale = NORMALISED[a["componentType"]]
    n = COMPONENTS[a["type"]]
    raw = np.frombuffer(views[a["bufferView"]], dtype, a["count"] * n, a.get("byteOffset", 0)).reshape(a["count"], n)
    return np.maximum(raw.astype(np.float64) / scale, -1.0)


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


def dense(doc: dict, animation: dict) -> bool:
    """Whether a clip still has every recorded keyframe (one copied in after thinning)."""
    counts = [doc["accessors"][s["input"]]["count"] for s in animation["samplers"]]
    return bool(counts) and float(np.median(counts)) > 0.8 * max(counts)


def thin_animations(doc: dict, views: list[bytes], legacy: bool) -> tuple[int, int]:
    """Thins the clips not thinned yet (marked in their extras; in a file thinned as a whole
    before the marks, the clips that are still dense)."""
    before = after = 0
    for animation in doc.get("animations", []):
        extras = animation.setdefault("extras", {})
        if extras.get("thinned") or (legacy and not dense(doc, animation)):
            extras["thinned"] = True
            continue
        extras["thinned"] = True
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


def drop_still_tracks(doc: dict, views: list[bytes]) -> int:
    """Position and scale tracks of any bone but the hips that stay on the bone's rest value."""
    removed = 0
    for animation in doc.get("animations", []):
        kept = []
        for channel in animation["channels"]:
            path = channel["target"]["path"]
            node = doc["nodes"][channel["target"]["node"]]
            if path in ("translation", "scale") and node.get("name") != "Hips":
                values = floats(doc, views, animation["samplers"][channel["sampler"]]["output"])
                rest = np.array(node.get(path, [0, 0, 0] if path == "translation" else [1, 1, 1]), float)
                if values is not None and float(np.abs(values - rest).max()) < 1e-6 * max(1.0, float(np.abs(rest).max())):
                    removed += 1
                    continue
            kept.append(channel)
        used = sorted({c["sampler"] for c in kept})
        remap = {old: new for new, old in enumerate(used)}
        animation["samplers"] = [animation["samplers"][i] for i in used]
        for c in kept:
            c["sampler"] = remap[c["sampler"]]
        animation["channels"] = kept
    return removed


def share_times(doc: dict, views: list[bytes]) -> int:
    """Samplers whose keyframe times are the same point at one accessor."""
    first: dict[bytes, int] = {}
    shared = 0
    for animation in doc.get("animations", []):
        for sampler in animation["samplers"]:
            times = floats(doc, views, sampler["input"])
            if times is None:
                continue
            key = times.astype(np.float32).tobytes()
            if key in first and first[key] != sampler["input"]:
                sampler["input"] = first[key]
                shared += 1
            else:
                first.setdefault(key, sampler["input"])
    return shared


def drop_extra_influences(doc: dict) -> int:
    removed = 0
    for mesh in doc.get("meshes", []):
        for primitive in mesh["primitives"]:
            extra = [k for k in primitive["attributes"] if k.startswith(("JOINTS_", "WEIGHTS_")) and k not in ("JOINTS_0", "WEIGHTS_0")]
            for name in extra:
                del primitive["attributes"][name]
            removed += len(extra)
    return removed


UINT, USHORT = 5125, 5123


def narrow_indices(doc: dict, views: list[bytes]) -> int:
    narrowed = 0
    for mesh in doc.get("meshes", []):
        for primitive in mesh["primitives"]:
            index = primitive.get("indices")
            if index is None:
                continue
            accessor = doc["accessors"][index]
            if accessor["componentType"] != UINT or "bufferView" not in accessor:
                continue
            view = views[accessor["bufferView"]]
            start = accessor.get("byteOffset", 0)
            values = np.frombuffer(view, dtype="<u4", count=accessor["count"], offset=start)
            if values.max(initial=0) >= 65535:
                continue
            data = values.astype("<u2").tobytes()
            views.append(data + b"\0" * (-len(data) % 4))
            doc["bufferViews"].append({"buffer": 0, "byteLength": len(data), "target": 34963})
            primitive["indices"] = len(doc["accessors"])
            doc["accessors"].append({**{k: v for k, v in accessor.items() if k != "byteOffset"}, "bufferView": len(doc["bufferViews"]) - 1, "componentType": USHORT})
            narrowed += 1
    return narrowed


def add_ints(doc: dict, views: list[bytes], values: np.ndarray, kind: str, component: int, target: int | None = None) -> int:
    data = values.tobytes()
    views.append(data + b"\0" * (-len(data) % 4))
    view = {"buffer": 0, "byteLength": len(data)}
    if target:
        view["target"] = target
    doc["bufferViews"].append(view)
    doc["accessors"].append({"bufferView": len(doc["bufferViews"]) - 1, "componentType": component, "normalized": True, "count": len(values), "type": kind})
    return len(doc["accessors"]) - 1


SHORT = 5122


def quantise(doc: dict, views: list[bytes]) -> int:
    """Rotation keys to signed 16 bits; skin weights and texture coordinates (all within 0..1)
    to unsigned 16 bits. Only what is still stored as floats."""
    done = 0
    for animation in doc.get("animations", []):
        for channel in animation["channels"]:
            if channel["target"]["path"] != "rotation":
                continue
            sampler = animation["samplers"][channel["sampler"]]
            if doc["accessors"][sampler["output"]]["componentType"] != FLOAT:
                continue
            values = floats(doc, views, sampler["output"])
            if values is None:
                continue
            sampler["output"] = add_ints(doc, views, np.round(np.clip(values, -1, 1) * 32767).astype("<i2"), "VEC4", SHORT)
            done += 1
    for mesh in doc.get("meshes", []):
        for primitive in mesh["primitives"]:
            for name in ("WEIGHTS_0", "TEXCOORD_0"):
                index = primitive["attributes"].get(name)
                if index is None or doc["accessors"][index]["componentType"] != FLOAT:
                    continue
                values = floats(doc, views, index)
                if values is None or values.min() < 0 or values.max() > 1:
                    continue  # texture coordinates outside 0..1 (a repeating texture) stay floats
                kind = doc["accessors"][index]["type"]
                primitive["attributes"][name] = add_ints(doc, views, np.round(values * 65535).astype("<u2"), kind, USHORT, 34962)
                done += 1
    return done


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
    before, after = thin_animations(doc, views, legacy=bool(extras.get("thinned")))
    extras["thinned"] = True
    if before:
        keys = f", keyframes {before} -> {after}"
    still = drop_still_tracks(doc, views)
    shared = share_times(doc, views)
    influences = drop_extra_influences(doc)
    narrowed = narrow_indices(doc, views)
    quantised = quantise(doc, views)
    if still or shared or influences or narrowed or quantised:
        keys += f", {still} still tracks, {shared} shared times, {influences} extra influences, {narrowed} index lists, {quantised} quantised"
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
