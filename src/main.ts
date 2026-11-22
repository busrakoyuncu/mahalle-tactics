// Mahalle Tactics: the welcome screen, then a game against three bot mahalles. Buy
// neighbours at the bakkal, drag them from the bench (a row of upturned bakkal crates) onto
// your half of the board, and watch them fight. Rules live in game/match.ts, the fight in
// game/combat.ts; this file draws them and handles the pointer.

// The two typefaces come with the game (no requests to font services): Latin and Latin
// Extended subsets load as the text needs them, so Turkish letters work.
import "@fontsource/grandstander/400.css";
import "@fontsource/grandstander/500.css";
import "@fontsource/grandstander/600.css";
import "@fontsource/grandstander/700.css";
import "@fontsource/caveat-brush/400.css";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { type GLTF, GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { Atmosphere, nightForRound, SEASONS } from "./atmosphere.ts";
import { Board, type Tile } from "./board.ts";
import { CAST, type Projectile, SHOP_ODDS, traitCounts, type TraitId, UNIT, type UnitDef } from "./game/cast.ts";
import { CoinRow } from "./game/coins.ts";
import { ABILITY_COLOR, Combat, type Fighter, type FighterSpec } from "./game/combat.ts";
import { type Hex, key, mirror, PLAYER_ROWS } from "./game/hex.ts";
import { lang, type StringId, t, tx } from "./game/i18n.ts";
import { InfoBox, type InfoSubject } from "./game/infobox.ts";
import { BENCH_SIZE, growCost, Match, MAX_TEAM, type Piece, type Place, type Player, REROLL_COST, sellValue } from "./game/match.ts";
import { type BarSource, Overlay } from "./game/overlay.ts";
import * as props from "./game/props.ts";
import type { HudState, PlayerRow, ReportRow } from "./hud/data.ts";
import { Hud } from "./hud/hud.ts";
import { ItemsGuide } from "./hud/items-guide.ts";
import { Planner } from "./hud/planner.ts";
import { buildStreet, type Season, STREET_Y } from "./street.ts";
import { Gallery } from "./gallery.ts";
import { installTooltips } from "./hud/tooltip.ts";
import { VolumeControl } from "./hud/volume.ts";
import { sound } from "./sound.ts";
import { contactTime, easeArm, pinRootMotion, releaseTime, strikeTime, Unit } from "./unit.ts";
import { Welcome } from "./welcome.ts";
import { fatal } from "./fatal.ts";
import { type Threat, type ThreatUnit } from "./game/threats.ts";
import { animateThreat, facingForward, type ThreatLooks, threatUnit } from "./threat-models.ts";
import { isComponent, ITEMS, randomComponent } from "./game/items.ts";
import { itemIcon } from "./hud/item-icons.ts";

const canvas = document.querySelector<HTMLCanvasElement>("#scene")!;
const STAR_SCALE = [1, 1, 1.12, 1.25];
const PLANNING_SECONDS = 30;
const FIRST_PLANNING_SECONDS = 45;
const RIVALS = ["Yan Mahalle", "Çarşı", "Sanayi"];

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
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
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
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 40 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
sun.shadow.radius = 3;
scene.add(sun);
const atmosphere = new Atmosphere(scene, sun, hemi);

function resize(): void {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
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
  const bottom = shop.height > 0 ? THREE.MathUtils.clamp(shop.top - canvas.getBoundingClientRect().top - 6, h * 0.5, h) : h;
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
  ready: () => {
    if (phase === "planning") startFight();
  },
  dragItem: (index, event) => startItemDrag(index, event),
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

// Sound: the files load in the background, and the browser lets them out after the first
// click or key. Effects are panned by where they happen on screen. The control sits in the
// bottom-left corner.
new VolumeControl(document.body);
installTooltips(); // any element with a data-tip, anywhere on screen
void sound.load();
// a soft click for the menus' and the planner's buttons (the shop's have their own sounds)
const CLICKY = ".w-option, .w-extra, .w-lang, .w-switch button, .w-link, .pl-tile, .pl-slot, .pl-button, .pl-close, .rp-tab, .ga-tile, .ga-close, .ig-cell, .ig-make";
addEventListener("click", (event) => (event.target as Element | null)?.closest?.(CLICKY) && sound.play("click"), { capture: true });
// Browsers let sound start only from a user's gesture; on touch screens that's the release, not
// the press, so every kind is tried.
for (const type of ["pointerdown", "pointerup", "touchend", "click", "keydown"]) addEventListener(type, () => sound.unlock(), { capture: true });
document.addEventListener("visibilitychange", () => sound.setAway(document.hidden));
sound.setPanner((at) => (at as THREE.Vector3).clone().project(camera).x);
// The menu and planning have no tune, only the street (the planning tune sounded like a horn);
// the fight has its own.

// The street's loops for the time of day and the season: birds and chatter by day, crickets
// at night, rain in spring, wind in winter.
function streetSound(night: number): void {
  sound.street({ "street-day": 1 - night, "street-night": night, rain: season === "spring" ? 1 : 0, wind: season === "winter" ? 1 : 0 });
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
const loader = new GLTFLoader();
const textures = new THREE.TextureLoader();

// The bench: eight upturned wooden bakkal crates in front of the board.
const BENCH = { z: 3.86, spacing: 0.97, top: STREET_Y + 0.22 };
const benchSpot = (slot: number) => new THREE.Vector3((slot - (BENCH_SIZE - 1) / 2) * BENCH.spacing, BENCH.top, BENCH.z);

function crateTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#6f5440";
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 4; i++) {
    const y = 4 + i * 31;
    const g = ctx.createLinearGradient(0, y, 0, y + 25);
    g.addColorStop(0, "#d8b783");
    g.addColorStop(1, "#bf9762");
    ctx.fillStyle = g;
    ctx.fillRect(2, y, 124, 25);
    ctx.strokeStyle = "rgba(120, 86, 56, 0.35)";
    for (let k = 0; k < 6; k++) {
      ctx.beginPath();
      ctx.moveTo(4, y + 4 + k * 3.5);
      ctx.bezierCurveTo(40, y + 2 + k * 3.5, 80, y + 7 + k * 3.5, 124, y + 4 + k * 3.5);
      ctx.stroke();
    }
    ctx.fillStyle = "#8b6a4c";
    for (const x of [10, 118]) ctx.fillRect(x - 1.5, y + 11, 3, 3); // nails
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// The rival's bench mirrors yours at the far end of the board.
const enemyBenchSpot = (slot: number) => benchSpot(slot).multiply(new THREE.Vector3(-1, 1, -1));

const crates: THREE.Mesh[] = [];
{
  const geometry = new THREE.BoxGeometry(0.8, 0.22, 0.58);
  const material = new THREE.MeshStandardMaterial({ map: crateTexture(), roughness: 0.95 });
  const stamp = ["#a94f55", "#1f6f8c", "#6f9a72"];
  for (let slot = 0; slot < BENCH_SIZE; slot++) {
    const far = new THREE.Mesh(geometry, material);
    const there = enemyBenchSpot(slot);
    far.position.set(there.x, STREET_Y + 0.11, there.z);
    far.rotation.y = Math.PI + (((slot * 3) % 5) - 2) * 0.025;
    far.castShadow = far.receiveShadow = true;
    scene.add(far);
    const crate = new THREE.Mesh(geometry, material);
    const at = benchSpot(slot);
    crate.position.set(at.x, STREET_Y + 0.11, at.z);
    crate.rotation.y = (((slot * 7) % 5) - 2) * 0.025;
    crate.castShadow = crate.receiveShadow = true;
    crate.userData.slot = slot;
    // a painted maker's mark on the front of some crates
    if (slot % 3 !== 1) {
      const mark = new THREE.Mesh(new THREE.CircleGeometry(0.055, 16), new THREE.MeshBasicMaterial({ color: stamp[slot % 3], transparent: true, opacity: 0.7 }));
      mark.position.set(0.22, 0, 0.291);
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
const SLOT_ORDER: [number, number][] = [5, 4, 3].flatMap((row) => [0, 1, 2, 3, 4, 5, 6].map((col): [number, number] => [col, row]));
const slotMaterial = new THREE.MeshBasicMaterial({ map: slotTexture(), transparent: true, opacity: 0.8, depthWrite: false });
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
  const taken = new Set(match.onBoard(match.you).map((p) => `${(p.place as { hex: Hex }).hex.col},${(p.place as { hex: Hex }).hex.row}`));
  const free = Math.max(0, match.you.teamCap - taken.size);
  const spots = SLOT_ORDER.filter(([c, r]) => !taken.has(`${c},${r}`)).slice(0, Math.min(free, slotMarks.length));
  spots.forEach(([c, r], i) => {
    const tile = board.tile(c, r);
    slotMarks[i].position.set(tile.center.x, tile.center.y + 0.006, tile.center.z);
    slotMarks[i].visible = true;
  });
}

// ---- loading ------------------------------------------------------------------------

const ready = (async () => {
  const [street, gltfs, developer, bulldozer] = await Promise.all([
    buildStreet(loader, textures),
    Promise.all(CAST.map(async (def) => [def.id, await loader.loadAsync(`/assets/units/${def.id}.glb`)] as const)),
    loader.loadAsync("/assets/units/muteahhit.glb"), // the threats' boss, rigged like the cast
    loader.loadAsync("/assets/props/kepce.glb"),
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
  const landing = (gltf: GLTF, clip: string, bone: string, thrown: boolean) => (thrown ? releaseTime(gltf, clip, bone) : contactTime(gltf, clip, bone));
  const timing = (m: GLTF, def: Pick<UnitDef, "projectile" | "attackBone" | "specialBone">): Release => {
    const thrown = !!def.projectile;
    const has2 = m.animations.some((c) => c.name === "attack2");
    return {
      attack: landing(m, "attack", def.attackBone ?? "RightHand", thrown),
      ...(has2 ? (thrown ? { attack2: releaseTime(m, "attack2", "RightHand"), attack2Bone: "RightHand" } : (({ at, bone }) => ({ attack2: at, attack2Bone: bone }))(strikeTime(m, "attack2"))) : {}),
      special: releaseTime(m, m.animations.some((c) => c.name === "special") ? "special" : "point", def.specialBone ?? "RightHand"),
    };
  };
  const release = Object.fromEntries(CAST.map((def) => [def.id, timing(models[def.id], def)])) as Record<string, Release>;
  release.muteahhit = timing(developer, { projectile: "stamp" }); // he throws his papers
  const looks: ThreatLooks = { cast: models, developer, bulldozer: facingForward(bulldozer) };
  return { street, models, release, looks };
})();

type Release = { attack: number; attack2?: number; attack2Bone?: string; special: number };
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
  atmosphere.attach(a.street);
  atmosphere.cover(board.group, 0.3); // only a dusting on the board, so it stays readable
  for (const crate of crates) atmosphere.cover(crate, 0.7);
  try {
    await warmUp();
  } catch {
    // only a head start: whatever wasn't prepared is prepared when it first shows up
  }
  welcome.setLoading(false);
});

// Everything the game will draw, drawn once while the menu loads: every character's textures
// go up to the graphics card and every kind of material, the weather and the effects get its
// shader built. Otherwise the first time a character, a season or an effect showed up, the
// game stopped for a moment (50 to 120 ms) to do it.
async function warmUp(): Promise<void> {
  const shelf = new THREE.Group(); // in front of the camera for one compile, never on screen
  for (const id of Object.keys(assets!.models)) shelf.add(makeUnit(id, 1).root);
  for (const kind of ["gull", "dog", "snatcher", "bulldozer", "developer"] as const) shelf.add(threatUnit(kind, 1, assets!.looks).root);
  const maps = [props.impactTexture(), props.streakTexture(), props.plusTexture(), props.puffTexture(), props.dotTexture(), goldStar()];
  for (const color of new Set(Object.values(ABILITY_COLOR))) maps.push(props.impactTexture(color), props.twinkleTexture(color));
  for (const map of maps) shelf.add(new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false })));
  // what gets thrown in a fight (each made only when thrown) and the effect meshes: a ring and
  // a ribbon trail with per-vertex colour
  const thrown: Projectile[] = ["peg", "simit", "ball", "sugar", "seed", "candy", "checker", "stamp", "mussel", "chestnut", "nut", "leblebi"];
  for (const kind of thrown) shelf.add(props.projectile(kind));
  shelf.add(props.slipper(), props.yarnBall(), props.bigBall(), props.bigSimit(), props.tea(), props.lemon(), props.tomatoCrate(), props.coals());
  shelf.add(props.ring(0xffffff));
  const ribbon = new THREE.BufferGeometry();
  ribbon.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  ribbon.setAttribute("color", new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], 4));
  shelf.add(new THREE.Mesh(ribbon, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide })));
  shelf.add(new THREE.Mesh(DUST_RING, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false })));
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
    shelf.traverse((o) => {
      const material = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      for (const m of material ? (Array.isArray(material) ? material : [material]) : []) {
        for (const value of Object.values(m)) if ((value as THREE.Texture | null)?.isTexture) renderer.initTexture(value as THREE.Texture);
      }
    });
    await renderer.compileAsync(scene, camera);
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
    renderer.render(scene, camera);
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

