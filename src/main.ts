// Mahalle Tactics: the welcome screen, then a game against three bot mahalles. Buy
// neighbours at the bakkal, drag them from the bench (a row of upturned bakkal crates) onto
// your half of the board, and watch them fight. Rules live in game/match.ts, the fight in
// game/combat.ts; this file draws them and handles the pointer.

// The two typefaces come with the game (no requests to font services): Latin and Latin
// Extended subsets load as the text needs them, so Turkish letters work.
import { asset } from "./assets.ts";
import "@fontsource/grandstander/400.css";
import "@fontsource/grandstander/500.css";
import "@fontsource/grandstander/600.css";
import "@fontsource/grandstander/700.css";
import "@fontsource/caveat-brush/400.css";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { type GLTF, GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { Atmosphere, nightForRound, SEASONS } from "./scene/atmosphere.ts";
import { Board, type Tile } from "./scene/board.ts";
import { CAST, type Projectile, SHOP_ODDS, traitCounts, type TraitId, UNIT, type UnitDef } from "./game/cast.ts";
import { CoinRow } from "./game/coins.ts";
import { webkit } from "./browser.ts";
import { ABILITY_COLOR, Combat, type Fighter, type FighterSpec, stoneMaterial } from "./game/combat.ts";
import * as poly from "./game/polyfx.ts";
import { type Hex, key, mirror, PLAYER_ROWS } from "./game/hex.ts";
import { lang, type StringId, t, tx } from "./game/i18n.ts";
import { InfoBox, type InfoSubject } from "./game/infobox.ts";
import {
  BENCH_SIZE,
  type FightResult,
  growCost,
  Match,
  MAX_TEAM,
  type Piece,
  type Place,
  type Player,
  REROLL_COST,
  type RoundOutcome,
  sellValue,
} from "./game/match.ts";
import { type BarSource, Overlay } from "./game/overlay.ts";
import * as props from "./game/props.ts";
import type { HudState, PlayerRow, ReportRow, ShopCard } from "./hud/data.ts";
import { Hud } from "./hud/hud.ts";
import { ItemsGuide } from "./hud/items-guide.ts";
import { Planner } from "./hud/planner.ts";
import { settings } from "./settings.ts";
import { VERSION } from "./version.ts";
import { buildStreet, type Season, STREET_Y } from "./scene/street.ts";
import { Gallery } from "./ui/gallery.ts";
import { installTooltips } from "./hud/tooltip.ts";
import { VolumeControl } from "./hud/volume.ts";
import { sound } from "./sound.ts";
import { contactTime, easeArm, pinRootMotion, releaseTime, strikeTime, Unit } from "./scene/unit.ts";
import { type SavedGame, Welcome } from "./ui/welcome.ts";
import { Coach } from "./hud/coach.ts";
import { PassCard, RewardPicker } from "./hud/turns.ts";
import { fatal } from "./ui/fatal.ts";
import { type Threat, type ThreatUnit } from "./game/threats.ts";
import { animateThreat, facingForward, type ThreatLooks, threatUnit } from "./scene/threat-models.ts";
import {
  combine as combineItems,
  equipResult,
  isComponent,
  type ItemId,
  ITEMS,
  randomComponent,
} from "./game/items.ts";
import { itemCard, itemIcon } from "./hud/item-icons.ts";
import { TRAIT_COLOR } from "./hud/trait-icons.ts";

const canvas = document.querySelector<HTMLCanvasElement>("#scene")!;
const STAR_SCALE = [1, 1, 1.12, 1.25];
const PLANNING_SECONDS = 30;
const FIRST_PLANNING_SECONDS = 45;
const RIVALS = ["Yan Mahalle", "Çarşı", "Sanayi"];
const FIGHT_MUSIC: string | undefined = "music-fight"; // a calm tune under the fights (public/assets/sounds); undefined for none

// ---- renderer, camera, light ----------------------------------------------------------

// No WebGL (switched off, an old or blocklisted graphics card): say so rather than show a blank page.
const renderer = (() => {
  try {
    return new THREE.WebGLRenderer({ canvas, antialias: true });
  } catch (error) {
    fatal(t("noWebglTitle"), t("noWebglText"));
    throw error;
  }
})();
// Safari, and every browser on an iPhone or iPad (they all use Safari's engine), builds shaders
// and fills pixels more slowly than Chrome: a smaller shadow map and fewer pixels there (browser.ts).
// Pixels drawn a frame, at most: a big Retina window at twice its size is 15 million pixels
// (each antialiased), so the sharpness steps down until it fits. `pixelStep` is how far the
// slow-computer watch (watchSpeed) has stepped it down since.
const PIXEL_BUDGET = webkit ? 5.2e6 : 8.3e6;
let pixelStep = 0;
function pixelRatioFor(w: number, h: number): number {
  const fits = Math.sqrt(PIXEL_BUDGET / Math.max(1, w * h));
  return Math.max(1, Math.min(devicePixelRatio, 2, fits) - pixelStep);
}
renderer.setPixelRatio(pixelRatioFor(innerWidth, innerHeight));
// checking every shader for errors makes the browser wait for each to finish building, which
// undoes building them in the background (and is slowest in Safari): only while developing
renderer.debug.checkShaderErrors = import.meta.env.DEV;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xb6c8bb);
scene.fog = new THREE.Fog(0xb6c8bb, 22, 46); // the far terraces fade into a light haze

// From the console: game.debug.speed = 0.2 for slow motion, game.debug.orbit = true to lift
// the camera limits and look around freely.
const debug = { speed: 1, orbit: false };

const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
const CAMERA_DIRECTION = new THREE.Vector3(0, 7.6, 8.6).normalize();
const VIEW = { halfWidth: 5.5, halfDepth: 5.0 }; // the board and the bench of crates
// What the camera looks at: a little in front of the board's middle, so the board and the
// bench of crates sit above the bakkal at the bottom of the screen.
const HOME = new THREE.Vector3(0, 0.2, 2.6);
let homeDistance = 18;
// In a game the home view is fitted to the screen (see frameHome): where it looks and how far
// back it stands.
const homeTarget = HOME.clone();
let gameDistance = 18;

// Like TFT's: wheel to zoom toward the cursor, left-drag to turn a little, right-drag to
// slide along the street. It never leaves the framed slice of the mahalle.
const controls = new OrbitControls(camera, canvas);
controls.target.copy(HOME);
controls.enableDamping = true;
controls.zoomToCursor = true;
controls.screenSpacePanning = false;
const LIMITS = { turn: 0.45, polar: [0.55, 1.05], minDistance: 6.5, pan: { x: 4.5, back: -6.5, front: 3 } };

function applyLimits(free: boolean): void {
  controls.minAzimuthAngle = free ? -Infinity : -LIMITS.turn;
  controls.maxAzimuthAngle = free ? Infinity : LIMITS.turn;
  controls.minPolarAngle = free ? 0 : LIMITS.polar[0];
  controls.maxPolarAngle = free ? 1.45 : LIMITS.polar[1];
  controls.minDistance = free ? 2 : LIMITS.minDistance;
  controls.maxDistance = free ? 60 : gameDistance * 1.04;
}

controls.addEventListener("change", () => {
  if (debug.orbit) return;
  const target = controls.target;
  const clamped = new THREE.Vector3(
    THREE.MathUtils.clamp(target.x, -LIMITS.pan.x, LIMITS.pan.x),
    homeTarget.y,
    THREE.MathUtils.clamp(target.z, LIMITS.pan.back, LIMITS.pan.front),
  );
  if (!clamped.equals(target)) {
    camera.position.add(clamped.clone().sub(target));
    target.copy(clamped);
  }
});

// Whether the player has zoomed or panned since the view was last put home: a resize (a phone
// turning, its address bar sliding) keeps their view rather than snapping it back.
let userMoved = false;
controls.addEventListener("start", () => (userMoved = true));

function resetView(): void {
  controls.target.copy(homeTarget);
  camera.position.copy(homeTarget).addScaledVector(CAMERA_DIRECTION, gameDistance);
  controls.update();
  userMoved = false;
}

// Soft late-afternoon light from the west: the painted textures carry most of the shading.
const hemi = new THREE.HemisphereLight(0xf8f6ff, 0x8f8088, 1.6);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff0dc, 2.4);
sun.position.set(-8, 11, 5);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(webkit ? 2048 : 4096); // redrawn every frame; 2048 still gives ~73 texels a metre
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 40 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
sun.shadow.radius = 3;
scene.add(sun);
const atmosphere = new Atmosphere(scene, sun, hemi);

function resize(): void {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  renderer.setPixelRatio(pixelRatioFor(w, h));
  renderer.setSize(w, h, false);
  camera.clearViewOffset();
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  const vertical = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  homeDistance = Math.max(VIEW.halfWidth / (vertical * camera.aspect), VIEW.halfDepth / vertical);
  if (phase !== "menu" && phase !== "over") {
    const kept = userMoved ? { target: controls.target.clone(), position: camera.position.clone() } : undefined;
    frameHome(w, h);
    if (kept) {
      controls.target.copy(kept.target);
      camera.position.copy(kept.position);
      controls.update();
    } else resetView();
  }
  applyLimits(debug.orbit);
}

// What a game's home view must show: the board, both benches and whoever stands on them.
const FRAME = [-4.2, 4.2].flatMap((x) => [0, 1.2].flatMap((y) => [-4.25, 4.35].map((z) => new THREE.Vector3(x, y, z))));
const ROUND_CARD = 78; // px kept clear at the top for the round card, until it can be measured

// The shop covers the bottom of the screen, so the board is framed in the band between the
// round card and the shop: the camera's view is shifted so its middle is that band's middle,
// then it stands back just far enough for everything in FRAME to fit, evened out top and bottom.
function frameHome(w: number, h: number): void {
  const shop = hud.shopRect;
  const bottom =
    shop.height > 0 ? THREE.MathUtils.clamp(shop.top - canvas.getBoundingClientRect().top - 6, h * 0.5, h) : h;
  document.documentElement.style.setProperty("--shop-top", `${Math.round(bottom)}px`); // the traits list centres on it
  const card = document.querySelector(".hud-top")?.getBoundingClientRect();
  // clear of the round card, though never more than a third of the band (a very short window)
  const top = Math.min(card && card.height > 0 ? card.bottom + 4 : ROUND_CARD, bottom * 0.3);
  const side = THREE.MathUtils.clamp(w * 0.17, 12, 250); // clear of the traits list and the players
  const full = top + bottom; // a view this tall, centred on the band
  camera.aspect = w / full;
  camera.setViewOffset(w, full, 0, 0, w, h);
  camera.updateProjectionMatrix();
  const yTop = 1 - (2 * top) / h;
  const yBottom = 1 - (2 * bottom) / h;
  const xMax = 1 - (2 * side) / w;
  const point = new THREE.Vector3();
  const place = (target: THREE.Vector3, distance: number) => {
    camera.position.copy(target).addScaledVector(CAMERA_DIRECTION, distance);
    camera.lookAt(target);
    camera.updateMatrixWorld();
  };
  const extent = () => {
    let x = 0;
    let low = Infinity;
    let high = -Infinity;
    for (const corner of FRAME) {
      point.copy(corner).project(camera);
      x = Math.max(x, Math.abs(point.x));
      low = Math.min(low, point.y);
      high = Math.max(high, point.y);
    }
    return { x, low, high };
  };
  const target = new THREE.Vector3(0, 0.6, 0);
  let distance = 18;
  const vertical = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  for (let pass = 0; pass < 4; pass++) {
    let near = 4;
    let far = 90;
    for (let i = 0; i < 22; i++) {
      const mid = (near + far) / 2;
      place(target, mid);
      const e = extent();
      if (e.x <= xMax && e.low >= yBottom && e.high <= yTop) far = mid;
      else near = mid;
    }
    distance = far;
    place(target, distance);
    const e = extent();
    // too high on screen: look a little further away, which lowers it (and the other way round)
    target.z -= ((e.low + e.high) / 2 - (yTop + yBottom) / 2) * distance * vertical * 1.5;
  }
  homeTarget.copy(target);
  gameDistance = distance;
}
new ResizeObserver(resize).observe(canvas);

// ---- screens: welcome, HUD, overlay ----------------------------------------------------

type Phase = "menu" | "planning" | "fight" | "result" | "over";
let phase: Phase = "menu";

const hudRoot = document.querySelector<HTMLElement>("#hud")!;
const overlay = new Overlay(document.body, camera, canvas);
const welcome = new Welcome(document.body, {
  play: () => newGame(),
  saved: () => savedSummary(),
  together: (names) => newGame(names),
  resume: () => resumeGame(),
  characters: () => gallery.show(),
  planner: () => planner.show(),
  items: () => itemsGuide.show(),
});
const hud = new Hud(hudRoot, {
  buy: (slot) => buy(slot),
  reroll: () => {
    if (!match || phase === "over") return;
    if (!match.reroll(match.you)) return hud.toast(t("notEnough"), "warn");
    sound.play("reroll");
    renderHud();
  },
  toggleLock: () => {
    if (!match) return;
    match.you.locked = !match.you.locked;
    sound.play("click");
    renderHud();
  },
  grow: () => {
    if (!match || !match.grow(match.you)) return hud.toast(t("notEnough"), "warn");
    sound.play("grow");
    renderHud();
  },
  ready: () => readyUp(),
  dragItem: (index, event) => startItemDrag(index, event),
  traitHover: (id) => {
    if (id) traitPointed = true;
    markedTrait = id;
    applyMarks();
  },
  pause: () => setPaused(!paused),
  speed: () => {
    settings.set({ fast: !settings.get().fast });
    sound.play("click");
    renderHud();
  },
  resume: () => setPaused(false),
  items: () => itemsGuide.show(),
  quit: () => {
    setPaused(false);
    toMenu();
  },
  planner: () => {
    sound.play("click");
    planner.show();
  },
  visit: (name) => {
    sound.play("click");
    visitRival(name);
  },
  back: () => {
    sound.play("click");
    visitRival(undefined);
  },
});

// Sound: the files load in the background once the models are in (see ready.then: the 57 sound
// files fetched at the same time slowed the models' download, which the loading bar waits on),
// and the browser lets them out after the first click or key. Effects are panned by where they
// happen on screen. The control sits in the bottom-left corner.
new VolumeControl(document.body);
installTooltips(); // any element with a data-tip, anywhere on screen
// a soft click for the menus' and the planner's buttons (the shop's have their own sounds)
const CLICKY =
  ".w-option, .w-extra, .w-lang, .w-switch button, .w-link, .pl-tile, .pl-slot, .pl-button, .pl-close, .rp-tab, .ga-tile, .ga-close, .ig-cell, .ig-make";
addEventListener("click", (event) => (event.target as Element | null)?.closest?.(CLICKY) && sound.play("click"), {
  capture: true,
});
// Browsers let sound start only from a user's gesture; on touch screens that's the release, not
// the press, so every kind is tried.
for (const type of ["pointerdown", "pointerup", "touchend", "click", "keydown"])
  addEventListener(type, () => sound.unlock(), { capture: true });
document.addEventListener("visibilitychange", () => sound.setAway(document.hidden));
sound.setPanner((at) => (at as THREE.Vector3).clone().project(camera).x);
// The menu and planning have no tune, only the street (the planning tune sounded like a horn);
// the fight has its own.

// The street's loops for the time of day and the season: birds and chatter by day, crickets
// at night, rain in spring, wind in winter.
function streetSound(night: number): void {
  sound.street({
    "street-day": 1 - night,
    "street-night": night,
    rain: season === "spring" ? 1 : 0,
    wind: season === "winter" ? 1 : 0,
  });
}
const planner = new Planner(document.body, () => renderHud());
const itemsGuide = new ItemsGuide(document.body); // from the menu: how items work, every recipe
// the neighbours in 3D, from the menu (each shown character is made fresh, with what they hold)
const gallery = new Gallery(document.body, (id) => (assets ? makeUnit(id, 1) : undefined));
hud.hide(true);
lang.onChange(() => match && renderHud());

// ---- the board, the street and the bench ----------------------------------------------

