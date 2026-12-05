// Low-poly pieces that specials are made of, in the look of the street: hand-painted low poly,
// soft facets, nothing with a sharp corner. Dust puffs (a few round blobs heaped together),
// pebbles, mint leaves, water drops, flat puddles and splats, coals, and small glowing motes
// in a special's colour.
//
// Every shape and paint is made once and shared (userData.keep: nothing that uses one frees
// it), so an effect costs no new shader and nothing new on the graphics card, only the copies'
// places. They shrink away rather than fade, so the paints stay solid (no see-through sorting)
// except the wet ones (puddles, splats).

import * as THREE from "three";

const keep = <T extends { userData: Record<string, unknown> }>(thing: T): T => {
  thing.userData.keep = true;
  return thing;
};

// a round blob with soft facets: puffs, pebbles, drops, coals and motes are all this, scaled
export const BLOB = keep(new THREE.IcosahedronGeometry(1, 1));

const paint = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) =>
  keep(new THREE.MeshStandardMaterial({ color, roughness: 0.95, flatShading: true, ...extra }));

export const PAINT = {
  dust: paint(0xeae2d3),
  stone: paint(0x9a9096),
  leaf: paint(0x74c26a, { side: THREE.DoubleSide }),
  water: paint(0xa9daef, { roughness: 0.3 }),
  steam: paint(0xfbf8f2),
  coal: paint(0x3b2c28, { emissive: 0xff6a20, emissiveIntensity: 0.9 }),
  wet: paint(0x41545f, { transparent: true, opacity: 0.42, depthWrite: false }),
};

// a special's colour, pastel, glowing a little: motes and coloured puffs
const motes = new Map<number, THREE.MeshStandardMaterial>();
export function motePaint(color: number): THREE.MeshStandardMaterial {
  let m = motes.get(color);
  if (!m) {
    m = paint(new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.35).getHex(), {
      emissive: color,
      emissiveIntensity: 0.4,
    });
    motes.set(color, m);
  }
  return m;
}

// a splat's paint: its colour, a little see-through, as juice is
const splats = new Map<number, THREE.MeshStandardMaterial>();
export function splatPaint(color: number): THREE.MeshStandardMaterial {
  let m = splats.get(color);
  if (!m) {
    m = paint(color, { transparent: true, opacity: 0.85, depthWrite: false, roughness: 0.4 });
    splats.set(color, m);
  }
  return m;
}

// A dust puff: three soft blobs heaped together, about a fifth of a tile across at scale 1.
const PUFF_BLOBS: [number, number, number, number][] = [
  [0, 0.06, 0, 0.09],
  [0.08, 0.04, 0.02, 0.07],
  [-0.06, 0.035, -0.03, 0.065],
];
export function puff(material: THREE.Material = PAINT.dust): THREE.Group {
  const g = new THREE.Group();
  for (const [x, y, z, r] of PUFF_BLOBS) {
    const m = new THREE.Mesh(BLOB, material);
    m.position.set(x, y, z);
    m.scale.setScalar(r);
    g.add(m);
  }
  g.rotation.y = Math.random() * Math.PI * 2;
  return g;
}

export function pebble(size = 0.04): THREE.Mesh {
  const m = new THREE.Mesh(BLOB, PAINT.stone);
  m.scale.set(size, size * (0.6 + Math.random() * 0.2), size * (0.8 + Math.random() * 0.3));
  m.castShadow = true;
  return m;
}

export function drop(): THREE.Mesh {
  const m = new THREE.Mesh(BLOB, PAINT.water);
  m.scale.set(0.024, 0.036, 0.024);
  return m;
}

export function coal(): THREE.Mesh {
  const m = new THREE.Mesh(BLOB, PAINT.coal);
  const s = 0.045 + Math.random() * 0.03;
  m.scale.set(s, s * 0.6, s * 0.85);
  return m;
}

export function mote(color: number, size = 0.035): THREE.Mesh {
  const m = new THREE.Mesh(BLOB, motePaint(color));
  m.scale.setScalar(size);
  return m;
}

// A mint leaf: a flat low-poly leaf with rounded ends, folded a little along its vein.
const LEAF = (() => {
  const s = new THREE.Shape();
  s.moveTo(0, -1);
  s.quadraticCurveTo(0.7, -0.35, 0.18, 0.85);
  s.quadraticCurveTo(0, 1.05, -0.18, 0.85);
  s.quadraticCurveTo(-0.7, -0.35, 0, -1);
  const g = new THREE.ShapeGeometry(s, 3);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.abs(p.getX(i)) * 0.35); // the fold
  g.computeVertexNormals();
  g.scale(0.055, 0.055, 0.055);
  return keep(g);
})();
export function leaf(): THREE.Mesh {
  return new THREE.Mesh(LEAF, PAINT.leaf);
}

// Flat blobs lying on the ground (puddles, splats): a few uneven shapes with rounded edges,
// one tile across at scale 1.
const BLOBS_FLAT = [0, 1, 2].map((v) => {
  let seed = 17 + v * 31;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const n = 9;
  const pts = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const r = 0.42 + rand() * 0.12;
    return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r);
  });
  const s = new THREE.Shape();
  const mid = (a: THREE.Vector2, b: THREE.Vector2) => a.clone().add(b).multiplyScalar(0.5);
  s.moveTo(...(mid(pts[n - 1], pts[0]).toArray() as [number, number]));
  for (let i = 0; i < n; i++) {
    const m = mid(pts[i], pts[(i + 1) % n]);
    s.quadraticCurveTo(pts[i].x, pts[i].y, m.x, m.y);
  }
  const g = new THREE.ShapeGeometry(s, 2);
  g.rotateX(-Math.PI / 2);
  return keep(g);
});
export function flatBlob(material: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(BLOBS_FLAT[Math.floor(Math.random() * BLOBS_FLAT.length)], material);
  m.rotation.y = Math.random() * Math.PI * 2;
  m.renderOrder = 2;
  return m;
}

// One of each, for the warm-up to build their shaders while the game loads.
export function samples(): THREE.Object3D[] {
  return [
    puff(),
    pebble(),
    drop(),
    coal(),
    mote(0xffffff),
    leaf(),
    flatBlob(PAINT.wet),
    flatBlob(splatPaint(0xffffff)),
  ];
}
