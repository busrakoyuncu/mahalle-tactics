// The mahalle around the board, after real Istanbul and Anatolian streets: a narrow street
// of gray parke paving between continuous rows of houses, washing strung across it,
// tangled cables and poles, bollards on the pavement, a ball left in the road, and at the
// end houses with the hill of roofs climbing behind them to the mosque. Small things move: washing sways,
// a basket comes down from a balcony for simit, plane-tree leaves fall, a nazar boncuğu
// turns at the bakkal door, and a cat sleeps on a car roof while a dog sleeps by the büfe.

import * as THREE from "three";
import type { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { neighbours } from "./neighbours.ts";

export const STREET_Y = -0.3;
export const PAVEMENT_Y = -0.12;
const STREET = { halfWidth: 5.0, back: -9, front: 6 }; // the paved road between the kerbs
const FACADE_X = 5.9; // fronts of the houses on both sides
const SECOND_ROW_X = 9.1; // the row behind them, whose roofs fill the gaps
const BASE = { halfWidth: 16, back: -9, front: 6, bottom: -1.5 };
// Houses close the end of the street. Behind them the hill climbs in terraces, each held up
// by a stone retaining wall, with a small asphalt lane along it (lane: its z range) and a
// row of houses behind the lane (rowZ: their fronts).
const BACK_ROW_Z = -8.55;
const TERRACES = [
  { front: -9, back: -14, top: 0.95, lane: [-11.1, -12.6], rowZ: -12.7 },
  { front: -14, back: -22, top: 2.1, lane: [-15.3, -16.8], rowZ: -16.9 },
] as const;
// A narrow alley climbs from the end of the street, between two of the back houses, up to
// the first terrace's lane.
const ALLEY = { minX: -2.25, maxX: -0.95, mouthZ: -8.45, topZ: -11.1 };

function alleyHeight(z: number): number {
  if (z >= ALLEY.mouthZ) return STREET_Y;
  if (z <= ALLEY.topZ) return TERRACES[0].top;
  return THREE.MathUtils.lerp(STREET_Y, TERRACES[0].top, (ALLEY.mouthZ - z) / (ALLEY.mouthZ - ALLEY.topZ));
}
const BOARD = { halfWidth: 4.05, halfDepth: 2.97 }; // hex board footprint, for leaves landing on it

const COLORS = {
  coral: 0xc86e6f,
  cream: 0xf2e8d5,
  mauve: 0x96707d,
  plum: 0x4f4356,
  mustard: 0xe3c35a,
  sage: 0x9db89f,
  teal: 0x2f8fb0,
  wicker: 0xc9a15a,
  simit: 0xc98a4b,
};

const BUILDINGS: Record<string, [number, number]> = {
  // model → height range
  "cumbali-ev": [2.9, 3.6],
  apartman: [3.8, 5.0],
  bakkal: [2.1, 2.5],
  kahvehane: [2.1, 2.5],
  "pembe-ev": [2.8, 3.4],
  "tugla-apartman": [3.8, 5.0],
  "sari-apartman": [3.2, 4.0],
  "mavi-apartman": [3.6, 4.6],
};
const OTHERS = ["cami", "bufe", "kopek", "cinar", "simit-arabasi", "eski-araba", "kedi", "saksilar", "cesme", "sokak-lambasi"];

type Animate = (time: number, dt: number) => void;

export class Street {
  readonly group = new THREE.Group();
  readonly animations: Animate[] = [];

  update(time: number, dt: number): void {
    for (const animate of this.animations) animate(time, dt);
  }
}

// ---- helpers --------------------------------------------------------------------------

const matte = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 1, ...extra });

function shadows<T extends THREE.Object3D>(object: T, cast = true): T {
  object.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = cast;
      o.receiveShadow = true;
    }
  });
  return object;
}

function seeded(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 9301 + 49297) % 233280) / 233280;
}

function painted(textures: THREE.TextureLoader, name: string, repeatX: number, repeatY: number): THREE.Texture {
  const texture = textures.load(`/assets/textures/${name}.png`);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping; // hides tiling seams
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = 8;
  return texture;
}

// Scales a generated model to a height (or a length), stands it on y=0 and centres it.
function fit(model: THREE.Object3D, by: { height?: number; length?: number }): { holder: THREE.Group; size: THREE.Vector3 } {
  const raw = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
  model.scale.multiplyScalar(by.height ? by.height / raw.y : by.length! / Math.max(raw.x, raw.z));
  const box = new THREE.Box3().setFromObject(model);
  const center = box.getCenter(new THREE.Vector3());
  model.position.sub(new THREE.Vector3(center.x, box.min.y, center.z));
  const holder = new THREE.Group().add(shadows(model));
  return { holder, size: box.getSize(new THREE.Vector3()) };
}

function put(street: Street, holder: THREE.Object3D, x: number, y: number, z: number, turn = 0): THREE.Object3D {
  holder.position.set(x, y, z);
  holder.rotation.y = turn;
  street.group.add(holder);
  return holder;
}

// A sagging cable between two points.
function cable(a: THREE.Vector3, b: THREE.Vector3, sag: number, radius = 0.012, color = COLORS.plum): THREE.Mesh {
  const points = [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => {
    const p = a.clone().lerp(b, t);
    p.y -= sag * 4 * t * (1 - t);
    return p;
  });
  return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 32, radius, 5), matte(color));
}

// ---- reused buildings, kept from looking reused ---------------------------------------

// Copies of a model share its geometry and textures; a tinted variant only adds a material.
const TINTS = [
  new THREE.Color(1, 1, 1),
  new THREE.Color(1.0, 0.92, 0.88), // warmer
  new THREE.Color(0.9, 0.95, 1.0), // cooler
  new THREE.Color(0.97, 1.0, 0.9), // a touch greener
];

function tinted(model: THREE.Object3D, tint: THREE.Color): THREE.Object3D {
  const copy = model.clone();
  copy.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const material = (mesh.material as THREE.MeshStandardMaterial).clone();
    material.color.multiply(tint);
    mesh.material = material;
  });
  return copy;
}

