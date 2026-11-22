# Copies animation clips from one rigged GLB to another rigged on the same skeleton template
# (Hyper3D's "human": the same 52 bone names), so a character can use a clip it wasn't rigged
# with, without paying for a new rig. Each bone's rotation is copied as its change from the
# source's rest pose, put onto the target's own rest pose; the hips keep their movement, the
# other bones keep their own lengths. Hyper3D's own retargeting also adjusts the legs to the
# body, so look at the result (tools/viewer/review.html) before using it.
#
#   python3 tools/assets/borrow_clips.py --source art/characters/muhtar/rigged-002.glb \
#     public/assets/units/muteahhit.glb --clips special attack2
#   python3 tools/assets/borrow_clips.py --replace --source art/characters/sucu/rigged-001.glb \
#     public/assets/units/dondurmaci.glb --clips attack2      # swap a clip it already has
#   python3 tools/assets/borrow_clips.py --replace --source art/characters/babaanne/rigged-002.glb \
#     public/assets/units/simitci.glb --clips special --as attack   # under another name
from __future__ import annotations

import argparse
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from optimize import add_accessor, decode, drop_unused, read_glb, view_bytes, write_glb  # noqa: E402


def qmul(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    x1, y1, z1, w1 = np.moveaxis(a, -1, 0)
    x2, y2, z2, w2 = np.moveaxis(b, -1, 0)
    return np.stack(
        [
            w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2,
            w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2,
            w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2,
            w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2,
        ],
        -1,
    )


def load(path: str) -> tuple[dict, list[bytes]]:
    doc, binary = read_glb(path)
    return doc, [view_bytes(doc, binary, i) for i in range(len(doc["bufferViews"]))]


def borrow(source: str, target: str, clips: list[str], replace: bool = False, names: list[str] | None = None) -> None:
    names = names or clips  # what each clip is called in the target
    if len(names) != len(clips):
        sys.exit("--as needs one name for each clip")
    src, src_views = load(source)
    doc, views = load(target)
    by_name = {node.get("name"): i for i, node in enumerate(doc["nodes"])}
    if replace:
        doc["animations"] = [a for a in doc.get("animations", []) if a["name"] not in names]
    have = {a["name"] for a in doc.get("animations", [])}
    for name, new_name in zip(clips, names):
        if new_name in have:
            print(f"{os.path.basename(target)} already has {new_name}; left as it is")
            continue
        found = [a for a in src.get("animations", []) if a["name"] == name]
        if not found:
            sys.exit(f"{source} has no clip {name}")
        animation = {"name": new_name, "channels": [], "samplers": []}
        for channel in found[0]["channels"]:
            sampler = found[0]["samplers"][channel["sampler"]]
            bone = src["nodes"][channel["target"]["node"]]
            path = channel["target"]["path"]
            node = by_name.get(bone.get("name"))
            if node is None or path not in ("rotation", "translation"):
                continue
            if path == "translation" and bone.get("name") != "Hips":
                continue  # every other bone keeps its own length
            times = decode(src, src_views, sampler["input"])
            values = decode(src, src_views, sampler["output"])
            own = doc["nodes"][node]
            if path == "rotation":
                rest_src = np.array(bone.get("rotation", [0, 0, 0, 1]), float)
                rest_dst = np.array(own.get("rotation", [0, 0, 0, 1]), float)
                values = qmul(qmul(values, rest_src * [-1, -1, -1, 1]), rest_dst)
                kind = "VEC4"
            else:
                values = values - np.array(bone.get("translation", [0, 0, 0]), float) + np.array(own.get("translation", [0, 0, 0]), float)
                kind = "VEC3"
            animation["samplers"].append(
                {
                    "input": add_accessor(doc, views, times, "SCALAR", bounds=True),
                    "output": add_accessor(doc, views, values, kind, bounds=False),
                    "interpolation": sampler.get("interpolation", "LINEAR"),
                }
            )
            animation["channels"].append({"sampler": len(animation["samplers"]) - 1, "target": {"node": node, "path": path}})
        doc.setdefault("animations", []).append(animation)
        print(f"{os.path.basename(target)}: {new_name} = {name} from {os.path.basename(source)}, {len(animation['channels'])} tracks")
    views = drop_unused(doc, views)  # a replaced clip's keys go
    write_glb(target, doc, views)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", required=True, help="the rigged GLB that has the clips")
    parser.add_argument("--clips", nargs="+", required=True)
    parser.add_argument("--as", dest="names", nargs="+", help="the names they get in the target (default: the same)")
    parser.add_argument("--replace", action="store_true", help="take out the target's own clips of these names first")
    parser.add_argument("target", help="the rigged GLB that gets them (changed in place)")
    args = parser.parse_args()
    borrow(args.source, args.target, args.clips, args.replace, args.names)