const board = new Board(7, 6);
scene.add(board.group);
// Everything loaded goes through one manager, which counts the files as they come in: the
// welcome screen's bar shows that for the first 90%, and the warm-up after it for the rest.
// The files are asked for in a few waves, so the total grows at first: the count from the last
// visit (kept in this browser) keeps the bar from leaping ahead.
const LOAD_KEY = "mahalle-tactics.files";
let expectedFiles = 0;
try {
  expectedFiles = Number(localStorage.getItem(LOAD_KEY)) || 0;
} catch {
  // storage blocked: the bar just counts what it knows of
}
const loading = new THREE.LoadingManager();
let filesSeen = 0;
loading.onProgress = (_url, loaded, total) => {
  filesSeen = Math.max(filesSeen, total);
  welcome.setProgress((0.9 * loaded) / Math.max(total, expectedFiles, 1));
};
loading.onLoad = () => {
  try {
    localStorage.setItem(LOAD_KEY, String(filesSeen));
  } catch {
    // as above
  }
};
const loader = new GLTFLoader(loading);
const textures = new THREE.TextureLoader(loading);

// The bench: eight upturned wooden bakkal crates in front of the board.
const BENCH = { z: 3.86, spacing: 0.97, top: STREET_Y + 0.22 };
const benchSpot = (slot: number) =>
  new THREE.Vector3((slot - (BENCH_SIZE - 1) / 2) * BENCH.spacing, BENCH.top, BENCH.z);

// One crate, made like the real thing out of rounded slats: three boards on top to stand on, two
// slats along each side with gaps between them, a post in each corner, and the dark inside
// showing through the gaps. The boards are in slightly different pine tones (four mixes, by
// `variant`); the faint grain comes from the material's map.
const CRATE = { w: 0.8, h: 0.22, d: 0.58 };
function crateGeometry(variant: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const color = new THREE.Color();
  const add = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number, radius: number) => {
    const g = new RoundedBoxGeometry(w, h, d, 2, Math.min(radius, w / 2.01, h / 2.01, d / 2.01));
    g.translate(x, y, z);
    color.setHex(hex);
    const n = g.getAttribute("position").count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colors.set([color.r, color.g, color.b], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    parts.push(g);
  };
  const tones = [0xdcaa68, 0xcc9757, 0xe4b77a, 0xd4a160, 0xc48b4c];
  const tone = (k: number) => tones[(variant * 2 + k * 3) % tones.length];
  const { w, h, d } = CRATE;
  add(w - 0.07, h - 0.06, d - 0.07, 0, -0.015, 0, 0x4a3426, 0.01); // the inside
  const gap = 0.022;
  const board = (d - 2 * gap) / 3;
  for (let k = 0; k < 3; k++)
    add(w, 0.036, board, 0, h / 2 - 0.018, -d / 2 + board / 2 + k * (board + gap), tone(k), 0.015);
  const slats = [-h / 2 + 0.045, -h / 2 + 0.128];
  slats.forEach((y, k) => {
    for (const z of [-d / 2 + 0.013, d / 2 - 0.013]) add(w - 0.03, 0.062, 0.026, 0, y, z, tone(3 + k), 0.011);
    for (const x of [-w / 2 + 0.013, w / 2 - 0.013]) add(0.026, 0.062, d - 0.03, x, y, 0, tone(4 + k), 0.011);
  });
  for (const x of [-w / 2 + 0.032, w / 2 - 0.032])
    for (const z of [-d / 2 + 0.032, d / 2 - 0.032]) add(0.06, h - 0.032, 0.06, x, -0.016, z, 0xa8733f, 0.014);
  return mergeGeometries(parts)!;
}

// Faint wood grain, near white so the slats' own colours show through.
function grainTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#f6f1ea";
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = "rgba(120, 84, 52, 0.16)";
  ctx.lineWidth = 1.2;
  for (let k = 0; k < 14; k++) {
    const y = 4 + k * 9 + (k % 3) * 1.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(40, y - 3, 86, y + 4, 128, y);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Whether a spot is on one of the benches' crates (yours or the rival's) rather than the board.
const onCrate = (at: THREE.Vector3) => Math.abs(Math.abs(at.z) - BENCH.z) < 0.4;

// The rival's bench mirrors yours at the far end of the board.
const enemyBenchSpot = (slot: number) => benchSpot(slot).multiply(new THREE.Vector3(-1, 1, -1));

const crates: THREE.Mesh[] = [];
{
  const variants = [0, 1, 2, 3].map(crateGeometry);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, map: grainTexture(), roughness: 0.92 });
  const stamp = ["#a94f55", "#1f6f8c", "#6f9a72"];
  for (let slot = 0; slot < BENCH_SIZE; slot++) {
    const far = new THREE.Mesh(variants[(slot + 2) % 4], material);
    const there = enemyBenchSpot(slot);
    far.position.set(there.x, STREET_Y + CRATE.h / 2, there.z);
    far.rotation.y = Math.PI + (((slot * 3) % 5) - 2) * 0.025;
    far.castShadow = far.receiveShadow = true;
    scene.add(far);
    const crate = new THREE.Mesh(variants[slot % 4], material);
    const at = benchSpot(slot);
    crate.position.set(at.x, STREET_Y + CRATE.h / 2, at.z);
    crate.rotation.y = (((slot * 7) % 5) - 2) * 0.025;
    crate.castShadow = crate.receiveShadow = true;
    crate.userData.slot = slot;
    // a stencilled maker's mark on the upper front slat of some crates
    if (slot % 3 !== 1) {
      const mark = new THREE.Mesh(
        new THREE.CircleGeometry(0.024, 16),
        new THREE.MeshBasicMaterial({ color: stamp[slot % 3], transparent: true, opacity: 0.75 }),
      );
      mark.position.set(0.24, -CRATE.h / 2 + 0.128, CRATE.d / 2 + 0.002);
      crate.add(mark);
    }
    crates.push(crate);
    scene.add(crate);
  }
}

// Gold at the edge of the board: a coin for every ₺10, yours on the left, the rival's on the right.
const yourCoins = new CoinRow(-4.5, 0.75, 0.52, STREET_Y);
const theirCoins = new CoinRow(4.5, -0.75, -0.52, STREET_Y);
scene.add(yourCoins.group, theirCoins.group);

// Empty hexes on your half, one for each free team spot: a dashed outline with a plus, so
// you can see at a glance that someone else can join.
function slotTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.strokeStyle = "rgba(255, 250, 236, 0.95)";
  ctx.lineWidth = 9;
  ctx.setLineDash([22, 14]);
  ctx.lineCap = "round";
  ctx.beginPath();
  for (let k = 0; k <= 6; k++) {
    const a = Math.PI / 2 + (k * Math.PI) / 3;
    const [x, y] = [128 + Math.cos(a) * 100, 128 + Math.sin(a) * 100];
    if (k) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  }
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(128, 96);
  ctx.lineTo(128, 160);
  ctx.moveTo(96, 128);
  ctx.lineTo(160, 128);
  ctx.stroke();
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
// Your back row first, from the left; then the middle row, then the front.
const SLOT_ORDER: [number, number][] = [5, 4, 3].flatMap((row) =>
  [0, 1, 2, 3, 4, 5, 6].map((col): [number, number] => [col, row]),
);
const slotMaterial = new THREE.MeshBasicMaterial({
  map: slotTexture(),
  transparent: true,
  opacity: 0.8,
  depthWrite: false,
});
const slotMarks = Array.from({ length: 9 }, () => {
  const mark = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), slotMaterial);
  mark.rotation.x = -Math.PI / 2;
  mark.visible = false;
  scene.add(mark);
  return mark;
});

function showFreeSlots(): void {
  for (const mark of slotMarks) mark.visible = false;
  if (!match || phase !== "planning" || visiting) return;
  const taken = new Set(
    match.onBoard(match.you).map((p) => `${(p.place as { hex: Hex }).hex.col},${(p.place as { hex: Hex }).hex.row}`),
  );
  const free = Math.max(0, match.you.teamCap - taken.size);
  const spots = SLOT_ORDER.filter(([c, r]) => !taken.has(`${c},${r}`)).slice(0, Math.min(free, slotMarks.length));
  spots.forEach(([c, r], i) => {
    const tile = board.tile(c, r);
    slotMarks[i].position.set(tile.center.x, tile.center.y + 0.006, tile.center.z);
    slotMarks[i].visible = true;
  });
}

// ---- loading ------------------------------------------------------------------------

// Painted props made like the cast (art/props: an image, then a 3D model), for the things the
// street vendors carry: the Gas Man's tüp, the Water Man's demijohn, the Junk Man's radio and
// the Mussel Seller's bucket.
const PAINTED_PROPS = ["tup", "damacana", "radyo", "midye-kovasi"] as const;
type PaintedProp = (typeof PAINTED_PROPS)[number];

// Their surfaces matte like everything else in the street (no shine), casting shadows.
function matteProp(scene: THREE.Object3D): THREE.Object3D {
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    const m = mesh.material as THREE.MeshStandardMaterial;
    if (m.isMeshStandardMaterial) {
      m.metalness = 0;
      m.roughness = Math.max(m.roughness, 0.8);
    }
  });
  return scene;
}

// A painted prop hanging from the fist by its top (a handle, a ring, a neck): `height` tall,
// its top `grip` above the hand (where the fingers close round it), `x` toward the palm. The
// code-made one when the painted model isn't there.
function hanging(id: PaintedProp, height: number, grip: number, fallback: () => THREE.Group, x = 0.03): THREE.Group {
  const source = assets?.painted[id];
  if (!source) return fallback();
  const model = source.clone(true); // shares the loaded geometry: marked so a unit going keeps it
  model.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.userData.keep = true;
  });
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const k = height / size.y;
  const centre = box.getCenter(new THREE.Vector3());
  model.scale.setScalar(k);
  model.position.set(-centre.x * k + x, -box.max.y * k + grip, -centre.z * k);
  const g = new THREE.Group();
  g.add(model);
  return g;
}

const ready = (async () => {
  const [street, gltfs, developer, bulldozer, held] = await Promise.all([
    buildStreet(loader, textures),
    Promise.all(CAST.map(async (def) => [def.id, await loader.loadAsync(asset(`units/${def.id}.glb`))] as const)),
    loader.loadAsync(asset("units/muteahhit.glb")), // the threats' boss, rigged like the cast
    loader.loadAsync(asset("props/kepce.glb")),
    // the painted things the vendors carry; one that fails to load leaves the code-made one
    Promise.all(
      PAINTED_PROPS.map(
        async (id) =>
          [
            id,
            await loader
              .loadAsync(asset(`props/${id}.glb`))
              .then((g) => matteProp(g.scene))
              .catch(() => undefined),
          ] as const,
      ),
    ),
  ]);
  scene.add(street.group);
  const models = Object.fromEntries(gltfs) as Record<string, GLTF>;
  for (const gltf of [...Object.values(models), developer]) pinRootMotion(gltf); // everyone stays on their hex
  // Teyze and Babaanne share an idle whose hand goes up to the chin and into the face; their
  // arm does a little less of it, just enough that no finger is inside the head (measured).
  easeArm(models.teyze, "idle", 0.88);
  easeArm(models.babaanne, "idle", 0.75);
  // When each attack lands: a throw when the hand is fastest (letting go), a punch or kick
  // at full reach (contact). The second attack's striking limb is found from the clip.
  const landing = (gltf: GLTF, clip: string, bone: string, thrown: boolean) =>
    thrown ? releaseTime(gltf, clip, bone) : contactTime(gltf, clip, bone);
  const timing = (
    m: GLTF,
    def: Pick<UnitDef, "projectile" | "attackBone" | "attack2Bone" | "specialBone">,
  ): Release => {
    const thrown = !!def.projectile;
    const has2 = m.animations.some((c) => c.name === "attack2");
    // a strike lands with whichever limb reaches out (a punch or a kick), unless the cast says
    const strike = thrown
      ? undefined
      : def.attackBone
        ? { at: landing(m, "attack", def.attackBone, false), bone: def.attackBone }
        : strikeTime(m, "attack");
    return {
      attack: strike ? strike.at : landing(m, "attack", def.attackBone ?? "RightHand", true),
      attackBone: strike ? strike.bone : def.attackBone,
      ...(has2
        ? thrown
          ? { attack2: releaseTime(m, "attack2", "RightHand"), attack2Bone: "RightHand" }
          : def.attack2Bone
            ? { attack2: landing(m, "attack2", def.attack2Bone, false), attack2Bone: def.attack2Bone }
            : (({ at, bone }) => ({ attack2: at, attack2Bone: bone }))(strikeTime(m, "attack2"))
        : {}),
      special: releaseTime(
        m,
        m.animations.some((c) => c.name === "special") ? "special" : "point",
        def.specialBone ?? "RightHand",
      ),
    };
  };
  // Worked out the first time each is asked for (sampling every clip of all twenty at once took
  // ~120 ms of loading in Safari); once the menu is up the rest are worked out in the
  // background, one per pause (primeReleases).
  const release = {} as Record<string, Release>;
  const later = (id: string, make: () => Release) =>
    Object.defineProperty(release, id, {
      configurable: true,
      enumerable: true,
      get: () => {
        const value = make();
        Object.defineProperty(release, id, { value, enumerable: true });
        return value;
      },
    });
  for (const def of CAST) later(def.id, () => timing(models[def.id], def));
  later("muteahhit", () => timing(developer, { projectile: "stamp" })); // he throws his papers
  const looks: ThreatLooks = { cast: models, developer, bulldozer: facingForward(bulldozer) };
  const painted = Object.fromEntries(held.filter(([, scene]) => scene)) as Partial<Record<PaintedProp, THREE.Object3D>>;
  return { street, models, release, looks, painted };
})();

type Release = { attack: number; attackBone?: string; attack2?: number; attack2Bone?: string; special: number };
let assets: Awaited<typeof ready> | undefined;
// The season turns every two matches, in order (spring, summer, autumn, winter), counted in
// this browser; the first one is picked at random.
const SEASON_KEY = "mahalle-tactics.matches";
function matchesPlayed(): number {
  try {
    const saved = Number(localStorage.getItem(SEASON_KEY));
    if (Number.isFinite(saved) && localStorage.getItem(SEASON_KEY) !== null) return saved;
    const start = Math.floor(Math.random() * SEASONS.length) * 2; // a random season, at its first match
    localStorage.setItem(SEASON_KEY, String(start));
    return start;
  } catch {
    return 0;
  }
}
let played = matchesPlayed();
const seasonFor = (n: number): Season => SEASONS[Math.floor(n / 2) % SEASONS.length];
let season: Season = seasonFor(played);
atmosphere.setSeason(season);
streetSound(0);
ready.catch((error: unknown) => {
  // a model or the street didn't download: the menu would wait for ever, so say so and offer a retry
  console.error(error);
  fatal(t("loadFailedTitle"), t("loadFailedText"), true, t("tryAgain"));
});
ready.then(async (a) => {
  assets = a;
  void sound.load(); // now, not with the models: see the note by the volume control
  atmosphere.attach(a.street);
  atmosphere.cover(board.group, 0.3); // only a dusting on the board, so it stays readable
  for (const crate of crates) atmosphere.cover(crate, 0.7);
  welcome.setProgress(0.92);
  try {
    await warmUp();
  } catch {
    // only a head start: whatever wasn't prepared is prepared when it first shows up
  }
  welcome.setProgress(1);
  welcome.setLoading(false);
  primeReleases(a.release);
});

// When each character's attacks land, worked out in the background once the menu is up: one
// character per pause, so a fight never waits for them.
function primeReleases(release: Record<string, Release>): void {
  const ids = Object.keys(release);
  const next = () => {
    const id = ids.shift();
    if (!id) return;
    void release[id]; // the getter works it out and keeps it
    setTimeout(next, 30);
  };
  setTimeout(next, 500);
}

