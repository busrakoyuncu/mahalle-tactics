// Small things the characters throw, made in code in the game's matte pastel look: clothes
// pegs, simits, a football, sugar cubes, sunflower seeds, hard candies, tavla checkers, the
// muhtar's stamp, stuffed mussels, roast chestnuts, nuts and bolts, roasted chickpeas, tea
// glasses, the slipper, a ball of yarn, a lemon, a crate of tomatoes, hot coals. What the
// characters carry. Plus a few effect shapes.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Projectile } from "./cast.ts";

const matte = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra });
const M = {
  wood: matte(0xd9b98a),
  cream: matte(0xf2e8d2),
  simit: matte(0xb7773f),
  sesame: matte(0xf1dfae),
  white: matte(0xf4f1ea),
  plum: matte(0x5c4f62),
  sugar: matte(0xfbf8f2),
  seed: matte(0x4f4650),
  seedStripe: matte(0xd8d0c6),
  coral: matte(0xc86e6f),
  mustard: matte(0xe3c66a),
  teal: matte(0x0c85af),
  mauve: matte(0x96707d),
  lilac: matte(0xb7a2c9),
  tea: new THREE.MeshStandardMaterial({ color: 0xb4482f, roughness: 0.3, transparent: true, opacity: 0.92 }),
  glass: new THREE.MeshStandardMaterial({ color: 0xf6f2f0, roughness: 0.15, transparent: true, opacity: 0.45 }),
  dark: matte(0x4a4250),
};
// shared by every thrown thing: kept when one of them goes (combat.ts discard), or the next throw
// would build its shader again
for (const m of Object.values(M)) m.userData.keep = true;

function group(...meshes: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  g.add(...meshes);
  g.traverse((o) => (o.castShadow = true));
  return g;
}

function mesh(geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  return m;
}

function simit(radius: number): THREE.Group {
  const ring = mesh(new THREE.TorusGeometry(radius, radius * 0.38, 8, 18), M.simit);
  const seeds = new THREE.InstancedMesh(new THREE.SphereGeometry(radius * 0.07, 4, 3), M.sesame, 26);
  const m = new THREE.Matrix4();
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    const b = ((i * 7) % 5) / 5 - 0.4;
    m.makeTranslation(Math.cos(a) * (radius + Math.cos(b) * radius * 0.36), Math.sin(a) * (radius + Math.cos(b) * radius * 0.36), Math.sin(b) * radius * 0.36 + radius * 0.06);
    seeds.setMatrixAt(i, m);
  }
  return group(ring, seeds);
}

function football(radius: number): THREE.Group {
  const geometry = new THREE.IcosahedronGeometry(radius, 1); // already one vertex per face corner
  const colors: number[] = [];
  const position = geometry.getAttribute("position");
  for (let i = 0; i < position.count; i += 3) {
    const dark = (i / 3) % 5 === 0;
    for (let k = 0; k < 3; k++) colors.push(...(dark ? [0.36, 0.31, 0.38] : [0.96, 0.95, 0.92]));
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return group(mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, flatShading: true })));
}

function teaGlass(): THREE.Group {
  const profile = [
    [0.0, 0.0], [0.028, 0.0], [0.03, 0.01], [0.022, 0.05], [0.02, 0.06], [0.026, 0.085], [0.032, 0.11],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const glass = mesh(new THREE.LatheGeometry(profile, 14), M.glass);
  const teaProfile = profile.slice(0, 6).map((v) => new THREE.Vector2(v.x * 0.9, v.y));
  const tea = mesh(new THREE.LatheGeometry(teaProfile, 14), M.tea);
  const saucer = mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.008, 16), M.cream, 0, -0.004, 0);
  return group(saucer, tea, glass);
}

export function slipper(length = 0.24): THREE.Group {
  const sole = mesh(new THREE.CapsuleGeometry(length * 0.22, length * 0.56, 4, 12), M.coral);
  sole.rotation.x = Math.PI / 2;
  sole.scale.set(1, 1, 0.32);
  const strap = mesh(new THREE.TorusGeometry(length * 0.2, length * 0.07, 6, 12, Math.PI), M.coral, 0, length * 0.03, length * 0.12);
  strap.rotation.y = Math.PI / 2;
  strap.rotation.z = Math.PI / 2;
  strap.scale.set(1, 1, 1.4);
  return group(sole, strap);
}

export function yarnBall(radius = 0.13): THREE.Group {
  const ball = mesh(new THREE.SphereGeometry(radius, 14, 10), M.lilac);
  const wraps = [0, 1, 2, 3].map((i) => {
    const w = mesh(new THREE.TorusGeometry(radius * 1.01, radius * 0.06, 4, 24), matte(0x9d86b5));
    w.rotation.set(i * 0.8, i * 1.3, 0);
    return w;
  });
  const tail = mesh(new THREE.CylinderGeometry(0.008, 0.008, radius * 1.6, 4), M.lilac, radius * 0.9, -radius * 0.5, 0);
  tail.rotation.z = 0.8;
  return group(ball, ...wraps, tail);
}

