// The mahalle around the board, after real Istanbul and Anatolian streets: a narrow street
// of gray parke paving between continuous rows of houses, washing strung across it,
// tangled cables and poles, bollards on the pavement, a ball left in the road, and at the
// end houses with the hill of roofs climbing behind them to the mosque. Small things move: washing sways,
// plane-tree leaves fall, a nazar boncuğu
// turns at the bakkal door, and a cat sleeps on a car roof while a dog sleeps by the büfe.

import { asset } from "../assets.ts";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { neighbours } from "./neighbours.ts";

export const STREET_Y = -0.3;
export const PAVEMENT_Y = -0.12;
const STREET = { halfWidth: 5.0, back: -9, front: 11 }; // the paved road between the kerbs
const ROW_START = 6; // the hero houses start here; the street runs on toward the camera
const FACADE_X = 5.9; // fronts of the houses on both sides
const BEHIND_ROWS_X = [9.1, 12.3]; // rows behind them, whose roofs fill the gaps
const BASE = { halfWidth: 16, back: -9, front: 11, bottom: -1.5 };
// Houses close the end of the street. Behind them the hill climbs in terraces, each held up
// by a stone retaining wall: a small asphalt lane (lane: its z range), a strip of pavement
// where people walk (pavement), and a row of houses behind it (rowZ: their fronts).
const BACK_ROW_Z = -8.55;
const TERRACES = [
  { front: -9, back: -15, top: 0.95, lane: [-11.9, -13.3], pavement: [-13.3, -13.9], rowZ: -13.95 },
  { front: -15, back: -24, top: 2.1, lane: [-16.7, -18.1], pavement: [-18.1, -18.7], rowZ: -18.75 },
] as const;
// A narrow alley climbs from the end of the street, between two of the back houses, up to
// the first terrace's lane.
const ALLEY = { minX: -2.25, maxX: -0.95, mouthZ: -8.45, topZ: -11.9 };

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
const OTHERS = [
  "cami",
  "bufe",
  "kopek",
  "cinar",
  "simit-arabasi",
  "eski-araba",
  "kedi",
  "saksilar",
  "cesme",
  "sokak-lambasi",
];

type Animate = (time: number, dt: number) => void;
export type Season = "spring" | "summer" | "autumn" | "winter";

// What a poked thing says back, if anything.
export interface Poke {
  at: THREE.Vector3;
  say?: { en: string; tr: string };
  sound?: string; // played by the game (see sound.ts)
}

export class Street {
  readonly group = new THREE.Group();
  readonly animations: Animate[] = [];
  readonly buildings: THREE.Object3D[] = []; // what strings and cables are tied to
  // Things that react when clicked: the cats and dogs, the washing, the çeşme, the simit cart.
  readonly pokeables: { object: THREE.Object3D; poke(point: THREE.Vector3): Poke }[] = [];
  private readonly nightHooks: ((night: number) => void)[] = [];
  private readonly seasonHooks: ((season: Season) => void)[] = [];
  private readonly resetHooks: (() => void)[] = [];

  update(time: number, dt: number): void {
    for (const animate of this.animations) animate(time, dt);
  }

  onNight(hook: (night: number) => void): void {
    this.nightHooks.push(hook);
  }

  onSeason(hook: (season: Season) => void): void {
    this.seasonHooks.push(hook);
  }

  // 0 = day, 1 = deep night: lamps, windows, shop lights and headlights follow.
  setNight(night: number): void {
    for (const hook of this.nightHooks) hook(night);
  }

  setSeason(season: Season): void {
    for (const hook of this.seasonHooks) hook(season);
  }

  onReset(hook: () => void): void {
    this.resetHooks.push(hook);
  }

  // A new match: what piled up on the ground (leaves) is swept away.
  reset(): void {
    for (const hook of this.resetHooks) hook();
  }
}

// ---- night lights -------------------------------------------------------------------------

// Windows that light up at night: the dark glassy parts of a building's painted texture,
// found once per texture and used as its glow map.
const glowCache = new Map<string, THREE.Texture | null>();
function glowMap(map: THREE.Texture): THREE.Texture | null {
  const cached = glowCache.get(map.uuid);
  if (cached !== undefined) return cached;
  const image = map.image as (CanvasImageSource & { width: number }) | undefined;
  if (!image || !image.width) {
    glowCache.set(map.uuid, null);
    return null;
  }
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0, size, size);
  const data = ctx.getImageData(0, 0, size, size);
  const px = data.data;
  for (let i = 0; i < px.length; i += 4) {
    const [r, g, b] = [px[i], px[i + 1], px[i + 2]];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const glass = (b > r + 6 && lum < 110) || lum < 40;
    px[i] = glass ? 255 : 0;
    px[i + 1] = glass ? 196 : 0;
    px[i + 2] = glass ? 112 : 0;
    px[i + 3] = 255;
  }
  ctx.putImageData(data, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = map.flipY;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.channel = map.channel;
  glowCache.set(map.uuid, texture);
  return texture;
}

// Lights the windows of a model at night; `lit` says how many of its rooms are awake.
function nightWindows(street: Street, model: THREE.Object3D, lit: number): void {
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    const material = mesh.material as THREE.MeshStandardMaterial | undefined;
    if (!mesh.isMesh || !material?.map) return;
    const glow = glowMap(material.map);
    if (!glow) return;
    material.emissiveMap = glow;
    material.emissive.set(0xffffff);
    material.emissiveIntensity = 0;
    material.needsUpdate = true;
    street.onNight((night) => (material.emissiveIntensity = night * lit * 1.15));
  });
}

// A car's lamps at night: soft glows at the front and back, and a pool of light on the road.
const glowTexture = (() => {
  let texture: THREE.CanvasTexture | undefined;
  return () => {
    if (texture) return texture;
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const ctx = c.getContext("2d")!;
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.35, "rgba(255,255,255,0.6)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    texture = new THREE.CanvasTexture(c);
    return texture;
  };
})();

