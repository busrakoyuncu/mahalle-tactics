// One character on the board: its own copy of the model, an animation mixer, walking
// between tiles, and timed cues inside a clip (e.g. the moment a throw lets go).

import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";

const ONE_SHOT = new Set(["attack", "hit", "death", "victory"]);
const FADE = 0.18;
const SPEED = 2.4; // world units per second

interface Cue {
  action: THREE.AnimationAction;
  at: number;
  fn: () => void;
}

export class Unit {
  readonly root = new THREE.Group(); // position and facing on the board
  readonly height: number;
  readonly hand?: THREE.Object3D;
  dead = false;
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private current?: THREE.AnimationAction;
  private cues: Cue[] = [];
  private walk?: { to: THREE.Vector3; then?: () => void };

  constructor(gltf: GLTF, height: number) {
    const model = SkeletonUtils.clone(gltf.scene);
    const raw = new THREE.Box3().setFromObject(model);
    model.scale.setScalar(height / (raw.max.y - raw.min.y));
    const box = new THREE.Box3().setFromObject(model);
    model.position.y = -box.min.y; // stand on the tile
    this.height = height;
    model.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false; // bind-pose bounds don't cover every animated pose
      }
    });
    this.root.add(model);
    this.hand = model.getObjectByName("RightHand") ?? undefined;

    this.mixer = new THREE.AnimationMixer(model);
    for (const clip of gltf.animations) {
      const action = this.mixer.clipAction(clip);
      if (ONE_SHOT.has(clip.name)) {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      this.actions.set(clip.name, action);
    }
    this.mixer.addEventListener("finished", (event) => {
      if (event.action === this.current && !this.dead) this.play("idle");
    });
    this.play("idle");
  }

  get clip(): string | undefined {
    return this.current?.getClip().name;
  }

  play(name: string): THREE.AnimationAction | undefined {
    const next = this.actions.get(name);
    if (!next || (this.dead && name !== "death")) return undefined;
    if (next === this.current && !ONE_SHOT.has(name)) return next;
    next.reset().setEffectiveWeight(1).fadeIn(FADE).play();
    if (this.current && this.current !== next) this.current.fadeOut(FADE);
    this.current = next;
    this.cues = []; // cues belong to one playthrough; add them after play()
    if (name === "death") {
      this.dead = true;
      this.walk = undefined;
    }
    return next;
  }

  // Runs fn when the given action reaches `at` seconds, unless another clip takes over first.
  cue(action: THREE.AnimationAction, at: number, fn: () => void): void {
    this.cues.push({ action, at, fn });
  }

  isPlaying(action: THREE.AnimationAction): boolean {
    return this.current === action && action.isRunning();
  }

  face(point: THREE.Vector3): void {
    const dx = point.x - this.root.position.x;
    const dz = point.z - this.root.position.z;
    if (dx * dx + dz * dz > 1e-6) this.root.rotation.y = Math.atan2(dx, dz);
  }

  walkTo(to: THREE.Vector3, then?: () => void): void {
    if (this.dead) return;
    this.face(to);
    this.walk = { to: to.clone(), then };
    this.play("move");
  }

  revive(): void {
    this.dead = false;
    this.play("idle");
  }

  update(dt: number): void {
    this.mixer.update(dt);
    for (const cue of [...this.cues]) {
      if (cue.action !== this.current) continue;
      if (cue.action.time >= cue.at) {
        this.cues.splice(this.cues.indexOf(cue), 1);
        cue.fn();
      }
    }
    if (this.walk) {
      const step = SPEED * dt;
      const left = this.walk.to.clone().sub(this.root.position).setY(0);
      if (left.length() <= step) {
        this.root.position.copy(this.walk.to);
        const then = this.walk.then;
        this.walk = undefined;
        this.play("idle");
        then?.();
      } else {
        this.root.position.addScaledVector(left.normalize(), step);
      }
    }
  }
}

// The moment a throw lets go: when the hand moves fastest during the clip.
export function releaseTime(gltf: GLTF, clipName = "attack", boneName = "RightHand"): number {
  const clip = gltf.animations.find((c) => c.name === clipName);
  if (!clip) return 0;
  const model = SkeletonUtils.clone(gltf.scene);
  const bone = model.getObjectByName(boneName);
  if (!bone) return clip.duration / 2;
  const mixer = new THREE.AnimationMixer(model);
  mixer.clipAction(clip).play();

  const step = 1 / 60;
  const now = new THREE.Vector3();
  const before = new THREE.Vector3();
  let fastest = 0;
  let at = clip.duration / 2;
  for (let t = 0; t <= clip.duration; t += step) {
    mixer.setTime(t);
    model.updateMatrixWorld(true);
    bone.getWorldPosition(now);
    if (t > 0) {
      const speed = now.distanceTo(before);
      if (speed > fastest) [fastest, at] = [speed, t];
    }
    before.copy(now);
  }
  mixer.uncacheRoot(model);
  return at;
}