// The thing a basic attack throws.
export function projectile(kind: Projectile): THREE.Group {
  switch (kind) {
    case "peg": {
      const a = mesh(new THREE.BoxGeometry(0.022, 0.13, 0.03), M.wood, -0.013, 0, 0);
      const b = mesh(new THREE.BoxGeometry(0.022, 0.13, 0.03), M.wood, 0.013, 0, 0);
      const spring = mesh(new THREE.TorusGeometry(0.02, 0.006, 4, 10), M.dark, 0, 0.01, 0);
      spring.rotation.y = Math.PI / 2;
      return group(a, b, spring);
    }
    case "simit":
      return simit(0.07);
    case "ball":
      return football(0.11);
    case "sugar":
      return group(mesh(new THREE.BoxGeometry(0.06, 0.06, 0.06), M.sugar));
    case "seed": {
      const g = new THREE.Group();
      for (let i = 0; i < 3; i++) {
        const s = mesh(new THREE.SphereGeometry(0.022, 6, 4), i === 1 ? M.seedStripe : M.seed, (i - 1) * 0.04, (i % 2) * 0.02, 0);
        s.scale.set(0.6, 1, 0.35);
        g.add(s);
      }
      return group(g);
    }
    case "candy": {
      const body = mesh(new THREE.SphereGeometry(0.04, 10, 8), [M.coral, M.mustard, M.teal][Math.floor(Math.random() * 3)]);
      body.scale.set(1.3, 1, 1);
      const left = mesh(new THREE.ConeGeometry(0.025, 0.04, 6), M.cream, -0.065, 0, 0);
      left.rotation.z = -Math.PI / 2;
      const right = mesh(new THREE.ConeGeometry(0.025, 0.04, 6), M.cream, 0.065, 0, 0);
      right.rotation.z = Math.PI / 2;
      return group(body, left, right);
    }
    case "checker": {
      const disc = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.022, 16), Math.random() > 0.5 ? M.cream : M.mauve);
      disc.rotation.x = Math.PI / 2;
      return group(disc);
    }
    case "stamp": {
      const handle = mesh(new THREE.SphereGeometry(0.035, 8, 6), M.wood, 0, 0.07, 0);
      const neck = mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.06, 8), M.wood, 0, 0.035, 0);
      const base = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.025, 12), M.teal, 0, 0, 0);
      return group(handle, neck, base);
    }
    case "mussel": {
      // a dark shell, half open, the rice and a lemon slice showing
      const shell = mesh(new THREE.SphereGeometry(0.05, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), matte(0x3d3a4a, { side: THREE.DoubleSide }));
      shell.scale.set(1, 0.5, 0.62);
      shell.rotation.x = Math.PI;
      const rice = mesh(new THREE.SphereGeometry(0.044, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), matte(0xd9a066));
      rice.scale.set(1, 0.38, 0.56);
      const lemon = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.006, 10), matte(0xf2d33c), 0.012, 0.016, 0);
      return group(shell, rice, lemon);
    }
    case "chestnut": {
      const nut = mesh(new THREE.SphereGeometry(0.035, 8, 6), matte(0x7a4428));
      nut.scale.set(1, 0.85, 0.8);
      const cut = mesh(new THREE.BoxGeometry(0.05, 0.008, 0.012), matte(0xe8c48a), 0, 0.028, 0);
      return group(nut, cut);
    }
    case "nut": {
      const nut = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.022, 6), matte(0x8a8794, { roughness: 0.5, metalness: 0.3 }));
      const bolt = mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.09, 6), matte(0x9d97a3, { roughness: 0.5, metalness: 0.3 }), 0, 0.02, 0);
      nut.rotation.x = 0.4;
      return group(nut, bolt);
    }
    case "leblebi": {
      const g = new THREE.Group();
      for (let i = 0; i < 3; i++) g.add(mesh(new THREE.SphereGeometry(0.018, 6, 5), matte(0xe9cf8e), (i - 1) * 0.026, (i % 2) * 0.016, 0));
      return group(g);
    }
  }
}

// One fat tomato, shown off in the Market Woman's fingers.
export function tomato(radius = 0.05): THREE.Group {
  const body = mesh(new THREE.SphereGeometry(radius, 12, 9), matte(0xd0473a));
  body.scale.set(1, 0.85, 1);
  const leaves = mesh(new THREE.ConeGeometry(radius * 0.55, radius * 0.25, 5), matte(0x6f9a5a), 0, radius * 0.9, 0);
  return group(body, leaves);
}

// The Mussel Seller's lemon, thrown whole.
export function lemon(): THREE.Group {
  const body = mesh(new THREE.SphereGeometry(0.075, 12, 9), matte(0xf2d33c));
  body.scale.set(1.25, 1, 1);
  const tip = mesh(new THREE.ConeGeometry(0.02, 0.03, 6), matte(0xe3c032), 0.1, 0, 0);
  tip.rotation.z = -Math.PI / 2;
  const leaf = mesh(new THREE.SphereGeometry(0.03, 6, 4), matte(0x7fa86a), -0.08, 0.04, 0);
  leaf.scale.set(1.4, 0.3, 0.7);
  return group(body, tip, leaf);
}