function carLights(street: Street, holder: THREE.Object3D, size: THREE.Vector3, pool: boolean): void {
  const glow = (color: number) => {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture(),
        color,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    sprite.raycast = () => {}; // a glow is never something you click or tie a string to
    return sprite;
  };
  const lamps: THREE.Sprite[] = [];
  for (const side of [-1, 1]) {
    const head = glow(0xfff1c8);
    head.position.set(side * size.x * 0.3, size.y * 0.36, size.z / 2 + 0.03);
    head.scale.setScalar(0.42);
    const tail = glow(0xff5040);
    tail.position.set(side * size.x * 0.32, size.y * 0.4, -size.z / 2 - 0.03);
    tail.scale.setScalar(0.26);
    holder.add(head, tail);
    lamps.push(head, tail);
  }
  let light: THREE.Mesh | undefined;
  if (pool) {
    light = new THREE.Mesh(
      new THREE.CircleGeometry(1, 24),
      new THREE.MeshBasicMaterial({
        map: glowTexture(),
        color: 0xffe2a8,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    light.rotation.x = -Math.PI / 2;
    light.scale.set(size.x * 0.75, 1.4, 1);
    light.position.set(0, 0.02, size.z / 2 + 1.1);
    light.raycast = () => {};
    holder.add(light);
  }
  street.onNight((night) => {
    for (const lamp of lamps) lamp.material.opacity = Math.min(1, night * 1.3);
    if (light) (light.material as THREE.MeshBasicMaterial).opacity = night * 0.5;
  });
}

// A warm light with a glowing bulb, on at night.
function nightLamp(street: Street, at: THREE.Vector3, distance: number, strength: number, bulb = true): void {
  const light = new THREE.PointLight(0xffc46e, 0, distance, 1.4);
  light.position.copy(at);
  street.group.add(light);
  const glow = new THREE.Mesh(
    new THREE.SphereGeometry(0.07, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0xffe2a8, transparent: true, opacity: 0 }),
  );
  glow.position.copy(at);
  glow.visible = bulb;
  street.group.add(glow);
  street.onNight((night) => {
    light.intensity = night * strength; // never switched off: see Atmosphere's board light
    (glow.material as THREE.MeshBasicMaterial).opacity = Math.min(1, night * 1.4);
  });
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
  const texture = textures.load(asset(`textures/${name}.webp`));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping; // hides tiling seams
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = 8;
  return texture;
}

// Scales a generated model to a height (or a length), stands it on y=0 and centres it.
function fit(
  model: THREE.Object3D,
  by: { height?: number; length?: number },
): { holder: THREE.Group; size: THREE.Vector3 } {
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

// ---- tying strings to real walls ------------------------------------------------------

// The houses are picked at random, so every rope, washing line and cable finds its ends by
// casting rays at the actual walls, balconies and awnings.
const raycaster = new THREE.Raycaster();

function hit(street: Street, origin: THREE.Vector3, direction: THREE.Vector3, far: number): THREE.Vector3 | undefined {
  raycaster.set(origin, direction);
  raycaster.far = far;
  return raycaster.intersectObjects(street.buildings, true)[0]?.point;
}

const across = (side: -1 | 1) => new THREE.Vector3(side, 0, 0);

// The wall on one side of the street at depth z and height y: the first surface a ray from
// the road meets. Where the house is lower, it tries lower down; where a ray slips through a
// gap between houses, it tries a little to either side.
function wallPoint(street: Street, side: -1 | 1, z: number, y: number, lowest = 1.6): THREE.Vector3 | undefined {
  for (const dz of [0, 0.15, -0.15, 0.3, -0.3]) {
    for (let h = y; h >= lowest; h -= 0.1) {
      const p = hit(street, new THREE.Vector3(side * (STREET.halfWidth - 1), h, z + dz), across(side), 3);
      if (p) return p.add(across(side).multiplyScalar(-0.02));
    }
  }
  return undefined;
}

// The underside of an awning over a shop front, found by looking straight up from below.
function awningUnderside(street: Street, side: -1 | 1, z: number): THREE.Vector3 | undefined {
  for (let d = -0.1; d <= 0.9; d += 0.05) {
    const p = hit(street, new THREE.Vector3(side * (FACADE_X - 0.05 + d), 1.0, z), new THREE.Vector3(0, 1, 0), 1.3);
    if (p && p.y > 1.35) return p;
  }
  return undefined;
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

// Houses along one side of the street, fronts facing the road, from `from` back to `to`.
function sideRow(
  street: Street,
  picker: Picker,
  side: -1 | 1,
  facadeX: number,
  heroes: Kind[],
  castShadow: boolean,
  from = ROW_START,
  to: number = STREET.back,
): Placed[] {
  const placed: Placed[] = [];
  const queue = [...heroes];
  let z = from;
  for (;;) {
    const kind = queue.shift() ?? picker.next();
    const { holder, size } = picker.build(kind);
    const width = size.x; // the model's width runs along the street once it is turned
    if (z - width < to - 0.3) break;
    const turn = (side < 0 ? Math.PI / 2 : -Math.PI / 2) + (picker.rand() - 0.5) * 0.04;
    street.buildings.push(
      put(street, shadows(holder, castShadow), side * (facadeX + size.z / 2), PAVEMENT_Y, z - width / 2, turn),
    );
    placed.push({ kind, z: z - width / 2, width });
    z -= width + 0.04;
  }
  return placed;
}

// Houses in a row facing the camera, from fromX to toX, with the odd tree in a gap. A closed
// row (the end of the street) has no trees, casts shadows, and shrinks its last house a
// little so the row has no hole.
function terraceRow(
  street: Street,
  picker: Picker,
  tree: THREE.Object3D,
  facadeZ: number,
  y: number,
  fromX: number,
  toX: number,
  closed = false,
): void {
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
    street.buildings.push(
      put(
        street,
        shadows(holder, closed),
        x + width / 2,
        y,
        facadeZ - depth / 2,
        (picker.rand() - 0.5) * (closed ? 0.04 : 0.1),
      ),
    );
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
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(BASE.halfWidth * 2, STREET_Y - BASE.bottom - 0.01, baseDepth),
    matte(COLORS.mauve),
  );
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
    const block = new THREE.Mesh(new THREE.BoxGeometry(w, PAVEMENT_Y - STREET_Y, baseDepth), [
      side,
      side,
      top,
      side,
      side,
      side,
    ]);
    block.position.set((minX + maxX) / 2, (PAVEMENT_Y + STREET_Y) / 2, (BASE.front + BASE.back) / 2);
    block.receiveShadow = true;
    g.add(block);
  }

  // Kerbs painted in alternating coral and cream, as on so many mahalle streets: rounded stones
  // with a little gap between them, so they catch the light softly instead of a hard edge.
  const pieces: { at: THREE.Vector3; i: number }[] = [];
  for (const x of [-STREET.halfWidth + 0.07, STREET.halfWidth - 0.07]) {
    const count = Math.round(depth / 0.5);
    for (let i = 0; i < count; i++)
      pieces.push({ at: new THREE.Vector3(x, 0, STREET.front - (i + 0.5) * (depth / count)), i });
  }
  const kerbs = new THREE.InstancedMesh(
    new RoundedBoxGeometry(0.14, 0.24, 0.47, 3, 0.04),
    matte(0xffffff),
    pieces.length,
  );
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
function terraceBlock(
  street: Street,
  textures: THREE.TextureLoader,
  minX: number,
  maxX: number,
  front: number,
  back: number,
  top: number,
): void {
  const w = maxX - minX;
  const d = front - back;
  const h = top - BASE.bottom;
  const stone = (across: number) => matte(0xd8d2da, { map: painted(textures, "kaldirim-tasi", across / 1.1, h / 1.1) });
  const earth = matte(COLORS.mauve);
  const pavement = matte(0xffffff, { map: painted(textures, "yaya-yolu", w / 1.8, d / 1.8) });
  const facesAlley = (x: number) => Math.abs(x - ALLEY.minX) < 0.01 || Math.abs(x - ALLEY.maxX) < 0.01;
  // BoxGeometry faces: +x, -x, +y, -y, +z (the wall we look at), -z.
  const faces = [
    facesAlley(maxX) ? stone(d) : earth,
    facesAlley(minX) ? stone(d) : earth,
    pavement,
    earth,
    stone(w),
    earth,
  ];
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
    ctx.fillStyle =
      rand() > 0.5 ? `rgba(170, 166, 176, ${0.2 + rand() * 0.3})` : `rgba(52, 48, 58, ${0.2 + rand() * 0.3})`;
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
    // A kerb between the lane and the pavement people walk on.
    const kerb = new THREE.Mesh(new RoundedBoxGeometry(span, 0.1, 0.12, 2, 0.03), matte(0xd9d0c7));
    kerb.position.set(0, t.top + 0.05, t.pavement[0]);
    kerb.receiveShadow = true;
    street.group.add(kerb);
  }
}

// ---- the city beyond ------------------------------------------------------------------

// A dense hillside of simple houses in every direction, so turning or zooming never shows
// the edge of the world. Two instanced meshes (bodies and roofs) draw all of them.
function farCity(street: Street): void {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = "rgba(60, 52, 70, 0.55)"; // windows
  for (const x of [12, 38]) for (const y of [10, 36]) ctx.fillRect(x, y, 14, 16);
  const facade = new THREE.CanvasTexture(canvas);
  facade.colorSpace = THREE.SRGBColorSpace;

  const rand = seeded(97);
  const spots: { x: number; z: number; y: number; w: number; d: number; h: number; roof: boolean }[] = [];
  for (let x = -76; x <= 76; x += 2.7) {
    for (let z = -84; z <= 30; z += 2.7) {
      const px = x + (rand() - 0.5) * 1.2;
      const pz = z + (rand() - 0.5) * 1.2;
      if (Math.abs(px) < BASE.halfWidth + 1.2 && pz > -25) continue; // the detailed mahalle
      if (pz > 14 && Math.abs(px) < 30) continue; // behind the camera
      const hill = Math.max(0, -(pz + 24)) * 0.22 + Math.max(0, Math.abs(px) - 18) * 0.05; // the hills rise away from the street
      const tall = rand() < 0.3;
      spots.push({
        x: px,
        z: pz,
        y: 2.1 + hill,
        w: 1.8 + rand() * 0.8,
        d: 1.8 + rand() * 0.8,
        h: tall ? 3.2 + rand() * 2 : 1.6 + rand() * 1.2,
        roof: !tall,
      });
    }
  }

  const walls = [0xefe3c8, 0xd9a0a0, 0xa9bfa3, 0xe2c473, 0xa9c4d6, 0xb8705f, 0xa68a96, 0xece8e2];
  const roofs = [0xc4715a, 0x8a6f7d, 0xb86a58, 0x9c96a0];
  const bodies = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    matte(0xffffff, { map: facade }),
    spots.length,
  );
  const caps = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.72, 0.55, 4, 1).rotateY(Math.PI / 4),
    matte(0xffffff),
    spots.length,
  );
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  spots.forEach((s, i) => {
    const sunk = 4; // bodies reach well below the ground so none float on the slope
    dummy.position.set(s.x, s.y + (s.h - sunk) / 2, s.z);
    dummy.rotation.set(0, (rand() - 0.5) * 0.3, 0);
    dummy.scale.set(s.w, s.h + sunk, s.d);
    dummy.updateMatrix();
    bodies.setMatrixAt(i, dummy.matrix);
    bodies.setColorAt(i, color.setHex(walls[Math.floor(rand() * walls.length)]));
    dummy.position.set(s.x, s.y + s.h + 0.27, s.z);
    dummy.scale.set(s.roof ? s.w * 1.05 : 0, 1, s.roof ? s.d * 1.05 : 0); // tall flat-roofed blocks get none
    dummy.updateMatrix();
    caps.setMatrixAt(i, dummy.matrix);
    caps.setColorAt(i, color.setHex(roofs[Math.floor(rand() * roofs.length)]));
  });
  // Ground under it all, rising with the hills, so nothing shows beneath.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 260, 40, 40), matte(0x9d8c92));
  ground.rotation.x = -Math.PI / 2;
  const position = ground.geometry.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = -position.getY(i); // the plane is turned flat: its y becomes -z
    // Just under the street where the detailed mahalle sits, rising with the hills beyond.
    position.setZ(i, Math.max(0, -(z + 24)) * 0.22 + Math.max(0, Math.abs(x) - 18) * 0.05 - 0.4);
  }
  ground.geometry.computeVertexNormals();
  street.group.add(bodies, caps, ground);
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
    const { holder, size } = fit(tinted(car, run.color), { length: 1.6 });
    carLights(street, holder, size, true); // headlights on at night (the model faces +z)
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