// Everything the game will draw, drawn once while the menu loads: every character's textures
// go up to the graphics card and every kind of material, the weather and the effects get its
// shader built. Otherwise the first time a character, a season or an effect showed up, the
// game stopped for a moment (50 to 120 ms) to do it.
async function warmUp(): Promise<void> {
  const shelf = new THREE.Group(); // in front of the camera for one compile, never on screen
  const units: Unit[] = [];
  for (const id of Object.keys(assets!.models)) units.push(makeUnit(id, 1));
  for (const id of Object.keys(assets!.models)) units.push(makeUnit(id, 2)); // with the star glow
  for (const kind of ["gull", "dog", "snatcher", "bulldozer", "developer"] as const)
    units.push(threatUnit(kind, 1, assets!.looks));
  for (const unit of units) shelf.add(unit.root);
  const maps = [
    props.impactTexture(),
    props.streakTexture(),
    props.plusTexture(),
    props.puffTexture(),
    props.dotTexture(),
    goldStar(),
  ];
  for (const color of new Set(Object.values(ABILITY_COLOR)))
    maps.push(props.impactTexture(color), props.twinkleTexture(color));
  for (const map of maps)
    shelf.add(new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false })));
  // what gets thrown in a fight (each made only when thrown) and the effect meshes: a ring and
  // a ribbon trail with per-vertex colour
  const thrown: Projectile[] = [
    "peg",
    "simit",
    "ball",
    "sugar",
    "seed",
    "candy",
    "checker",
    "stamp",
    "mussel",
    "chestnut",
    "nut",
    "leblebi",
  ];
  for (const kind of thrown) shelf.add(props.projectile(kind));
  shelf.add(
    props.slipper(),
    props.yarnBall(),
    props.bigBall(),
    props.bigSimit(),
    props.tea(),
    props.lemon(),
    props.tomatoCrate(),
    props.coals(),
  );
  shelf.add(props.ring(0xffffff));
  const ribbon = new THREE.BufferGeometry();
  ribbon.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  ribbon.setAttribute("color", new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], 4));
  shelf.add(
    new THREE.Mesh(
      ribbon,
      new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    ),
  );
  shelf.add(
    new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false }),
    ),
  );
  // a heavy blow's cracks and pebbles (their shaders were built on every cast: nothing else
  // kept them)
  shelf.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.05, 1), stoneMaterial()));
  for (const piece of poly.samples()) shelf.add(piece); // the low-poly bits specials are made of
  shelf.add(
    new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: props.crackTexture(), transparent: true, opacity: 0, depthWrite: false }),
    ),
  );
  scene.add(shelf);
  // the weather and the seasons' pieces are hidden until their time: shown for the compile
  const hidden: THREE.Object3D[] = [];
  scene.traverse((o) => {
    if (!o.visible) {
      hidden.push(o);
      o.visible = true;
    }
  });
  try {
    // The work is cut into slices of about 25 ms with a pause between them, so the page keeps
    // drawing (the loading bar moves) instead of standing still for a quarter of a second at a
    // time: in Safari the uploads took ~190 ms and the frame ~280 ms, each in one piece.
    const textures = new Set<THREE.Texture>();
    shelf.traverse((o) => {
      const material = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      for (const m of material ? (Array.isArray(material) ? material : [material]) : []) {
        for (const value of Object.values(m))
          if ((value as THREE.Texture | null)?.isTexture) textures.add(value as THREE.Texture);
      }
    });
    let slice = performance.now();
    const breathe = async () => {
      if (performance.now() - slice < 25) return;
      await new Promise((r) => setTimeout(r, 0));
      slice = performance.now();
    };
    for (const texture of textures) {
      renderer.initTexture(texture);
      await breathe();
    }
    await renderer.compileAsync(scene, camera);
    // and see-through: a character fading (falling, leaving, coming back after a fight) turns
    // see-through, another shader. The shelf's materials keep both, so it's built once, now.
    for (const unit of units) unit.fade(0.5);
    await renderer.compileAsync(scene, camera);
    for (const unit of units) unit.fade(1);
    // and one frame drawn behind the menu with nothing culled, so every shape (the street's
    // and the characters') and the shadow map go up to the graphics card now rather than on
    // the first frame of a game (that froze it for two seconds)
    const culled: THREE.Object3D[] = [];
    scene.traverse((o) => {
      if (o.frustumCulled) {
        culled.push(o);
        o.frustumCulled = false;
      }
    });
    // drawn a part at a time (about 120 thousand triangles each), the rest hidden: each shape
    // still goes up once, and no single frame does it all. Lights stay as they are (switching
    // one off would rebuild every shader).
    const drawn: THREE.Object3D[][] = [[]];
    let triangles = 0;
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh && !(o as THREE.Points).isPoints && !(o as THREE.Line).isLine && !(o as THREE.Sprite).isSprite)
        return;
      const g = mesh.geometry;
      const count = (g?.index ? g.index.count : (g?.attributes.position?.count ?? 0)) / 3;
      triangles +=
        count * ((o as THREE.InstancedMesh).isInstancedMesh ? Math.max(1, (o as THREE.InstancedMesh).count) : 1);
      drawn[drawn.length - 1].push(o);
      if (triangles > 120_000) {
        drawn.push([]);
        triangles = 0;
      }
    });
    const all = drawn.flat();
    for (const part of drawn) {
      for (const o of all) o.visible = false;
      for (const o of part) o.visible = true;
      renderer.render(scene, camera);
      await new Promise((r) => setTimeout(r, 0));
    }
    for (const o of all) o.visible = true; // as they were (the hidden ones are hidden again below)
    for (const o of culled) o.frustumCulled = true;
  } finally {
    for (const o of hidden) o.visible = false;
    // its materials are kept, not freed: a shader stays built only while some material uses it
    scene.remove(shelf);
  }
}

// ---- pieces on the board and bench --------------------------------------------------

interface View extends BarSource {
  piece: Piece;
  unit: Unit;
  barsHidden: boolean;
}

const views = new Map<number, View>();
let match: Match | undefined;

// What a star looks like beyond its size: a glow round the body's edges, silver at ★2 and gold
// at ★3. (There were rings on the ground too; the stars are on the badge of the bar over the
// head now, and nothing draws circles round the characters.)
const STAR_LOOK: Record<number, { rim: number; strength: number }> = {
  2: { rim: 0xb4d4ff, strength: 0.55 },
  3: { rim: 0xffc94a, strength: 0.85 },
};

function makeUnit(id: string, star: number): Unit {
  const def = UNIT[id];
  const unit = new Unit(assets!.models[id], def.height);
  unit.root.scale.setScalar(STAR_SCALE[star]);
  const look = STAR_LOOK[star];
  if (look) unit.aura(look.rim, look.strength);
  // What each of them carries, held the way it would be (see Unit.grasp). With the arms
  // hanging in the idle pose, things point forward and a little down out of the fist rather
  // than hang down the leg; handles sit in a fist, the broom and the cane stand to the ground,
  // trays stay level and hang clear of the leg. The hand that attacks keeps what it attacks
  // with (or is left free to throw). Some keep their idle direction relative to the body while
  // following the hand (`level`): the clips are boxing-style, and something rigid in a fist
  // swings into the face in the guard; others stay rigid in the hand, where their idle
  // gestures would otherwise push them into the body. Which is which was measured against
  // every clip with the dev lab (src/dev/lab.ts).
  const h = def.height;
  const ahead = (down = 0.35, out = 0) => new THREE.Vector3(out, -down, 1);
  switch (id) {
    case "baba": // the newspaper he swats with, and the remote
      unit.grasp(props.gripAt(props.newspaper(0.22), 0, 0.02, 0, Math.PI), "RightHand", {
        frame: "aim",
        aim: ahead(-0.25),
        grip: "fist",
        level: true,
        label: "newspaper",
      });
      unit.grasp(props.gripAt(props.remote(), 0, -0.04, 0), "LeftHand", {
        frame: "aim",
        aim: ahead(0.6),
        grip: "fist",
        level: true,
        label: "remote",
      });
      break;
    case "bakkalci": // the tab book he smacks with, by its spine
      unit.grasp(props.heldBook(0.8), "RightHand", {
        frame: "aim",
        aim: ahead(-0.2),
        grip: "fist",
        level: true,
        label: "book",
      });
      break;
    case "berber": // rings in the fist, blades forward
      unit.grasp(props.gripAt(props.scissors(), 0, -0.02, 0, Math.PI), "RightHand", {
        frame: "aim",
        aim: ahead(0.4),
        grip: "fist",
        level: true,
        label: "scissors",
      });
      break;
    case "kapici":
      unit.grasp(props.broom(), "LeftHand", { frame: "upright", grip: "fist", palm: -0.03, label: "broom" }); // his right side kicks
      break;
    case "amca": // in the left hand: the right flicks the checkers
      unit.grasp(props.cane(h * 0.4), "LeftHand", {
        frame: "upright",
        grip: "fist",
        level: true,
        palm: -0.035,
        label: "cane",
      });
      break;
    case "muhtar": // by its grip, the horn forward and down
      unit.grasp(props.gripAt(props.megaphone(0.8), 0, 0.048, 0.008, Math.PI / 2), "LeftHand", {
        frame: "aim",
        aim: ahead(0.6, 1.5),
        grip: "fist",
        label: "megaphone",
      });
      break;
    case "cayci": // the tray hangs a hand's width out from his leg
      unit.grasp(props.teaTray(0.08), "LeftHand", { frame: "upright", grip: "fist", level: true, label: "tray" });
      break;
    case "teyze": // by one handle, the roller forward
      unit.grasp(props.gripAt(props.rollingPin(), 0, -0.15, 0), "LeftHand", {
        frame: "aim",
        aim: ahead(0.3),
        grip: "fist",
        level: true,
        label: "pin",
      });
      break;
    case "anne": // by the heel, the slipper forward, ready to smack
      unit.grasp(props.gripAt(props.slipper(0.22), 0, -0.1, 0, Math.PI / 2), "LeftHand", {
        frame: "aim",
        aim: ahead(0.35),
        grip: "fist",
        label: "slipper",
      });
      break;
    case "babaanne": // in her palm, the fingers curled round it (the palm faces her leg: +x here)
      unit.grasp(props.gripAt(props.yarnBall(0.055), 0.045, -0.01, 0.03), "LeftHand", {
        frame: "aim",
        aim: ahead(0.1, 0.5),
        grip: "cup",
        label: "yarn",
      });
      break;
    case "cocuk": // her football at her right foot, kicked away when she attacks
      unit.rest(props.projectile("ball"), new THREE.Vector3(-0.15, 0.11, 0.25), "ball", 0.11);
      break;
    case "simitci": // balanced on his cap, level, following his head (see Unit.carryOnHead)
      unit.carryOnHead(props.simitTray(), "tray");
      break;
    case "tupcu": // the tüp hanging from his left fist by its ring; he swings it, and kicks with his right foot
      unit.grasp(hanging("tup", 0.36, 0.025, props.gasCylinderInHand), "LeftHand", {
        frame: "upright",
        grip: "fist",
        level: true,
        label: "cylinder",
      });
      break;
    case "sucu": // the demijohn by its neck in his left fist; his right hand shoves
      unit.grasp(hanging("damacana", 0.34, 0.045, props.waterJug, 0.035), "LeftHand", {
        frame: "upright",
        grip: "fist",
        level: true,
        label: "jug",
      });
      break;
    case "pazarci": // a fat tomato in her left palm, the fingers round it; the right hand swats and throws
      unit.grasp(props.gripAt(props.tomato(0.05), 0.04, -0.01, 0.03), "LeftHand", {
        frame: "aim",
        aim: ahead(0.1, 0.5),
        grip: "cup",
        label: "tomato",
      });
      break;
    case "dondurmaci": // the long paddle he jabs with, forward and a little up out of the fist
      unit.grasp(props.gripAt(props.iceCreamPaddle(), 0, 0, 0, Math.PI), "RightHand", {
        frame: "aim",
        aim: ahead(-0.3),
        grip: "fist",
        level: true,
        label: "paddle",
      });
      break;
    case "midyeci": // a tin bucket of mussels by its handle; the right hand throws
      // held by its rim (its handle hangs down its side): the bucket outward of the hand
      unit.grasp(hanging("midye-kovasi", 0.21, 0.065, props.musselBucket, -0.07), "LeftHand", {
        frame: "upright",
        grip: "fist",
        level: true,
        label: "bucket",
      });
      break;
    case "misirci": // a roast corn on its stick, held out forward and up from the left fist, clear of the arm
      unit.grasp(props.gripAt(props.cornCob(1.35), 0, 0, 0, Math.PI), "LeftHand", {
        frame: "aim",
        aim: ahead(-0.6, 0.6),
        grip: "fist",
        level: true,
        label: "corn",
      });
      break;
    case "hurdaci": // an old radio from the junk, hanging by its handle (his loudspeaker)
      unit.grasp(hanging("radyo", 0.21, 0.015, props.oldRadio), "LeftHand", {
        frame: "upright",
        grip: "fist",
        level: true,
        label: "radio",
      });
      break;
    case "bozaci": // the lantern hangs from his left fist by its ring
      unit.grasp(props.lantern(), "LeftHand", { frame: "upright", grip: "fist", level: true, label: "lantern" });
      break;
  }
  scene.add(unit.root);
  return unit;
}

function placePosition(place: Place): THREE.Vector3 {
  return place.kind === "board" ? board.tile(place.hex.col, place.hex.row).center.clone() : benchSpot(place.slot);
}

function viewFor(piece: Piece): View {
  let view = views.get(piece.uid);
  const rebuilt = !!view && view.star !== piece.star; // a star-up: mergeInto shows it
  if (view && rebuilt) {
    dropView(view);
    view = undefined;
  }
  if (!view) {
    const unit = makeUnit(piece.id, piece.star);
    const def = UNIT[piece.id];
    view = {
      piece,
      unit,
      root: unit.root,
      get height() {
        return unit.height * unit.root.scale.y;
      },
      hp: 1,
      maxHp: 1,
      shield: 0,
      mana: def.startMana,
      maxMana: def.mana,
      star: piece.star,
      side: 0,
      visible: true,
      barsHidden: true,
      get items() {
        return piece.items;
      },
    };
    views.set(piece.uid, view);
    overlay.track(view);
    if (visiting) {
      unit.root.visible = false; // bought while looking at a rival: it waits out of sight
      view.visible = false;
    } else if (!rebuilt) arrivals.add(view); // hops onto its crate once syncViews has placed it
  }
  return view;
}

// Someone new (just bought) drops onto their spot from a little above and lands with a squash
// and a puff of dust.
const arrivals = new Set<View>();
function arrive(unit: Unit): void {
  const root = unit.root;
  const to = root.position.clone();
  const size = root.scale.x;
  root.position.y = to.y + 0.9;
  // picked up before it landed (the hand has it), or already fighting (the fight has it)
  const held = () => drag?.view.unit === unit || fightingUnits.has(unit);
  tween(
    0.22,
    (k) => !held() && root.position.set(to.x, to.y + 0.9 * (1 - k * k), to.z),
    () => {
      if (held()) return;
      root.position.copy(to);
      dust(to);
      tween(0.26, (k) =>
        root.scale.set(size * (1.08 - 0.08 * ease(k)), size * (0.84 + 0.16 * ease(k)), size * (1.08 - 0.08 * ease(k))),
      );
    },
  );
}

// A model that's gone for good: out of the scene, and what it made for itself freed.
function retire(unit: Unit): void {
  markRings.get(unit)?.removeFromParent();
  markRings.delete(unit);
  scene.remove(unit.root);
  unit.dispose();
}

function dropView(view: View): void {
  retire(view.unit);
  overlay.untrack(view);
  views.delete(view.piece.uid);
}

// Puts every piece's model where the rules say it is.
function syncViews(): void {
  if (!match) return;
  const pieces = new Set(match.you.pieces.map((p) => p.uid));
  for (const view of [...views.values()]) if (!pieces.has(view.piece.uid)) dropView(view);
  for (const piece of match.you.pieces) {
    const view = viewFor(piece);
    view.piece = piece;
    if (drag?.view === view) continue;
    if (fightingUnits.has(view.unit)) continue;
    view.unit.root.position.copy(placePosition(piece.place));
    view.unit.root.rotation.y = piece.place.kind === "board" ? Math.PI : 0; // the board faces the enemy, the bench faces you
    if (arrivals.delete(view)) arrive(view.unit);
  }
  if (markedTrait) applyMarks();
}

