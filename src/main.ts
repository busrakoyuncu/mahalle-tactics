// Test scene: Mom on a hex board, walking between tiles and throwing a slipper at an
// enemy Mom, who is stunned for a second. Checks the asset pipeline end to end.

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { Board, type Tile } from "./board.ts";
import { type Effect, Flight, StunStars } from "./effects.ts";
import { releaseTime, Unit } from "./unit.ts";

const UNIT_HEIGHT = 1.15;
const STUN_SECONDS = 1;
const SLIPPER_LENGTH = 0.2;

const canvas = document.querySelector<HTMLCanvasElement>("#scene")!;
const status = document.querySelector<HTMLElement>("#status")!;
const say = (text: string) => (status.textContent = text);

// ---- renderer, camera, light ----------------------------------------------------------

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xb6c8bb);

const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
const CAMERA_DIRECTION = new THREE.Vector3(0, 9.5, 8.5).normalize();
const VIEW = { halfWidth: 4.6, halfDepth: 3.6 }; // the board plus a margin
const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 0, 0.4);
controls.enableDamping = true;
controls.maxPolarAngle = 1.25;
controls.minDistance = 5;

// Soft light: the painted texture already carries most of the shading.
scene.add(new THREE.HemisphereLight(0xfffaf0, 0x7d6470, 1.5));
const sun = new THREE.DirectionalLight(0xfff2dc, 2.4);
sun.position.set(-4, 9, 5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 30 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
sun.shadow.radius = 3;
scene.add(sun);

// Keep the whole board in view, whatever the window's shape.
function resize(): void {
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  camera.aspect = canvas.clientWidth / canvas.clientHeight;
  camera.updateProjectionMatrix();
  const vertical = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const distance = Math.max(VIEW.halfWidth / (vertical * camera.aspect), VIEW.halfDepth / vertical);
  camera.position.copy(controls.target).addScaledVector(CAMERA_DIRECTION, distance);
  controls.maxDistance = distance * 1.5;
}
new ResizeObserver(resize).observe(canvas);

// ---- board and units ------------------------------------------------------------------

const board = new Board(7, 6);
scene.add(board.group);

const loader = new GLTFLoader();
const mom = await loader.loadAsync("/assets/units/anne.glb");
const release = releaseTime(mom);

function ring(color: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.RingGeometry(0.34, 0.42, 40),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.006;
  return mesh;
}

const player = new Unit(mom, UNIT_HEIGHT);
const enemy = new Unit(mom, UNIT_HEIGHT);
player.root.add(ring(0x0c85af));
enemy.root.add(ring(0xc86e6f));
scene.add(player.root, enemy.root);

const start = { player: board.tile(3, 4), enemy: board.tile(3, 1) };
function reset(): void {
  player.root.position.copy(start.player.center);
  enemy.root.position.copy(start.enemy.center);
  player.revive();
  enemy.revive();
  player.face(enemy.root.position);
  enemy.face(player.root.position);
  say("Click a tile to walk there, or throw a slipper.");
}
reset();

// ---- the slipper ----------------------------------------------------------------------

async function slipperTemplate(): Promise<THREE.Object3D> {
  try {
    const model = (await loader.loadAsync("/assets/props/terlik.glb")).scene;
    const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
    model.scale.setScalar(SLIPPER_LENGTH / Math.max(size.x, size.y, size.z));
    return model;
  } catch {
    // Stand-in until the real slipper prop exists: a flat coral sole.
    const sole = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.045, SLIPPER_LENGTH - 0.09, 4, 12),
      new THREE.MeshStandardMaterial({ color: 0xc86e6f, roughness: 0.9 }),
    );
    sole.scale.z = 0.35;
    return new THREE.Group().add(sole);
  }
}
const slipper = await slipperTemplate();
slipper.traverse((o) => (o.castShadow = true));

const effects: Effect[] = [];
let held: { object: THREE.Object3D; action: THREE.AnimationAction } | undefined;

function throwSlipper(): void {
  if (player.dead || enemy.dead || held || !player.hand) return;
  player.face(enemy.root.position);
  const action = player.play("attack");
  if (!action) return;
  const object = slipper.clone();
  scene.add(object);
  held = { object, action };
  say("Slipper Throw!");

  player.cue(action, release, () => {
    held = undefined;
    const from = object.position.clone();
    const to = enemy.root.position.clone().setY(enemy.height * 0.75);
    const hit = () => {
      scene.remove(object);
      if (enemy.dead) return;
      enemy.play("hit");
      effects.push(new StunStars(scene, enemy, STUN_SECONDS));
      say(`Hit! The enemy is stunned for ${STUN_SECONDS} second.`);
    };
    effects.push(new Flight(object, from, to, from.distanceTo(to) / 7, 0.5, hit));
  });
}

// ---- input ----------------------------------------------------------------------------

const raycaster = new THREE.Raycaster();
function tileUnder(event: PointerEvent): Tile | undefined {
  const rect = canvas.getBoundingClientRect();
  const pointer = new THREE.Vector2(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1,
  );
  raycaster.setFromCamera(pointer, camera);
  return raycaster.intersectObjects(board.group.children, false)[0]?.object.userData.tile as Tile | undefined;
}

let pressed: { x: number; y: number } | undefined;
canvas.addEventListener("pointermove", (event) => board.hover(tileUnder(event)));
canvas.addEventListener("pointerdown", (event) => (pressed = { x: event.clientX, y: event.clientY }));
canvas.addEventListener("pointerup", (event) => {
  // A click walks; a drag orbits the camera.
  if (!pressed || Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > 5) return;
  const tile = tileUnder(event);
  if (!tile || player.dead) return;
  if (tile.center.distanceTo(enemy.root.position) < 0.1) return void say("That tile is taken.");
  player.walkTo(tile.center, () => player.face(enemy.root.position));
  say(`Walking to tile ${tile.col}, ${tile.row}.`);
});

for (const button of document.querySelectorAll<HTMLButtonElement>("[data-action]")) {
  button.addEventListener("click", () => {
    const action = button.dataset.action!;
    if (action === "throw") throwSlipper();
    else if (action === "reset") reset();
    else if (player.play(action)) say(`Playing "${action}".`);
  });
}

// ---- loop -----------------------------------------------------------------------------

const debug = { speed: 1 }; // e.g. game.debug.speed = 0.2 in the console for slow motion
const timer = new THREE.Timer();
renderer.setAnimationLoop((time) => {
  timer.update(time);
  const dt = Math.min(timer.getDelta(), 0.05) * debug.speed;
  player.update(dt);
  enemy.update(dt);
  if (held) {
    if (!player.isPlaying(held.action)) {
      scene.remove(held.object); // the throw was interrupted
      held = undefined;
    } else {
      player.hand!.getWorldPosition(held.object.position);
      player.hand!.getWorldQuaternion(held.object.quaternion);
    }
  }
  for (let i = effects.length - 1; i >= 0; i--) if (!effects[i].update(dt)) effects.splice(i, 1);
  controls.update();
  renderer.render(scene, camera);
});

// For poking at the scene from the browser console.
Object.assign(window, { game: { player, enemy, board, throwSlipper, release, effects, camera, controls, debug } });