interface Kind {
  name: string;
  variants: THREE.Object3D[];
  height: [number, number];
}

// Picks building types so the same type never stands within two places of itself, with a
// random tint, height and mirror flip for each copy.
class Picker {
  private readonly kinds: Kind[];
  private readonly recent: string[] = [];
  readonly rand: () => number;

  constructor(kinds: Kind[], seed: number) {
    this.kinds = kinds;
    this.rand = seeded(seed);
  }

  next(): Kind {
    let kind = this.kinds[0];
    for (let tries = 0; tries < 30; tries++) {
      kind = this.kinds[Math.floor(this.rand() * this.kinds.length)];
      if (!this.recent.includes(kind.name)) break;
    }
    this.recent.push(kind.name);
    if (this.recent.length > 2) this.recent.shift();
    return kind;
  }

  build(kind: Kind): { holder: THREE.Group; size: THREE.Vector3 } {
    const variant = kind.variants[Math.floor(this.rand() * kind.variants.length)];
    const built = fit(variant.clone(), { height: kind.height[0] + this.rand() * (kind.height[1] - kind.height[0]) });
    if (this.rand() < 0.5) built.holder.scale.x = -1; // mirrored copy
    return built;
  }
}

interface Placed {
  kind: Kind;
  z: number;
  width: number;
}

// Houses along one side of the street, from the front to the hill, fronts facing the road.
function sideRow(street: Street, picker: Picker, side: -1 | 1, facadeX: number, heroes: Kind[], castShadow: boolean): Placed[] {
  const placed: Placed[] = [];
  const queue = [...heroes];
  let z = STREET.front;
  for (;;) {
    const kind = queue.shift() ?? picker.next();
    const { holder, size } = picker.build(kind);
    const width = size.x; // the model's width runs along the street once it is turned
    if (z - width < STREET.back - 0.3) break;
    const turn = (side < 0 ? Math.PI / 2 : -Math.PI / 2) + (picker.rand() - 0.5) * 0.04;
    put(street, shadows(holder, castShadow), side * (facadeX + size.z / 2), PAVEMENT_Y, z - width / 2, turn);
    placed.push({ kind, z: z - width / 2, width });
    z -= width + 0.04;
  }
  return placed;
}

// Houses in a row facing the camera, from fromX to toX, with the odd tree in a gap. A closed
// row (the end of the street) has no trees, casts shadows, and shrinks its last house a
// little so the row has no hole.
function terraceRow(street: Street, picker: Picker, tree: THREE.Object3D, facadeZ: number, y: number, fromX: number, toX: number, closed = false): void {
  let x = fromX;
  for (;;) {
    if (!closed && picker.rand() < 0.12) {
      const { holder } = fit(tree.clone(), { height: 2.8 + picker.rand() * 1.4 });
      if (x + 1.6 > toX) break;
      put(street, shadows(holder, false), x + 0.8, y, facadeZ - 1.3, picker.rand() * 6);
      x += 1.6;
      continue;
    }
    const { holder, size } = picker.build(picker.next());
    const room = toX - x;
    let width = size.x;
    let depth = size.z;
    if (width > room) {
      if (!closed || room < 1.3) break;
      const squeeze = room / width;
      holder.scale.multiplyScalar(squeeze);
      [width, depth] = [room, depth * squeeze];
    }
    put(street, shadows(holder, closed), x + width / 2, y, facadeZ - depth / 2, (picker.rand() - 0.5) * (closed ? 0.04 : 0.1));
    x += width + (closed ? 0.04 : 0.1 + picker.rand() * 0.3);
    if (toX - x < 0.3) break;
  }
}

// ---- ground ---------------------------------------------------------------------------

// Gray parke: rectangular paving stones in running bond, each a slightly different gray.
function parkeTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const rand = seeded(42);
  ctx.fillStyle = "#4a4650";
  ctx.fillRect(0, 0, size, size);
  const [w, h, gap] = [64, 32, 3];
  for (let row = 0; row < size / h; row++) {
    const shift = row % 2 ? w / 2 : 0;
    for (let col = -1; col < size / w + 1; col++) {
      const x = col * w + shift;
      const y = row * h;
      const shade = 104 + Math.floor(rand() * 26);
      ctx.fillStyle = `rgb(${shade + 4}, ${shade}, ${shade + 9})`;
      ctx.beginPath();
      ctx.roundRect(x + gap, y + gap, w - gap * 2, h - gap * 2, 5);
      ctx.fill();
      ctx.strokeStyle = "rgba(200, 195, 205, 0.18)"; // worn top edge catching light
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + gap + 4, y + gap + 1.5);
      ctx.lineTo(x + w - gap - 4, y + gap + 1.5);
      ctx.stroke();
    }
  }
  for (let i = 0; i < 1800; i++) {
    ctx.fillStyle = rand() > 0.5 ? "rgba(190, 185, 195, 0.25)" : "rgba(60, 56, 66, 0.25)";
    ctx.fillRect(rand() * size, rand() * size, 1.5, 1.5);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

function ground(street: Street, textures: THREE.TextureLoader): void {
  const g = street.group;
  const width = STREET.halfWidth * 2;
  const depth = STREET.front - STREET.back;

  // The whole street sits on a chunky block of earth, like the reference diorama.
  const baseDepth = BASE.front - BASE.back;
  const base = new THREE.Mesh(new THREE.BoxGeometry(BASE.halfWidth * 2, STREET_Y - BASE.bottom - 0.01, baseDepth), matte(COLORS.mauve));
  base.position.set(0, (STREET_Y - 0.01 + BASE.bottom) / 2, (BASE.front + BASE.back) / 2);
  base.receiveShadow = true;
  g.add(base);

  // The road: each paving stone about a fifth of a unit long.
  const parke = parkeTexture();
  parke.repeat.set(width / 1.6, depth / 1.6);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), matte(0xffffff, { map: parke }));
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, STREET_Y, (STREET.front + STREET.back) / 2);
  road.receiveShadow = true;
  g.add(road);

  // Raised pavements on both sides, running back under the houses.
  const side = matte(0xd9d0c7);
  for (const [minX, maxX] of [
    [-BASE.halfWidth, -STREET.halfWidth],
    [STREET.halfWidth, BASE.halfWidth],
  ]) {
    const w = maxX - minX;
    const top = matte(0xffffff, { map: painted(textures, "yaya-yolu", w / 1.8, baseDepth / 1.8) });
    const block = new THREE.Mesh(new THREE.BoxGeometry(w, PAVEMENT_Y - STREET_Y, baseDepth), [side, side, top, side, side, side]);
    block.position.set((minX + maxX) / 2, (PAVEMENT_Y + STREET_Y) / 2, (BASE.front + BASE.back) / 2);
    block.receiveShadow = true;
    g.add(block);
  }

  // Kerbs painted in alternating coral and cream, as on so many mahalle streets.
  const pieces: { at: THREE.Vector3; i: number }[] = [];
  for (const x of [-STREET.halfWidth + 0.07, STREET.halfWidth - 0.07]) {
    const count = Math.round(depth / 0.5);
    for (let i = 0; i < count; i++) pieces.push({ at: new THREE.Vector3(x, 0, STREET.front - (i + 0.5) * (depth / count)), i });
  }
  const kerbs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 0.24, 0.48), matte(0xffffff), pieces.length);
  const dummy = new THREE.Object3D();
  const coral = new THREE.Color(COLORS.coral);
  const cream = new THREE.Color(COLORS.cream);
  pieces.forEach(({ at, i }, n) => {
    dummy.position.set(at.x, STREET_Y + 0.12, at.z);
    dummy.updateMatrix();
    kerbs.setMatrixAt(n, dummy.matrix);
    kerbs.setColorAt(n, i % 2 ? coral : cream);
  });
  kerbs.castShadow = true;
  kerbs.receiveShadow = true;
  g.add(kerbs);
}