// The trait pointed at in the traits list: a thin hexagon in the trait's colour round the tile of
// everyone on the board shown (yours, or the rival's you're visiting) who has it, bench
// included, and its icon over their heads.
let markedTrait: TraitId | null = null;
const markRings = new Map<Unit, THREE.Mesh>();
let markRing: THREE.Mesh | undefined;
function applyMarks(): void {
  const shown: (View | EnemyView)[] = visiting ? enemyViews : [...views.values()];
  const keep = new Set<Unit>();
  for (const v of [...views.values(), ...enemyViews]) {
    const id = "uid" in v ? v.id : v.piece.id;
    const on = !!markedTrait && shown.includes(v) && v.unit.root.visible && UNIT[id].traits.includes(markedTrait);
    v.mark = on ? markedTrait! : undefined;
    const fighter = fighterOf(v as View); // in a fight their own bar shows: it carries the mark
    if (fighter) fighter.mark = v.mark;
    if (on) keep.add(v.unit);
  }
  for (const [unit, ring] of markRings) {
    if (keep.has(unit)) continue;
    ring.removeFromParent();
    markRings.delete(unit);
  }
  if (!markRing) {
    // the outline of a tile's top, pointy toward ±z like the board's hexes
    markRing = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 0.545, 6, 1, Math.PI / 2),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }),
    );
  }
  if (markedTrait) (markRing.material as THREE.MeshBasicMaterial).color.set(TRAIT_COLOR[markedTrait]);
  for (const unit of keep) {
    if (markRings.has(unit)) continue;
    const ring = new THREE.Mesh(markRing.geometry, markRing.material);
    ring.rotation.x = -Math.PI / 2;
    ring.renderOrder = 2;
    ring.position.copy(unit.root.position).setY(unit.root.position.y + 0.03); // then each frame follows them
    scene.add(ring); // in the scene, not on the character: it stays square to the tiles as they turn
    markRings.set(unit, ring);
  }
}

// ---- star-ups -----------------------------------------------------------------------
// When three copies become one, the two that go hop over to the one that stays and shrink
// into it; it pops up to its new size with a burst of gold stars.

interface Tween {
  t: number;
  seconds: number;
  step(k: number): void;
  done?(): void;
}
const tweens: Tween[] = [];
// Runs its first step at once: a tween made in the middle of a frame (from a click, or from
// another tween ending) would otherwise be drawn once as whatever it was made as, e.g. a
// full-size dust cloud in the middle of the board.
const tween = (seconds: number, step: (k: number) => void, done?: () => void) => {
  step(0);
  tweens.push({ t: 0, seconds, step, done });
};
const ease = (k: number) => k * k * (3 - 2 * k);

let starTexture: THREE.CanvasTexture | undefined;
function goldStar(): THREE.CanvasTexture {
  if (starTexture) return starTexture;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!;
  ctx.translate(32, 34);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 11 : 27;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fillStyle = "#f6cd52";
  ctx.strokeStyle = "#8a5a12";
  ctx.lineWidth = 4;
  ctx.fill();
  ctx.stroke();
  starTexture = new THREE.CanvasTexture(c);
  return starTexture;
}

function starBurst(at: THREE.Vector3, stars: number): void {
  sound.play("star-up", { at });
  const sprites = Array.from({ length: 12 }, (_, i) => {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: goldStar(), transparent: true, depthWrite: false }),
    );
    sprite.position.copy(at);
    const a = (i / 12) * Math.PI * 2;
    scene.add(sprite);
    return { sprite, v: new THREE.Vector3(Math.cos(a) * 1.4, 2.2 + Math.random() * 1.2, Math.sin(a) * 1.4) };
  });
  tween(
    0.9,
    (k) => {
      for (const s of sprites) {
        s.sprite.position.copy(at).addScaledVector(s.v, k * 0.55);
        s.sprite.position.y -= k * k * 0.5;
        s.sprite.scale.setScalar(0.22 * (1 - k * 0.6));
        s.sprite.material.opacity = 1 - k;
        s.sprite.material.rotation = k * 4;
      }
    },
    () =>
      sprites.forEach((s) => {
        scene.remove(s.sprite);
        s.sprite.material.dispose();
      }),
  );
  overlay.float(at.clone().setY(at.y + 1.2), "★".repeat(stars), "gold");
}

// `copies` hop into `kept` (its new model, already in place), which then pops to full size.
function mergeInto(kept: Unit, copies: Unit[], star: number): void {
  const to = kept.root.position.clone();
  const full = kept.root.scale.x;
  kept.root.scale.setScalar(STAR_SCALE[Math.max(1, star - 1)]);
  copies.forEach((unit) => {
    const from = unit.root.position.clone();
    const size = unit.root.scale.x;
    unit.face(to);
    tween(
      0.5,
      (k) => {
        unit.root.position.lerpVectors(from, to, ease(k));
        unit.root.position.y += Math.sin(k * Math.PI) * 0.6;
        unit.root.scale.setScalar(size * (1 - 0.85 * k));
      },
      () => retire(unit),
    );
  });
  // they land: the one that stays pops up a size, with an overshoot
  tween(
    0.5,
    () => {},
    () => {
      const small = kept.root.scale.x;
      starBurst(to.clone().setY(to.y + 0.6), star);
      tween(0.45, (k) =>
        kept.root.scale.setScalar(small + (full - small) * ease(k) + Math.sin(k * Math.PI) * full * 0.22),
      );
    },
  );
}

// Runs a change to your pieces, and plays every star-up it made (two sets can complete at once):
// the copies that went hop into the one that stayed.
function withMerges(change: () => Piece[] | undefined): void {
  if (!match) return;
  const you = match.you;
  const merged = (change() ?? []).filter((p) => you.pieces.includes(p));
  if (!merged.length) {
    syncViews();
    return;
  }
  const alive = new Set(you.pieces.map((p) => p.uid));
  const goneBy = new Map(merged.map((m) => [m, [] as View[]]));
  for (const v of [...views.values()]) {
    if (alive.has(v.piece.uid)) continue;
    const into = merged.find((m) => m.id === v.piece.id);
    if (!into) continue;
    goneBy.get(into)!.push(v);
    views.delete(v.piece.uid); // keep their models a moment for the hop
    overlay.untrack(v);
  }
  syncViews(); // the ones that stay are rebuilt at their new star
  for (const [piece, gone] of goneBy) {
    const kept = views.get(piece.uid);
    if (kept && !visiting)
      mergeInto(
        kept.unit,
        gone.map((v) => v.unit),
        piece.star,
      );
    else for (const v of gone) retire(v.unit);
    hud.toast(t("starUp", { name: tx(UNIT[piece.id].name), n: piece.star }), "good");
  }
}

// ---- a game -------------------------------------------------------------------------

let timeLeft = 0;
let timeTotal = PLANNING_SECONDS;
let combat: Combat | undefined;
let opponent: Player | undefined;
const fightingUnits = new Set<Unit>();
let roundOutcome: { won: boolean | "draw" } | undefined;
let playedRound: { stage: number; round: number } | undefined; // the round just fought, shown while its result is up

// The next rival's team, standing on their half and their bench while you plan. Each round
// starts from the team they had last round, and you watch them shop: a puff where one is sold,
// a new face popping up on a crate where one is bought, a star-up, then everyone hopping to
// where they'll stand. Whatever hasn't played out when the fight starts is done at once.
interface EnemyView extends BarSource {
  uid: number;
  id: string;
  piece?: Piece; // this round's piece; none for one about to be sold
  unit: Unit;
  shown: Place; // where the model stands right now
  hop?: { from: THREE.Vector3; to: THREE.Vector3; t: number };
}
type Snapshot = Map<number, { id: string; star: 1 | 2 | 3; place: Place }>;
const RIVAL_STEP = 0.85; // seconds between two of their moves

let rival: Player | undefined;
let enemyViews: EnemyView[] = [];
// A rival on the table (visited, or in a fight) stands on the far half and their bench on the
// far crates, facing you.
let pendingShop: { who: Player; before: Snapshot } | undefined; // their shopping, to watch if you visit
let rivalQueue: (() => boolean)[] = []; // each step says whether it did anything
let rivalClock = 0;
let nextRivalAt = 0;

const snapshot = (p: Player): Snapshot =>
  new Map(p.pieces.map((x) => [x.uid, { id: x.id, star: x.star, place: structuredClone(x.place) }]));
const shownOnBench = (place: Place) => place.kind === "bench" && place.slot >= 0 && place.slot < BENCH_SIZE;

function rivalSpot(place: Place): THREE.Vector3 {
  if (place.kind === "board") {
    const h = mirror(place.hex);
    return board.tile(h.col, h.row).center.clone();
  }
  return enemyBenchSpot(place.slot);
}

// They face across the board, at you.
const rivalFacing = (_place: Place) => 0;

function addEnemyView(uid: number, id: string, star: 1 | 2 | 3, place: Place, piece?: Piece, reuse = false): EnemyView {
  const unit = (reuse ? takePrepared(uid, id, star) : undefined) ?? makeUnit(id, star);
  unit.root.position.copy(rivalSpot(place));
  unit.root.rotation.y = rivalFacing(place);
  const def = UNIT[id];
  const e: EnemyView = {
    uid,
    id,
    piece,
    unit,
    shown: structuredClone(place),
    root: unit.root,
    get height() {
      return unit.height * unit.root.scale.y;
    },
    hp: 1,
    maxHp: 1,
    shield: 0,
    mana: def.startMana,
    maxMana: def.mana,
    star,
    side: 1,
    visible: true,
    barsHidden: true,
    get items() {
      return e.piece?.items ?? [];
    },
  };
  overlay.track(e);
  enemyViews.push(e);
  return e;
}

function removeEnemyView(e: EnemyView): void {
  retire(e.unit);
  overlay.untrack(e);
  enemyViews = enemyViews.filter((x) => x !== e);
}

function clearRival(): void {
  for (const e of [...enemyViews]) removeEnemyView(e);
  rival = undefined;
  rivalQueue = [];
}

// The next fight's other side, built during planning one character a frame and kept out of sight.
// Building a whole team in the frame a fight started (copying each rig, its clips and its props,
// up to ten at once) froze the game for a moment as they spawned, worst in Safari. The fight takes
// these (addEnemyView, placeThreat) instead of making its own; whatever it doesn't take is freed.
const prepared = { rival: new Map<number, Unit>(), threat: [] as (Unit | undefined)[], threatStage: -1 };
let preparing: (() => void)[] = [];

function prepareNextFight(): void {
  dropPrepared();
  if (!match || !assets) return;
  const looks = assets.looks;
  const threat = match.threatNow();
  if (threat) {
    prepared.threatStage = match.stage;
    threat.units.forEach((spec, i) =>
      preparing.push(() => {
        const unit = threatUnit(spec.model, spec.def.height, looks);
        unit.root.userData.made = spec.model;
        prepared.threat[i] = unit;
      }),
    );
    return;
  }
  const who = nextOpponent();
  for (const piece of who?.pieces ?? []) {
    if (!(piece.place.kind === "board" || shownOnBench(piece.place))) continue;
    const { uid, id, star } = piece;
    preparing.push(() => {
      const unit = makeUnit(id, star);
      scene.remove(unit.root); // out of sight until the fight
      unit.root.userData.made = `${id}/${star}`;
      prepared.rival.set(uid, unit);
    });
  }
}

// Frees whatever was prepared and not taken (and stops preparing).
function dropPrepared(): void {
  preparing = [];
  for (const unit of prepared.rival.values()) unit.dispose();
  for (const unit of prepared.threat) unit?.dispose();
  prepared.rival.clear();
  prepared.threat = [];
  prepared.threatStage = -1;
}

// A prepared character for this piece, if one was made for it (the same character and star).
function takePrepared(uid: number, id: string, star: number): Unit | undefined {
  const unit = prepared.rival.get(uid);
  if (!unit || unit.root.userData.made !== `${id}/${star}`) return undefined;
  prepared.rival.delete(uid);
  scene.add(unit.root);
  return unit;
}

// Two people on one screen take turns (src/game/match.ts: `current`, `fights`); one is the
// usual game against three bots.
let hotseat = false;
// everyone still in but whoever's turn it is (the rivals you can visit)
const othersOf = () => (match ? match.players.filter((p) => p !== match!.you && !p.out) : []);
// who whoever's turn it is meets next (none in a threat round)
const nextOpponent = (): Player | undefined => match?.peekFights().find((f) => f.human === match!.you)?.opponent;
const avatarOf = (p: Player) =>
  p.bot ? (AVATARS[p.name] ?? "amca") : (["anne", "baba"][match?.humans.indexOf(p) ?? 0] ?? "anne");

// `before` is what they had before this round's shopping; without it, the team is shown as it
// is. `who` shows someone else's board (scouting) instead of your next opponent's. `reuse`: the
// characters prepared for the fight are taken (prepareNextFight).
function showRival(before?: Snapshot, who?: Player, reuse = false): void {
  clearRival();
  if (!match) return;
  rival = who ?? nextOpponent();
  if (!rival) return;
  const r = rival;
  if (!before) {
    for (const piece of r.pieces)
      if (piece.place.kind === "board" || shownOnBench(piece.place))
        addEnemyView(piece.uid, piece.id, piece.star, piece.place, piece, reuse);
    return;
  }
  for (const [uid, b] of before) {
    if (b.place.kind === "board" || shownOnBench(b.place))
      addEnemyView(
        uid,
        b.id,
        b.star,
        b.place,
        r.pieces.find((p) => p.uid === uid),
      );
  }
  const after = new Map(r.pieces.map((p) => [p.uid, p]));
  const viewOf = (uid: number) => enemyViews.find((e) => e.uid === uid);
  const queue: (() => boolean)[] = [];
  // star-ups: which copies went into which piece (those hop into it instead of vanishing)
  const mergedInto = new Map<number, number[]>();
  const taken = new Set<number>();
  for (const piece of r.pieces) {
    const was = before.get(piece.uid);
    if (was ? was.star >= piece.star : piece.star === 1) continue;
    const copies = [...before.keys()].filter(
      (uid) => !after.has(uid) && !taken.has(uid) && before.get(uid)!.id === piece.id,
    );
    copies.forEach((uid) => taken.add(uid));
    mergedInto.set(piece.uid, copies);
  }
  // sold: a puff and they're gone
  for (const uid of before.keys()) {
    if (after.has(uid) || taken.has(uid)) continue;
    queue.push(() => {
      const e = viewOf(uid);
      if (!e) return false;
      dust(e.unit.root.position.clone()); // sold: a puff and they're gone
      removeEnemyView(e);
      return true;
    });
  }
  // bought: pops up on a free crate (as one star if it completes a set: the set comes next)
  for (const piece of r.pieces) {
    if (before.has(piece.uid)) continue;
    queue.push(() => {
      const star = mergedInto.has(piece.uid) ? 1 : piece.star;
      const taken = new Set(
        enemyViews.filter((e) => e.shown.kind === "bench").map((e) => (e.shown as { slot: number }).slot),
      );
      const wanted =
        piece.place.kind === "bench" && !taken.has(piece.place.slot)
          ? piece.place.slot
          : [...Array(BENCH_SIZE).keys()].find((s) => !taken.has(s));
      const place: Place = wanted === undefined ? piece.place : { kind: "bench", slot: wanted };
      if (place.kind === "bench" && !shownOnBench(place)) return false;
      const e = addEnemyView(piece.uid, piece.id, star as 1 | 2 | 3, place, piece);
      arrive(e.unit);
      return true;
    });
  }
  // a star-up: the copies hop into the one that stays, which grows
  for (const [uid, copies] of mergedInto) {
    const piece = after.get(uid)!;
    queue.push(() => {
      const e = viewOf(uid);
      if (!e) return false;
      const going = copies.map(viewOf).filter((v): v is EnemyView => !!v);
      for (const v of going) {
        overlay.untrack(v);
        enemyViews = enemyViews.filter((x) => x !== v); // their models stay a moment for the hop
      }
      const place = e.shown;
      removeEnemyView(e);
      const grown = addEnemyView(piece.uid, piece.id, piece.star, place, piece);
      mergeInto(
        grown.unit,
        going.map((v) => v.unit),
        piece.star,
      );
      return true;
    });
  }
  // and everyone goes where they'll stand, a hop at a time
  for (const piece of r.pieces) {
    queue.push(() => {
      const e = viewOf(piece.uid);
      const to = piece.place;
      if (!e || !(to.kind === "board" || shownOnBench(to))) return false;
      const same =
        e.shown.kind === to.kind &&
        (to.kind === "board"
          ? key(to.hex) === key((e.shown as { hex: Hex }).hex)
          : to.slot === (e.shown as { slot: number }).slot);
      if (same) return false;
      e.hop = { from: e.unit.root.position.clone(), to: rivalSpot(to), t: 0 };
      e.shown = structuredClone(to);
      return true;
    });
  }
  rivalQueue = queue;
  rivalClock = 0;
  nextRivalAt = 1.2;
}