// The Market Woman's crate of tomatoes, thrown at a group.
export function tomatoCrate(): THREE.Group {
  const slat = matte(0xc89a60);
  const parts: THREE.Object3D[] = [mesh(new THREE.BoxGeometry(0.26, 0.02, 0.18), slat, 0, -0.06, 0)];
  for (const [x, z, w, d] of [[0, 0.09, 0.26, 0.015], [0, -0.09, 0.26, 0.015], [0.13, 0, 0.015, 0.18], [-0.13, 0, 0.015, 0.18]]) {
    parts.push(mesh(new THREE.BoxGeometry(w, 0.1, d), slat, x, -0.02, z));
  }
  const red = matte(0xd0473a);
  for (let i = 0; i < 6; i++) parts.push(mesh(new THREE.SphereGeometry(0.045, 8, 6), red, ((i % 3) - 1) * 0.075, 0.03 + (i % 2) * 0.015, (Math.floor(i / 3) - 0.5) * 0.075));
  return group(...parts);
}

// A handful of the Corn Seller's hot coals, glowing.
export function coals(): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const c = mesh(new THREE.DodecahedronGeometry(0.03 + (i % 3) * 0.008, 0), matte(0xe0662e, { emissive: 0xc0401c, emissiveIntensity: 0.8 }), ((i % 3) - 1) * 0.04, (i % 2) * 0.03, (Math.floor(i / 3) - 0.5) * 0.04);
    g.add(c);
  }
  return group(g);
}

export const bigSimit = () => simit(0.24);
export const bigBall = () => football(0.17);
export const tea = () => teaGlass();

// A soft round dot for sparks and splashes.
let dot: THREE.CanvasTexture | undefined;
export function dotTexture(): THREE.CanvasTexture {
  if (dot) return dot;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.45, "rgba(255,255,255,0.85)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  dot = new THREE.CanvasTexture(c);
  return dot;
}

// ---- hit effects, drawn like the comic words: crisp shapes with a dark outline ------------

// A cartoon dust cloud: a few overlapping round puffs in warm cream, a soft taupe edge and a
// little shade along the bottom, for a landing.
export function puffTexture(): THREE.CanvasTexture {
  return drawn("puff", 96, (ctx, s) => {
    const puffs: [number, number, number][] = [
      [0.3, 0.64, 0.15],
      [0.5, 0.58, 0.22],
      [0.4, 0.42, 0.17],
      [0.62, 0.44, 0.15],
      [0.72, 0.64, 0.15],
    ];
    const shape = (grow: number) => {
      ctx.beginPath();
      for (const [x, y, r] of puffs) {
        ctx.moveTo(x * s + r * s + grow, y * s);
        ctx.arc(x * s, y * s, r * s + grow, 0, Math.PI * 2);
      }
    };
    shape(3);
    ctx.fillStyle = "#a89880";
    ctx.fill();
    shape(0);
    const fill = ctx.createLinearGradient(0, s * 0.25, 0, s * 0.82);
    fill.addColorStop(0, "#fbf6ec");
    fill.addColorStop(1, "#e2d6c2");
    ctx.fillStyle = fill;
    ctx.fill();
  });
}

const effectTextures = new Map<string, THREE.CanvasTexture>();
function drawn(key: string, size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void): THREE.CanvasTexture {
  const cached = effectTextures.get(key);
  if (cached) return cached;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  draw(ctx, size);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  effectTextures.set(key, texture);
  return texture;
}

function starPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, points: number, outer: number, inner: number, jitter: number[]): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = (i % 2 ? inner : outer) * (jitter[i % jitter.length] ?? 1);
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  ctx.closePath();
}

// A comic impact: a jagged starburst, white with a plum outline, or the special's colour with a
// white core.
export function impactTexture(color?: number): THREE.CanvasTexture {
  const fill = color === undefined ? "#fffaf0" : `#${color.toString(16).padStart(6, "0")}`;
  return drawn(`impact-${fill}`, 128, (ctx, s) => {
    const jitter = [1, 0.82, 1.08, 0.9, 0.96, 1.12, 0.86, 1, 1.04, 0.88];
    starPath(ctx, s / 2, s / 2, 9, s * 0.44, s * 0.2, jitter);
    ctx.fillStyle = fill;
    ctx.strokeStyle = "#4a3f50";
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.fill();
    if (color !== undefined) {
      starPath(ctx, s / 2, s / 2, 9, s * 0.25, s * 0.12, jitter);
      ctx.fillStyle = "#fffaf0";
      ctx.fill();
    }
  });
}