// One block of a terrace. Faces toward the camera and toward the alley are stone retaining
// walls; the top is pavement.
function terraceBlock(street: Street, textures: THREE.TextureLoader, minX: number, maxX: number, front: number, back: number, top: number): void {
  const w = maxX - minX;
  const d = front - back;
  const h = top - BASE.bottom;
  const stone = (across: number) => matte(0xd8d2da, { map: painted(textures, "kaldirim-tasi", across / 1.1, h / 1.1) });
  const earth = matte(COLORS.mauve);
  const pavement = matte(0xffffff, { map: painted(textures, "yaya-yolu", w / 1.8, d / 1.8) });
  const facesAlley = (x: number) => Math.abs(x - ALLEY.minX) < 0.01 || Math.abs(x - ALLEY.maxX) < 0.01;
  // BoxGeometry faces: +x, -x, +y, -y, +z (the wall we look at), -z.
  const faces = [facesAlley(maxX) ? stone(d) : earth, facesAlley(minX) ? stone(d) : earth, pavement, earth, stone(w), earth];
  const block = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), faces);
  block.position.set((minX + maxX) / 2, BASE.bottom + h / 2, (front + back) / 2);
  block.receiveShadow = true;
  street.group.add(block);
}

function terraces(street: Street, textures: THREE.TextureLoader): void {
  const [first, second] = TERRACES;
  const edge = BASE.halfWidth + 1;
  // The first terrace is cut where the alley climbs through it.
  terraceBlock(street, textures, -edge, ALLEY.minX, first.front, first.back, first.top);
  terraceBlock(street, textures, ALLEY.maxX, edge, first.front, first.back, first.top);
  terraceBlock(street, textures, ALLEY.minX, ALLEY.maxX, ALLEY.topZ, first.back, first.top);
  terraceBlock(street, textures, -edge, edge, second.front, second.back, second.top);
}