function makeUnit(id: string, star: number): Unit {
  const def = UNIT[id];
  const unit = new Unit(assets!.models[id], def.height);
  unit.root.scale.setScalar(STAR_SCALE[star]);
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
      unit.grasp(props.gripAt(props.newspaper(0.22), 0, 0.02, 0, Math.PI), "RightHand", { frame: "aim", aim: ahead(-0.25), grip: "fist", level: true, label: "newspaper" });
      unit.grasp(props.gripAt(props.remote(), 0, -0.04, 0), "LeftHand", { frame: "aim", aim: ahead(0.6), grip: "fist", level: true, label: "remote" });
      break;
    case "bakkalci": // the tab book he smacks with, by its spine
      unit.grasp(props.heldBook(0.8), "RightHand", { frame: "aim", aim: ahead(-0.2), grip: "fist", level: true, label: "book" });
      break;
    case "berber": // rings in the fist, blades forward
      unit.grasp(props.gripAt(props.scissors(), 0, -0.02, 0, Math.PI), "RightHand", { frame: "aim", aim: ahead(0.4), grip: "fist", level: true, label: "scissors" });
      break;
    case "kapici":
      unit.grasp(props.broom(), "LeftHand", { frame: "upright", grip: "fist", palm: -0.03, label: "broom" }); // his right side kicks
      break;
    case "amca": // in the left hand: the right flicks the checkers
      unit.grasp(props.cane(h * 0.4), "LeftHand", { frame: "upright", grip: "fist", level: true, palm: -0.035, label: "cane" });
      break;
    case "muhtar": // by its grip, the horn forward and down
      unit.grasp(props.gripAt(props.megaphone(0.8), 0, 0.048, 0.008, Math.PI / 2), "LeftHand", { frame: "aim", aim: ahead(0.6, 1.5), grip: "fist", label: "megaphone" });
      break;
    case "cayci": // the tray hangs a hand's width out from his leg
      unit.grasp(props.teaTray(0.08), "LeftHand", { frame: "upright", grip: "fist", level: true, label: "tray" });
      break;
    case "teyze": // by one handle, the roller forward
      unit.grasp(props.gripAt(props.rollingPin(), 0, -0.15, 0), "LeftHand", { frame: "aim", aim: ahead(0.3), grip: "fist", level: true, label: "pin" });
      break;
    case "anne": // by the heel, the slipper forward, ready to smack
      unit.grasp(props.gripAt(props.slipper(0.22), 0, -0.1, 0, Math.PI / 2), "LeftHand", { frame: "aim", aim: ahead(0.35), grip: "fist", label: "slipper" });
      break;
    case "babaanne": // in her fingers, in front of the hand
      unit.grasp(props.gripAt(props.yarnBall(0.055), 0, -0.065, 0.015), "LeftHand", { frame: "aim", aim: ahead(0.1, 0.5), grip: "cup", label: "yarn" });
      break;
    case "cocuk": // her football at her right foot, kicked away when she attacks
      unit.rest(props.projectile("ball"), new THREE.Vector3(-0.15, 0.11, 0.25), "ball", 0.11);
      break;
    case "simitci": // balanced on his cap, level, following his head (see Unit.carryOnHead)
      unit.carryOnHead(props.simitTray(), "tray");
      break;
    case "tupcu": // the gas cylinder on his right shoulder, on the leather pad; his right foot kicks
      unit.carryOnShoulder(props.gasCylinderOnShoulder(), "Right", "cylinder");
      break;
    case "sucu": // the demijohn on his left shoulder, as water men carry it; his right hand shoves
      unit.carryOnShoulder(props.waterJug(), "Left", "jug");
      break;
    case "pazarci": // a fat tomato in her left fingers, shown off; the right hand swats and throws
      unit.grasp(props.gripAt(props.tomato(0.05), 0, -0.065, 0.015), "LeftHand", { frame: "aim", aim: ahead(0.1, 0.5), grip: "cup", label: "tomato" });
      break;
    case "dondurmaci": // the long paddle he jabs with, forward and a little up out of the fist
      unit.grasp(props.gripAt(props.iceCreamPaddle(), 0, 0, 0, Math.PI), "RightHand", { frame: "aim", aim: ahead(-0.3), grip: "fist", level: true, label: "paddle" });
      break;
    case "midyeci": // the tray of mussels by its rim, level and out from his leg; the right hand throws
      unit.grasp(props.musselTray(0.1), "LeftHand", { frame: "upright", grip: "fist", level: true, label: "tray" });
      break;
    case "misirci": // a roast corn upright on its stick in his left fist, like a torch
      unit.grasp(props.cornCob(), "LeftHand", { frame: "upright", grip: "fist", level: true, label: "corn" });
      break;
    case "hurdaci": // his loudspeaker, held like the muhtar's megaphone
      unit.grasp(props.gripAt(props.megaphone(0.9), 0, 0.048, 0.008, Math.PI / 2), "LeftHand", { frame: "aim", aim: ahead(0.6, 1.5), grip: "fist", label: "loudspeaker" });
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
      tween(0.26, (k) => root.scale.set(size * (1.08 - 0.08 * ease(k)), size * (0.84 + 0.16 * ease(k)), size * (1.08 - 0.08 * ease(k))));
    },
  );
}