// A speed line flying out of an impact (drawn pointing right).
export function streakTexture(): THREE.CanvasTexture {
  return drawn("streak", 64, (ctx, s) => {
    ctx.beginPath();
    ctx.moveTo(s * 0.08, s / 2);
    ctx.lineTo(s * 0.92, s / 2 - s * 0.07);
    ctx.lineTo(s * 0.92, s / 2 + s * 0.07);
    ctx.closePath();
    ctx.fillStyle = "#fffaf0";
    ctx.strokeStyle = "#4a3f50";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fill();
  });
}

// A plus sign for healing, and a four-point twinkle for casting.
export function plusTexture(): THREE.CanvasTexture {
  return drawn("plus", 64, (ctx, s) => {
    const w = s * 0.18;
    const l = s * 0.36;
    ctx.beginPath();
    ctx.roundRect(s / 2 - w, s / 2 - l, w * 2, l * 2, w * 0.6);
    ctx.roundRect(s / 2 - l, s / 2 - w, l * 2, w * 2, w * 0.6);
    ctx.fillStyle = "#8fd0a0";
    ctx.strokeStyle = "#2f5a39";
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fill();
  });
}

export function twinkleTexture(color: number): THREE.CanvasTexture {
  const fill = `#${color.toString(16).padStart(6, "0")}`;
  return drawn(`twinkle-${fill}`, 64, (ctx, s) => {
    starPath(ctx, s / 2, s / 2, 4, s * 0.44, s * 0.1, [1]);
    ctx.fillStyle = fill;
    ctx.strokeStyle = "#4a3f50";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fill();
  });
}

// The circle a special is cast from, laid on the ground under the caster: two rings with a
// row of diamonds between them and four little stars, white with a plum outline, so the
// material's colour tints it and the outline stays dark.
export function glyphTexture(): THREE.CanvasTexture {
  return drawn("glyph", 256, (ctx, s) => {
    const c = s / 2;
    ctx.strokeStyle = "#4a3f50";
    ctx.fillStyle = "#ffffff";
    const ring = (r: number, w: number) => {
      ctx.beginPath();
      ctx.arc(c, c, r, 0, Math.PI * 2);
      ctx.lineWidth = w + 6;
      ctx.strokeStyle = "#4a3f50";
      ctx.stroke();
      ctx.lineWidth = w;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
    };
    ring(s * 0.45, 7);
    ring(s * 0.33, 4);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r = s * 0.39;
      ctx.save();
      ctx.translate(c + Math.cos(a) * r, c + Math.sin(a) * r);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(-9, 0);
      ctx.lineTo(0, -5);
      ctx.lineTo(9, 0);
      ctx.lineTo(0, 5);
      ctx.closePath();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#4a3f50";
      ctx.stroke();
      ctx.fill();
      ctx.restore();
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      starPath(ctx, c + Math.cos(a) * s * 0.2, c + Math.sin(a) * s * 0.2, 4, s * 0.06, s * 0.018, [1]);
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#4a3f50";
      ctx.stroke();
      ctx.fill();
    }
  });
}

// Cracks in the ground from a heavy slam: jagged dark lines running out from the middle, with a
// pale lip along them, on clear ground.
export function crackTexture(): THREE.CanvasTexture {
  return drawn("crack", 256, (ctx, s) => {
    const c = s / 2;
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + rand() * 0.4;
      const pts: [number, number][] = [[c, c]];
      let r = s * 0.06;
      let dir = a;
      while (r < s * 0.46) {
        r += s * (0.05 + rand() * 0.06);
        dir += (rand() - 0.5) * 0.7;
        pts.push([c + Math.cos(dir) * r, c + Math.sin(dir) * r]);
      }
      for (const [w, colour] of [[9, "rgba(255,246,228,0.55)"], [4.5, "#3d3442"]] as const) {
        ctx.beginPath();
        pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.lineWidth = w * (1 - i * 0.03);
        ctx.strokeStyle = colour;
        ctx.stroke();
      }
    }
    ctx.beginPath();
    ctx.arc(c, c, s * 0.07, 0, Math.PI * 2);
    ctx.fillStyle = "#3d3442";
    ctx.fill();
  });
}

// Effect shapes: a flat ring that grows and fades, used for impacts and auras.
export function ring(color: number, inner = 0.3, outer = 0.42): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(inner, outer, 36),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }),
  );
  m.rotation.x = -Math.PI / 2;
  return m;
}

// Dad's TV remote and the Caretaker's broom, held in the hand while they work.
export function remote(): THREE.Group {
  const body = mesh(new THREE.BoxGeometry(0.045, 0.16, 0.025), M.dark);
  const button = mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.01, 8), M.coral, 0, 0.055, 0.014);
  button.rotation.x = Math.PI / 2;
  return group(body, button);
}

// Dad's newspaper, rolled up for swatting.
export function newspaper(length = 0.34): THREE.Group {
  const k = length / 0.34;
  const roll = mesh(new THREE.CylinderGeometry(0.03, 0.03, length, 10), M.cream, 0, 0.1 * k, 0);
  const band = mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.03, 10), M.plum, 0, 0.16 * k, 0);
  const print = mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.12 * k, 10, 1, true), matte(0xd9d2c4), 0, 0.03 * k, 0);
  return group(roll, band, print);
}