// Worn gray asphalt for the road up the hill: grit, darker patches and sealed cracks.
function asphaltTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const rand = seeded(7);
  ctx.fillStyle = "#6f6b75";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = rand() > 0.5 ? "rgba(140, 135, 146, 0.18)" : "rgba(80, 75, 88, 0.25)";
    ctx.fillRect(rand() * size, rand() * size, 60 + rand() * 120, 40 + rand() * 90);
  }
  for (let i = 0; i < 4000; i++) {
    ctx.fillStyle = rand() > 0.5 ? `rgba(170, 166, 176, ${0.2 + rand() * 0.3})` : `rgba(52, 48, 58, ${0.2 + rand() * 0.3})`;
    ctx.fillRect(rand() * size, rand() * size, 1.6, 1.6);
  }
  ctx.strokeStyle = "rgba(40, 36, 44, 0.7)";
  ctx.lineWidth = 2.5;
  for (let c = 0; c < 4; c++) {
    let [x, y, a] = [rand() * size, rand() * size, rand() * 6];
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 8; s++) {
      a += (rand() - 0.5) * 0.9;
      x += Math.cos(a) * 14;
      y += Math.sin(a) * 14;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

// The alley's asphalt, climbing from the street to the first terrace's lane.
function alley(street: Street): void {
  const width = ALLEY.maxX - ALLEY.minX;
  const length = ALLEY.mouthZ + 0.1 - ALLEY.topZ;
  const geometry = new THREE.PlaneGeometry(width, length, 1, 16);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.getAttribute("position");
  const middle = (ALLEY.mouthZ + 0.1 + ALLEY.topZ) / 2;
  for (let i = 0; i < position.count; i++) {
    const z = position.getZ(i) + middle;
    position.setZ(i, z);
    position.setY(i, alleyHeight(z) + 0.006);
  }
  geometry.computeVertexNormals();
  const asphalt = asphaltTexture();
  asphalt.repeat.set(width / 2.5, length / 2.5);
  const mesh = new THREE.Mesh(geometry, matte(0xffffff, { map: asphalt }));
  mesh.position.x = (ALLEY.minX + ALLEY.maxX) / 2;
  mesh.receiveShadow = true;
  street.group.add(mesh);
}

// A small asphalt lane along each terrace, in front of its houses.
function lanes(street: Street): void {
  const span = (BASE.halfWidth + 1) * 2;
  for (const t of TERRACES) {
    const depth = t.lane[0] - t.lane[1];
    const asphalt = asphaltTexture();
    asphalt.repeat.set(span / 2.5, depth / 2.5);
    const lane = new THREE.Mesh(new THREE.PlaneGeometry(span, depth), matte(0xffffff, { map: asphalt }));
    lane.rotation.x = -Math.PI / 2;
    lane.position.set(0, t.top + 0.006, (t.lane[0] + t.lane[1]) / 2);
    lane.receiveShadow = true;
    street.group.add(lane);
  }
}

// Cars along the terrace lanes, one each way, glimpsed between the houses as they pass.
function traffic(street: Street, car: THREE.Object3D): void {
  const colors = [new THREE.Color(1.0, 0.62, 0.6), new THREE.Color(0.7, 0.85, 1.0), new THREE.Color(0.82, 1.0, 0.8)];
  const runs = [
    { terrace: TERRACES[0], direction: 1, offset: 0, color: colors[0] },
    { terrace: TERRACES[0], direction: -1, offset: 11, color: colors[1] },
    { terrace: TERRACES[1], direction: 1, offset: 6, color: colors[2] },
  ];
  const cars = runs.map((run) => {
    const { holder } = fit(tinted(car, run.color), { length: 1.6 });
    street.group.add(shadows(holder, false));
    return { holder, ...run };
  });
  const edge = BASE.halfWidth;
  const CYCLE = 22; // 16 s across, then out of sight for a while
  street.animations.push((time) => {
    for (const { holder, terrace, direction, offset } of cars) {
      const t = ((time + offset) % CYCLE) / 16;
      holder.visible = t <= 1;
      const x = THREE.MathUtils.lerp(-edge * direction, edge * direction, Math.min(t, 1));
      const z = (terrace.lane[0] + terrace.lane[1]) / 2 + (direction > 0 ? 0.35 : -0.35); // keep right
      holder.position.set(x, terrace.top, z);
      holder.rotation.y = direction > 0 ? Math.PI / 2 : -Math.PI / 2;
    }
  });
}

// A small flock of pigeons circling above the street.
function pigeons(street: Street, center: THREE.Vector3, radius: number, count: number): void {
  const bodyGeometry = new THREE.ConeGeometry(0.035, 0.13, 5);
  bodyGeometry.rotateX(Math.PI / 2); // point along +z
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, -0.03);
  wingShape.lineTo(0.13, 0);
  wingShape.lineTo(0, 0.04);
  const wingGeometry = new THREE.ShapeGeometry(wingShape);
  wingGeometry.rotateX(-Math.PI / 2); // lie flat
  const body = matte(0x8d8a9a);
  const wing = matte(0xa9a6b6, { side: THREE.DoubleSide });
  const birds = Array.from({ length: count }, (_, i) => {
    const bird = new THREE.Group();
    bird.scale.setScalar(1.7); // a little larger than life, so they read from the game camera
    const left = new THREE.Mesh(wingGeometry, wing);
    const right = new THREE.Mesh(wingGeometry, wing);
    right.scale.x = -1;
    bird.add(new THREE.Mesh(bodyGeometry, body), left, right);
    bird.traverse((o) => (o.castShadow = true));
    street.group.add(bird);
    return { bird, left, right, phase: i * 0.55, lift: (i % 3) * 0.18, wobble: 0.8 + (i % 4) * 0.08 };
  });
  street.animations.push((time) => {
    for (const { bird, left, right, phase, lift, wobble } of birds) {
      const angle = time * 0.45 + phase;
      const r = radius * wobble;
      bird.position.set(center.x + Math.cos(angle) * r, center.y + lift + Math.sin(time * 0.8 + phase) * 0.25, center.z + Math.sin(angle) * r);
      bird.rotation.y = -angle; // fly along the circle
      const flap = Math.sin(time * 13 + phase * 3) * 0.6;
      left.rotation.z = flap;
      right.rotation.z = -flap;
    }
  });
}

// ---- street furniture -----------------------------------------------------------------

function bollards(street: Street, at: THREE.Vector3[]): void {
  const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.045, 0.055, 0.42, 8), matte(0x5a5560), at.length);
  const bands = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.048, 0.048, 0.05, 8), matte(0xf2ede4), at.length);
  const dummy = new THREE.Object3D();
  at.forEach((p, i) => {
    dummy.position.set(p.x, PAVEMENT_Y + 0.21, p.z);
    dummy.updateMatrix();
    posts.setMatrixAt(i, dummy.matrix);
    dummy.position.y = PAVEMENT_Y + 0.34;
    dummy.updateMatrix();
    bands.setMatrixAt(i, dummy.matrix);
  });
  posts.castShadow = true;
  street.group.add(posts, bands);
}

// A concrete utility pole with a crossbar and insulators; returns the top of the pole.
function pole(street: Street, x: number, z: number): THREE.Vector3 {
  const group = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.075, 4.3, 8), matte(0x9b958f));
  shaft.position.y = 2.15;
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.9), matte(0x6f6a66));
  bar.position.y = 4.0;
  group.add(shaft, bar);
  for (const dz of [-0.35, 0, 0.35]) {
    const insulator = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.08, 6), matte(0xf2ede4));
    insulator.position.set(0, 4.07, dz);
    group.add(insulator);
  }
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 0.12), matte(0x8c8790));
  box.position.set(0, 2.5, 0.09);
  group.add(box);
  put(street, shadows(group), x, PAVEMENT_Y, z);
  return new THREE.Vector3(x, PAVEMENT_Y + 4.05, z);
}

