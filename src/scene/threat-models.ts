// What the threats to the mahalle look like (see src/game/threats.ts). The seagull and the
// stray dog are built here from rounded, smooth-shaded shapes in the game's palette; the snatchers are
// the tea boy's model in a dark hoodie; the developer and his bulldozer are generated models
// (art/characters/muteahhit, art/props/kepce). Each is a Unit, so it moves, attacks and falls
// like everyone else; the gull flaps and the dog trots (animateThreat).

import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import type { ThreatModel } from "../game/threats.ts";
import { Unit } from "./unit.ts";

const matte = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.88 });
const mesh = (geometry: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geometry, matte(color));
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
};
// a rounded blob: a sphere squashed to (sx, sy, sz)
const blob = (r: number, color: number, [sx, sy, sz]: [number, number, number], x = 0, y = 0, z = 0) => {
  const m = mesh(new THREE.SphereGeometry(r, 18, 12), color, x, y, z);
  m.scale.set(sx, sy, sz);
  return m;
};
// a capsule lying along z
const capsuleZ = (r: number, length: number, color: number, x = 0, y = 0, z = 0) => {
  const m = mesh(new THREE.CapsuleGeometry(r, length, 6, 14), color, x, y, z);
  m.rotation.x = Math.PI / 2;
  return m;
};

// Everything in one inner group named "bob", so the animation can lift it (the Unit moves its
// own body group for hits and leans).
function withBob(g: THREE.Group): THREE.Group {
  const bob = new THREE.Group();
  bob.name = "bob";
  bob.add(...g.children);
  g.add(bob);
  return g;
}

// A herring gull hovering at chest height: white with a pale grey back, wings in two parts
// (the outer part with its black tip flaps a beat behind), a yellow beak with the red spot,
// and its pink feet hanging. The wings are named so they can flap.
function seagull(): THREE.Group {
  const g = new THREE.Group();
  const white = 0xf7f5ef;
  const grey = 0xb3bcc4;
  g.add(capsuleZ(0.12, 0.22, white, 0, 0.55, 0)); // body
  g.add(blob(0.12, grey, [1, 0.5, 1.5], 0, 0.62, -0.02)); // the grey back
  g.add(blob(0.095, white, [1, 1, 1.05], 0, 0.67, 0.19)); // head
  const beak = mesh(new THREE.ConeGeometry(0.03, 0.13, 10), 0xf0c23a, 0, 0.655, 0.315);
  beak.rotation.x = Math.PI / 2;
  g.add(beak, blob(0.012, 0xd8453a, [1, 1, 1], 0, 0.643, 0.31)); // and its red spot
  for (const x of [-0.052, 0.052]) {
    g.add(blob(0.019, 0xf2d26a, [1, 1, 0.6], x, 0.69, 0.255)); // the pale eye ring
    g.add(blob(0.011, 0x2b2438, [1, 1, 1], x * 1.04, 0.69, 0.262));
  }
  const tail = mesh(new THREE.ConeGeometry(0.085, 0.18, 10), white, 0, 0.56, -0.3);
  tail.rotation.x = -Math.PI / 2;
  tail.scale.set(1, 1, 0.35);
  g.add(tail, blob(0.04, 0x3a3440, [1.6, 0.3, 0.8], 0, 0.565, -0.4)); // with a dark band
  // a wing: a rounded plank from the shoulder, and an outer part, tapering, with a black tip
  const wing = (side: 1 | -1) => {
    const pivot = new THREE.Group();
    pivot.name = side > 0 ? "wingR" : "wingL";
    pivot.position.set(0.09 * side, 0.6, 0);
    pivot.add(blob(0.2, grey, [1, 0.09, 0.55], 0.18 * side, 0, 0));
    const outer = new THREE.Group();
    outer.name = side > 0 ? "wingRtip" : "wingLtip";
    outer.position.set(0.34 * side, 0, -0.01);
    outer.add(blob(0.17, grey, [1, 0.08, 0.42], 0.13 * side, 0, -0.01));
    outer.add(blob(0.08, 0x2f2a35, [1.3, 0.1, 0.5], 0.27 * side, 0, -0.03)); // the black tip
    outer.add(blob(0.018, white, [1, 0.6, 1], 0.3 * side, 0.01, -0.03)); // a white spot on it
    pivot.add(outer);
    return pivot;
  };
  g.add(wing(1), wing(-1));
  // pink feet tucked under it, as a gull flies
  for (const x of [-0.04, 0.04]) {
    const leg = mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.1, 6), 0xe7a49a, x, 0.43, -0.12);
    leg.rotation.x = 0.9;
    g.add(leg, blob(0.03, 0xe7a49a, [1, 0.25, 1.3], x, 0.4, -0.17));
  }
  // an unseen point on the ground under it, so its box stands on the tile like everyone's and
  // it hovers at chest height
  const anchor = mesh(new THREE.SphereGeometry(0.01, 4, 2), 0xffffff, 0, 0, 0);
  (anchor.material as THREE.Material).visible = false;
  anchor.castShadow = false;
  g.add(anchor);
  return withBob(g);
}

