// What the threats to the mahalle look like (see src/game/threats.ts). The seagull and the
// stray dog are built here in chunky low-poly shapes in the game's palette; the snatchers are
// the tea boy's model in a dark hoodie; the developer and his bulldozer are generated models
// (art/characters/muteahhit, art/props/kepce). Each is a Unit, so it moves, attacks and falls
// like everyone else; the gull flaps and the dog trots (animateThreat).

import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import type { ThreatModel } from "./game/threats.ts";
import { Unit } from "./unit.ts";

const matte = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true });
const mesh = (geometry: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geometry, matte(color));
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
};

// A seagull hovering at chest height, wings out; its wings are named so they can flap.
function seagull(): THREE.Group {
  const g = new THREE.Group();
  const body = mesh(new THREE.SphereGeometry(0.16, 8, 6), 0xf4f1ea, 0, 0.55, 0);
  body.scale.set(1, 0.8, 1.7);
  const head = mesh(new THREE.SphereGeometry(0.1, 8, 6), 0xf7f5ef, 0, 0.66, 0.2);
  const beak = mesh(new THREE.ConeGeometry(0.035, 0.12, 6), 0xe3b84a, 0, 0.64, 0.33);
  beak.rotation.x = Math.PI / 2;
  const eyes = [-0.05, 0.05].map((x) => mesh(new THREE.SphereGeometry(0.018, 6, 4), 0x2b2438, x, 0.69, 0.28));
  const tail = mesh(new THREE.ConeGeometry(0.08, 0.16, 4), 0x9aa1a8, 0, 0.56, -0.3);
  tail.rotation.x = -Math.PI / 2;
  const wing = (side: 1 | -1) => {
    const pivot = new THREE.Group();
    pivot.name = side > 0 ? "wingR" : "wingL";
    pivot.position.set(0.1 * side, 0.6, 0);
    const w = mesh(new THREE.BoxGeometry(0.42, 0.03, 0.2), 0xb9bec4, 0.21 * side, 0, 0);
    const tip = mesh(new THREE.BoxGeometry(0.12, 0.031, 0.16), 0x5c4f62, 0.38 * side, 0, -0.01);
    pivot.add(w, tip);
    return pivot;
  };
  // a little shadow-coloured stick under it: the bounding box stands on the tile like everyone else
  const leg = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.4, 4), 0xe3b84a, 0, 0.2, 0);
  g.add(body, head, beak, ...eyes, tail, wing(1), wing(-1), leg);
  return g;
}

// A standing stray in mustard and mauve, with the ear tag Istanbul's street dogs wear; its legs
// are named so they can trot.
function strayDog(): THREE.Group {
  const g = new THREE.Group();
  const fur = 0xd9c27a;
  const patch = 0x96707d;
  g.add(mesh(new THREE.BoxGeometry(0.26, 0.24, 0.62), fur, 0, 0.42, 0));
  g.add(mesh(new THREE.BoxGeometry(0.2, 0.12, 0.3), patch, 0, 0.53, -0.08)); // a mauve patch on the back
  g.add(mesh(new THREE.BoxGeometry(0.2, 0.08, 0.5), 0xefe6d2, 0, 0.32, 0)); // pale belly
  g.add(mesh(new THREE.BoxGeometry(0.22, 0.22, 0.24), fur, 0, 0.62, 0.38)); // head
  g.add(mesh(new THREE.BoxGeometry(0.13, 0.11, 0.16), 0xefe6d2, 0, 0.56, 0.55)); // snout
  g.add(mesh(new THREE.BoxGeometry(0.06, 0.05, 0.04), 0x3d3640, 0, 0.6, 0.63)); // nose
  for (const x of [-0.06, 0.06]) g.add(mesh(new THREE.BoxGeometry(0.03, 0.03, 0.02), 0x2b2438, x, 0.67, 0.5)); // eyes
  for (const x of [-1, 1]) {
    const ear = mesh(new THREE.BoxGeometry(0.06, 0.12, 0.1), patch, 0.1 * x, 0.72, 0.34);
    ear.rotation.z = 0.35 * x;
    g.add(ear);
  }
  g.add(mesh(new THREE.BoxGeometry(0.05, 0.06, 0.012), 0xe3c35a, 0.14, 0.66, 0.36)); // the ear tag
  const tail = mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.26, 5), fur, 0, 0.56, -0.38);
  tail.rotation.x = -0.9;
  g.add(tail);
  [
    [-0.08, 0.2],
    [0.08, 0.2],
    [-0.08, -0.2],
    [0.08, -0.2],
  ].forEach(([x, z], i) => {
    const hip = new THREE.Group();
    hip.name = `leg${i}`;
    hip.position.set(x, 0.32, z);
    hip.add(mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.32, 5), i < 2 ? fur : patch, 0, -0.16, 0));
    g.add(hip);
  });
  return g;
}

const asGltf = (scene: THREE.Group) => ({ scene, animations: [] }) as unknown as GLTF;
const tint = (unit: Unit, r: number, g: number, b: number) =>
  unit.root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if ((o as THREE.SkinnedMesh).isSkinnedMesh && m?.color) m.color.setRGB(r, g, b);
  });

// The loaded models the threats wear: the cast's, the developer (rigged like the cast) and
// his bulldozer (a still model).
export interface ThreatLooks {
  cast: Record<string, GLTF>;
  developer: GLTF;
  bulldozer: GLTF;
}

// The bulldozer's model has its scoop along +x; turned once to face the way everyone faces (+z).
export function facingForward(bulldozer: GLTF): GLTF {
  const g = new THREE.Group();
  const body = bulldozer.scene;
  body.rotation.y = -Math.PI / 2;
  g.add(body);
  return asGltf(g);
}

// One threat's model.
export function threatUnit(model: ThreatModel, height: number, looks: ThreatLooks): Unit {
  switch (model) {
    case "gull":
      return new Unit(asGltf(seagull()), height);
    case "dog":
      return new Unit(asGltf(strayDog()), height);
    case "bulldozer":
      return new Unit(looks.bulldozer, height);
    case "snatcher": {
      // the tea boy's lanky build in the dark of a hoodie
      const unit = new Unit(looks.cast.cayci, height);
      tint(unit, 0.34, 0.33, 0.42);
      return unit;
    }
    case "developer":
      return new Unit(looks.developer, height);
  }
}

// Every frame: the seagull beats its wings; the dog trots while it moves and stands still when not.
const lastAt = new WeakMap<Unit, THREE.Vector3>();
export function animateThreat(unit: Unit, model: ThreatModel, time: number): void {
  if (model === "gull") {
    const flap = Math.sin(time * 13 + unit.root.id) * 0.55;
    const right = unit.root.getObjectByName("wingR");
    const left = unit.root.getObjectByName("wingL");
    if (right) right.rotation.z = flap;
    if (left) left.rotation.z = -flap;
  } else if (model === "dog") {
    const at = unit.root.position;
    const before = lastAt.get(unit) ?? at.clone();
    const moving = before.distanceToSquared(at) > 1e-6;
    lastAt.set(unit, at.clone());
    for (let i = 0; i < 4; i++) {
      const leg = unit.root.getObjectByName(`leg${i}`);
      if (leg) leg.rotation.x = moving ? Math.sin(time * 14 + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.55 : 0;
    }
  }
}