// Visiting: during planning, go and look at any rival's board; undefined comes home. Visit your
// next opponent early in the round and you catch them shopping.
let visiting: string | undefined;
function visitRival(name: string | undefined): void {
  if (!match || phase !== "planning") return;
  const who = name ? othersOf().find((b) => b.name === name) : undefined;
  clearRival(); // any shopping still playing is dropped, not played out on your own half
  dropPress();
  endDrag(false);
  // their team stands across the board, facing you; yours steps aside while you look
  visiting = who?.name;
  for (const view of views.values()) {
    view.unit.root.visible = !who;
    view.visible = !who;
    if (!who) arrive(view.unit); // home again: your team hops back onto its spots
  }
  if (who) {
    if (pendingShop?.who === who) {
      showRival(pendingShop.before, who);
      pendingShop = undefined; // you've watched them shop
    } else {
      showRival(undefined, who);
      dropIn(
        enemyViews.map((e) => e.unit),
        false,
      ); // their team drops onto their side
    }
  }
  info.close();
  renderHud();
}

function updateRival(dt: number): void {
  if (phase === "planning") {
    rivalClock += dt;
    while (rivalQueue.length && rivalClock >= nextRivalAt)
      if (rivalQueue.shift()!()) nextRivalAt = rivalClock + RIVAL_STEP;
  }
  for (const e of enemyViews) {
    if (!e.hop) continue;
    const h = e.hop;
    h.t = Math.min(1, h.t + dt / 0.55);
    e.unit.root.position.lerpVectors(h.from, h.to, h.t);
    e.unit.root.position.y += Math.sin(h.t * Math.PI) * 0.45;
    e.unit.face(h.to);
    if (h.t >= 1) {
      e.hop = undefined;
      e.unit.root.position.copy(h.to);
      e.unit.root.rotation.y = rivalFacing(e.shown);
    }
  }
}

// A fight still running (when a game is left mid-fight) is wound up without scoring it.
function abandonFight(): void {
  if (!combat) return;
  hud.overtime(false);
  combat.dispose();
  combat = undefined;
  if (threatUnits.length) dismissThreat();
  fightingUnits.clear();
  overlay.clearFloats();
  fightIntro = 0;
}

// ---- saving ---------------------------------------------------------------------------
// The game is kept in this browser as you go: when a round's planning starts (after the bots
// have shopped) and when its fight starts, with the board as you left it. "Carry on" in the
// menu picks it up at that round's planning, the timer full again. A finished game is cleared;
// leaving through the menu keeps it.
const SAVE_KEY = "mahalle-tactics.save";
interface SaveFile {
  match: ReturnType<Match["save"]>;
  season: Season;
}

function saveGame(): void {
  if (!match || phase === "over" || phase === "menu") return;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ match: match.save(), season } satisfies SaveFile));
  } catch {
    // storage full or blocked: the game goes on, it just can't be carried on later
  }
}

function clearSave(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // nothing to clear
  }
}

function loadSave(): { match: Match; season: Season } | undefined {
  try {
    const file = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as SaveFile | null;
    const restored = file ? Match.restore(file.match) : undefined;
    if (!file || !restored || restored.you.out) return undefined;
    return { match: restored, season: SEASONS.includes(file.season) ? file.season : season };
  } catch {
    return undefined; // a save this build can't read
  }
}

function savedSummary(): SavedGame | undefined {
  const saved = loadSave();
  if (!saved) return undefined;
  return {
    stage: saved.match.stage,
    round: saved.match.round,
    hp: Math.max(0, saved.match.you.hp),
    difficulty: saved.match.difficulty,
  };
}

// Carries on with the saved game: its round's planning, as it was when the bots had shopped.
function resumeGame(): void {
  const saved = loadSave();
  if (!assets || !saved) return;
  abandonFight();
  for (const view of [...views.values()]) dropView(view);
  clearRival();
  dropPrepared();
  visiting = undefined;
  lastReport = null;
  match = saved.match;
  hotseat = match.humans.length > 1;
  lastOutcomes = undefined;
  roundResults = [];
  paused = false;
  hud.showPause(false);
  nudged = true;
  season = saved.season;
  atmosphere.setSeason(season);
  atmosphere.resetWeather();
  atmosphere.setNight(nightForRound(match.roundsPlayed), true);
  welcome.hide();
  hud.hide(false);
  controls.enabled = true;
  startPlanning(false, true);
  resize();
  hud.toast(t("resumed", { stage: match.stage, round: match.round }), "info");
}

// ---- the first game's coach ------------------------------------------------------------
// Points at one thing at a time and moves on once you've done it (see src/hud/coach.ts). Only
// in your first game; skipping or finishing it is remembered in this browser.
const COACH_KEY = "mahalle-tactics.coached";
let traitPointed = false;
const coached = () => {
  try {
    return localStorage.getItem(COACH_KEY) === "1";
  } catch {
    return false;
  }
};
const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect() ?? null;
function screenPoint(at: THREE.Vector3): { x: number; y: number } {
  const p = at.clone().project(camera);
  const rect = canvas.getBoundingClientRect();
  return { x: ((p.x + 1) / 2) * rect.width + rect.left, y: ((1 - p.y) / 2) * rect.height + rect.top };
}
const coach = new Coach(
  [
    {
      text: "coachBuy",
      side: "above",
      anchor: () => box(".sh-cards"),
      done: () => !!match && match.you.pieces.length > 0,
    },
    {
      text: "coachPlace",
      side: "above",
      when: () => phase === "planning",
      anchor: () => {
        const benched = [...views.values()].find((v) => v.piece.place.kind === "bench" && v.unit.root.visible);
        return benched
          ? screenPoint(benched.unit.root.position.clone().setY(benched.unit.root.position.y + benched.height * 0.5))
          : null;
      },
      done: () => !!match && match.onBoard(match.you).length > 0,
    },
    {
      text: "coachItem",
      side: "right",
      when: () => phase === "planning",
      anchor: () => box(".chest"),
      done: () => !match || match.you.items.length === 0 || match.you.pieces.some((p) => p.items.length > 0),
    },
    {
      text: "coachTraits",
      side: "right",
      when: () => phase === "planning",
      anchor: () => box(".traits-list .tr-row"),
      done: () => traitPointed,
    },
    {
      text: () => (settings.get().relaxed ? "coachReadyRelaxed" : "coachReady"),
      side: "below",
      anchor: () => box(".ready-button"),
      done: () => phase === "fight" || phase === "result",
    },
    {
      text: "coachAfter",
      side: "above",
      when: () => phase === "planning" && !!match && match.roundsPlayed >= 1,
      anchor: () => box(".sh-cards"),
    },
  ],
  () => {
    try {
      localStorage.setItem(COACH_KEY, "1");
    } catch {
      // storage blocked: it may come back next game
    }
  },
);

// `names`: two of you on one screen (with two bots); none: you against three bots.
function newGame(names?: string[]): void {
  if (!assets) return;
  abandonFight();
  for (const view of [...views.values()]) dropView(view);
  clearRival();
  dropPrepared();
  visiting = undefined;
  lastReport = null;
  hotseat = !!names && names.length > 1;
  match = new Match(hotseat ? names! : t("you"), RIVALS.slice(0, hotseat ? 2 : 3), settings.get().difficulty);
  paused = false;
  hud.showPause(false);
  nudged = false;
  lastOutcomes = undefined;
  roundResults = [];
  for (const p of match.players) p.gold = 6;
  // this match's season; the count moves on, so every second match brings the next season
  season = seasonFor(played);
  played++;
  try {
    localStorage.setItem(SEASON_KEY, String(played));
  } catch {
    // storage blocked: the season still turns for as long as the page is open
  }
  atmosphere.setSeason(season);
  atmosphere.resetWeather();
  atmosphere.setNight(0, true);
  welcome.hide();
  hud.hide(false);
  controls.enabled = true;
  startPlanning(true);
  resize(); // the shop is on screen now: frame the board above it
  hud.toast(t(season as StringId), "info");
  coach.stop(false, false);
  if (!hotseat && !coached()) {
    traitPointed = false;
    coach.start(); // a first game: the coach walks through it
  } else {
    hud.toast(t("hintDrag"), "info");
    hud.toast(t("startItems", { n: match.you.items.length }), "info");
  }
}

// `resumed`: a saved game picked up at this point, where the bots have already shopped.
function startPlanning(first = false, resumed = false): void {
  if (!match) return;
  // the first of you still in plans first
  const first_ = match.humans.find((h) => !h.out);
  if (first_ && first_ !== match.you) switchTo(first_);
  planned.clear();
  if (!resumed) {
    withMerges(() => match!.combine(match!.you)); // a set bought during the fight comes together now
    for (const h of match.humans) if (h !== match.you && !h.out) match.combine(h);
  }
  // the rival you'll meet next (none when the next round is a threat), to watch them shop
  const nextRival = resumed || match.threatNow() ? undefined : nextOpponent();
  const rivalBefore = nextRival ? snapshot(nextRival) : undefined;
  if (!resumed) for (const bot of match.players) if (bot.bot) match.botTurn(bot);
  phase = "planning";
  timeTotal = timeLeft = first ? FIRST_PLANNING_SECONDS : PLANNING_SECONDS;
  // the day turns as the rounds go by
  const before = atmosphere.night;
  const night = nightForRound(match.roundsPlayed);
  atmosphere.setNight(night);
  streetSound(night);
  sound.music(undefined);
  if (!nudged && growHelps(match.you)) {
    nudged = true; // once a game: after that the button's pulse says it
    hud.toast(t("growNudge"), "info");
  }
  if (night > before + 0.2) hud.toast(t(night >= 1 ? "night" : "dusk"), "info");
  else if (night < before - 0.2 && night > 0) hud.toast(t("dawn"), "info");
  syncViews();
  visiting = undefined;
  clearRival(); // your table is yours while you plan: the rival arrives when the fight starts
  pendingShop = nextRival && rivalBefore ? { who: nextRival, before: rivalBefore } : undefined;
  prepareNextFight(); // their team, built a character a frame while you plan
  renderHud();
  saveGame();
  offerTurn();
}

// ---- turns and fights ------------------------------------------------------------------
// A round: everyone plans (two of you one after the other, the pass card between), then each
// of you fights in turn (one fight when you meet each other), and the round is settled with its
// last fight (Match.endRoundAll).
const passCard = new PassCard();
const rewardPicker = new RewardPicker();
const planned = new Set<Player>(); // who has pressed Ready this round
let roundFights: { human: Player; opponent?: Player; ghost?: boolean }[] = [];
let fightIndex = 0;
let roundResults: FightResult[] = [];
let lastOutcomes: Map<Player, RoundOutcome> | undefined;

// Ready (or the clock running out): with two of you, the other one plans next; then the fights.
function readyUp(): void {
  if (!match || phase !== "planning" || passCard.open || rewardPicker.open) return;
  if (hotseat) {
    planned.add(match.you);
    const next = match.humans.find((h) => !h.out && !planned.has(h));
    if (next) return handOver(next);
  }
  startFight();
}

// Whose board, shop and chest are shown: the HUD and the pieces change over to theirs.
function switchTo(p: Player): void {
  if (!match || match.you === p) return;
  dropPress();
  endDrag(false);
  if (visiting) visitRival(undefined);
  clearRival();
  planner.close();
  info.close();
  match.current = match.players.indexOf(p);
  syncViews();
  renderHud();
}

// The next of you plans: the first one's team goes onto their board as it is, the clock starts
// again for the second.
function handOver(next: Player): void {
  if (!match) return;
  match.autoFill(match.you);
  switchTo(next);
  timeLeft = timeTotal;
  pendingShop = undefined;
  prepareNextFight(); // the next of you meets someone else
  saveGame(); // the first one's planning kept (a reload starts the round's planning again, theirs included)
  offerTurn();
}

// The start of someone's planning: with two of you, the pass card first; then a threat's reward
// to pick, if one is waiting for them.
function offerTurn(): void {
  if (!match) return;
  const you = match.you;
  if (hotseat) passCard.show(you.name, avatarOf(you), lastOutcomes?.get(you), offerRewards);
  else offerRewards();
}

function offerRewards(): void {
  if (!match) return;
  const waiting = match.rewards.get(match.current);
  if (!waiting?.options.length) return;
  rewardPicker.show(hotseat ? match.you.name : undefined, waiting.won, waiting.options, (reward) => {
    if (!match) return;
    withMerges(() => {
      const stars = new Map(match!.you.pieces.map((p) => [p, p.star]));
      match!.claim(match!.you, reward);
      return match!.you.pieces.filter((p) => stars.has(p) && p.star > stars.get(p)!); // a set it completed
    });
    sound.play(reward.kind === "gold" ? "coin" : "buy");
    syncViews();
    renderHud();
    saveGame();
  });
}

function startFight(): void {
  if (!match || !assets || phase !== "planning") return;
  dropPress();
  endDrag(false);
  if (visiting) visitRival(undefined);
  for (const h of match.humans) if (!h.out) match.autoFill(h);
  syncViews();
  saveGame(); // the boards as they go into the fight
  roundFights = match.fights();
  roundResults = [];
  fightIndex = 0;
  if (roundFights.length) fightOne();
}

// One of this round's fights: whoever's it is takes the board.
function fightOne(): void {
  if (!match || !assets) return;
  const entry = roundFights[fightIndex];
  switchTo(entry.human);
  const threat = entry.opponent ? undefined : match.threatNow();
  opponent = entry.opponent;
  if (!threat && !opponent) return;
  fightThreat = threat;
  const specs: FighterSpec[] = [];
  for (const piece of match.onBoard(match.you)) {
    const view = viewFor(piece);
    view.visible = false; // the fighter's own bar takes over
    fightingUnits.add(view.unit);
    specs.push({
      def: UNIT[piece.id],
      star: piece.star,
      side: 0,
      hex: (piece.place as { hex: Hex }).hex,
      unit: view.unit,
      release: assets.release[piece.id],
      items: piece.items,
    });
  }
  visiting = undefined;
  pendingShop = undefined;
  if (threat) {
    // the threat lands on the far half
    // the ones prepared while planning, where they match (the rest are freed below)
    const ready = prepared.threatStage === match.stage ? prepared.threat : [];
    threatUnits = threat.units.map((u, i) => {
      const unit = ready[i]?.root.userData.made === u.model ? ready[i] : undefined;
      if (unit) ready[i] = undefined;
      return placeThreat(u, unit);
    });
    dropIn(threatUnits.map((t) => t.unit));
    for (const t of threatUnits) {
      fightingUnits.add(t.unit);
      specs.push({
        def: t.spec.def,
        star: 1,
        side: 1,
        hex: mirror(t.spec.hex),
        unit: t.unit,
        release: threatRelease(t.spec),
      });
    }
  } else {
    showRival(undefined, opponent, true);
    dropIn(enemyViews.map((e) => e.unit));
    for (const e of enemyViews) {
      if (!e.piece || e.piece.place.kind !== "board") continue;
      e.visible = false;
      fightingUnits.add(e.unit);
      specs.push({
        def: UNIT[e.piece.id],
        star: e.piece.star,
        side: 1,
        hex: mirror(e.piece.place.hex),
        unit: e.unit,
        release: assets.release[e.piece.id],
        items: e.piece.items,
      });
    }
  }
  dropPrepared(); // what this fight didn't take (a piece moved or grew since)
  combat = new Combat(specs, {
    scene,
    camera,
    overlay,
    center: (h) => board.tile(h.col, h.row).center.clone(),
    tile: (h) => board.tile(h.col, h.row), // specials jolt and light the tiles themselves
    shake: (amount) => (cameraShake = Math.max(cameraShake, amount)),
    sound: (id, at) => sound.play(id, { at }),
    night: nightForRound(match.roundsPlayed) > 0.5,
    police: () => {
      hud.overtime(false);
      hud.policeLights();
    },
    overtime: () => {
      hud.overtime(true);
      hud.showBanner(t("overtime"), [{ text: t("overtimeNote") }], "info");
      sound.play("bell");
    },
    gold: (side, amount, at) => {
      sound.play("coin", { at });
      if (side === 0) {
        match!.you.gold += amount;
        renderHud();
      } else if (opponent) opponent.gold += amount;
      overlay.float(at, `+₺${amount}`, "gold");
    },
  });
  phase = "fight";
  roundOutcome = undefined;
  timeTotal = timeLeft = 40;
  const whose = hotseat ? `${match.you.name}: ` : "";
  if (threat) hud.showBanner(whose + tx(threat.arrive), [{ text: tx(threat.name) }], "info");
  else if (opponent) hud.showBanner(whose + t("fight"), [{ text: t("versus", { name: opponent.name }) }], "info");
  sound.play("bell");
  // The fight's calm tune (the first one, fast bağlama and clarinet, wore on players).
  sound.music(FIGHT_MUSIC);
  renderHud();
}