// An Istanbul street dog: a big, friendly-looking stray, tan with a darker saddle, a cream
// chest and muzzle, floppy ears, the yellow ear tag the city's strays wear, and a curled tail.
// Its legs and tail are named so it can trot and wag.
function strayDog(): THREE.Group {
  const g = new THREE.Group();
  const fur = 0xd6b277;
  const dark = 0x8c6a52;
  const cream = 0xf1e6cf;
  g.add(capsuleZ(0.155, 0.36, fur, 0, 0.36, -0.02)); // body
  g.add(blob(0.16, dark, [0.95, 0.45, 1.5], 0, 0.455, -0.08)); // the darker saddle
  g.add(blob(0.13, cream, [0.9, 1, 0.9], 0, 0.34, 0.2)); // chest
  const head = new THREE.Group();
  head.name = "head";
  head.position.set(0, 0.53, 0.3);
  head.add(blob(0.13, fur, [1, 0.95, 1], 0, 0.04, 0.02));
  head.add(capsuleZ(0.065, 0.08, cream, 0, -0.02, 0.14)); // muzzle
  head.add(blob(0.03, 0x2f2a35, [1.2, 0.85, 0.8], 0, 0.005, 0.235)); // nose
  for (const x of [-1, 1]) {
    head.add(blob(0.022, 0x2b2438, [1, 1, 0.6], 0.055 * x, 0.08, 0.115)); // eyes
    head.add(blob(0.012, 0xffffff, [1, 1, 0.6], 0.06 * x, 0.088, 0.127)); // a shine in them
    const ear = blob(0.08, dark, [0.45, 1, 0.75], 0.12 * x, 0.06, -0.01); // floppy ears
    ear.rotation.z = 0.5 * x;
    head.add(ear);
  }
  const tag = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 14), 0xf0c23a, 0.16, -0.02, 0.0);
  tag.rotation.z = Math.PI / 2;
  head.add(tag); // the ear tag
  g.add(head);
  // a tail curled up over the back
  const tail = new THREE.Group();
  tail.name = "tail";
  tail.position.set(0, 0.44, -0.3);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.1, -0.08),
    new THREE.Vector3(0, 0.2, -0.04),
    new THREE.Vector3(0, 0.22, 0.04),
  ]);
  tail.add(mesh(new THREE.TubeGeometry(curve, 12, 0.03, 8), fur));
  g.add(tail);
  [
    [-0.085, 0.17],
    [0.085, 0.17],
    [-0.085, -0.2],
    [0.085, -0.2],
  ].forEach(([x, z], i) => {
    const hip = new THREE.Group();
    hip.name = `leg${i}`;
    hip.position.set(x, 0.27, z);
    hip.add(mesh(new THREE.CapsuleGeometry(0.05, 0.12, 4, 10), i < 2 ? fur : dark, 0, -0.11, 0));
    hip.add(blob(0.055, cream, [1, 0.6, 1.25], 0, -0.235, 0.02)); // paw
    g.add(hip);
  });
  return withBob(g);
}

const asGltf = (scene: THREE.Group) => ({ scene, animations: [] }) as unknown as GLTF;
let gullModel: GLTF | undefined;
let dogModel: GLTF | undefined;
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
    // built once and copied like a loaded model: the copies share its shapes (a new build per
    // gull or dog was never freed, as a unit keeps its body's geometry)
    case "gull":
      return new Unit((gullModel ??= asGltf(seagull())), height);
    case "dog":
      return new Unit((dogModel ??= asGltf(strayDog())), height);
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
  const beat = time + unit.root.id;
  if (model === "gull") {
    // the wings beat, the outer part a little behind, and the body rises with each stroke
    const flap = Math.sin(beat * 11) * 0.6;
    const tip = Math.sin(beat * 11 - 0.7) * 0.45;
    for (const [name, side] of [
      ["wingR", 1],
      ["wingL", -1],
    ] as const) {
      const wing = unit.root.getObjectByName(name);
      const outer = unit.root.getObjectByName(`${name}tip`);
      if (wing) wing.rotation.z = flap * side;
      if (outer) outer.rotation.z = tip * side;
    }
    const bob = unit.root.getObjectByName("bob");
    if (bob) bob.position.y = Math.sin(beat * 11 + Math.PI / 2) * 0.03;
  } else if (model === "dog") {
    const at = unit.root.position;
    const before = lastAt.get(unit) ?? at.clone();
    const moving = before.distanceToSquared(at) > 1e-6;
    lastAt.set(unit, at.clone());
    for (let i = 0; i < 4; i++) {
      const leg = unit.root.getObjectByName(`leg${i}`);
      if (leg) leg.rotation.x = moving ? Math.sin(beat * 14 + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.6 : 0;
    }
    const tail = unit.root.getObjectByName("tail");
    if (tail) tail.rotation.y = Math.sin(beat * (moving ? 16 : 9)) * 0.45; // wagging
    const head = unit.root.getObjectByName("head");
    if (head) head.rotation.x = moving ? Math.sin(beat * 14) * 0.06 : Math.sin(beat * 2.2) * 0.05; // a nod as it trots, a sniff when still
    const bob = unit.root.getObjectByName("bob");
    if (bob) bob.position.y = moving ? Math.abs(Math.sin(beat * 14)) * 0.02 : 0;
  }
}