// The Grocer's tab book, where everyone's debts are written.
export function tabBook(): THREE.Group {
  const cover = mesh(new THREE.BoxGeometry(0.12, 0.17, 0.03), M.coral);
  const pages = mesh(new THREE.BoxGeometry(0.11, 0.16, 0.032), M.cream, 0.006, 0, 0);
  return group(pages, cover);
}

export function broom(): THREE.Group {
  const stick = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.9, 6), M.wood, 0, 0.2, 0);
  const head = mesh(new THREE.ConeGeometry(0.1, 0.22, 8, 1, true), M.mustard, 0, -0.32, 0);
  const tie = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 8), M.coral, 0, -0.22, 0);
  return group(stick, head, tie);
}

export function scissors(): THREE.Group {
  const a = mesh(new THREE.BoxGeometry(0.012, 0.13, 0.006), M.white, -0.008, 0.05, 0);
  a.rotation.z = 0.12;
  const b = mesh(new THREE.BoxGeometry(0.012, 0.13, 0.006), M.white, 0.008, 0.05, 0);
  b.rotation.z = -0.12;
  const h1 = mesh(new THREE.TorusGeometry(0.02, 0.006, 4, 10), M.teal, -0.02, -0.03, 0);
  const h2 = mesh(new THREE.TorusGeometry(0.02, 0.006, 4, 10), M.teal, 0.02, -0.03, 0);
  return group(a, b, h1, h2);
}

// ---- what the characters carry (as on the title poster) --------------------------------
// Each is one or two merged meshes, so a full board of carriers stays cheap to draw. The
// origin is where the hand (or head) holds it; "up" is up when held (see Unit.grasp).

const merge = (parts: THREE.BufferGeometry[], material: THREE.Material) => {
  // all parts indexed or none: CircleGeometry and friends are indexed, so they match
  const geometry = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  return new THREE.Mesh(geometry, material);
};
const at = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz))).translate(x, y, z);

// The simitçi's round wooden tray, piled with simits, carried on his head.
export function simitTray(): THREE.Group {
  const tray = merge(
    [at(new THREE.CylinderGeometry(0.2, 0.19, 0.022, 20), 0, 0.011, 0), at(new THREE.TorusGeometry(0.2, 0.012, 5, 24), 0, 0.024, 0, Math.PI / 2)],
    M.wood,
  );
  const rings: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    rings.push(at(new THREE.TorusGeometry(0.052, 0.021, 6, 14), Math.cos(a) * 0.115, 0.042, Math.sin(a) * 0.115, Math.PI / 2 + 0.15 * Math.sin(a * 3), 0, 0.15 * Math.cos(a * 2)));
  }
  rings.push(at(new THREE.TorusGeometry(0.052, 0.021, 6, 14), 0, 0.075, 0, Math.PI / 2 + 0.1));
  return group(tray, merge(rings, M.simit));
}

// A thin rod between two points.
function rod(from: THREE.Vector3, to: THREE.Vector3, radius: number): THREE.BufferGeometry {
  const length = from.distanceTo(to);
  const g = new THREE.CylinderGeometry(radius, radius, length, 4);
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
  return g.applyQuaternion(turn).translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
}

// The çaycı's hanging tray: three tea glasses on a round tray, held by the ring on top of its
// wires. `out` moves the tray sideways from under the hand (x), so it hangs clear of the leg.
export function teaTray(out = 0): THREE.Group {
  const metal = matte(0xcfc6b8, { roughness: 0.45, metalness: 0.2 });
  const drop = 0.16; // from the hand down to the tray
  const r = 0.085;
  const frame: THREE.BufferGeometry[] = [at(new THREE.CylinderGeometry(r, r, 0.008, 18), out, -drop, 0)];
  for (let i = 0; i < 3; i++) {
    // three wires from the tray's rim up to the ring in the hand
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    frame.push(rod(new THREE.Vector3(out + Math.cos(a) * r * 0.9, -drop, Math.sin(a) * r * 0.9), new THREE.Vector3(0, 0, 0), 0.0035));
  }
  frame.push(at(new THREE.TorusGeometry(0.016, 0.005, 4, 12), 0, 0.008, 0));
  const glasses: THREE.BufferGeometry[] = [];
  const teas: THREE.BufferGeometry[] = [];
  const profile = [[0.0, 0.0], [0.02, 0.0], [0.022, 0.007], [0.015, 0.036], [0.014, 0.043], [0.019, 0.061], [0.022, 0.078]].map(([x, y]) => new THREE.Vector2(x, y));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
    const [x, z] = [out + Math.cos(a) * 0.046, Math.sin(a) * 0.046];
    glasses.push(at(new THREE.LatheGeometry(profile, 10), x, -drop + 0.004, z));
    teas.push(at(new THREE.LatheGeometry(profile.slice(0, 6).map((v) => new THREE.Vector2(v.x * 0.9, v.y)), 10), x, -drop + 0.004, z));
  }
  return group(merge(frame, metal), merge(teas, M.tea), merge(glasses, M.glass));
}