// A model that's gone for good: out of the scene, and what it made for itself freed.
function retire(unit: Unit): void {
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
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: goldStar(), transparent: true, depthWrite: false }));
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
      tween(0.45, (k) => kept.root.scale.setScalar(small + (full - small) * ease(k) + Math.sin(k * Math.PI) * full * 0.22));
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
    if (kept && !visiting) mergeInto(kept.unit, gone.map((v) => v.unit), piece.star);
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

const snapshot = (p: Player): Snapshot => new Map(p.pieces.map((x) => [x.uid, { id: x.id, star: x.star, place: structuredClone(x.place) }]));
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

function addEnemyView(uid: number, id: string, star: 1 | 2 | 3, place: Place, piece?: Piece): EnemyView {
  const unit = makeUnit(id, star);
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

// `before` is what they had before this round's shopping; without it, the team is shown as it
// is. `who` shows someone else's board (scouting) instead of your next opponent's.
function showRival(before?: Snapshot, who?: Player): void {
  clearRival();
  if (!match) return;
  const bots = match.players.filter((p) => p.bot && !p.out);
  rival = who ?? bots[match.peekOpponent()];
  if (!rival) return;
  const r = rival;
  if (!before) {
    for (const piece of r.pieces) if (piece.place.kind === "board" || shownOnBench(piece.place)) addEnemyView(piece.uid, piece.id, piece.star, piece.place, piece);
    return;
  }
  for (const [uid, b] of before) {
    if (b.place.kind === "board" || shownOnBench(b.place)) addEnemyView(uid, b.id, b.star, b.place, r.pieces.find((p) => p.uid === uid));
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
    const copies = [...before.keys()].filter((uid) => !after.has(uid) && !taken.has(uid) && before.get(uid)!.id === piece.id);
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
      const taken = new Set(enemyViews.filter((e) => e.shown.kind === "bench").map((e) => (e.shown as { slot: number }).slot));
      const wanted = piece.place.kind === "bench" && !taken.has(piece.place.slot) ? piece.place.slot : [...Array(BENCH_SIZE).keys()].find((s) => !taken.has(s));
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
      mergeInto(grown.unit, going.map((v) => v.unit), piece.star);
      return true;
    });
  }
  // and everyone goes where they'll stand, a hop at a time
  for (const piece of r.pieces) {
    queue.push(() => {
      const e = viewOf(piece.uid);
      const to = piece.place;
      if (!e || !(to.kind === "board" || shownOnBench(to))) return false;
      const same = e.shown.kind === to.kind && (to.kind === "board" ? key(to.hex) === key((e.shown as { hex: Hex }).hex) : to.slot === (e.shown as { slot: number }).slot);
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
  const bots = match.players.filter((p) => p.bot && !p.out);
  const who = name ? bots.find((b) => b.name === name) : undefined;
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
      dropIn(enemyViews.map((e) => e.unit), false); // their team drops onto their side
    }
  }
  info.close();
  renderHud();
}