// The rival's team arrives: one after another they drop onto their tiles and crates with a puff
// of dust. The fight waits until everyone has landed.
let fightIntro = 0;
function dropIn(units: Unit[], fight = true): void {
  units.forEach((unit, i) => {
    const to = unit.root.position.clone();
    const size = unit.root.scale.x;
    unit.root.visible = false;
    // gone before it landed (you looked away from a rival's board): no puff, no thump
    const here = () => !!unit.root.parent;
    tween(
      i * 0.08,
      () => {},
      () => {
        if (!here()) return;
        unit.root.visible = true;
        tween(
          0.32,
          (k) => unit.root.position.set(to.x, to.y + 3 * (1 - k * k), to.z), // falling, faster and faster
          () => {
            if (!here()) return;
            unit.root.position.copy(to);
            dust(to);
            sound.play("land", { at: to });
            tween(0.28, (k) =>
              unit.root.scale.set(
                size * (1.1 - 0.1 * ease(k)),
                size * (0.8 + 0.2 * ease(k)),
                size * (1.1 - 0.1 * ease(k)),
              ),
            );
          },
        );
      },
    );
  });
  if (fight) fightIntro = units.length * 0.08 + 0.75;
}

// A landing, cartoon style: little dust clouds pop out at the feet to either side and drift
// apart as they shrink away. Gone in under half a second.
function dust(at: THREE.Vector3): void {
  const ground = at.clone().setY(at.y + 0.02);
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize();
  const toward = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 2).setY(0).normalize();
  // low-poly puffs (polyfx.ts), like the fights' dust
  const clouds = [-1, 1, -1, 1].slice(0, 3 + Math.round(Math.random())).map((side, i) => {
    const puff = poly.puff();
    scene.add(puff);
    const out = right
      .clone()
      .multiplyScalar(side * (0.5 + 0.3 * Math.floor(i / 2)))
      .addScaledVector(toward, (i >= 2 ? -0.18 : 0.12) + (Math.random() - 0.5) * 0.08);
    return { puff, out, size: 1.5 + Math.random() * 0.4 - Math.floor(i / 2) * 0.35, delay: i * 0.03 };
  });
  tween(
    0.42,
    (k) => {
      for (const c of clouds) {
        const q = Math.max(0, Math.min(1, (k - c.delay) / (1 - c.delay)));
        const pop = q < 0.3 ? 1 - (1 - q / 0.3) ** 2 : 1 - ((q - 0.3) / 0.7) ** 1.6;
        c.puff.position.copy(ground).addScaledVector(c.out, 0.18 + 0.32 * (1 - (1 - q) ** 2));
        c.puff.position.y += q * 0.05;
        c.puff.scale.setScalar(c.size * Math.max(0, pop));
      }
    },
    () => {
      for (const c of clouds) scene.remove(c.puff); // its shapes and paint are shared (kept)
    },
  );
}

// Called every frame during a fight: settles the round when someone wins, cleans up after.
function updateFight(dt: number): void {
  if (!combat || !match || (!opponent && !fightThreat)) return;
  if (fightIntro > 0) {
    fightIntro -= dt; // the rival's team is still landing
    for (const f of combat.fighters) f.unit.update(dt);
    return;
  }
  combat.update(dt);
  timeLeft = Math.max(0, 40 - combat.time);
  if (combat.winner !== undefined && !roundOutcome) {
    const won = combat.winner === 0 ? true : combat.winner === 1 ? false : "draw";
    roundOutcome = { won };
    const stars = (side: 0 | 1) => combat!.survivors(side).reduce((sum, f) => sum + f.star, 0);
    playedRound = { stage: match.stage, round: match.round }; // the card keeps showing this round until planning
    const you = match.you;
    const entry = roundFights[fightIndex];
    const ghost = !!entry?.ghost;
    // what this fight costs (match.ts damageFor, threatDamage), worked out before the round is settled
    const yourDamage = won === true ? 0 : fightThreat ? match.threatDamage() : match.damageFor(stars(1));
    const theirDamage = opponent && !ghost && won !== false ? match.damageFor(stars(0)) : 0;
    const why = {
      text: fightThreat
        ? t("threatWhy", { stage: playedRound.stage })
        : t("hpWhy", { stage: playedRound.stage, stars: won === true ? stars(0) : stars(1) }),
    };
    roundResults.push({ human: you, opponent, ghost, won, left: { you: stars(0), them: stars(1) } });
    // the round is settled with its last fight: the money comes then
    if (fightIndex >= roundFights.length - 1) lastOutcomes = match.endRoundAll(roundResults);
    const income = fightIndex >= roundFights.length - 1 ? lastOutcomes?.get(you)?.income : undefined;
    const gain = income !== undefined ? { text: t("income", { n: income }), kind: "gold" as const } : null;
    const hurt = {
      text: hotseat ? t("hpLostBy", { name: you.name, n: yourDamage }) : t("hpLost", { n: yourDamage }),
      kind: "hp" as const,
    };
    const notes = (...rows: ({ text: string; kind?: "hp" | "gold" } | null)[]) => rows.filter((r) => r !== null);
    const named = (text: string) => (hotseat ? `${you.name}: ${text}` : text);
    sound.play(won === true ? "win" : "lose");
    if (fightThreat) {
      // a threat: a reward to pick comes at the start of planning
      const reward = { text: t("pickReward"), kind: "gold" as const };
      if (won === true) hud.showBanner(named(tx(fightThreat.won)), notes(reward, gain), "win");
      else if (combat.policed)
        hud.showBanner(t("police"), notes({ text: t("policeThreat") }, hurt, why, reward, gain), "loss"); // time ran out on it
      else hud.showBanner(named(tx(fightThreat.lost)), notes(hurt, why, reward, gain), "loss");
    } else if (opponent && !opponent.bot) {
      // the two of you, face to face
      const winner = won === true ? you : won === false ? opponent : undefined;
      const theirs = { text: t("hpLostBy", { name: opponent.name, n: theirDamage }), kind: "hp" as const };
      if (winner) hud.showBanner(t("hsWon", { name: winner.name }), notes(winner === you ? theirs : hurt, why), "win");
      else hud.showBanner(combat.policed ? t("police") : t("draw"), notes(hurt, theirs), "loss");
    } else if (won === true) hud.showBanner(hotseat ? t("hsWon", { name: you.name }) : t("won"), notes(gain), "win");
    else if (combat.policed) hud.showBanner(t("police"), notes({ text: t("policeNote") }, hurt, why, gain), "loss");
    else
      hud.showBanner(
        hotseat ? t("hsLost", { name: you.name }) : t(won === "draw" ? "draw" : "lost"),
        notes(hurt, why, gain),
        "loss",
      );
    phase = "result";
    renderHud();
  }
  if (combat.ended) endFight();
}

function endFight(): void {
  if (!combat || !match) return;
  hud.overtime(false);
  combat.dispose();
  combat = undefined;
  dismissRival();
  dismissThreat();
  fightingUnits.clear();
  info.close();
  overlay.clearFloats();
  // where everyone ended the fight, so they can go home from there rather than jump
  const ended = new Map<View, { at: THREE.Vector3; yaw: number; fallen: boolean }>();
  for (const view of views.values()) {
    ended.set(view, { at: view.unit.root.position.clone(), yaw: view.unit.root.rotation.y, fallen: view.unit.dead });
    view.visible = true;
    view.unit.root.visible = true;
    view.unit.revive();
  }
  // the next of this round's fights, on its own board
  if (fightIndex + 1 < roundFights.length) {
    fightIndex++;
    roundOutcome = undefined;
    fightOne();
    return;
  }
  if (hotseat) return settleTogether(ended);
  const botsIn = match.players.filter((p) => p.bot && !p.out);
  if (match.you.hp <= 0) {
    // knocked out in the same round as the last of them: whoever fell less far comes first
    const together = botsIn.length ? [] : match.players.filter((p) => p.bot && p.outRound === match!.you.outRound);
    if (together.length && together.every((p) => p.hp < match!.you.hp)) return gameOver(true);
    return gameOver(false, 1 + botsIn.length + together.filter((p) => p.hp > match!.you.hp).length);
  }
  if (!botsIn.length) return gameOver(true);
  startPlanning();
  homecoming(ended);
}

const turn = (from: number, to: number, k: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;

// After a fight everyone goes back to their spot: the ones still standing hop home and turn to
// face the far side, the fallen fade back in where they stand in the plan.
function homecoming(ended: Map<View, { at: THREE.Vector3; yaw: number; fallen: boolean }>): void {
  for (const [view, was] of ended) {
    if (views.get(view.piece.uid) !== view) continue; // went into a star-up
    const unit = view.unit;
    const root = unit.root;
    const home = () => placePosition(view.piece.place);
    const facing = () => (view.piece.place.kind === "board" ? Math.PI : 0);
    if (was.fallen) {
      unit.fade(0);
      tween(
        0.5,
        (k) => unit.fade(ease(k)),
        () => unit.fade(1),
      );
      continue;
    }
    // from where they stood, at the height of where they belong (the bench sits lower than the
    // board, so a bench piece that never moved doesn't hop)
    const from = was.at.clone().setY(home().y);
    const distance = from.distanceTo(home());
    if (distance < 0.04 && Math.abs(turn(was.yaw, facing(), 1) - was.yaw) < 0.05) continue;
    const seconds = Math.min(0.7, 0.32 + distance * 0.09);
    const lift = Math.min(0.45, 0.12 + distance * 0.08);
    root.position.copy(from);
    root.rotation.y = was.yaw;
    tween(
      seconds,
      (k) => {
        if (drag?.view === view) return; // picked up on the way: the hand has it
        root.position.lerpVectors(from, home(), ease(k));
        root.position.y += Math.sin(k * Math.PI) * lift;
        root.rotation.y = turn(was.yaw, facing(), ease(Math.min(1, k * 1.3)));
      },
      () => {
        if (drag?.view === view) return;
        root.position.copy(home());
        root.rotation.y = facing();
      },
    );
  }
}

// ---- threats to the mahalle (src/game/threats.ts) ------------------------------------------

let fightThreat: Threat | undefined; // what this fight is against, if not a rival
let threatUnits: { unit: Unit; spec: ThreatUnit }[] = [];

// A threat's unit on the far half, facing you.
function placeThreat(spec: ThreatUnit, ready?: Unit): { unit: Unit; spec: ThreatUnit } {
  const unit = ready ?? threatUnit(spec.model, spec.def.height, assets!.looks);
  const hex = mirror(spec.hex);
  unit.root.position.copy(board.tile(hex.col, hex.row).center);
  unit.root.rotation.y = 0;
  unit.play("idle");
  scene.add(unit.root);
  return { unit, spec };
}

// When its blows land: the snatchers move like the tea boy whose model they wear, the developer
// by his own clips; the seagulls, dogs and the bulldozer strike a moment into their lunge.
function threatRelease(spec: ThreatUnit): Release {
  if (spec.model === "snatcher") return assets!.release.cayci;
  if (spec.model === "developer") return assets!.release.muteahhit;
  return { attack: 0.25, special: 0.4 };
}

// After the fight the threat leaves the way a rival's team does: the ones standing fade out.
function dismissThreat(): void {
  for (const { unit } of threatUnits) {
    if (!unit.root.visible || unit.dead) {
      retire(unit);
      continue;
    }
    leaving.push(unit);
    tween(
      0.4,
      (k) => unit.fade(1 - ease(k)),
      () => {
        leaving = leaving.filter((u) => u !== unit);
        retire(unit);
      },
    );
  }
  threatUnits = [];
  fightThreat = undefined;
}

// The rival's team leaves after a fight: the ones still standing fade out where they are, still
// moving (their victory dance doesn't freeze) until they're gone.
let leaving: Unit[] = [];
function dismissRival(): void {
  for (const e of enemyViews) {
    overlay.untrack(e);
    const unit = e.unit;
    if (!unit.root.visible || unit.dead) {
      retire(unit);
      continue;
    }
    leaving.push(unit);
    tween(
      0.4,
      (k) => unit.fade(1 - ease(k)),
      () => {
        leaving = leaving.filter((u) => u !== unit);
        retire(unit);
      },
    );
  }
  enemyViews = [];
  rival = undefined;
  rivalQueue = [];
}

// With two of you, after the round's last fight: anyone knocked out is told so; the game ends
// when neither of you is left, or only one mahalle is.
function settleTogether(ended: Map<View, { at: THREE.Vector3; yaw: number; fallen: boolean }>): void {
  if (!match) return;
  for (const h of match.humans)
    if (h.out && h.outRound === match.roundsPlayed) hud.toast(t("knockedOut", { name: h.name }), "warn");
  const left = match.alive();
  if (!match.humans.some((h) => !h.out) || left.length <= 1) {
    // the order: still in first (most health), then the last to go out
    const order = [...match.players]
      .sort((a, b) => (a.out ? (a.outRound ?? 0) : 1e9) - (b.out ? (b.outRound ?? 0) : 1e9) || a.hp - b.hp)
      .reverse();
    const winner = order[0];
    const title = winner.bot ? t("hsBotWins", { name: winner.name }) : t("hsChampion", { name: winner.name });
    const sub = t("standings", { list: order.map((p, i) => `${i + 1}. ${p.name}`).join(" · ") });
    return gameOver(!winner.bot, undefined, { title, sub });
  }
  startPlanning();
  homecoming(ended);
}

// `text`: the end card's own words (two of you: who won, and the order you finished in).
function gameOver(champion: boolean, finished?: number, text?: { title: string; sub: string }): void {
  if (!match) return;
  const again = hotseat ? match.humans.map((h) => h.name) : undefined;
  phase = "over";
  clearSave();
  coach.stop(false, false);
  planner.close();
  showFreeSlots();
  const place = finished ?? 1 + match.players.filter((p) => p.bot && !p.out).length;
  hud.hide(true);
  resize(); // back to the whole screen for the drift behind the end card
  welcome.showEnd(
    text?.title ?? (champion ? t("champion") : t("gameOver")),
    text?.sub ?? (champion ? t("championSub") : t("place", { n: place })),
    {
      again: () => newGame(again),
      menu: () => toMenu(),
    },
  );
}

function toMenu(): void {
  coach.stop(false, false); // left half-way: it comes back next game
  abandonFight();
  phase = "menu";
  paused = false;
  hud.showPause(false);
  planner.close();
  if (seasonFor(played) !== season) {
    season = seasonFor(played); // the menu already shows the next match's season
    atmosphere.setSeason(season);
    atmosphere.resetWeather();
  }
  streetSound(atmosphere.night);
  sound.music(undefined);
  showFreeSlots();
  clearRival();
  info.close();
  hud.hide(true);
  resize();
  for (const view of [...views.values()]) dropView(view);
  dropPrepared();
  match = undefined;
  welcome.show();
}

function buy(slot: number): void {
  if (!match || phase === "over" || phase === "menu") return;
  let failed: string | undefined;
  withMerges(() => {
    const result = match!.buy(match!.you, slot, phase !== "planning");
    if (!result.ok) failed = result.reason ?? "";
    return result.merged;
  });
  if (failed === "gold") hud.toast(t("notEnough"), "warn");
  else if (failed === "bench") hud.toast(t("benchFull"), "warn");
  else if (failed === undefined) sound.play("buy");
  renderHud();
}

function hudState(): HudState {
  const m = match!;
  const you = m.you;
  const others = m.players.filter((p) => p !== you);
  // in a threat round there's no rival to mark; the round card names the threat instead
  const threat = phase === "planning" ? m.threatNow() : fightThreat;
  const next = phase === "planning" ? (threat ? undefined : nextOpponent()) : opponent;
  return {
    stage: phase === "result" && playedRound ? playedRound.stage : m.stage,
    round: phase === "result" && playedRound ? playedRound.round : m.round,
    phase: phase === "fight" ? "Fight" : phase === "result" ? "Result" : "Planning",
    timeLeft,
    timeTotal,
    gold: you.gold,
    rerollCost: REROLL_COST,
    locked: you.locked,
    team: m.onBoard(you).length,
    teamCap: you.teamCap,
    growCost: you.teamCap >= MAX_TEAM ? null : growCost(you),
    traitCounts: m.traits(m.players.find((p) => p.name === visiting) ?? you), // a visited board's own traits
    shop: you.shop.map((id) => shopCard(you, id)),
    you: { name: hotseat ? you.name : t("you"), hp: Math.max(0, you.hp) },
    rivals: others.map((b) => ({ name: b.name, hp: Math.max(0, b.hp), next: b === next && !b.out, out: b.out })),
    selling: null,
    odds: SHOP_ODDS[Math.min(9, Math.max(2, you.teamCap))],
    streak: you.streak,
    planned: planner.planned,
    table: playerTable(m, next),
    report: reportRows(),
    chest: [...you.items],
    threat: threat ? tx(threat.short) : undefined,
    visiting,
    boardIds: m.onBoard(you).map((p) => p.id),
    ownedIds: you.pieces.map((p) => p.id),
    relaxed: settings.get().relaxed,
    fast: settings.get().fast,
    growNudge: phase === "planning" && growHelps(you),
  };
}

// Whether adding a spot would put someone into the next fight right now: there's money for it,
// the board is full and someone waits on the bench.
// A shop card and what you already have of it: how many copies, and the star buying it makes
// when it completes a set (two ★1 copies make it a ★2; with two ★2 copies too, that ★2 makes a ★3).
// Only when the buy would go through: with the bench full, it takes two ★1 copies to merge with
// at once, and during a fight only copies on the bench count for that (as in Match.buy).
function shopCard(p: Player, id: string | null): ShopCard {
  if (!id) return { def: null, owned: 0, have: 0, best: 0, makes: 0 };
  const mine = p.pieces.filter((x) => x.id === id);
  const ones = mine.filter((x) => x.star === 1).length;
  const twos = mine.filter((x) => x.star === 2).length;
  const best = Math.max(0, ...mine.map((x) => x.star));
  const fighting = phase !== "planning"; // as buy() asks Match.buy
  const usable = mine.filter((x) => x.star === 1 && (!fighting || x.place.kind === "bench")).length;
  const refused = !!match && match.freeBenchSlot(p) === undefined && usable < 2;
  return {
    def: UNIT[id],
    owned: ones,
    have: mine.length,
    best,
    makes: ones >= 2 && !refused ? (twos >= 2 ? 3 : 2) : 0,
  };
}

function growHelps(you: Player): boolean {
  return (
    you.teamCap < MAX_TEAM &&
    you.gold >= growCost(you) &&
    match!.onBoard(you).length >= you.teamCap &&
    you.pieces.some((p) => p.place.kind === "bench")
  );
}

const AVATARS: Record<string, string> = { "Yan Mahalle": "amca", Çarşı: "bakkalci", Sanayi: "kapici" };
function playerTable(m: Match, next: Player | undefined): PlayerRow[] {
  return m.players.map((p) => ({
    name: p.bot || hotseat ? p.name : t("you"),
    hp: Math.max(0, p.hp),
    you: p === m.you,
    out: p.out,
    next: p === next && !p.out,
    level: p.teamCap,
    last: p.streak > 0 ? "win" : p.streak < 0 ? "loss" : undefined,
    avatar: avatarOf(p),
    visiting: !!visiting && p.name === visiting,
  }));
}

// What your characters did: live during a fight, then kept until the next one.
let lastReport: ReportRow[] | null = null;
function reportRows(): ReportRow[] | null {
  if (!combat) return lastReport;
  lastReport = combat.fighters
    .filter((f) => f.side === 0)
    .map((f) => ({ id: f.def.id, star: f.star, dealt: f.dealt, taken: f.taken, healed: f.healed }));
  return lastReport;
}

function renderHud(): void {
  if (!match) return;
  hud.render(hudState());
  showFreeSlots();
  const visited = visiting ? othersOf().find((b) => b.name === visiting) : undefined;
  const across = phase === "planning" ? nextOpponent() : opponent;
  yourCoins.set((visited ?? match.you).gold);
  theirCoins.set(across?.gold ?? 0);
}

// ---- pointer: drag pieces between the board, the bench and the shop -------------------

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
function aim(event: PointerEvent): void {
  const rect = canvas.getBoundingClientRect();
  pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
}

// The tile under the pointer, or, between two tiles, the nearest one.
function tileUnder(): Tile | undefined {
  const hit = raycaster.intersectObjects(board.group.children, false)[0]?.object.userData.tile as Tile | undefined;
  if (hit) return hit;
  const ground = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), ground)) return undefined;
  let best: Tile | undefined;
  let bestDistance = 0.7;
  for (const tile of board.tiles) {
    const d = Math.hypot(tile.center.x - ground.x, tile.center.z - ground.z);
    if (d < bestDistance) [best, bestDistance] = [tile, d];
  }
  return best;
}