// The Grocer's tab book as held: by the spine in the fist, the book reaching forward (the
// hand's -y, see Unit.grasp) and down a little.
export function heldBook(k = 1): THREE.Group {
  const cover = merge([at(new THREE.BoxGeometry(0.03 * k, 0.13 * k, 0.17 * k), 0, -0.06 * k, 0.05 * k)], M.coral);
  const pages = merge([at(new THREE.BoxGeometry(0.032 * k, 0.122 * k, 0.16 * k), 0, -0.064 * k, 0.05 * k)], M.cream);
  return group(pages, cover);
}

// The muhtar's megaphone, pointing forward from the hand.
export function megaphone(k = 1): THREE.Group {
  const horn = merge(
    [at(new THREE.CylinderGeometry(0.075 * k, 0.025 * k, 0.2 * k, 14, 1, true), 0, 0.03 * k, 0.12 * k, Math.PI / 2), at(new THREE.TorusGeometry(0.075 * k, 0.008, 4, 18), 0, 0.03 * k, 0.22 * k)],
    matte(0xd8d2c4, { side: THREE.DoubleSide }),
  );
  const grip = merge([at(new THREE.CylinderGeometry(0.014, 0.014, 0.08 * k, 6), 0, -0.01 * k, 0.06 * k), at(new THREE.CylinderGeometry(0.022 * k, 0.022 * k, 0.05 * k, 8), 0, 0.03 * k, 0.01 * k, Math.PI / 2)], M.coral);
  return group(horn, grip);
}

// The amca's walking cane: the crook in his hand, the tip on the ground.
export function cane(length = 0.5): THREE.Group {
  return group(
    merge(
      [at(new THREE.CylinderGeometry(0.011, 0.009, length, 6), 0, -length / 2, 0), at(new THREE.TorusGeometry(0.04, 0.011, 5, 10, Math.PI), -0.04, 0, 0, 0, 0, 0)],
      matte(0xc48a4f), // light wood, so it shows against dark trousers
    ),
  );
}

// The teyze's oklava (rolling pin), held across the fist and sticking out both sides.
export function rollingPin(): THREE.Group {
  return group(
    merge(
      [
        at(new THREE.CylinderGeometry(0.024, 0.024, 0.24, 10), 0, 0, 0),
        at(new THREE.CylinderGeometry(0.011, 0.011, 0.07, 6), 0, 0.155, 0),
        at(new THREE.CylinderGeometry(0.011, 0.011, 0.07, 6), 0, -0.155, 0),
      ],
      M.wood,
    ),
  );
}

// The Gas Man's household tüp: a fat 12 kg cylinder with a domed top and bottom, a collar with
// two handle cut-outs round the valve, and a foot ring. Upright, its foot at the origin.
export function gasCylinder(): THREE.Group {
  const r = 0.1;
  const paint = matte(0x3f8fb0);
  const body = merge(
    [
      at(new THREE.CylinderGeometry(r, r, 0.15, 18), 0, 0.12, 0),
      at(new THREE.SphereGeometry(r, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.55, 1), 0, 0.195, 0),
      at(new THREE.SphereGeometry(r, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, 0.45, 1), 0, 0.045, 0),
    ],
    paint,
  );
  const band = merge([at(new THREE.CylinderGeometry(r * 1.01, r * 1.01, 0.025, 18), 0, 0.15, 0)], matte(0xf2ead8));
  const steel = matte(0xb9b4ad, { roughness: 0.45, metalness: 0.3, side: THREE.DoubleSide });
  // the collar: a short open ring with two windows for the hands, and the foot ring
  const collar: THREE.BufferGeometry[] = [];
  for (const [from, to] of [[0.25, 1.3], [1.85, 2.9], [3.4, 4.45], [4.95, 6.0]]) {
    collar.push(at(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 8, 1, true, from, to - from), 0, 0.27, 0));
  }
  collar.push(at(new THREE.TorusGeometry(0.06, 0.006, 4, 18), 0, 0.3, 0, Math.PI / 2));
  const foot = merge([at(new THREE.CylinderGeometry(0.085, 0.085, 0.035, 16, 1, true), 0, 0.0175, 0)], matte(0x3a7a95, { side: THREE.DoubleSide }));
  const valve = merge([at(new THREE.CylinderGeometry(0.014, 0.018, 0.045, 8), 0, 0.27, 0), at(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 8), 0, 0.29, 0)], matte(0xd6b24a, { roughness: 0.4, metalness: 0.4 }));
  return group(body, band, merge(collar, steel), foot, valve);
}