function updateRival(dt: number): void {
  if (phase === "planning") {
    rivalClock += dt;
    while (rivalQueue.length && rivalClock >= nextRivalAt) if (rivalQueue.shift()!()) nextRivalAt = rivalClock + RIVAL_STEP;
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

// Plays out whatever the rival hasn't finished, at once.
function flushRival(): void {
  for (const step of rivalQueue.splice(0)) step();
  for (const e of enemyViews) {
    if (!e.hop) continue;
    e.unit.root.position.copy(e.hop.to);
    e.unit.root.rotation.y = rivalFacing(e.shown);
    e.hop = undefined;
  }
}

// A fight still running (when a game is left mid-fight) is wound up without scoring it.
function abandonFight(): void {
  if (!combat) return;
  combat.dispose();
  combat = undefined;
  if (threatUnits.length) dismissThreat();
  fightingUnits.clear();
  overlay.clearFloats();
  fightIntro = 0;
}

function newGame(): void {
  if (!assets) return;
  abandonFight();
  for (const view of [...views.values()]) dropView(view);
  clearRival();
  visiting = undefined;
  lastReport = null;
  match = new Match(t("you"), RIVALS);
  match.you.gold = 6;
  for (const bot of match.players.filter((p) => p.bot)) bot.gold = 6;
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
  hud.toast(t("hintDrag"), "info");
  hud.toast(t("startItems", { n: match.you.items.length }), "info");
}

function startPlanning(first = false): void {
  if (!match) return;
  withMerges(() => match!.combine(match!.you)); // a set bought during the fight comes together now
  // the rival you'll meet next (none when the next round is a threat), to watch them shop
  const nextRival = match.threatNow() ? undefined : match.players.filter((p) => p.bot && !p.out)[match.peekOpponent()];
  const rivalBefore = nextRival ? snapshot(nextRival) : undefined;
  for (const bot of match.players) if (bot.bot) match.botTurn(bot);
  phase = "planning";
  timeTotal = timeLeft = first ? FIRST_PLANNING_SECONDS : PLANNING_SECONDS;
  // the day turns as the rounds go by
  const before = atmosphere.night;
  const night = nightForRound(match.roundsPlayed);
  atmosphere.setNight(night);
  streetSound(night);
  sound.music(undefined);
  if (night > before + 0.2) hud.toast(t(night >= 1 ? "night" : "dusk"), "info");
  else if (night < before - 0.2 && night > 0) hud.toast(t("dawn"), "info");
  syncViews();
  visiting = undefined;
  clearRival(); // your table is yours while you plan: the rival arrives when the fight starts
  pendingShop = nextRival && rivalBefore ? { who: nextRival, before: rivalBefore } : undefined;
  renderHud();
}

function startFight(): void {
  if (!match || !assets || phase !== "planning") return;
  dropPress();
  endDrag(false);
  if (visiting) visitRival(undefined);
  match.autoFill(match.you);
  syncViews();
  const threat = match.threatNow();
  opponent = threat ? undefined : match.opponent();
  if (!threat && !opponent) return;
  fightThreat = threat;
  const specs: FighterSpec[] = [];
  for (const piece of match.onBoard(match.you)) {
    const view = viewFor(piece);
    view.visible = false; // the fighter's own bar takes over
    fightingUnits.add(view.unit);
    specs.push({ def: UNIT[piece.id], star: piece.star, side: 0, hex: (piece.place as { hex: Hex }).hex, unit: view.unit, release: assets.release[piece.id], items: piece.items });
  }
  visiting = undefined;
  pendingShop = undefined;
  if (threat) {
    // the threat lands on the far half
    threatUnits = threat.units.map((u) => placeThreat(u));
    dropIn(threatUnits.map((t) => t.unit));
    for (const t of threatUnits) {
      fightingUnits.add(t.unit);
      specs.push({ def: t.spec.def, star: 1, side: 1, hex: mirror(t.spec.hex), unit: t.unit, release: threatRelease(t.spec) });
    }
  } else {
    showRival(undefined, opponent);
    dropIn(enemyViews.map((e) => e.unit));
    for (const e of enemyViews) {
      if (!e.piece || e.piece.place.kind !== "board") continue;
      e.visible = false;
      fightingUnits.add(e.unit);
      specs.push({ def: UNIT[e.piece.id], star: e.piece.star, side: 1, hex: mirror(e.piece.place.hex), unit: e.unit, release: assets.release[e.piece.id], items: e.piece.items });
    }
  }
  combat = new Combat(specs, {
    scene,
    camera,
    overlay,
    center: (h) => board.tile(h.col, h.row).center.clone(),
    shake: (amount) => (cameraShake = Math.max(cameraShake, amount)),
    sound: (id, at) => sound.play(id, { at }),
    night: nightForRound(match.roundsPlayed) > 0.5,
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
  if (threat) hud.showBanner(tx(threat.arrive), [{ text: tx(threat.name) }], "info");
  else if (opponent) hud.showBanner(t("fight"), [{ text: t("versus", { name: opponent.name }) }], "info");
  sound.play("bell");
  sound.music("music-fight");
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
    tween(i * 0.08, () => {}, () => {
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
          tween(0.28, (k) => unit.root.scale.set(size * (1.1 - 0.1 * ease(k)), size * (0.8 + 0.2 * ease(k)), size * (1.1 - 0.1 * ease(k))));
        },
      );
    });
  });
  if (fight) fightIntro = units.length * 0.08 + 0.75;
}