// A football left in the road, still rolling a little.
function ball(street: Street, x: number, z: number): void {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 ? "#d9534f" : "#f2c14e";
    ctx.fillRect(i * 16, 0, 16, 64);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const radius = 0.11;
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 20, 14), matte(0xffffff, { map: texture, roughness: 0.6 }));
  street.group.add(shadows(mesh));
  street.animations.push((time) => {
    const offset = Math.sin(time * 0.45) * 0.5;
    mesh.position.set(x + offset, STREET_Y + radius, z);
    mesh.rotation.z = -offset / radius;
  });
}

// ---- chalk hopscotch -------------------------------------------------------------------

function hopscotch(): THREE.Group {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  const chalk = "rgba(250, 245, 232, 0.9)";
  ctx.strokeStyle = chalk;
  ctx.fillStyle = chalk;
  ctx.lineWidth = 9;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const wobble = (n: number) => n + (Math.random() - 0.5) * 5;
  const box = (x: number, y: number, w: number, h: number) => {
    ctx.beginPath();
    ctx.moveTo(wobble(x), wobble(y));
    ctx.lineTo(wobble(x + w), wobble(y));
    ctx.lineTo(wobble(x + w), wobble(y + h));
    ctx.lineTo(wobble(x), wobble(y + h));
    ctx.closePath();
    ctx.stroke();
  };
  ctx.font = "bold 64px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const s = 130;
  const mid = 256;
  const cells: [number, number, number][] = [
    [40, mid - s / 2, 1],
    [170, mid - s / 2, 2],
    [300, mid - s / 2, 3],
    [430, mid - s, 4],
    [430, mid, 5],
    [560, mid - s / 2, 6],
    [690, mid - s, 7],
    [690, mid, 8],
  ];
  for (const [x, y, n] of cells) {
    box(x, y, s, s);
    // Numbers face along the course, the way the child hopping it reads them.
    ctx.save();
    ctx.translate(x + s / 2, y + s / 2);
    ctx.rotate(Math.PI / 2);
    ctx.fillText(String(n), 0, 4);
    ctx.restore();
  }
  ctx.beginPath(); // the rounded "sky" at the end
  ctx.arc(820, mid, s, -Math.PI / 2, Math.PI / 2);
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const drawing = new THREE.Mesh(
    new THREE.PlaneGeometry(2.4, 1.2),
    new THREE.MeshStandardMaterial({ map: texture, transparent: true, roughness: 1, depthWrite: false }),
  );
  drawing.rotation.x = -Math.PI / 2;
  drawing.receiveShadow = true;
  const pebble = new THREE.Mesh(new THREE.IcosahedronGeometry(0.05, 0), matte(0xb9b0c4, { flatShading: true }));
  pebble.scale.y = 0.45;
  pebble.position.set(-1.2 + ((300 + s / 2) / 1024) * 2.4, 0.02, 0.02); // on square 3
  pebble.castShadow = true;
  return new THREE.Group().add(drawing, pebble);
}

// ---- washing lines across the street ---------------------------------------------------

function clothShape(points: [number, number][]): THREE.ShapeGeometry {
  return new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))));
}

const CLOTH_SHAPES = [
  clothShape([[-0.06, 0], [-0.17, -0.02], [-0.24, -0.12], [-0.18, -0.17], [-0.13, -0.12], [-0.13, -0.36], [0.13, -0.36], [0.13, -0.12], [0.18, -0.17], [0.24, -0.12], [0.17, -0.02], [0.06, 0], [0, -0.04]]), // T-shirt
  clothShape([[-0.13, 0], [0.13, 0], [0.13, -0.42], [-0.13, -0.42]]), // towel
  clothShape([[-0.07, 0], [-0.05, 0], [-0.05, -0.04], [0.05, -0.04], [0.05, 0], [0.07, 0], [0.08, -0.12], [0.16, -0.4], [-0.16, -0.4], [-0.08, -0.12]]), // small dress
  clothShape([[-0.03, 0], [0.03, 0], [0.03, -0.13], [0.07, -0.15], [0.07, -0.19], [-0.03, -0.19]]), // sock
  clothShape([[-0.15, 0], [0.15, 0], [0.15, -0.22], [-0.15, -0.22]]), // pillowcase
  clothShape([[-0.14, 0], [0.14, 0], [0.13, -0.42], [0.03, -0.42], [0, -0.14], [-0.03, -0.42], [-0.13, -0.42]]), // trousers
  clothShape([[-0.28, 0], [0.28, 0], [0.28, -0.5], [-0.28, -0.5]]), // sheet
];