// The tüp as carried: hanging from the fist by its collar (the origin), a little out from the leg.
export function gasCylinderInHand(): THREE.Group {
  const cylinder = gasCylinder();
  cylinder.position.set(0.03, -0.31, 0);
  return group(cylinder);
}

// The Water Man's 19-litre demijohn: a ridged cylinder of blue water with a short neck and a blue
// cap, carried by the neck (the origin), hanging a little out from the leg.
export function waterJug(): THREE.Group {
  const r = 0.1;
  const water = new THREE.MeshStandardMaterial({ color: 0x6ec3e6, roughness: 0.2, transparent: true, opacity: 0.82 });
  const jug = merge(
    [
      at(new THREE.CylinderGeometry(r, r, 0.24, 20), 0, 0, 0),
      at(new THREE.SphereGeometry(r, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.5, 1), 0, 0.12, 0),
      at(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 12), 0, 0.185, 0),
      at(new THREE.SphereGeometry(r, 20, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, 0.15, 1), 0, -0.12, 0),
    ],
    water,
  );
  const ridges = merge([-0.08, 0, 0.08].map((y) => at(new THREE.TorusGeometry(r * 1.005, 0.006, 4, 24), 0, y, 0, Math.PI / 2)), new THREE.MeshStandardMaterial({ color: 0x9ad6ee, roughness: 0.2, transparent: true, opacity: 0.9 }));
  const cap = merge([at(new THREE.CylinderGeometry(0.036, 0.036, 0.03, 12), 0, 0.22, 0)], matte(0x0c85af));
  const held = group(jug, ridges, cap);
  held.position.set(0.04, -0.215, 0); // the neck in the fist
  return group(held);
}

// The Junk Man's old portable radio, hanging from the fist by its handle (the origin): a wooden
// box with a round speaker, a dial and a bent antenna. Junk, and his loudspeaker.
export function oldRadio(): THREE.Group {
  const box = merge([at(new THREE.BoxGeometry(0.17, 0.11, 0.065), 0.03, -0.1, 0)], matte(0x9a6a42));
  const front = merge([at(new THREE.CircleGeometry(0.036, 18), -0.005, -0.1, 0.034), at(new THREE.BoxGeometry(0.035, 0.02, 0.004), 0.08, -0.08, 0.034)], matte(0x4a4250));
  const dial = merge([at(new THREE.CylinderGeometry(0.012, 0.012, 0.012, 10), 0.08, -0.12, 0.036, Math.PI / 2)], matte(0xe3c66a));
  const metal = matte(0xb9b4ad, { roughness: 0.4, metalness: 0.4 });
  const handle = merge([at(new THREE.TorusGeometry(0.035, 0.006, 4, 12, Math.PI), 0.03, -0.045, 0)], metal);
  const antenna = merge([at(new THREE.CylinderGeometry(0.003, 0.003, 0.16, 4), 0.1, -0.0, 0, 0, 0, -0.5), at(new THREE.SphereGeometry(0.007, 6, 4), 0.137, 0.07, 0)], metal);
  return group(box, front, dial, handle, antenna);
}

// The Mussel Seller's tin bucket of stuffed mussels with lemons on top, hanging from the fist by
// its handle (the origin), a little out from the leg.
export function musselBucket(): THREE.Group {
  const tin = matte(0xb9b6bf, { roughness: 0.45, metalness: 0.35, side: THREE.DoubleSide });
  const x = 0.035;
  const bucket = merge([at(new THREE.CylinderGeometry(0.075, 0.058, 0.11, 16, 1, true), x, -0.16, 0), at(new THREE.CircleGeometry(0.058, 16), x, -0.215, 0, Math.PI / 2), at(new THREE.TorusGeometry(0.075, 0.005, 4, 20), x, -0.105, 0, Math.PI / 2)], tin);
  const bail = merge([at(new THREE.TorusGeometry(0.075, 0.004, 4, 16, Math.PI), x, -0.105, 0)], matte(0x8a8794, { roughness: 0.4, metalness: 0.4 }));
  const shells: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const g = new THREE.SphereGeometry(0.028, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2);
    g.scale(1, 0.45, 0.6);
    shells.push(at(g, x + Math.cos(a) * 0.04, -0.11, Math.sin(a) * 0.04, 0, a, 0));
  }
  const lemons = merge([at(new THREE.SphereGeometry(0.02, 8, 6), x + 0.01, -0.1, 0.01), at(new THREE.SphereGeometry(0.018, 8, 6), x - 0.025, -0.102, -0.015)], matte(0xf2d33c));
  return group(bucket, bail, merge(shells, matte(0x3d3a4a)), lemons);
}