// A little puff of dust where something lands.
// A landing, cartoon style: little dust clouds pop out at the feet to either side and drift
// apart as they shrink away, over a faint ring spreading on the ground. Gone in under half a
// second.
const DUST_RING = new THREE.RingGeometry(0.34, 0.4, 40).rotateX(-Math.PI / 2);
function dust(at: THREE.Vector3): void {
  const ground = at.clone().setY(at.y + 0.02);
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize();
  const toward = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 2).setY(0).normalize();
  const clouds = [-1, 1, -1, 1].slice(0, 3 + Math.round(Math.random())).map((side, i) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: props.puffTexture(), transparent: true, depthWrite: false }));
    sprite.material.rotation = (Math.random() - 0.5) * 0.5;
    sprite.center.set(0.5, 0.2); // sits on the ground rather than floating at its middle
    scene.add(sprite);
    const out = right.clone().multiplyScalar(side * (0.5 + 0.3 * Math.floor(i / 2))).addScaledVector(toward, (i >= 2 ? -0.18 : 0.12) + (Math.random() - 0.5) * 0.08);
    return { sprite, out, size: 0.2 + Math.random() * 0.06 - Math.floor(i / 2) * 0.05, delay: i * 0.03 };
  });
  const ring = new THREE.Mesh(DUST_RING, new THREE.MeshBasicMaterial({ color: 0xf4ecdd, transparent: true, opacity: 0.45, depthWrite: false }));
  ring.position.copy(ground);
  scene.add(ring);
  tween(
    0.42,
    (k) => {
      for (const c of clouds) {
        const q = Math.max(0, Math.min(1, (k - c.delay) / (1 - c.delay)));
        const pop = q < 0.3 ? 1 - (1 - q / 0.3) ** 2 : 1 - ((q - 0.3) / 0.7) ** 1.6;
        c.sprite.position.copy(ground).addScaledVector(c.out, 0.18 + 0.32 * (1 - (1 - q) ** 2));
        c.sprite.position.y += q * 0.05;
        c.sprite.scale.setScalar(c.size * Math.max(0, pop));
        c.sprite.material.opacity = q <= 0 ? 0 : q < 0.6 ? 1 : 1 - (q - 0.6) / 0.4;
      }
      ring.scale.setScalar(0.55 + ease(k) * 0.75);
      ring.material.opacity = 0.45 * (1 - k);
    },
    () => {
      for (const c of clouds) {
        scene.remove(c.sprite);
        c.sprite.material.dispose();
      }
      scene.remove(ring);
      ring.material.dispose();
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
    const { damage, income, loot } = match.endRound(opponent, won, { you: stars(0), them: stars(1) });
    const gain = { text: t("income", { n: income }), kind: "gold" as const };
    const hurt = { text: t("hpLost", { n: damage }), kind: "hp" as const };
    sound.play(won === true ? "win" : "lose");
    if (fightThreat) {
      // a threat: what it left behind for the chest
      const items = { text: loot.length ? t("itemsWon", { n: loot.length }) : t("chestFull"), kind: "gold" as const };
      if (won === true) hud.showBanner(tx(fightThreat.won), [items, gain], "win");
      else hud.showBanner(tx(fightThreat.lost), [hurt, items, gain], "loss");
    } else if (won === true) hud.showBanner(t("won"), [gain], "win");
    else hud.showBanner(t(won === "draw" ? "draw" : "lost"), [hurt, gain], "loss");
    phase = "result";
    renderHud();
  }
  if (combat.ended) endFight();
}