// A small flock of pigeons over the street. Each follows its own smooth path that never
// repeats (three slow waves of different speeds added up on each axis) around a flock centre
// that drifts as well; it faces where it flies, banks into its turns, and flaps in bursts
// between glides. They keep within the street, between the houses.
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
  body.userData.noCover = wing.userData.noCover = true; // flying birds don't gather snow
  type Wave = { f: number; p: number; a: number };
  // three waves: slow and wide, then quicker and smaller
  const waves = (size: number): Wave[] =>
    [0, 1, 2].map((k) => ({
      f: (0.12 + Math.random() * 0.2) * (k + 1),
      p: Math.random() * Math.PI * 2,
      a: (size * 0.75) / (k + 1) ** 1.2,
    }));
  const at = (w: Wave[], t: number) => w.reduce((sum, { f, p, a }) => sum + a * Math.sin(f * t + p), 0);
  const pace = (w: Wave[], t: number) => w.reduce((sum, { f, p, a }) => sum + a * f * Math.cos(f * t + p), 0);
  const flock = { x: waves(radius * 0.5), z: waves(radius * 0.6) };
  const birds = Array.from({ length: count }, (_, i) => {
    const bird = new THREE.Group();
    bird.scale.setScalar(1.7); // a little larger than life, so they read from the game camera
    const left = new THREE.Mesh(wingGeometry, wing);
    const right = new THREE.Mesh(wingGeometry, wing);
    right.scale.x = -1;
    bird.add(new THREE.Mesh(bodyGeometry, body), left, right);
    bird.traverse((o) => (o.castShadow = true));
    street.group.add(bird);
    return {
      bird,
      left,
      right,
      x: waves(radius * 0.55),
      z: waves(radius * 0.7),
      y: waves(0.5),
      lift: (i % 3) * 0.18,
      flapRate: 11 + Math.random() * 5,
      phase: Math.random() * 10,
      heading: 0,
    };
  });
  const limit = FACADE_X - 1.2; // stay over the street
  street.animations.push((time) => {
    for (const b of birds) {
      const x = center.x + at(flock.x, time) + at(b.x, time);
      const z = center.z + at(flock.z, time) + at(b.z, time);
      b.bird.position.set(THREE.MathUtils.clamp(x, -limit, limit), center.y + b.lift + at(b.y, time), z);
      // face where it's going, and bank into the turn
      const heading = Math.atan2(pace(flock.x, time) + pace(b.x, time), pace(flock.z, time) + pace(b.z, time));
      const turn = Math.atan2(Math.sin(heading - b.heading), Math.cos(heading - b.heading));
      b.heading = heading;
      b.bird.rotation.set(0, heading, THREE.MathUtils.clamp(-turn * 18, -0.6, 0.6));
      // flapping in bursts, gliding with the wings a little raised in between
      const burst = Math.sin(time * 0.7 + b.phase) > -0.3;
      const flap = burst ? Math.sin(time * b.flapRate + b.phase * 3) * 0.6 : 0.18 + Math.sin(time * 2 + b.phase) * 0.05;
      b.left.rotation.z = flap;
      b.right.rotation.z = -flap;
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

// A football left in the road, still rolling a little. Click it and it's kicked: it rolls
// away, slowing down, bounces off the kerbs, the board and the benches, and stays where it stops.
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
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 20, 14),
    matte(0xffffff, { map: texture, roughness: 0.6 }),
  );
  (mesh.material as THREE.Material).userData.noCover = true; // it rolls: no snow cap on it
  street.group.add(shadows(mesh));
  const pos = new THREE.Vector3(x, STREET_Y + radius, z);
  const vel = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  let kicked = false;
  mesh.position.copy(pos);
  street.pokeables.push({
    object: mesh,
    poke: (point) => {
      // away from where it was touched, mostly along the street
      const away = pos.clone().sub(point).setY(0);
      if (away.lengthSq() < 1e-4) away.set(Math.random() - 0.5, 0, -1);
      away
        .normalize()
        .add(new THREE.Vector3((Math.random() - 0.5) * 0.5, 0, -0.35))
        .normalize();
      vel.copy(away).multiplyScalar(3.4 + Math.random() * 1.4);
      kicked = true;
      return { at: pos.clone().setY(pos.y + 0.3), sound: "street-ball" };
    },
  });
  // boxes it bounces off: the board, both benches of crates
  const blocks = [
    { minX: -4.1, maxX: 4.1, minZ: -3.0, maxZ: 3.0 },
    { minX: -3.85, maxX: 3.85, minZ: 3.55, maxZ: 4.17 },
    { minX: -3.85, maxX: 3.85, minZ: -4.17, maxZ: -3.55 },
  ];
  street.animations.push((time, dt) => {
    if (!kicked) {
      const offset = Math.sin(time * 0.45) * 0.5;
      mesh.position.set(pos.x + offset, pos.y, pos.z);
      mesh.rotation.z = -offset / radius;
      return;
    }
    const speed = vel.length();
    if (speed < 0.04) return;
    const before = pos.clone();
    pos.addScaledVector(vel, dt);
    // the kerbs and the ends of the street
    const edge = STREET.halfWidth - radius;
    if (Math.abs(pos.x) > edge) {
      pos.x = Math.sign(pos.x) * edge;
      vel.x *= -0.6;
    }
    if (pos.z < STREET.back + 0.4 || pos.z > STREET.front - 0.4) {
      pos.z = THREE.MathUtils.clamp(pos.z, STREET.back + 0.4, STREET.front - 0.4);
      vel.z *= -0.6;
    }
    for (const b of blocks) {
      const inside = (p: THREE.Vector3) =>
        p.x > b.minX - radius && p.x < b.maxX + radius && p.z > b.minZ - radius && p.z < b.maxZ + radius;
      if (!inside(pos)) continue;
      const cameFromSide = before.x <= b.minX - radius || before.x >= b.maxX + radius;
      if (cameFromSide) vel.x *= -0.6;
      else vel.z *= -0.6;
      pos.copy(before);
    }
    vel.multiplyScalar(Math.exp(-1.1 * dt)); // grass-less asphalt, but it still slows
    // roll: turn about the axis across the direction of travel
    const step = before.distanceTo(pos);
    if (step > 0) {
      axis.crossVectors(up, vel).normalize();
      mesh.rotateOnWorldAxis(axis, step / radius);
    }
    mesh.position.copy(pos);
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
  clothShape([
    [-0.06, 0],
    [-0.17, -0.02],
    [-0.24, -0.12],
    [-0.18, -0.17],
    [-0.13, -0.12],
    [-0.13, -0.36],
    [0.13, -0.36],
    [0.13, -0.12],
    [0.18, -0.17],
    [0.24, -0.12],
    [0.17, -0.02],
    [0.06, 0],
    [0, -0.04],
  ]), // T-shirt
  clothShape([
    [-0.13, 0],
    [0.13, 0],
    [0.13, -0.42],
    [-0.13, -0.42],
  ]), // towel
  clothShape([
    [-0.07, 0],
    [-0.05, 0],
    [-0.05, -0.04],
    [0.05, -0.04],
    [0.05, 0],
    [0.07, 0],
    [0.08, -0.12],
    [0.16, -0.4],
    [-0.16, -0.4],
    [-0.08, -0.12],
  ]), // small dress
  clothShape([
    [-0.03, 0],
    [0.03, 0],
    [0.03, -0.13],
    [0.07, -0.15],
    [0.07, -0.19],
    [-0.03, -0.19],
  ]), // sock
  clothShape([
    [-0.15, 0],
    [0.15, 0],
    [0.15, -0.22],
    [-0.15, -0.22],
  ]), // pillowcase
  clothShape([
    [-0.14, 0],
    [0.14, 0],
    [0.13, -0.42],
    [0.03, -0.42],
    [0, -0.14],
    [-0.03, -0.42],
    [-0.13, -0.42],
  ]), // trousers
  clothShape([
    [-0.28, 0],
    [0.28, 0],
    [0.28, -0.5],
    [-0.28, -0.5],
  ]), // sheet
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

function washingLine(
  street: Street,
  a: THREE.Vector3,
  b: THREE.Vector3,
  sag: number,
  count: number,
  seed: number,
): void {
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
    const cloth = new THREE.Mesh(
      CLOTH_SHAPES[Math.floor(rand() * CLOTH_SHAPES.length)],
      CLOTH_MATERIALS[Math.floor(rand() * CLOTH_MATERIALS.length)],
    );
    cloth.castShadow = true;
    pivot.add(cloth);
    for (const x of [-0.05, 0.05]) {
      const p = new THREE.Mesh(peg, pegMaterial);
      p.position.x = x;
      pivot.add(p);
    }
    street.group.add(pivot);
    const phase = rand() * 10;
    // A poke gives just this cloth a gust: it swings out on a slow swell of its own and settles.
    const gust = { amount: 0, left: 0, swing: 0 };
    street.pokeables.push({
      object: cloth,
      poke: (point) => {
        gust.left = 2.6;
        return { at: point, sound: "cloth" };
      },
    });
    street.animations.push((time, dt) => {
      gust.left = Math.max(0, gust.left - dt);
      const want = gust.left > 0 ? Math.min(1, gust.left / 1.2) : 0;
      gust.amount += (want - gust.amount) * Math.min(1, dt * 1.8);
      gust.swing += dt * 2.4; // its own steady rhythm, so it never jumps
      pivot.rotation.x = Math.sin(time * 1.6 + phase) * 0.18 + 0.06 + Math.sin(gust.swing) * 0.32 * gust.amount;
      pivot.rotation.z = Math.sin(time * 1.1 + phase) * 0.04 + Math.sin(gust.swing * 0.7) * 0.06 * gust.amount;
    });
  }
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
    (mesh.material as THREE.Material).userData.noCover = true;
    mesh.castShadow = true;
    street.group.add(mesh);
    return { mesh, phase: Math.random() * 10, resting: 0, speed: 0.22 + Math.random() * 0.12 };
  });
  const spawn = (leaf: (typeof leaves)[number], anywhere = false) => {
    const angle = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * radius;
    leaf.mesh.position.set(
      canopy.x + Math.cos(angle) * r,
      canopy.y - Math.random() * (anywhere ? 2.5 : 0.6),
      canopy.z + Math.sin(angle) * r,
    );
    leaf.mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    leaf.resting = 0;
  };
  for (const leaf of leaves) spawn(leaf, true);
  let season: Season = "spring";
  street.onSeason((s) => {
    season = s;
    for (const leaf of leaves) leaf.mesh.visible = s !== "winter";
  });

  street.animations.push((time, dt) => {
    for (const leaf of leaves) {
      const p = leaf.mesh.position;
      if (leaf.resting > 0) {
        leaf.resting -= dt * (season === "autumn" ? 3 : 1);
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

// In autumn, leaves blow down all over the street and stay where they land, piling up
// along the road and pavements as the match goes on (never on the board itself).
function autumnLeaves(street: Street): void {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.06);
  shape.quadraticCurveTo(0.07, -0.02, 0.06, 0.035);
  shape.quadraticCurveTo(0.025, 0.025, 0, 0.07);
  shape.quadraticCurveTo(-0.025, 0.025, -0.06, 0.035);
  shape.quadraticCurveTo(-0.07, -0.02, 0, -0.06);
  const geometry = new THREE.ShapeGeometry(shape).scale(1.7, 1.7, 1.7); // big enough to read from the game camera
  const colors = [0xd9823b, 0xc65a3a, 0xe3b04a, 0xa8683a, 0xb84a3a, 0xd59a45].map((c) => new THREE.Color(c));
  const MAX = 900;
  const pile = new THREE.InstancedMesh(geometry, matte(0xffffff, { side: THREE.DoubleSide }), MAX);
  pile.setColorAt(0, colors[0]); // its colours exist from the start, so the first leaf to land doesn't change the shader
  pile.count = 0;
  pile.receiveShadow = true;
  street.group.add(pile);
  const materials = colors.map((c) => matte(c.getHex(), { side: THREE.DoubleSide }));
  for (const m of materials) m.userData.noCover = true;
  const falling = Array.from({ length: 46 }, (_, i) => {
    const mesh = new THREE.Mesh(geometry, materials[i % materials.length]);
    mesh.castShadow = true;
    mesh.visible = false;
    street.group.add(mesh);
    return { mesh, color: i % colors.length, phase: Math.random() * 10, speed: 0.5 + Math.random() * 0.35 };
  });
  const drop = (leaf: (typeof falling)[number], anywhere = false) => {
    leaf.mesh.position.set(
      (Math.random() - 0.5) * 11.5,
      4 + Math.random() * 1.5 - (anywhere ? Math.random() * 3.5 : 0),
      -9 + Math.random() * 15,
    );
    leaf.mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
  };
  let on = false;
  const m = new THREE.Matrix4();
  const flat = new THREE.Euler();
  const turn = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const settle = (x: number, z: number, color: number) => {
    const floor = groundAt(x, z);
    if (floor === 0 || pile.count >= MAX) return; // never on the board
    turn.setFromEuler(flat.set(-Math.PI / 2, 0, Math.random() * 6.28));
    m.compose(new THREE.Vector3(x, floor + 0.008 + (pile.count % 7) * 0.0006, z), turn, one);
    pile.setMatrixAt(pile.count, m);
    pile.setColorAt(pile.count, colors[color]);
    pile.count++;
    pile.instanceMatrix.needsUpdate = true;
    if (pile.instanceColor) pile.instanceColor.needsUpdate = true;
  };
  // autumn starts with leaves already lying about; more settle as the match goes on
  const sweep = () => {
    pile.count = 0;
    if (on)
      for (let i = 0; i < 90; i++) settle((Math.random() - 0.5) * 11.5, -9 + Math.random() * 15, i % colors.length);
  };
  street.onReset(sweep);
  street.onSeason((season) => {
    on = season === "autumn";
    sweep();
    for (const leaf of falling) {
      leaf.mesh.visible = on;
      if (on) drop(leaf, true);
    }
  });
  street.animations.push((time, dt) => {
    if (!on) return;
    for (const leaf of falling) {
      const p = leaf.mesh.position;
      p.y -= leaf.speed * dt;
      p.x += Math.sin(time * 1.3 + leaf.phase) * 0.4 * dt + 0.08 * dt;
      p.z += Math.cos(time * 0.9 + leaf.phase) * 0.2 * dt;
      leaf.mesh.rotation.x += dt * 2;
      leaf.mesh.rotation.z += dt * 1.3;
      if (p.y > groundAt(p.x, p.z) + 0.01) continue;
      settle(p.x, p.z, leaf.color); // it stays where it lands
      drop(leaf);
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
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, 0.02, 24),
      matte(color, { roughness: 0.35 }),
    );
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
  const loaded = await Promise.all(names.map((name) => loader.loadAsync(asset(`scenery/${name}.glb`))));
  const model: Record<string, THREE.Object3D> = Object.fromEntries(names.map((name, i) => [name, loaded[i].scene]));
  const kinds: Kind[] = Object.entries(BUILDINGS).map(([name, height]) => ({
    name,
    height,
    variants: TINTS.map((tint) => tinted(model[name], tint)),
  }));
  // At night some houses are awake and some asleep: each tint has its own share of lit rooms.
  const LIT = [1, 0.7, 0.12, 0.9];
  for (const k of kinds) k.variants.forEach((variant, i) => nightWindows(street, variant, LIT[i]));
  nightWindows(street, model.bufe, 1);
  nightWindows(street, model.cami, 0.8);
  const kind = (name: string) => kinds.find((k) => k.name === name)!;
  const plain = (name: string) => ({ ...kind(name), variants: [kind(name).variants[0]] }); // a hero keeps its own colours

  // Both sides of the street: the front row (heroes first, more houses toward the camera),
  // and two rows behind whose roofs fill every gap.
  const west = sideRow(street, new Picker(kinds, 11), -1, FACADE_X, [plain("kahvehane"), plain("cumbali-ev")], true);
  const east = sideRow(street, new Picker(kinds, 23), 1, FACADE_X, [plain("bakkal"), plain("sari-apartman")], true);
  sideRow(street, new Picker(kinds, 17), -1, FACADE_X, [], true, STREET.front, ROW_START);
  sideRow(street, new Picker(kinds, 29), 1, FACADE_X, [], true, STREET.front, ROW_START);
  BEHIND_ROWS_X.forEach((x, i) => {
    sideRow(street, new Picker(kinds, 37 + i * 20), -1, x, [], false, STREET.front);
    sideRow(street, new Picker(kinds, 53 + i * 20), 1, x, [], false, STREET.front);
  });

  // Houses close the end of the street, with a narrow alley climbing between two of them.
  // Behind, the hill rises in terraces, each with a small lane and a row of houses; the
  // mosque stands on the top terrace, its dome and minaret above the roofs.
  terraces(street, textures);
  alley(street);
  lanes(street);
  farCity(street);
  // Only multi-storey houses close the street; the one-storey shops would read as a low wall.
  const back = new Picker(
    kinds.filter((k) => k.height[0] >= 2.8),
    61,
  );
  terraceRow(street, back, model.cinar, BACK_ROW_Z, STREET_Y, -FACADE_X, ALLEY.minX - 0.04, true);
  terraceRow(street, back, model.cinar, BACK_ROW_Z, STREET_Y, ALLEY.maxX + 0.04, FACADE_X, true);
  // Beside the end-of-street houses, the first terrace's front edge has its own row, so no
  // bare pavement shows behind the side rows.
  const edge = new Picker(kinds, 67);
  terraceRow(
    street,
    edge,
    model.cinar,
    TERRACES[0].front - 0.15,
    TERRACES[0].top,
    -BASE.halfWidth,
    -FACADE_X - 0.1,
    true,
  );
  terraceRow(
    street,
    edge,
    model.cinar,
    TERRACES[0].front - 0.15,
    TERRACES[0].top,
    FACADE_X + 0.1,
    BASE.halfWidth,
    true,
  );
  terraceRow(
    street,
    new Picker(kinds, 71),
    model.cinar,
    TERRACES[0].rowZ,
    TERRACES[0].top,
    -BASE.halfWidth,
    BASE.halfWidth,
  );
  const mosque = fit(model.cami, { height: 6.0 });
  const mosqueX = 0.6 + mosque.size.x / 2;
  put(street, shadows(mosque.holder, false), mosqueX, TERRACES[1].top, TERRACES[1].rowZ - mosque.size.z / 2);
  const top = new Picker(kinds, 84);
  terraceRow(street, top, model.cinar, TERRACES[1].rowZ, TERRACES[1].top, -BASE.halfWidth, 0.4);
  terraceRow(
    street,
    top,
    model.cinar,
    TERRACES[1].rowZ,
    TERRACES[1].top,
    mosqueX + mosque.size.x / 2 + 0.2,
    BASE.halfWidth,
  );
  traffic(street, model["eski-araba"]);
  washingLine(street, v3(ALLEY.minX - 0.05, 2.3, -8.75), v3(ALLEY.maxX + 0.05, 2.4, -8.8), 0.08, 3, 21);

  // The far end of the street: the büfe with a dog asleep in front of it, a plane tree, and an
  // old car parked with the street cat asleep on its roof. (The çeşme comes below, once the
  // houses are in place to find the wall it is set into.)
  const kiosk = fit(model.bufe, { height: 1.55 });
  put(street, kiosk.holder, -2.7, STREET_Y, -7.6, 0.25);
  const dog = fit(model.kopek, { length: 0.75 });
  put(street, dog.holder, -2.2, STREET_Y, -6.5, 2.4);
  // The plane tree stands back near the end houses, so the washing lines pass in front of it.
  const tree = fit(model.cinar, { height: 3.4 });
  put(street, tree.holder, -4.4, STREET_Y, -7.95, 0.4);
  const wallPots = fit(model.saksilar.clone(), { height: 0.4 });
  put(street, wallPots.holder, 5.5, PAVEMENT_Y, -7.3, -Math.PI / 2 + 0.3);
  const car = fit(model["eski-araba"], { length: 2.3 });
  put(street, car.holder, 3.6, STREET_Y, -6.3);
  carLights(street, car.holder, car.size, true); // someone left the lights on
  const cat = fit(model.kedi, { length: 0.42 });
  put(street, cat.holder, 3.62, STREET_Y + car.size.y - 0.04, -6.65, 0.8);

  // Near the camera: the simit cart and a ball someone just kicked.
  const cart = fit(model["simit-arabasi"], { height: 0.85 });
  put(street, cart.holder, -4.5, STREET_Y, 5.15, Math.PI / 2 + 0.3);
  // A simit slides off the tray on the cart's street side (not out of the glass case), falls,
  // bounces once and lies flat in the road, then is gone a few seconds later.
  const falling: { mesh: THREE.Mesh; v: THREE.Vector3; spin: number; t: number; landed: boolean; bounced: boolean }[] =
    [];
  const simitGeometry = new THREE.TorusGeometry(0.07, 0.026, 8, 16);
  const simitMaterial = matte(COLORS.simit);
  simitMaterial.userData.noCover = true;
  const cartBox = new THREE.Box3().setFromObject(cart.holder);
  const cartMid = cartBox.getCenter(new THREE.Vector3());
  street.pokeables.push({
    object: cart.holder,
    poke: () => {
      const mesh = shadows(new THREE.Mesh(simitGeometry, simitMaterial));
      mesh.position.set(
        cartBox.max.x + 0.05,
        cartBox.min.y + cart.size.y * 0.55,
        cartMid.z + (Math.random() - 0.5) * 0.4,
      );
      mesh.rotation.set(-Math.PI / 2, 0, 0);
      g.add(mesh);
      falling.push({
        mesh,
        v: new THREE.Vector3(0.9 + Math.random() * 0.5, 0.4, (Math.random() - 0.5) * 0.5),
        spin: 6 + Math.random() * 4,
        t: 0,
        landed: false,
        bounced: false,
      });
      return {
        at: mesh.position.clone().setY(mesh.position.y + 0.35),
        say: { en: "Fresh simit!", tr: "Taze simit!" },
        sound: "simit-cart",
      };
    },
  });
  const floorY = STREET_Y + 0.026;
  street.animations.push((_, dt) => {
    for (let i = falling.length - 1; i >= 0; i--) {
      const f = falling[i];
      f.t += dt;
      if (!f.landed) {
        f.v.y -= 9.8 * dt;
        f.mesh.position.addScaledVector(f.v, dt);
        f.mesh.rotation.z += f.spin * dt;
        f.mesh.rotation.x = -Math.PI / 2 + Math.sin(f.t * 8) * 0.5;
        if (f.mesh.position.y <= floorY) {
          f.mesh.position.y = floorY;
          if (!f.bounced && f.v.y < -1.2) {
            f.bounced = true;
            f.v.set(f.v.x * 0.4, -f.v.y * 0.3, f.v.z * 0.4); // one small bounce
          } else {
            f.landed = true;
            f.mesh.rotation.set(-Math.PI / 2, 0, f.mesh.rotation.z); // lies flat
          }
        }
      }
      if (f.t > 4.5) {
        f.mesh.scale.setScalar(Math.max(0, 1 - (f.t - 4.5) * 2.5));
        if (f.t > 4.9) {
          g.remove(f.mesh);
          falling.splice(i, 1);
        }
      }
    }
  });
  // The hopscotch is chalked across the road in front of the büfe, clear of both benches.
  const chalk = hopscotch();
  chalk.position.set(-0.2, STREET_Y + 0.004, -6.15);
  g.add(chalk);
  ball(street, 4.4, 4.7); // by the kerb, clear of the crates
  const pots = fit(model.saksilar, { height: 0.42 });
  put(street, pots.holder, -5.5, PAVEMENT_Y, west[0].z - west[0].width / 2 + 0.35, Math.PI / 2);

  // Lamps, poles, tangled cables and bollards.
  const lampWest = fit(model["sokak-lambasi"].clone(), { height: 2.3 });
  put(street, lampWest.holder, -5.45, PAVEMENT_Y, -1.6);
  const lampEast = fit(model["sokak-lambasi"], { height: 2.3 });
  put(street, lampEast.holder, 5.45, PAVEMENT_Y, 1.3);
  for (const [lamp, x, z] of [
    [lampWest, -5.45, -1.6],
    [lampEast, 5.45, 1.3],
  ] as const) {
    nightLamp(street, new THREE.Vector3(x - Math.sign(x) * 0.22, PAVEMENT_Y + lamp.size.y - 0.32, z), 7, 9);
  }
  // the bakkal, the kahvehane and the büfe keep their lights on into the night
  nightLamp(street, new THREE.Vector3(FACADE_X - 0.7, 1.5, east[0].z), 5, 5, false);
  nightLamp(street, new THREE.Vector3(-FACADE_X + 0.7, 1.5, west[0].z), 5, 5, false);
  nightLamp(street, new THREE.Vector3(-2.7, 1.3, -6.7), 4, 4, false);
  const poleWest = pole(street, -5.45, -5.4);
  const poleEast = pole(street, 5.45, -3.3);
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  g.updateMatrixWorld(true); // the rays below need every house in place

  // The çeşme is set into the stone retaining wall that closes the street, in the first gap
  // between the end houses wide enough for it, with the paving below its spout still wet.
  const fountain = fit(model.cesme, { height: 1.35 });
  const wallZ = (x: number) => {
    raycaster.set(new THREE.Vector3(x, 0.3, -7.7), new THREE.Vector3(0, 0, -1)); // behind the parked car
    raycaster.far = 2;
    return raycaster.intersectObjects(g.children, true)[0]?.point.z ?? -Infinity;
  };
  let run = 0;
  let fountainX = 2.6;
  for (let x = ALLEY.maxX + 0.6; x < FACADE_X - 0.6; x += 0.1) {
    run = wallZ(x) < STREET.back + 0.05 ? run + 0.1 : 0;
    if (run >= fountain.size.x + 0.3) {
      fountainX = x - run / 2;
      break;
    }
  }
  put(street, fountain.holder, fountainX, STREET_Y, STREET.back + fountain.size.z / 2 - 0.04, 0);
  const wet = new THREE.Mesh(
    new THREE.CircleGeometry(0.5, 24),
    new THREE.MeshBasicMaterial({ color: 0x3d3a45, transparent: true, opacity: 0.22, depthWrite: false }),
  );
  wet.rotation.x = -Math.PI / 2;
  wet.scale.set(1, 0.6, 1);
  wet.position.set(fountainX + 0.05, STREET_Y + 0.006, STREET.back + fountain.size.z + 0.25);
  g.add(wet);
  const spout = new THREE.Vector3(fountainX, STREET_Y + fountain.size.y * 0.6, STREET.back + fountain.size.z * 0.62);
  const basin = STREET_Y + fountain.size.y * 0.3;
  const water = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.026, spout.y - basin, 8, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xbfe3f2, transparent: true, opacity: 0.75, roughness: 0.15 }),
  );
  water.position.set(spout.x, (spout.y + basin) / 2, spout.z + 0.02);
  water.visible = false;
  const ripple = new THREE.Mesh(
    new THREE.RingGeometry(0.03, 0.06, 20),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false }),
  );
  ripple.rotation.x = -Math.PI / 2;
  ripple.position.set(spout.x, basin + 0.01, spout.z + 0.02);
  ripple.visible = false;
  g.add(water, ripple);
  let flowing = 0;
  street.pokeables.push({
    object: fountain.holder,
    poke: () => {
      flowing = 5;
      return {
        at: spout.clone().setY(spout.y + 0.3),
        say: { en: "Ice-cold water!", tr: "Buz gibi su!" },
        sound: "fountain",
      };
    },
  });
  street.animations.push((time, dt) => {
    flowing = Math.max(0, flowing - dt);
    water.visible = ripple.visible = flowing > 0;
    if (!flowing) return;
    water.scale.set(1 + Math.sin(time * 40) * 0.12, 1, 1 + Math.cos(time * 37) * 0.12);
    const r = (time * 1.6) % 1;
    ripple.scale.setScalar(1 + r * 3);
    (ripple.material as THREE.MeshBasicMaterial).opacity = 0.6 * (1 - r);
  });
  const wall = (side: -1 | 1, z: number, y: number) => wallPoint(street, side, z, y);
  const insulator = (top: THREE.Vector3, dz: number) => top.clone().add(v(0, 0, dz));
  const lines: [THREE.Vector3 | undefined, THREE.Vector3 | undefined, number, number?][] = [
    [poleWest, poleEast, 0.45],
    [insulator(poleWest, 0.35), wall(-1, -1.9, 3.4), 0.2],
    [insulator(poleWest, -0.35), wall(-1, -8.3, 3.6), 0.25],
    [insulator(poleEast, 0.35), wall(1, 0.6, 3.5), 0.2],
    [insulator(poleEast, -0.35), wall(1, -7.6, 3.8), 0.3],
    [wall(-1, -7.8, 4.0), wall(1, -2.4, 3.7), 0.6],
    [wall(-1, -3.6, 3.3), wall(1, -8.2, 3.9), 0.5, 0.01],
    [v(-5.45, PAVEMENT_Y + 2.27, -1.6), poleWest, 0.3, 0.01], // the lamp's top to the pole
  ];
  for (const [a, b, sag, radius] of lines) if (a && b) g.add(cable(a, b, sag, radius));
  const bollardSpots: THREE.Vector3[] = [];
  for (const x of [-5.15, 5.15]) {
    for (let z = 5.4; z > STREET.back + 0.6; z -= 1.4) {
      const nearLamp = Math.abs(z - (x < 0 ? -1.6 : 1.3)) < 0.5;
      const nearPole = Math.abs(z - (x < 0 ? -5.4 : -3.3)) < 0.5;
      const nearPots = x > 0 && Math.abs(z + 7.3) < 0.5;
      if (!nearLamp && !nearPole && !nearPots) bollardSpots.push(v(x, 0, z));
    }
  }
  bollards(street, bollardSpots);

  // Washing strung across the street from wall to wall, behind the board so it never hides a
  // unit. Each end is tied where the wall really is, lower down if that house is shorter.
  for (const [z, y, count, seed] of [
    [-2.4, 3.55, 15, 3],
    [-4.8, 3.15, 14, 7],
    [-6.3, 3.0, 13, 13],
  ]) {
    const a = wall(-1, z, y);
    const b = wall(1, z + 0.15, y + 0.1);
    if (a && b) washingLine(street, a, b, 0.3, count, seed);
  }
  // A short line across the mouth of the alley, between the two houses' side walls.
  const alleyMid = (ALLEY.minX + ALLEY.maxX) / 2;
  const alleyWest = hit(street, v(alleyMid, 2.3, -8.85), across(-1), 1.2);
  const alleyEast = hit(street, v(alleyMid, 2.35, -8.85), across(1), 1.2);
  if (alleyWest && alleyEast) washingLine(street, alleyWest, alleyEast, 0.08, 3, 21);

  // Little lives.
  fallingLeaves(street, v(-4.25, STREET_Y + 2.8, -8.2), 1.3);
  autumnLeaves(street);
  // The nazar hangs from the underside of the bakkal's awning (or, failing that, its wall).
  const awning = [0, 0.3, -0.3, 0.6].map((dz) => awningUnderside(street, 1, east[0].z + dz)).find(Boolean);
  const nazarAt = awning ?? wall(1, east[0].z, 1.9);
  if (nazarAt) evilEye(street, nazarAt.add(v(awning ? 0 : -0.1, -0.01, 0)), -Math.PI / 2);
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
  // Poked, they don't get up: a cat just meows and a dog just barks.
  const dogs = new Set([dog, dogByCart]);
  sleepers.forEach((s) => {
    street.pokeables.push({
      object: s.holder,
      poke: () => ({
        at: s.holder.position.clone().setY(s.holder.position.y + s.size.y + 0.25),
        say: dogs.has(s) ? { en: "Woof woof!", tr: "Hav hav!" } : { en: "Meow!", tr: "Miyav!" },
        sound: dogs.has(s) ? "bark" : "meow",
      }),
    });
  });
  street.animations.push((time) => {
    sleepers.forEach((s, i) =>
      s.holder.scale.set(scales[i].x, scales[i].y * (1 + Math.sin(time * (1.4 + i * 0.3) + i) * 0.035), scales[i].z),
    ); // breathing
  });
  pigeons(street, v3(0, 3.9, -6.2), 3.2, 9);

  // People, only in the background and far apart, so no two are ever seen side by side:
  // one amca strolling the left half of the first terrace lane, one the right half of the
  // second, and one sitting on a stool at the far left of the second.
  try {
    const amca = await loader.loadAsync(asset("units/amca.glb"));
    const walkway = (t: (typeof TERRACES)[number]) => (t.pavement[0] + t.pavement[1]) / 2; // on the pavement, not the road
    const people = neighbours(g, amca, [
      {
        kind: "walk",
        from: v3(-12, TERRACES[0].top, walkway(TERRACES[0])),
        to: v3(-3.5, TERRACES[0].top, walkway(TERRACES[0])),
        start: 0.4,
      },
      {
        kind: "walk",
        from: v3(11, TERRACES[1].top, walkway(TERRACES[1])),
        to: v3(3, TERRACES[1].top, walkway(TERRACES[1])),
        start: 0.7,
      },
      { kind: "sit", at: v3(-8.5, TERRACES[1].top, walkway(TERRACES[1])), facing: 0 },
    ]);
    street.animations.push((_, dt) => people(dt));
  } catch {
    // No neighbour model yet: the street is just quieter.
  }

  return street;
}