function plaidTexture(base: string, stripe: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = stripe;
  for (const p of [8, 40]) {
    ctx.fillRect(p, 0, 12, 64);
    ctx.fillRect(0, p, 64, 12);
  }
  ctx.fillStyle = "rgba(240, 236, 228, 0.45)";
  ctx.fillRect(30, 0, 2, 64);
  ctx.fillRect(0, 30, 64, 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(5, 5);
  return texture;
}

const CLOTH_MATERIALS = [
  matte(COLORS.coral, { side: THREE.DoubleSide }),
  matte(COLORS.teal, { side: THREE.DoubleSide }),
  matte(COLORS.sage, { side: THREE.DoubleSide }),
  matte(COLORS.mustard, { side: THREE.DoubleSide }),
  matte(0xefeae2, { side: THREE.DoubleSide }), // white
  matte(0x8fb3cf, { side: THREE.DoubleSide }), // sky blue
  matte(0xb5555a, { side: THREE.DoubleSide }), // faded red
  matte(0x7d5a73, { side: THREE.DoubleSide }), // plum
  matte(0xffffff, { side: THREE.DoubleSide, map: plaidTexture("#5d7fa8", "rgba(44, 62, 96, 0.55)") }),
  matte(0xffffff, { side: THREE.DoubleSide, map: plaidTexture("#b45a5a", "rgba(80, 40, 50, 0.5)") }),
];

function washingLine(street: Street, a: THREE.Vector3, b: THREE.Vector3, sag: number, count: number, seed: number): void {
  street.group.add(cable(a, b, sag, 0.007, 0xe9e1d4));
  const rand = seeded(seed);
  const peg = new THREE.BoxGeometry(0.015, 0.05, 0.015);
  const pegMaterial = matte(0xd8c3a0);
  for (let i = 0; i < count; i++) {
    const t = 0.05 + (0.9 * (i + 0.2 + rand() * 0.6)) / count;
    const pivot = new THREE.Group();
    pivot.position.copy(a.clone().lerp(b, t));
    pivot.position.y -= sag * 4 * t * (1 - t);
    pivot.rotation.y = Math.atan2(-(b.z - a.z), b.x - a.x);
    const cloth = new THREE.Mesh(CLOTH_SHAPES[Math.floor(rand() * CLOTH_SHAPES.length)], CLOTH_MATERIALS[Math.floor(rand() * CLOTH_MATERIALS.length)]);
    cloth.castShadow = true;
    pivot.add(cloth);
    for (const x of [-0.05, 0.05]) {
      const p = new THREE.Mesh(peg, pegMaterial);
      p.position.x = x;
      pivot.add(p);
    }
    street.group.add(pivot);
    const phase = rand() * 10;
    street.animations.push((time) => {
      pivot.rotation.x = Math.sin(time * 1.6 + phase) * 0.18 + 0.06;
      pivot.rotation.z = Math.sin(time * 1.1 + phase) * 0.04;
    });
  }
}

// ---- the basket lowered from a balcony ------------------------------------------------

function balconyBasket(street: Street, top: THREE.Vector3, bottomY: number): void {
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 4), matte(0xe9e1d4));
  const basket = new THREE.Group();
  const wicker = matte(COLORS.wicker, { side: THREE.DoubleSide });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.15, 12, 1, true), wicker);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(0.1, 12), wicker);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.075;
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.01, 4, 12, Math.PI), wicker);
  handle.position.y = 0.075;
  const simit = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.022, 6, 14), matte(COLORS.simit)); // put in at the bottom
  simit.rotation.x = -Math.PI / 2;
  simit.position.y = -0.03;
  basket.add(shadows(body), floor, shadows(handle), shadows(simit));
  rope.castShadow = true;
  street.group.add(rope, basket);

  const high = top.y - 0.3;
  const low = bottomY + 0.09;
  const ease = (t: number) => t * t * (3 - 2 * t);
  const CYCLE = 20;
  street.animations.push((time) => {
    const t = time % CYCLE; // rest up · lower · wait at the bottom (simit goes in) · raise · rest
    const y =
      t < 6 ? high : t < 10 ? THREE.MathUtils.lerp(high, low, ease((t - 6) / 4)) : t < 13.5 ? low : t < 17.5 ? THREE.MathUtils.lerp(low, high, ease((t - 13.5) / 4)) : high;
    simit.visible = t > 11.5 && t < 19;
    basket.position.set(top.x, y, top.z + Math.sin(time * 1.3) * 0.02);
    basket.rotation.x = Math.sin(time * 1.7) * 0.06;
    const length = top.y - (y + 0.075);
    rope.scale.y = Math.max(length, 0.01);
    rope.position.set(top.x, top.y - length / 2, top.z);
  });
}

// ---- falling plane-tree leaves --------------------------------------------------------

function groundAt(x: number, z: number): number {
  if (Math.abs(x) < BOARD.halfWidth && Math.abs(z) < BOARD.halfDepth) return 0;
  return Math.abs(x) < STREET.halfWidth && z > STREET.back ? STREET_Y : PAVEMENT_Y;
}

function fallingLeaves(street: Street, canopy: THREE.Vector3, radius: number): void {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.05);
  shape.quadraticCurveTo(0.06, -0.02, 0.05, 0.03);
  shape.quadraticCurveTo(0.02, 0.02, 0, 0.06);
  shape.quadraticCurveTo(-0.02, 0.02, -0.05, 0.03);
  shape.quadraticCurveTo(-0.06, -0.02, 0, -0.05);
  const geometry = new THREE.ShapeGeometry(shape);
  const colors = [0x8f9a5a, 0xc9b25a, 0xa7a061, 0xd3a04f];
  const leaves = Array.from({ length: 10 }, (_, i) => {
    const mesh = new THREE.Mesh(geometry, matte(colors[i % colors.length], { side: THREE.DoubleSide }));
    mesh.castShadow = true;
    street.group.add(mesh);
    return { mesh, phase: Math.random() * 10, resting: 0, speed: 0.22 + Math.random() * 0.12 };
  });
  const spawn = (leaf: (typeof leaves)[number], anywhere = false) => {
    const angle = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * radius;
    leaf.mesh.position.set(canopy.x + Math.cos(angle) * r, canopy.y - Math.random() * (anywhere ? 2.5 : 0.6), canopy.z + Math.sin(angle) * r);
    leaf.mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    leaf.resting = 0;
  };
  for (const leaf of leaves) spawn(leaf, true);

  street.animations.push((time, dt) => {
    for (const leaf of leaves) {
      const p = leaf.mesh.position;
      if (leaf.resting > 0) {
        leaf.resting -= dt;
        if (leaf.resting <= 0) spawn(leaf);
        continue;
      }
      p.y -= leaf.speed * dt;
      p.x += Math.sin(time * 1.5 + leaf.phase) * 0.35 * dt + 0.06 * dt; // a light breeze from the west
      p.z += Math.cos(time * 1.1 + leaf.phase) * 0.15 * dt;
      leaf.mesh.rotation.x += dt * 1.8;
      leaf.mesh.rotation.z += dt * 1.1;
      const floor = groundAt(p.x, p.z) + 0.012;
      if (p.y <= floor) {
        p.y = floor;
        leaf.mesh.rotation.set(-Math.PI / 2, 0, Math.random() * 6);
        leaf.resting = 3 + Math.random() * 5;
      }
    }
  });
}

// ---- nazar boncuğu --------------------------------------------------------------------