function slotUnder(): number | undefined {
  const hit = raycaster.intersectObjects(crates, false)[0];
  if (hit) return hit.object.userData.slot as number;
  // or the crate nearest to where the ray meets the ground in front of the board
  const ground = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -BENCH.top), ground)) return undefined;
  if (Math.abs(ground.z - BENCH.z) > 0.6) return undefined;
  const slot = Math.round(ground.x / BENCH.spacing + (BENCH_SIZE - 1) / 2);
  return slot >= 0 && slot < BENCH_SIZE ? slot : undefined;
}

// The piece under the pointer, found on screen: the nearest model within a finger's reach (those
// fighting too, when asked: an item dropped on one says it can't take it now).
function viewUnder(event: PointerEvent, fighting = false): View | undefined {
  const rect = canvas.getBoundingClientRect();
  let best: View | undefined;
  let bestDistance = 46;
  const p = new THREE.Vector3();
  for (const view of views.values()) {
    if (!view.unit.root.visible || (!fighting && fightingUnits.has(view.unit))) continue;
    p.copy(view.unit.root.position)
      .setY(view.unit.root.position.y + view.height * 0.5)
      .project(camera);
    const x = ((p.x + 1) / 2) * rect.width + rect.left;
    const y = ((1 - p.y) / 2) * rect.height + rect.top;
    const d = Math.hypot(x - event.clientX, (y - event.clientY) * 0.6);
    if (d < bestDistance) [best, bestDistance] = [view, d];
  }
  return best;
}

let drag:
  | { view: View; pointerId: number; target?: Place; selling: boolean; last?: THREE.Vector3; lean: THREE.Vector2 }
  | undefined;

function glow(tile: Tile | undefined, on: boolean): void {
  for (const t of board.tiles) {
    const mine = PLAYER_ROWS.includes(t.row);
    t.top.emissive.setHex(!on || !mine ? 0x000000 : t === tile ? 0x3a5442 : 0x16241b);
  }
}

// A press on one of your pieces becomes a drag once the pointer moves; a press that doesn't
// move is a click: on any character it opens their card, on the street it pokes things.
let press: { x: number; y: number; pointerId: number; view?: View } | undefined;
const moved = (event: PointerEvent) => !!press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 6;

canvas.addEventListener(
  "pointerdown",
  (event) => {
    if (event.button !== 0) return;
    press = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
    if (!match || (phase !== "planning" && phase !== "fight" && phase !== "result")) return;
    const view = viewUnder(event);
    if (!view || (phase !== "planning" && view.piece.place.kind === "board")) return;
    press.view = view;
    event.stopImmediatePropagation(); // the camera stays put while a piece is carried
    controls.enabled = false;
    canvas.setPointerCapture(event.pointerId);
  },
  { capture: true },
);

// While a piece is carried, a soft shadow waits on the spot it would land on (a hex or a
// crate), sliding from spot to spot as the hand moves; over the shop (a sale) it fades away.
const dropShadow = new THREE.Mesh(
  new THREE.CircleGeometry(0.4, 32).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({
    map: props.dotTexture(),
    color: 0x2b2331,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  }),
);
dropShadow.renderOrder = 1;
dropShadow.visible = false;
scene.add(dropShadow);
function updateDropShadow(real: number): void {
  const spot = drag?.target && !drag.selling ? placePosition(drag.target) : undefined;
  const material = dropShadow.material;
  if (spot) {
    spot.y += 0.02;
    if (material.opacity < 0.02)
      dropShadow.position.copy(spot); // appears in place, then slides
    else dropShadow.position.lerp(spot, Math.min(1, real * 20));
  }
  material.opacity += ((spot ? 0.55 : 0) - material.opacity) * Math.min(1, real * 14);
  dropShadow.visible = material.opacity > 0.01;
}

function beginDrag(view: View, pointerId: number): void {
  drag = { view, pointerId, selling: false, lean: new THREE.Vector2() };
  sound.play("pick", { at: view.unit.root.position });
  // picked up: it keeps facing the way it was and dangles a little (its idle pose, no running)
  view.unit.play("idle");
  info.close();
  canvas.style.cursor = "grabbing";
  hud.setSelling(sellValue(view.piece), false);
  if (phase === "planning") glow(undefined, true);
}

canvas.addEventListener("pointermove", (event) => {
  // A release the canvas never heard (let go outside the window, focus lost, a trackpad that
  // sent no up): with no button down the piece is put down where it is, never left on the hand.
  const held = event.pointerType !== "mouse" || (event.buttons & 1) === 1;
  if (drag && !held) {
    finishDrag(event);
    dropPress();
    return;
  }
  if (press?.view && !drag && held && moved(event) && canCarry(press.view)) beginDrag(press.view, press.pointerId);
  else if (press && !held) dropPress();
  if (!drag) {
    if (match && phase !== "menu" && phase !== "over")
      canvas.style.cursor = viewUnder(event) || unitUnder(event) ? "grab" : "";
    return;
  }
  follow(event);
});

// Where the carried piece would land, and the model following the pointer.
function follow(event: PointerEvent): void {
  if (!drag) return;
  aim(event);
  const shop = hud.shopRect;
  drag.selling = event.clientY > shop.top && event.clientX > shop.left && event.clientX < shop.right;
  hud.setSelling(sellValue(drag.view.piece), drag.selling);
  const tile = phase === "planning" ? tileUnder() : undefined;
  const slot = tile ? undefined : slotUnder();
  drag.target =
    tile && PLAYER_ROWS.includes(tile.row)
      ? { kind: "board", hex: { col: tile.col, row: tile.row } }
      : slot !== undefined
        ? { kind: "bench", slot }
        : undefined;
  if (phase === "planning") glow(drag.target?.kind === "board" ? tile : undefined, true);
  // carry the model under the pointer, lifted, swinging a little with the hand's movement
  const ground = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.05), ground)) {
    const root = drag.view.unit.root;
    const moved = drag.last ? ground.clone().sub(drag.last) : new THREE.Vector3();
    drag.last = ground.clone();
    root.position.x = ground.x;
    root.position.z = ground.z;
    // lean a little with the hand's movement; it settles back by itself (see the loop)
    drag.lean.x = THREE.MathUtils.clamp(drag.lean.x + moved.z * 1.2, -0.22, 0.22);
    drag.lean.y = THREE.MathUtils.clamp(drag.lean.y - moved.x * 1.2, -0.22, 0.22);
  }
}

// Pieces on the board are fixed once a fight starts; the bench can still be rearranged.
const canCarry = (view: View) =>
  !!match && match.you.pieces.includes(view.piece) && (phase === "planning" || view.piece.place.kind !== "board");

// The press that would pick a piece up is forgotten too, so a hand still held down when a
// fight starts or the view changes doesn't pick the piece up again.
function dropPress(): void {
  if (press && canvas.hasPointerCapture(press.pointerId)) canvas.releasePointerCapture(press.pointerId);
  press = undefined;
  controls.enabled = true;
}

// Put down where the pointer is: a hex, a crate, or the shop for a sale.
function finishDrag(event: PointerEvent): void {
  try {
    follow(event); // a quick flick may have had no move events at all
  } finally {
    endDrag(true);
  }
}

function endDrag(apply: boolean): void {
  if (!drag || !match) return;
  const { view, target, selling } = drag;
  drag = undefined;
  const lifted = view.unit.root.position.clone();
  canvas.style.cursor = "";
  controls.enabled = true;
  glow(undefined, false);
  hud.setSelling(null, false);
  if (!match.you.pieces.includes(view.piece)) {
    // it went into a star-up while held: nothing left to put down
    renderHud();
    return;
  }
  let sold = 0;
  if (apply && selling && canCarry(view)) {
    sold = match.sell(match.you, view.piece); // shown rising out of the purse (the shop hides where it was dropped)
  } else if (apply && target && !(phase !== "planning" && target.kind === "board")) {
    if (!match.move(match.you, view.piece, target)) hud.toast(t("teamFull"), "warn");
  }
  syncViews();
  // set down: a short drop from the hand, a squash, a puff of dust
  if (views.get(view.piece.uid) === view) {
    const root = view.unit.root;
    const size = STAR_SCALE[view.piece.star];
    root.rotation.x = root.rotation.z = 0;
    root.position.copy(lifted);
    view.unit.play("idle");
    // where it belongs now (a fight starting may have moved it from the bench to the board)
    const to = () => placePosition(view.piece.place);
    const settled = () => fightingUnits.has(view.unit) || views.get(view.piece.uid) !== view;
    tween(
      0.16,
      (k) => !settled() && root.position.lerpVectors(lifted, to(), k * k),
      () => {
        if (settled()) return;
        root.position.copy(to());
        dust(root.position);
        sound.play("place", { at: root.position });
        tween(0.26, (k) =>
          root.scale.set(
            size * (1.08 - 0.08 * ease(k)),
            size * (0.84 + 0.16 * ease(k)),
            size * (1.08 - 0.08 * ease(k)),
          ),
        );
      },
    );
  }
  renderHud();
  if (sold) {
    hud.gain(sold);
    sound.play("sell");
  }
}

canvas.addEventListener("pointerup", (event) => {
  const wasPress = press;
  press = undefined;
  if (drag && event.pointerId === drag.pointerId) {
    finishDrag(event);
    return;
  }
  if (wasPress?.view) controls.enabled = true;
  if (wasPress && Math.hypot(event.clientX - wasPress.x, event.clientY - wasPress.y) <= 6) click(event);
});
canvas.addEventListener("pointercancel", () => {
  dropPress();
  endDrag(false);
});
// The canvas stops hearing the pointer (another window took it, the tab lost focus): the
// piece goes back where it was rather than staying on the hand.
canvas.addEventListener("lostpointercapture", (event) => {
  if (drag && event.pointerId === drag.pointerId) endDrag(false);
});
addEventListener("blur", () => {
  dropPress();
  endDrag(false);
  endItemDrag();
});

// ---- items: from the chest onto a character ---------------------------------------------

// An item picked up from the chest follows the pointer and grows over someone who can take it;
// let go over a character to give it to them (three items each, in a fight too), or over
// another basic item in the chest to put the two together. Held where two basic items would
// make a finished one, that item's card shows beside the hand.
let itemDrag: { index: number; ghost: HTMLElement; preview?: HTMLElement; previewOf?: ItemId } | undefined;

function startItemDrag(index: number, event: PointerEvent): void {
  if (!match || event.button !== 0 || visiting || phase === "menu" || phase === "over") return;
  const id = match.you.items.at(index);
  if (!id) return;
  event.preventDefault();
  endItemDrag();
  const ghost = document.createElement("div");
  ghost.className = "item-ghost";
  ghost.append(itemIcon(id));
  document.body.append(ghost);
  itemDrag = { index, ghost };
  document.body.classList.add("dragging-item"); // the usual hover tips stand aside
  moveItem(event);
  sound.play("pick");
  addEventListener("pointermove", moveItem);
  addEventListener("pointerup", dropItem);
  addEventListener("pointercancel", endItemDrag);
}

// Who an item held over the scene would go to: anyone of yours, on the bench or the board, in a
// fight too (but not one knocked out).
function itemTarget(event: PointerEvent): View | undefined {
  const view = viewUnder(event, true);
  if (!view) return undefined;
  const fighter = fighterOf(view); // in a fight its own bar shows, not the view's
  return fighter ? (fighter.dead ? undefined : view) : view.visible ? view : undefined;
}
const fighterOf = (view: View) =>
  combat && fightingUnits.has(view.unit) ? combat.fighters.find((f) => f.unit === view.unit) : undefined;

