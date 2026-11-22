# Shortens one bone of a rigged GLB: its offset from its parent joint is scaled by a factor, at rest
# and in every clip, so what hangs on it comes closer (the Market Woman's head sits lower, on a
# shorter neck: `--bone Head --by 0.7`). The skin stretches or squeezes between that joint and its
# parent as the bones move; everything else stays as modelled.
#
#   python3 tools/assets/shorten_bone.py --bone Head --by 0.7 public/assets/units/pazarci.glb
from __future__ import annotations

import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from optimize import add_accessor, drop_unused, floats, read_glb, view_bytes, write_glb  # noqa: E402


def shorten(path: str, bone: str, by: float) -> None:
    doc, binary = read_glb(path)
    views = [view_bytes(doc, binary, i) for i in range(len(doc["bufferViews"]))]
    found = [i for i, n in enumerate(doc["nodes"]) if n.get("name") == bone]
    if not found:
        sys.exit(f"{path}: no bone called {bone}")
    node = found[0]
    rest = doc["nodes"][node].get("translation", [0, 0, 0])
    doc["nodes"][node]["translation"] = [v * by for v in rest]
    changed = 0
    for animation in doc.get("animations", []):
        for channel in animation["channels"]:
            if channel["target"].get("node") != node or channel["target"]["path"] != "translation":
                continue
            sampler = animation["samplers"][channel["sampler"]]
            values = floats(doc, views, sampler["output"])
            sampler["output"] = add_accessor(doc, views, values * by, "VEC3", bounds=False)
            changed += 1
    views = drop_unused(doc, views)
    write_glb(path, doc, views)
    print(f"{os.path.basename(path)}: {bone} at {by:g} of its length, at rest and in {changed} clip tracks")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bone", required=True)
    parser.add_argument("--by", type=float, required=True, help="the new length as a share of the old, e.g. 0.7")
    parser.add_argument("target")
    args = parser.parse_args()
    shorten(args.target, args.bone, args.by)