function evilEye(street: Street, at: THREE.Vector3, facing: number): void {
  const pivot = new THREE.Group();
  pivot.position.copy(at);
  pivot.rotation.y = facing;
  const string = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.2, 4), matte(COLORS.cream));
  string.position.y = -0.1;
  pivot.add(string);
  const rings: [number, number][] = [
    [0.075, 0x1d4f91],
    [0.05, 0xf7f3ea],
    [0.033, 0x7fb7e0],
    [0.015, 0x1b1b2a],
  ];
  rings.forEach(([radius, color], i) => {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.02, 24), matte(color, { roughness: 0.35 }));
    disc.rotation.x = Math.PI / 2;
    disc.position.set(0, -0.27, i * 0.011);
    disc.castShadow = i === 0;
    pivot.add(disc);
  });
  street.group.add(pivot);
  street.animations.push((time) => {
    pivot.rotation.z = Math.sin(time * 1.2) * 0.12;
    pivot.rotation.y = facing + Math.sin(time * 0.7) * 0.25;
  });
}

// ---- putting it together --------------------------------------------------------------

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export async function buildStreet(loader: GLTFLoader, textures: THREE.TextureLoader): Promise<Street> {
  const street = new Street();
  const g = street.group;
  ground(street, textures);

  const names = [...Object.keys(BUILDINGS), ...OTHERS];
  const loaded = await Promise.all(names.map((name) => loader.loadAsync(`/assets/scenery/${name}.glb`)));
  const model: Record<string, THREE.Object3D> = Object.fromEntries(names.map((name, i) => [name, loaded[i].scene]));
  const kinds: Kind[] = Object.entries(BUILDINGS).map(([name, height]) => ({ name, height, variants: TINTS.map((tint) => tinted(model[name], tint)) }));
  const kind = (name: string) => kinds.find((k) => k.name === name)!;
  const plain = (name: string) => ({ ...kind(name), variants: [kind(name).variants[0]] }); // a hero keeps its own colours

  // Both sides of the street: a front row, and a second row behind whose roofs fill the gaps.
  const west = sideRow(street, new Picker(kinds, 11), -1, FACADE_X, [plain("kahvehane"), plain("cumbali-ev")], true);
  const east = sideRow(street, new Picker(kinds, 23), 1, FACADE_X, [plain("bakkal"), plain("sari-apartman")], true);
  sideRow(street, new Picker(kinds, 37), -1, SECOND_ROW_X, [], false);
  sideRow(street, new Picker(kinds, 53), 1, SECOND_ROW_X, [], false);

  // Houses close the end of the street, with a narrow alley climbing between two of them.
  // Behind, the hill rises in terraces, each with a small lane and a row of houses; the
  // mosque stands on the top terrace, its dome and minaret above the roofs.
  terraces(street, textures);
  alley(street);
  lanes(street);
  // Only multi-storey houses close the street; the one-storey shops would read as a low wall.
  const back = new Picker(kinds.filter((k) => k.height[0] >= 2.8), 61);
  terraceRow(street, back, model.cinar, BACK_ROW_Z, STREET_Y, -FACADE_X, ALLEY.minX - 0.04, true);
  terraceRow(street, back, model.cinar, BACK_ROW_Z, STREET_Y, ALLEY.maxX + 0.04, FACADE_X, true);
  terraceRow(street, new Picker(kinds, 71), model.cinar, TERRACES[0].rowZ, TERRACES[0].top, -BASE.halfWidth, BASE.halfWidth);
  const mosque = fit(model.cami, { height: 6.0 });
  const mosqueX = 0.6 + mosque.size.x / 2;
  put(street, shadows(mosque.holder, false), mosqueX, TERRACES[1].top, TERRACES[1].rowZ - mosque.size.z / 2);
  const top = new Picker(kinds, 84);
  terraceRow(street, top, model.cinar, TERRACES[1].rowZ, TERRACES[1].top, -BASE.halfWidth, 0.4);
  terraceRow(street, top, model.cinar, TERRACES[1].rowZ, TERRACES[1].top, mosqueX + mosque.size.x / 2 + 0.2, BASE.halfWidth);
  traffic(street, model["eski-araba"]);
  washingLine(street, v3(ALLEY.minX - 0.05, 2.3, -8.75), v3(ALLEY.maxX + 0.05, 2.4, -8.8), 0.08, 3, 21);

  // The far end of the street: the büfe with a dog asleep in front of it, a plane tree, the
  // çeşme set into a house wall, and an old car parked with the street cat asleep on its roof.
  const kiosk = fit(model.bufe, { height: 1.55 });
  put(street, kiosk.holder, -2.7, STREET_Y, -7.6, 0.25);
  const dog = fit(model.kopek, { length: 0.75 });
  put(street, dog.holder, -2.2, STREET_Y, -6.5, 2.4);
  const tree = fit(model.cinar, { height: 3.8 });
  put(street, tree.holder, -4.3, STREET_Y, -7.2, 0.4);
  const fountain = fit(model.cesme, { height: 1.35 });
  put(street, fountain.holder, FACADE_X - fountain.size.z / 2, PAVEMENT_Y, -6.2, -Math.PI / 2);
  const wallPots = fit(model.saksilar.clone(), { height: 0.4 });
  put(street, wallPots.holder, 5.5, PAVEMENT_Y, -7.3, -Math.PI / 2 + 0.3);
  const car = fit(model["eski-araba"], { length: 2.3 });
  put(street, car.holder, 3.6, STREET_Y, -6.3);
  const cat = fit(model.kedi, { length: 0.42 });
  put(street, cat.holder, 3.62, STREET_Y + car.size.y - 0.04, -6.65, 0.8);

  // Near the camera: the simit cart, a hopscotch in chalk, and a ball someone just kicked.
  const cart = fit(model["simit-arabasi"], { height: 0.85 });
  put(street, cart.holder, -4.5, STREET_Y, 5.15, Math.PI / 2 + 0.3);
  const chalk = hopscotch();
  chalk.position.set(-2.4, STREET_Y + 0.004, 4.5);
  chalk.rotation.y = Math.PI / 2; // square 1 nearest the camera
  g.add(chalk);
  ball(street, 2.4, 4.3);
  const pots = fit(model.saksilar, { height: 0.42 });
  put(street, pots.holder, -5.5, PAVEMENT_Y, west[0].z - west[0].width / 2 + 0.35, Math.PI / 2);

  // Lamps, poles, tangled cables and bollards.
  const lampWest = fit(model["sokak-lambasi"].clone(), { height: 2.3 });
  put(street, lampWest.holder, -5.45, PAVEMENT_Y, -1.6);
  const lampEast = fit(model["sokak-lambasi"], { height: 2.3 });
  put(street, lampEast.holder, 5.45, PAVEMENT_Y, 1.3);
  const poleWest = pole(street, -5.45, -5.4);
  const poleEast = pole(street, 5.45, -3.3);
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  g.add(
    cable(poleWest, poleEast, 0.45),
    cable(poleWest.clone().add(v(0, 0, 0.35)), v(-FACADE_X, 3.4, -1.9), 0.2),
    cable(poleWest.clone().add(v(0, 0, -0.35)), v(-FACADE_X, 3.6, -8.4), 0.25),
    cable(poleEast.clone().add(v(0, 0, 0.35)), v(FACADE_X, 3.5, 0.6), 0.2),
    cable(poleEast.clone().add(v(0, 0, -0.35)), v(FACADE_X, 3.8, -7.6), 0.3),
    cable(v(-FACADE_X, 4.0, -7.8), v(FACADE_X, 3.7, -2.4), 0.6),
    cable(v(-FACADE_X, 3.3, -3.6), v(FACADE_X, 3.9, -8.2), 0.5, 0.01),
    cable(v(-5.45, 2.15, -1.6), poleWest, 0.3, 0.01),
  );
  const bollardSpots: THREE.Vector3[] = [];
  for (const x of [-5.15, 5.15]) {
    for (let z = 5.4; z > STREET.back + 0.6; z -= 1.4) {
      const nearLamp = Math.abs(z - (x < 0 ? -1.6 : 1.3)) < 0.5;
      const nearPole = Math.abs(z - (x < 0 ? -5.4 : -3.3)) < 0.5;
      const nearFountain = x > 0 && z < -5.2 && z > -7.8;
      if (!nearLamp && !nearPole && !nearFountain) bollardSpots.push(v(x, 0, z));
    }
  }
  bollards(street, bollardSpots);

  // Washing strung across the street, behind the board so it never hides a unit.
  washingLine(street, v(-FACADE_X + 0.05, 3.55, -2.4), v(FACADE_X - 0.05, 3.65, -2.2), 0.35, 15, 3);
  washingLine(street, v(-FACADE_X + 0.05, 3.15, -4.8), v(FACADE_X - 0.05, 3.05, -5.0), 0.3, 14, 7);
  washingLine(street, v(-FACADE_X + 0.05, 2.85, -7.2), v(FACADE_X - 0.05, 2.95, -7.0), 0.28, 13, 13);

  // Little lives.
  const flats = west.find((p) => p.kind.name.includes("apartman"));
  if (flats) balconyBasket(street, v(-FACADE_X + 0.25, 3.3, flats.z + flats.width * 0.25), PAVEMENT_Y);
  fallingLeaves(street, v(-4.25, STREET_Y + 2.8, -8.2), 1.3);
  evilEye(street, v(FACADE_X - 0.2, 1.75, east[0].z + 0.3), -Math.PI / 2);
  // More of the street's real owners: cats on the büfe roof and a wall top, another dog.
  const sleepers = [cat, dog];
  const catOnKiosk = fit(model.kedi.clone(), { length: 0.38 });
  put(street, catOnKiosk.holder, -2.75, STREET_Y + kiosk.size.y, -7.65, 2.2);
  const catOnWall = fit(model.kedi.clone(), { length: 0.36 });
  put(street, catOnWall.holder, (ALLEY.minX + ALLEY.maxX) / 2 + 0.2, alleyHeight(-9.6), -9.6, -0.6); // halfway up the alley
  const dogByCart = fit(model.kopek.clone(), { length: 0.7 });
  put(street, dogByCart.holder, 3.3, STREET_Y, 5.0, -0.9);
  sleepers.push(catOnKiosk, catOnWall, dogByCart);
  const scales = sleepers.map((s) => s.holder.scale.clone());
  street.animations.push((time) => {
    sleepers.forEach((s, i) => {
      s.holder.scale.set(scales[i].x, scales[i].y * (1 + Math.sin(time * (1.4 + i * 0.3) + i) * 0.035), scales[i].z); // breathing
    });
  });
  pigeons(street, v3(0, 3.9, -6.2), 3.2, 9);

  // People, only in the background and far apart, so no two are ever seen side by side:
  // one amca strolling the left half of the first terrace lane, one the right half of the
  // second, and one sitting on a stool at the far left of the second.
  try {
    const amca = await loader.loadAsync("/assets/units/amca.glb");
    const lane = (t: (typeof TERRACES)[number]) => (t.lane[0] + t.lane[1]) / 2;
    const people = neighbours(g, amca, [
      { kind: "walk", from: v3(-12, TERRACES[0].top, lane(TERRACES[0])), to: v3(-3.5, TERRACES[0].top, lane(TERRACES[0])), start: 0.4 },
      { kind: "walk", from: v3(11, TERRACES[1].top, lane(TERRACES[1]) + 0.3), to: v3(3, TERRACES[1].top, lane(TERRACES[1]) + 0.3), start: 0.7 },
      { kind: "sit", at: v3(-8.5, TERRACES[1].top, TERRACES[1].lane[1] + 0.25), facing: 0 },
    ]);
    street.animations.push((_, dt) => people(dt));
  } catch {
    // No neighbour model yet: the street is just quieter.
  }

  return street;
}