// Where a held item would go and what it would make there: a character (a finished item when
// they hold a basic one and this is basic too), or another basic item in the chest.
function itemOutcome(event: PointerEvent): { view?: View; slot?: HTMLElement; made?: ItemId } {
  const id = itemDrag && match?.you.items[itemDrag.index];
  if (!id || !match) return {};
  const over = document.elementFromPoint(event.clientX, event.clientY);
  const under = over?.closest<HTMLElement>(".chest-slot[data-chest]");
  if (under) {
    const other = match.you.items[Number(under.dataset.chest)];
    if (Number(under.dataset.chest) === itemDrag!.index || !other || !isComponent(id) || !isComponent(other)) return {};
    return { slot: under, made: combineItems(id, other) };
  }
  // over the HUD (the chest's lid or an empty slot, the shop, the traits): nobody behind it takes it
  if (over && over !== canvas) return {};
  const view = itemTarget(event);
  if (!view) return {};
  const held = view.piece.items;
  const made = equipResult(held, id)?.find((x, i) => !isComponent(x) && held[i] !== x);
  return { view, made };
}

function moveItem(event: PointerEvent): void {
  if (!itemDrag) return;
  itemDrag.ghost.style.left = `${event.clientX}px`;
  itemDrag.ghost.style.top = `${event.clientY}px`;
  const out = itemOutcome(event);
  itemDrag.ghost.classList.toggle("over", !!out.view || !!out.slot);
  for (const s of document.querySelectorAll(".chest-slot.combine-target"))
    if (s !== out.slot) s.classList.remove("combine-target");
  out.slot?.classList.add("combine-target");
  // the finished item they would make, beside the hand
  if (out.made !== itemDrag.previewOf) {
    itemDrag.preview?.remove();
    itemDrag.preview = undefined;
    itemDrag.previewOf = out.made;
    if (out.made) {
      itemDrag.preview = document.createElement("div");
      itemDrag.preview.className = "hint rich item-preview";
      const head = document.createElement("p");
      head.className = "item-preview-head";
      head.textContent = t("itemWouldMake");
      itemDrag.preview.append(head, itemCard(out.made));
      document.body.append(itemDrag.preview);
    }
  }
  if (itemDrag.preview) {
    const box = itemDrag.preview.getBoundingClientRect();
    const x = event.clientX + 34 + box.width > innerWidth - 8 ? event.clientX - 34 - box.width : event.clientX + 34;
    const y = Math.min(innerHeight - box.height - 8, Math.max(8, event.clientY - box.height / 2));
    itemDrag.preview.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
}

function endItemDrag(): void {
  removeEventListener("pointermove", moveItem);
  removeEventListener("pointerup", dropItem);
  removeEventListener("pointercancel", endItemDrag);
  itemDrag?.ghost.remove();
  itemDrag?.preview?.remove();
  for (const s of document.querySelectorAll(".chest-slot.combine-target")) s.classList.remove("combine-target");
  document.body.classList.remove("dragging-item");
  itemDrag = undefined;
}

function dropItem(event: PointerEvent): void {
  const drag = itemDrag;
  const out = drag ? itemOutcome(event) : {};
  endItemDrag();
  if (!drag || !match) return;
  if (out.slot) {
    const made = match.combineInChest(match.you, drag.index, Number(out.slot.dataset.chest));
    if (made) {
      sound.play("grow");
      hud.toast(t("itemMade", { name: tx(ITEMS[made].name) }), "good");
    }
    return renderHud();
  }
  const view = out.view;
  if (!view) return;
  const piece = view.piece;
  const before = [...piece.items];
  if (!match.equip(match.you, piece, drag.index)) return hud.toast(t("itemFull"), "warn");
  fighterOf(view)?.setItems(piece.items); // in a fight: it fights with them from now on
  sound.play("place", { at: view.unit.root.position });
  const made = piece.items.find((id, i) => !isComponent(id) && before.at(i) !== id);
  if (made) {
    hud.toast(t("itemMade", { name: tx(ITEMS[made].name) }), "good");
    view.unit.flash(0xffe6a3, 0.6);
  }
  renderHud();
}

// ---- clicks: character cards and the lively street ------------------------------------

const info = new InfoBox(document.body);

interface Pickable {
  unit: Unit;
  subject(): InfoSubject;
}

function sideTraits(ids: string[]): Partial<Record<TraitId, number>> {
  return traitCounts(ids);
}

// Every character you can click right now: yours, the rival's, and everyone in a fight.
function pickables(): Pickable[] {
  const out: Pickable[] = [];
  if (!match) return out;
  const you = match.you;
  for (const view of views.values()) {
    if (fightingUnits.has(view.unit) || !view.unit.root.visible) continue;
    out.push({
      unit: view.unit,
      subject: () => ({
        def: UNIT[view.piece.id],
        star: view.piece.star,
        side: 0,
        traits: match!.traits(you),
        items: view.piece.items,
      }),
    });
  }
  for (const e of enemyViews) {
    if (fightingUnits.has(e.unit)) continue;
    out.push({
      unit: e.unit,
      subject: () => ({
        def: UNIT[e.id],
        star: e.star as 1 | 2 | 3,
        side: 1,
        traits: rival ? match!.traits(rival) : {},
        items: e.piece?.items,
      }),
    });
  }
  if (combat) {
    const sides = [0, 1].map((side) =>
      sideTraits(combat!.fighters.filter((f) => f.side === side).map((f) => f.def.id)),
    );
    for (const f of combat.fighters) {
      if (f.dead) continue;
      out.push({
        unit: f.unit,
        subject: () => ({
          def: f.def,
          star: f.star,
          side: f.side,
          traits: sides[f.side],
          items: f.items,
          live: () => liveOf(f),
        }),
      });
    }
  }
  return out;
}

const liveOf = (f: Fighter) => ({ hp: f.hp, maxHp: f.maxHp, mana: f.mana, maxMana: f.maxMana, shield: f.shield });

function screenOf(unit: Unit, up = 0.5, rect = canvas.getBoundingClientRect()): { x: number; y: number } {
  const p = unit.root.position.clone();
  p.y += unit.height * unit.root.scale.y * up;
  p.project(camera);
  return { x: ((p.x + 1) / 2) * rect.width + rect.left, y: ((1 - p.y) / 2) * rect.height + rect.top };
}

function unitUnder(event: PointerEvent): Pickable | undefined {
  let best: Pickable | undefined;
  let bestDistance = 46;
  const rect = canvas.getBoundingClientRect(); // once per pointer move, not once per character
  for (const p of pickables()) {
    const s = screenOf(p.unit, 0.5, rect);
    const d = Math.hypot(s.x - event.clientX, (s.y - event.clientY) * 0.6);
    if (d < bestDistance) [best, bestDistance] = [p, d];
  }
  return best;
}

function click(event: PointerEvent): void {
  if (phase === "menu" || phase === "over" || !assets) return;
  const unit = unitUnder(event);
  if (unit) {
    const at = screenOf(unit.unit);
    info.show(unit.subject(), at.x, at.y);
    return;
  }
  info.close();
  aim(event);
  // the cats and dogs, the washing, the çeşme, the simit cart
  const street = assets.street;
  const hits = raycaster.intersectObjects(
    street.pokeables.map((p) => p.object),
    true,
  );
  const buildingHit = raycaster.intersectObjects(street.buildings, true)[0]; // a house in front hides what is behind it
  const hit = hits[0];
  if (hit && (!buildingHit || hit.distance <= buildingHit.distance + 0.01)) {
    const owner = street.pokeables.find((p) => {
      let o: THREE.Object3D | null = hit.object;
      while (o) {
        if (o === p.object) return true;
        o = o.parent;
      }
      return false;
    });
    const poked = owner?.poke(hit.point);
    if (poked?.say) overlay.say(poked.at, tx(poked.say));
    if (poked?.sound) sound.play(poked.sound, { at: poked.at });
  }
}

// ---- loop -----------------------------------------------------------------------------

let cameraShake = 0;
const shakeOffset = new THREE.Vector3();
const timer = new THREE.Timer();
let elapsed = 0;
let hudTick = 0;

// Quality that steps down on a slow computer: when frames stay under ~27 a second for a few
// seconds, it draws fewer pixels (and a smaller shadow map), never below one pixel per pixel.
// It never steps back up, so it can't flicker between the two.
const speed = { frames: 0, time: 0, slow: 0 };
function watchSpeed(real: number): void {
  if (document.hidden || real >= 0.25) return; // a hidden tab or a hiccup says nothing
  speed.frames++;
  speed.time += real;
  if (speed.time < 2) return;
  const fps = speed.frames / speed.time;
  speed.frames = 0;
  speed.time = 0;
  // under 27: a browser that holds every page to 30 a second (battery saving) isn't a slow computer
  speed.slow = fps < 27 ? speed.slow + 1 : 0;
  if (speed.slow < 2) return;
  speed.slow = 0;
  if (renderer.getPixelRatio() > 1) {
    pixelStep += 0.25;
    renderer.setPixelRatio(pixelRatioFor(canvas.clientWidth, canvas.clientHeight)); // keeps the canvas size
  }
  if (sun.shadow.mapSize.x > 2048) {
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.map?.dispose();
    sun.shadow.map = null; // remade at the new size on the next frame
  }
}

// Paused (the pause menu): game time stands still (the clock, the fight, the street), the picture
// is still drawn. Relaxed (settings): planning has no clock. Fast (settings): fights run at
// double speed, nothing else does.
let paused = false;
let nudged = false; // the "add a spot" tip, once a game

renderer.setAnimationLoop((time) => {
  try {
    frame(time);
  } catch (error) {
    // something in the game broke: stop here with a clear card rather than freeze, or repeat the
    // error every frame
    renderer.setAnimationLoop(null);
    console.error(error);
    fatal(t("crashTitle"), `${t("crashText")} (${VERSION})`, true, t("tryAgain"));
  }
});

function frame(time: number): void {
  timer.update(time);
  // On a slow machine the game still runs at real speed, in steps of at most 1/30 s.
  const delta = Math.min(timer.getDelta(), 0.25);
  watchSpeed(delta);
  const real = paused ? 0 : delta;
  const dt = real * debug.speed * (settings.get().fast && (phase === "fight" || phase === "result") ? 2 : 1);
  const steps = Math.min(240, Math.max(1, Math.ceil(dt / (1 / 30))));
  elapsed += dt;
  assets?.street.update(elapsed, dt);

  if (phase === "menu" || phase === "over") {
    // the welcome screen: the camera drifts slowly along the street
    const swing = Math.sin(elapsed * 0.07) * 0.32;
    const direction = CAMERA_DIRECTION.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), swing);
    const target = HOME.clone().add(new THREE.Vector3(0, 0, -1.6));
    const goal = target.clone().addScaledVector(direction, homeDistance * 0.98);
    if (camera.position.lengthSq() < 1) camera.position.copy(goal); // the first frame: start in place
    camera.position.lerp(goal, 0.02);
    camera.lookAt(target);
  } else {
    if (phase === "planning" && !settings.get().relaxed && !passCard.open && !rewardPicker.open) {
      const before = Math.ceil(timeLeft);
      timeLeft -= real;
      // the last seconds tick, like the tea glass running dry
      if (Math.ceil(timeLeft) < before && before <= 5 && timeLeft > 0) sound.play("tick");
      if (timeLeft <= 0) readyUp();
    }
    if (phase === "fight" || phase === "result") for (let i = 0; i < steps && combat; i++) updateFight(dt / steps);
    if ((controls.maxDistance === 60) !== debug.orbit) applyLimits(debug.orbit);
    controls.update();
  }

  for (const view of views.values()) if (!fightingUnits.has(view.unit)) view.unit.update(dt);
  for (const e of enemyViews) if (!fightingUnits.has(e.unit)) e.unit.update(dt);
  for (const unit of leaving) unit.update(dt);
  for (const { unit, spec } of threatUnits) {
    if (!fightingUnits.has(unit)) unit.update(dt);
    animateThreat(unit, spec.model, elapsed);
  }
  updateRival(dt);
  if (phase === "planning") preparing.shift()?.(); // the next fight's side, a character a frame
  if (drag) {
    // a carried piece: a slow dangle and a small bob, plus the lean from moving it
    const root = drag.view.unit.root;
    drag.lean.multiplyScalar(Math.exp(-real * 5));
    root.position.y = 0.48 + Math.sin(elapsed * 5) * 0.02;
    root.rotation.x = THREE.MathUtils.lerp(root.rotation.x, drag.lean.x + Math.sin(elapsed * 3.1) * 0.03, 0.2);
    root.rotation.z = THREE.MathUtils.lerp(root.rotation.z, drag.lean.y + Math.sin(elapsed * 3.7) * 0.05, 0.2);
  }
  updateDropShadow(real);
  atmosphere.update(dt, elapsed);
  yourCoins.update(elapsed, dt);
  theirCoins.update(elapsed, dt);
  slotMaterial.opacity = 0.55 + Math.sin(elapsed * 3) * 0.25;
  if (info.open) info.tick();
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i];
    tw.t += real;
    const k = Math.min(1, tw.t / tw.seconds);
    tw.step(k);
    if (k >= 1) {
      tweens.splice(i, 1);
      tw.done?.();
    }
  }
  if (markedTrait) applyMarks(); // whoever turned up since (a rival's buy, a fight's start) is marked too
  // the star rings are for the board: on a crate they'd hang over its edges
  for (const v of [...views.values(), ...enemyViews])
    for (const ring of v.unit.rings) ring.visible = !onCrate(v.unit.root.position);
  if (markRings.size && markRing) {
    (markRing.material as THREE.MeshBasicMaterial).opacity = 0.6 + 0.3 * Math.sin(time * 0.007);
    for (const [unit, ring] of markRings) {
      ring.position.copy(unit.root.position).setY(unit.root.position.y + 0.03); // follows them round
      ring.scale.setScalar(onCrate(unit.root.position) ? 0.55 : 1); // the top of a crate is smaller than a tile
      ring.visible = unit.root.visible;
    }
  }
  overlay.update();
  hudTick += real;
  if (match && hudTick > 0.25 && phase !== "over") {
    hudTick = 0;
    hud.renderTop(hudState());
    if (combat) hud.updateReport(reportRows());
  }
  // a small nudge of the camera on big hits, taken back after the frame is drawn
  cameraShake = Math.max(0, cameraShake - real * 0.25);
  shakeOffset.set((Math.random() - 0.5) * cameraShake, (Math.random() - 0.5) * cameraShake, 0);
  camera.position.add(shakeOffset);
  if (!welcome.covers) renderer.render(scene, camera); // behind the opaque menu there's nothing to see
  camera.position.sub(shakeOffset);
}

// For poking at the game from the browser console (development only).
if (import.meta.env.DEV)
  Object.assign(window, {
    game: {
      get match() {
        return match;
      },
      get combat() {
        return combat;
      },
      board,
      camera,
      controls,
      debug,
      renderer,
      scene,
      views,
      startFight,
      newGame,
      atmosphere,
      dust,
      gallery,
      sync: () => (syncViews(), renderHud()),
      give: (n = 4) => (match?.loot(match.you, Array.from({ length: n }, randomComponent)), renderHud()),
    },
  });
// dev only: the grip lab (see src/dev/lab.ts), e.g. `await game.lab.clash("anne")`
if (import.meta.env.DEV) {
  void import("./dev/lab.ts").then((lab) => {
    const clash = async (id: string) => {
      const unit = makeUnit(id, 1);
      scene.remove(unit.root);
      return lab.clash(unit);
    };
    const make = (id: string) => {
      const unit = makeUnit(id, 1);
      scene.remove(unit.root);
      return unit;
    };
    const shots = (list: [string | (() => Unit), string, number, string?][], width?: number, height?: number) =>
      lab.shots(make, list, width, height);
    // a character with nothing in its hands, to try a prop and a grip on: game.lab.bare("pazarci")
    const bare = (id: string) => new Unit(assets!.models[id], UNIT[id].height);
    Object.assign((window as unknown as { game: object }).game, { lab: { clash, make, shots, bare, props, THREE } });
  });
}

// Pause: from the HUD's button or Escape (when no other panel is open, so Escape still closes those
// first). Listened for before the panels' own Escape, which would close them and then pause.
function setPaused(on: boolean): void {
  if (!match || phase === "menu" || phase === "over") on = false;
  if (paused === on) return;
  paused = on;
  sound.play("click");
  hud.showPause(on);
  renderHud();
}
addEventListener(
  "keydown",
  (event) => {
    if (event.key !== "Escape" || !match || phase === "menu" || phase === "over") return;
    if (planner.open || info.open || itemsGuide.open || gallery.open) return;
    setPaused(!paused);
  },
  { capture: true },
);
