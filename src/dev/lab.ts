// Dev only: measures how a character's held props sit against its own body through every clip,
// so grips can be judged by numbers as well as by eye. For each clip it holds a dozen moments,
// bakes the posed skin into plain triangles, and counts how many sample points of each held
// prop are inside the body (a point is inside when rays to both sides cross the skin an odd
// number of times). Inside the hand that grips it is fine (that's the grip); inside anything
// else is a clash. Run from the console: `await game.lab.clash("anne")`.

import * as THREE from "three";
import type { Unit } from "../scene/unit.ts";

const CLIPS = ["idle", "move", "attack", "attack2", "special", "point", "hit", "hit2", "victory"];

interface Baked {
  tris: Float32Array; // 9 numbers per triangle
  grid: Map<string, number[]>; // triangles by their y/z cell, for rays along x
  cell: number;
}

function bake(unit: Unit): Baked {
  const v = new THREE.Vector3();
  const out: number[] = [];
  unit.root.updateMatrixWorld(true);
  unit.root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh || !mesh.visible) return;
    const geometry = mesh.geometry;
    const count = geometry.getAttribute("position").count;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);
      pos.set([v.x, v.y, v.z], i * 3);
    }
    const index = geometry.index;
    const n = index ? index.count : count;
    for (let i = 0; i < n; i++) {
      const k = index ? index.getX(i) : i;
      out.push(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]);
    }
  });
  const tris = new Float32Array(out);
  const cell = 0.02;
  const grid = new Map<string, number[]>();
  for (let t = 0; t < tris.length / 9; t++) {
    const ys = [tris[t * 9 + 1], tris[t * 9 + 4], tris[t * 9 + 7]];
    const zs = [tris[t * 9 + 2], tris[t * 9 + 5], tris[t * 9 + 8]];
    for (let y = Math.floor(Math.min(...ys) / cell); y <= Math.floor(Math.max(...ys) / cell); y++)
      for (let z = Math.floor(Math.min(...zs) / cell); z <= Math.floor(Math.max(...zs) / cell); z++) {
        const key = `${y},${z}`;
        const list = grid.get(key);
        if (list) list.push(t);
        else grid.set(key, [t]);
      }
  }
  return { tris, grid, cell };
}

// crossings of the ray from p along +x (dir 1) or -x (dir -1) with the baked skin
function crossings(b: Baked, p: THREE.Vector3, dir: 1 | -1): number {
  const list = b.grid.get(`${Math.floor(p.y / b.cell)},${Math.floor(p.z / b.cell)}`) ?? [];
  let hits = 0;
  for (const t of list) {
    const o = t * 9;
    const [ay, az, by, bz, cy, cz] = [
      b.tris[o + 1],
      b.tris[o + 2],
      b.tris[o + 4],
      b.tris[o + 5],
      b.tris[o + 7],
      b.tris[o + 8],
    ];
    // barycentric in the y/z plane
    const d = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    if (Math.abs(d) < 1e-12) continue;
    const u = ((p.y - ay) * (cz - az) - (p.z - az) * (cy - ay)) / d;
    const w = ((by - ay) * (p.z - az) - (bz - az) * (p.y - ay)) / d;
    if (u < 0 || w < 0 || u + w > 1) continue;
    const x = b.tris[o] + u * (b.tris[o + 3] - b.tris[o]) + w * (b.tris[o + 6] - b.tris[o]);
    if ((x - p.x) * dir > 0) hits++;
  }
  return hits;
}

// a few dozen points spread over each held prop's surface, in its own space
interface Part {
  name: string; // the bone that holds it
  label: string;
  mesh: THREE.Mesh;
  points: THREE.Vector3[];
}
function samples(unit: Unit): Part[] {
  const out: Part[] = [];
  unit.root.traverse((o) => {
    if (!o.userData.held) return;
    o.traverse((m) => {
      const mesh = m as THREE.Mesh;
      if (!mesh.isMesh || (mesh as THREE.SkinnedMesh).isSkinnedMesh) return;
      const pos = mesh.geometry.getAttribute("position");
      const step = Math.max(1, Math.floor(pos.count / 40));
      const points: THREE.Vector3[] = [];
      for (let i = 0; i < pos.count; i += step) points.push(new THREE.Vector3().fromBufferAttribute(pos, i));
      out.push({ name: `${o.userData.held}`, mesh, points, label: `${o.userData.held}:${o.userData.label ?? "prop"}` });
    });
  });
  return out;
}