function endFight(): void {
  if (!combat || !match) return;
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
      tween(0.5, (k) => unit.fade(ease(k)), () => unit.fade(1));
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
function placeThreat(spec: ThreatUnit): { unit: Unit; spec: ThreatUnit } {
  const unit = threatUnit(spec.model, spec.def.height, assets!.looks);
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

function gameOver(champion: boolean, finished?: number): void {
  if (!match) return;
  phase = "over";
  planner.close();
  showFreeSlots();
  const place = finished ?? 1 + match.players.filter((p) => p.bot && !p.out).length;
  hud.hide(true);
  resize(); // back to the whole screen for the drift behind the end card
  welcome.showEnd(champion ? t("champion") : t("gameOver"), champion ? t("championSub") : t("place", { n: place }), {
    again: () => newGame(),
    menu: () => toMenu(),
  });
}

function toMenu(): void {
  abandonFight();
  phase = "menu";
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
  const bots = m.players.filter((p) => p.bot);
  // in a threat round there's no rival to mark; the round card names the threat instead
  const threat = phase === "planning" ? m.threatNow() : fightThreat;
  const next = phase === "planning" ? (threat ? undefined : bots.filter((b) => !b.out)[m.peekOpponent()]) : opponent;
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
    shop: you.shop.map((id) => ({ def: id ? UNIT[id] : null, owned: id ? you.pieces.filter((p) => p.id === id && p.star === 1).length : 0 })),
    you: { name: t("you"), hp: Math.max(0, you.hp) },
    rivals: bots.map((b) => ({ name: b.name, hp: Math.max(0, b.hp), next: b === next && !b.out, out: b.out })),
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
  };
}

const AVATARS: Record<string, string> = { "Yan Mahalle": "amca", Çarşı: "bakkalci", Sanayi: "kapici" };
function playerTable(m: Match, next: Player | undefined): PlayerRow[] {
  return m.players.map((p) => ({
    name: p.bot ? p.name : t("you"),
    hp: Math.max(0, p.hp),
    you: !p.bot,
    out: p.out,
    next: p === next && !p.out,
    level: p.teamCap,
    last: p.streak > 0 ? "win" : p.streak < 0 ? "loss" : undefined,
    avatar: p.bot ? (AVATARS[p.name] ?? "amca") : "anne",
    visiting: !!visiting && p.name === visiting,
  }));
}

// What your characters did: live during a fight, then kept until the next one.
let lastReport: ReportRow[] | null = null;
function reportRows(): ReportRow[] | null {
  if (!combat) return lastReport;
  lastReport = combat.fighters.filter((f) => f.side === 0).map((f) => ({ id: f.def.id, star: f.star, dealt: f.dealt, taken: f.taken, healed: f.healed }));
  return lastReport;
}

function renderHud(): void {
  if (!match) return;
  hud.render(hudState());
  showFreeSlots();
  const bots = match.players.filter((p) => p.bot && !p.out);
  const visited = visiting ? bots.find((b) => b.name === visiting) : undefined;
  const across = phase === "planning" ? bots[match.peekOpponent()] : opponent;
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

// The piece under the pointer, found on screen: the nearest model within a finger's reach.
function viewUnder(event: PointerEvent): View | undefined {
  const rect = canvas.getBoundingClientRect();
  let best: View | undefined;
  let bestDistance = 46;
  const p = new THREE.Vector3();
  for (const view of views.values()) {
    if (!view.unit.root.visible || fightingUnits.has(view.unit)) continue;
    p.copy(view.unit.root.position).setY(view.unit.root.position.y + view.height * 0.5).project(camera);
    const x = ((p.x + 1) / 2) * rect.width + rect.left;
    const y = ((1 - p.y) / 2) * rect.height + rect.top;
    const d = Math.hypot(x - event.clientX, (y - event.clientY) * 0.6);
    if (d < bestDistance) [best, bestDistance] = [view, d];
  }
  return best;
}

let drag: { view: View; pointerId: number; target?: Place; selling: boolean; last?: THREE.Vector3; lean: THREE.Vector2 } | undefined;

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
  new THREE.MeshBasicMaterial({ map: props.dotTexture(), color: 0x2b2331, transparent: true, opacity: 0, depthWrite: false }),
);
dropShadow.renderOrder = 1;
dropShadow.visible = false;
scene.add(dropShadow);
function updateDropShadow(real: number): void {
  const spot = drag?.target && !drag.selling ? placePosition(drag.target) : undefined;
  const material = dropShadow.material;
  if (spot) {
    spot.y += 0.02;
    if (material.opacity < 0.02) dropShadow.position.copy(spot); // appears in place, then slides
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
    if (match && phase !== "menu" && phase !== "over") canvas.style.cursor = viewUnder(event) || unitUnder(event) ? "grab" : "";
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
  drag.target = tile && PLAYER_ROWS.includes(tile.row) ? { kind: "board", hex: { col: tile.col, row: tile.row } } : slot !== undefined ? { kind: "bench", slot } : undefined;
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
const canCarry = (view: View) => !!match && match.you.pieces.includes(view.piece) && (phase === "planning" || view.piece.place.kind !== "board");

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
        tween(0.26, (k) => root.scale.set(size * (1.08 - 0.08 * ease(k)), size * (0.84 + 0.16 * ease(k)), size * (1.08 - 0.08 * ease(k))));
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
// let go over a character to give it to them (three items each; during a fight, the bench only).
let itemDrag: { index: number; ghost: HTMLElement } | undefined;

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
  moveItem(event);
  sound.play("pick");
  addEventListener("pointermove", moveItem);
  addEventListener("pointerup", dropItem);
  addEventListener("pointercancel", endItemDrag);
}

function itemTarget(event: PointerEvent): View | undefined {
  const view = viewUnder(event);
  return view?.visible ? view : undefined;
}

function moveItem(event: PointerEvent): void {
  if (!itemDrag) return;
  itemDrag.ghost.style.left = `${event.clientX}px`;
  itemDrag.ghost.style.top = `${event.clientY}px`;
  itemDrag.ghost.classList.toggle("over", !!itemTarget(event));
}

function endItemDrag(): void {
  removeEventListener("pointermove", moveItem);
  removeEventListener("pointerup", dropItem);
  removeEventListener("pointercancel", endItemDrag);
  itemDrag?.ghost.remove();
  itemDrag = undefined;
}

function dropItem(event: PointerEvent): void {
  const drag = itemDrag;
  const view = drag ? itemTarget(event) : undefined;
  endItemDrag();
  if (!drag || !view || !match) return;
  const piece = view.piece;
  const fighting = phase !== "planning";
  if (fighting && piece.place.kind === "board") return hud.toast(t("itemNotInFight"), "warn");
  const before = [...piece.items];
  if (!match.equip(match.you, piece, drag.index, fighting)) return hud.toast(t("itemFull"), "warn");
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
    out.push({ unit: view.unit, subject: () => ({ def: UNIT[view.piece.id], star: view.piece.star, side: 0, traits: match!.traits(you), items: view.piece.items }) });
  }
  for (const e of enemyViews) {
    if (fightingUnits.has(e.unit)) continue;
    out.push({ unit: e.unit, subject: () => ({ def: UNIT[e.id], star: e.star as 1 | 2 | 3, side: 1, traits: rival ? match!.traits(rival) : {}, items: e.piece?.items }) });
  }
  if (combat) {
    const sides = [0, 1].map((side) => sideTraits(combat!.fighters.filter((f) => f.side === side).map((f) => f.def.id)));
    for (const f of combat.fighters) {
      if (f.dead) continue;
      out.push({ unit: f.unit, subject: () => ({ def: f.def, star: f.star, side: f.side, traits: sides[f.side], items: f.items, live: () => liveOf(f) }) });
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
  const hits = raycaster.intersectObjects(street.pokeables.map((p) => p.object), true);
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
  const ratio = renderer.getPixelRatio();
  if (ratio > 1) renderer.setPixelRatio(Math.max(1, ratio - 0.25)); // keeps the canvas size
  if (sun.shadow.mapSize.x > 2048) {
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.map?.dispose();
    sun.shadow.map = null; // remade at the new size on the next frame
  }
}

renderer.setAnimationLoop((time) => {
  timer.update(time);
  // On a slow machine the game still runs at real speed, in steps of at most 1/30 s.
  const real = Math.min(timer.getDelta(), 0.25);
  watchSpeed(real);
  const dt = real * debug.speed;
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
    if (phase === "planning") {
      const before = Math.ceil(timeLeft);
      timeLeft -= real;
      // the last seconds tick, like the tea glass running dry
      if (Math.ceil(timeLeft) < before && before <= 5 && timeLeft > 0) sound.play("tick");
      if (timeLeft <= 0) startFight();
    }
    if (phase === "fight" || phase === "result") for (let i = 0; i < steps && combat; i++) updateFight(dt / steps);
    if (controls.maxDistance === 60 !== debug.orbit) applyLimits(debug.orbit);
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
});

// For poking at the game from the browser console (development only).
if (import.meta.env.DEV) Object.assign(window, { game: { get match() { return match; }, get combat() { return combat; }, board, camera, controls, debug, renderer, scene, views, startFight, newGame, atmosphere, dust, gallery, sync: () => (syncViews(), renderHud()), give: (n = 4) => (match?.loot(match.you, Array.from({ length: n }, randomComponent)), renderHud()) } });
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
    const shots = (list: [string, string, number, string?][], width?: number, height?: number) => lab.shots(make, list, width, height);
    Object.assign((window as unknown as { game: object }).game, { lab: { clash, make, shots, THREE } });
  });
}
