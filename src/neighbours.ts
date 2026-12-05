// Neighbours: copies of the amca living in the street. They walk up and down beside the
// board and along a terrace lane, sit on a stool outside the kahvehane, and stand chatting
// at the büfe, pointing and saluting now and then. Each copy gets a slightly different
// height and tint so they don't look like clones.

import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";

const HEIGHT = 1.1;
const WALK_SPEED = 0.42; // an unhurried amca stroll
const WALK_CLIP_SPEED = 0.7; // the walking clip slowed to match, so feet don't slide
const FADE = 0.3;

export type Plan =
  | { kind: "walk"; from: THREE.Vector3; to: THREE.Vector3; start?: number }
  | { kind: "sit"; at: THREE.Vector3; facing: number }
  | { kind: "chat"; at: THREE.Vector3; facing: number };

class Neighbour {
  readonly root = new THREE.Group();
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private current?: THREE.AnimationAction;

  constructor(gltf: GLTF, size: number, tint: THREE.Color) {
    const model = SkeletonUtils.clone(gltf.scene);
    const raw = new THREE.Box3().setFromObject(model);
    model.scale.setScalar((HEIGHT * size) / (raw.max.y - raw.min.y));
    model.position.y = -new THREE.Box3().setFromObject(model).min.y;
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.frustumCulled = false; // bind-pose bounds don't cover every animated pose
      const material = (mesh.material as THREE.MeshStandardMaterial).clone();
      material.color.multiply(tint);
      mesh.material = material;
    });
    this.root.add(model);
    this.mixer = new THREE.AnimationMixer(model);
    for (const clip of gltf.animations) {
      const action = this.mixer.clipAction(clip);
      if (clip.name === "move") action.timeScale = WALK_CLIP_SPEED;
      this.actions.set(clip.name, action);
    }
    this.mixer.addEventListener("finished", (event) => {
      if (event.action === this.current) this.play("idle");
    });
  }

  play(name: string, once = false): void {
    const next = this.actions.get(name);
    if (!next || next === this.current) return;
    next.reset();
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = once;
    next.fadeIn(FADE).play();
    this.current?.fadeOut(FADE);
    this.current = next;
  }

  get clip(): string | undefined {
    return this.current?.getClip().name;
  }

  face(point: THREE.Vector3): void {
    this.root.rotation.y = Math.atan2(point.x - this.root.position.x, point.z - this.root.position.z);
  }

  update(dt: number): void {
    this.mixer.update(dt);
  }
}

function stool(): THREE.Group {
  const wood = new THREE.MeshStandardMaterial({ color: 0x9a6b4f, roughness: 1 });
  const group = new THREE.Group();
  const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.04, 12), wood);
  seat.position.y = 0.27;
  group.add(seat);
  for (let k = 0; k < 4; k++) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.26, 5), wood);
    const a = (k * Math.PI) / 2 + Math.PI / 4;
    leg.position.set(Math.cos(a) * 0.08, 0.13, Math.sin(a) * 0.08);
    group.add(leg);
  }
  group.traverse((o) => (o.castShadow = true));
  return group;
}

export function neighbours(group: THREE.Group, gltf: GLTF, plans: Plan[]): (dt: number) => void {
  let seed = 3;
  const rand = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  // Clearly different clothes tones and heights for each copy.
  const tints = [
    new THREE.Color(1, 1, 1),
    new THREE.Color(0.82, 0.9, 1.0),
    new THREE.Color(1.0, 0.86, 0.8),
    new THREE.Color(0.88, 1.0, 0.86),
  ];
  const sizes = [1.0, 0.92, 1.07, 0.96];
  const updates = plans.map((plan, i) => {
    const person = new Neighbour(gltf, sizes[i % sizes.length], tints[i % tints.length]);
    group.add(person.root);

    if (plan.kind === "sit") {
      const seat = stool();
      seat.position.copy(plan.at);
      group.add(seat);
      person.root.position.copy(plan.at);
      person.root.rotation.y = plan.facing;
      person.play("sit");
      return (dt: number) => person.update(dt);
    }

    if (plan.kind === "chat") {
      person.root.position.copy(plan.at);
      person.root.rotation.y = plan.facing;
      person.play("idle");
      let next = 3 + rand() * 5;
      return (dt: number) => {
        person.update(dt);
        next -= dt;
        if (next <= 0 && person.clip === "idle") {
          person.play(rand() < 0.6 ? "special" : "salute", true); // the amca's pointing clip
          next = 6 + rand() * 6;
        }
      };
    }

    // Walking: to the far end, a pause (sometimes a salute to someone), then back.
    const ends = [plan.from, plan.to];
    let target = 1;
    person.root.position.copy(plan.from).lerp(plan.to, plan.start ?? 0);
    person.face(ends[target]);
    person.play("move");
    let pause = 0;
    return (dt: number) => {
      person.update(dt);
      if (pause > 0) {
        pause -= dt;
        if (pause <= 0) {
          person.face(ends[target]);
          person.play("move");
        }
        return;
      }
      const goal = ends[target];
      const left = goal.clone().sub(person.root.position);
      const step = WALK_SPEED * dt;
      if (left.length() <= step) {
        person.root.position.copy(goal);
        target = 1 - target;
        pause = 2 + rand() * 3;
        if (rand() < 0.3) person.play("salute", true);
        else person.play("idle");
      } else {
        person.root.position.addScaledVector(left.normalize(), step);
      }
    };
  });
  return (dt) => {
    for (const update of updates) update(dt);
  };
}