// where the hand holds (between the wrist and the middle finger's first knuckle)
function gripPoint(unit: Unit, bone: string): THREE.Vector3 | undefined {
  if (bone === "Head") return undefined;
  const side = bone.replace("Hand", "");
  const wrist = unit.root.getObjectByName(`${side}Hand`)?.getWorldPosition(new THREE.Vector3());
  const middle = unit.root.getObjectByName(`${side}HandMiddle1`)?.getWorldPosition(new THREE.Vector3());
  return wrist && middle ? wrist.lerp(middle, 0.6) : wrist;
}

export interface ClashRow {
  clip: string;
  worst: number; // the largest share of a prop's points inside the body at any moment, 0..1
  at: number; // when, in seconds into the clip
  prop: string; // which one (bone:label)
}

export async function clash(unit: Unit, moments = 12): Promise<ClashRow[]> {
  const rows: ClashRow[] = [];
  const parts = samples(unit);
  const p = new THREE.Vector3();
  for (const clip of CLIPS) {
    if (!unit.has(clip)) continue;
    const length = unit.duration(clip);
    let worst = 0;
    let at = 0;
    let prop = "";
    for (let i = 0; i < moments; i++) {
      const t = (length * i) / (moments - 1);
      unit.pose(clip, t);
      const baked = bake(unit);
      for (const part of parts) {
        part.mesh.updateWorldMatrix(true, false);
        const grip = gripPoint(unit, part.name);
        let inside = 0;
        for (const local of part.points) {
          p.copy(local).applyMatrix4(part.mesh.matrixWorld);
          if (grip && p.distanceTo(grip) < 0.075) continue; // in the gripping hand
          if (crossings(baked, p, 1) % 2 === 1 && crossings(baked, p, -1) % 2 === 1) inside++;
        }
        const share = inside / part.points.length;
        if (share > worst) [worst, at, prop] = [share, t, part.label];
      }
      await new Promise((r) => setTimeout(r, 0)); // let the page breathe
    }
    rows.push({ clip, worst: Math.round(worst * 100) / 100, at: Math.round(at * 100) / 100, prop });
  }
  return rows;
}

// Pictures of characters at given moments of given clips, with what they hold, on a sheet over
// the page (dev only): `game.lab.shots([["tupcu", "idle", 0.5], ["tupcu", "hit2", 0.25, "side"]])`.
// Views: front (three-quarter), side, back, game (from above, as the board camera sees them),
// and close up at the shoulders (high) or the hands (low).
export async function shots(
  make: (id: string) => Unit,
  list: [string | (() => Unit), string, number, string?][],
  width = 195,
  height = 260,
): Promise<number> {
  const host = document.createElement("div");
  host.id = "lab-shots";
  host.style.cssText =
    "position:fixed;inset:0;z-index:99999;background:#fff;display:flex;flex-wrap:wrap;gap:3px;align-content:flex-start;overflow:auto";
  document.getElementById("lab-shots")?.remove();
  document.body.append(host);
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(width, height);
  const views: Record<string, THREE.Vector3> = {
    front: new THREE.Vector3(1.1, 0.9, 2.4),
    side: new THREE.Vector3(2.6, 0.9, 0.6),
    back: new THREE.Vector3(1.2, 1.0, -2.4),
    game: new THREE.Vector3(0.3, 2.2, 2.0),
    high: new THREE.Vector3(0.5, 0.95, 1.1),
    low: new THREE.Vector3(0.7, 0.55, 1.1),
  };
  const looks: Record<string, number> = { high: 0.82, low: 0.45 };
  for (const [id, clip, at, view = "front"] of list) {
    const unit = typeof id === "string" ? make(id) : id();
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xdfe6dc);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x667766, 2.4));
    const sun = new THREE.DirectionalLight(0xffffff, 1.2);
    sun.position.set(2, 4, 3);
    scene.add(sun, unit.root);
    unit.root.position.set(0, 0, 0);
    unit.root.rotation.y = 0;
    unit.play(clip, 1);
    for (let t = 0; t < at; t += 1 / 60) unit.update(1 / 60);
    unit.update(0);
    const h = unit.height;
    const camera = new THREE.PerspectiveCamera(30, width / height, 0.05, 30);
    camera.position.copy((views[view] ?? views.front).clone().multiplyScalar(h * 0.95));
    camera.lookAt(0, h * (looks[view] ?? 0.5), 0);
    renderer.render(scene, camera);
    const figure = document.createElement("figure");
    figure.style.cssText = "margin:0;font:11px system-ui";
    const img = new Image();
    img.src = renderer.domElement.toDataURL();
    figure.append(img, document.createElement("br"), `${typeof id === "string" ? id : "try"} ${clip}@${at} ${view}`);
    host.append(figure);
    unit.dispose();
  }
  renderer.dispose();
  scrollTo(0, 1);
  scrollTo(0, 0);
  return list.length;
}