// The Ice Cream Man's long metal paddle, held at the grip; on its tip two scoops with a wafer cone
// upside down on them, as in the Maraş trick.
export function iceCreamPaddle(): THREE.Group {
  const steel = matte(0xc9c6cf, { roughness: 0.35, metalness: 0.4 });
  const rod = merge([at(new THREE.CylinderGeometry(0.01, 0.01, 0.46, 6), 0, 0.2, 0)], steel);
  const grip = merge([at(new THREE.CylinderGeometry(0.018, 0.018, 0.1, 8), 0, -0.01, 0)], matte(0xc86e6f));
  const cream = merge([at(new THREE.SphereGeometry(0.046, 12, 9), 0, 0.455, 0)], matte(0xf6eedc));
  const pink = merge([at(new THREE.SphereGeometry(0.042, 12, 9), 0, 0.51, 0)], matte(0xeaa3b4));
  const wafer = merge([at(new THREE.ConeGeometry(0.044, 0.12, 12), 0, 0.6, 0)], matte(0xd9a55c));
  const lines = merge(
    [0.56, 0.6, 0.64].map((y) => at(new THREE.TorusGeometry(0.044 * (1 - (y - 0.54) / 0.12) + 0.002, 0.003, 3, 14), 0, y, 0, Math.PI / 2)),
    matte(0xb5823f),
  );
  return group(rod, grip, cream, pink, wafer, lines);
}

// Rows of corn kernels, drawn once: rounded yellow cells, a few darker from the grill.
let kernels: THREE.CanvasTexture | undefined;
function kernelTexture(): THREE.CanvasTexture {
  if (kernels) return kernels;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#b8862e";
  ctx.fillRect(0, 0, 128, 256);
  const cols = 10;
  const rows = 22;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = (col + (row % 2) * 0.5) * (128 / cols);
      const y = row * (256 / rows);
      const burnt = (row * 7 + col * 3) % 11 === 0 || (row * 5 + col) % 13 === 0;
      ctx.fillStyle = burnt ? "#9a5a24" : (row + col) % 3 === 0 ? "#f3cf55" : "#eebd3e";
      ctx.beginPath();
      ctx.roundRect?.(x + 1, y + 1, 128 / cols - 2, 256 / rows - 2, 3);
      ctx.fill();
    }
  }
  kernels = new THREE.CanvasTexture(c);
  kernels.colorSpace = THREE.SRGBColorSpace;
  kernels.wrapS = kernels.wrapT = THREE.RepeatWrapping;
  return kernels;
}

// The Corn Seller's roast corn on its stick, held upright by the stick: the cob with its rows of
// kernels, grill marks, and the husk peeled back round its foot.
export function cornCob(k = 1): THREE.Group {
  const stick = merge([at(new THREE.CylinderGeometry(0.007, 0.007, 0.13, 5), 0, 0.02, 0)], matte(0xd9b98a));
  const cob = new THREE.Mesh(new THREE.CapsuleGeometry(0.033, 0.13, 6, 14), new THREE.MeshStandardMaterial({ map: kernelTexture(), roughness: 0.7 }));
  cob.position.y = 0.17;
  const husk = matte(0xc9cf8e, { side: THREE.DoubleSide });
  const leaves = [0, 1, 2].map((i) => {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.12, 4, 1, true, 0, Math.PI * 0.7), husk);
    leaf.rotation.set(Math.PI + 0.7, (i / 3) * Math.PI * 2, 0);
    leaf.position.set(Math.sin((i / 3) * Math.PI * 2) * 0.03, 0.09, Math.cos((i / 3) * Math.PI * 2) * 0.03);
    return leaf;
  });
  const corn = group(stick, cob, ...leaves);
  corn.scale.setScalar(k);
  return corn;
}

// The Boza Seller's lantern, held by its ring, glowing warm.
export function lantern(): THREE.Group {
  const brass = matte(0xc79a4a, { roughness: 0.45, metalness: 0.3 });
  const frame = merge(
    [
      at(new THREE.TorusGeometry(0.022, 0.005, 4, 10), 0, 0, 0),
      at(new THREE.ConeGeometry(0.055, 0.04, 8), 0, -0.045, 0),
      at(new THREE.CylinderGeometry(0.05, 0.05, 0.012, 8), 0, -0.165, 0),
      ...[0, 1, 2, 3].map((i) => at(new THREE.CylinderGeometry(0.004, 0.004, 0.1, 4), Math.cos((i * Math.PI) / 2 + Math.PI / 4) * 0.045, -0.115, Math.sin((i * Math.PI) / 2 + Math.PI / 4) * 0.045)),
    ],
    brass,
  );
  const glow = merge([at(new THREE.CylinderGeometry(0.042, 0.042, 0.1, 8), 0, -0.115, 0)], new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffb347, emissiveIntensity: 1.4, roughness: 0.6, transparent: true, opacity: 0.92 }));
  const lamp = group(frame, glow);
  lamp.scale.setScalar(1.4); // big enough to read from the board camera
  return lamp;
}

// Things whose grip isn't at their own middle, moved so it is (see Unit.grasp's "hand" frame:
// y across the palm, z down the fingers).
export function gripAt(thing: THREE.Object3D, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Group {
  thing.position.set(x, y, z);
  thing.rotation.set(rx, ry, rz);
  const holder = new THREE.Group();
  holder.add(thing);
  return holder;
}
