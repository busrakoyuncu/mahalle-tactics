// One character on the board: its own copy of the model, an animation mixer, walking
// between tiles, and timed cues inside a clip (e.g. the moment a throw lets go).

import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";

const ONE_SHOT = new Set(["attack", "attack2", "special", "hit", "hit2", "death", "victory"]);
const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const FADE = 0.18;
const SPEED = 2.4; // world units per second

interface Cue {
  action: THREE.AnimationAction;
  at: number;
  fn: () => void;
}

// each model's crown, for carrying things on the head (see Unit.carryOnHead), found once
const CROWNS = new WeakMap<GLTF, { crown: THREE.Vector3; top: THREE.Vector3[] }>();

// The additive flinch made from each loaded hit clip, shared by every copy of that character.
const FLINCHES = new WeakMap<THREE.AnimationClip, THREE.AnimationClip>();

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
  // Each copy has its own tempo and starts its loops at its own point, so a row of the same
  // character never breathes or walks in step.
  private readonly tempo = 0.9 + Math.random() * 0.2;
  // Feedback on the body itself, layered over the clips: a wind-up and strike, a knockback
  // with a tilt away from the blow, a short freeze on contact, a flinch, and a fade on death.
  // It all moves `body`, which sits between the root and the model.
  readonly body = new THREE.Group();
  private readonly model: THREE.Object3D;
  private readonly materials: THREE.MeshStandardMaterial[] = [];
  private flashT = 0;
  private flashStrength = 0;
  private readonly flashColor = new THREE.Color();
  private shakeT = 0;
  private shakeAmount = 0;
  private strikeT = -1;
  private strikeContact = 0;
  private strikeDistance = 0;
  private knockT = -1;
  private readonly knockDir = new THREE.Vector3();
  private knockAmount = 0;
  private freezeT = 0;
  private readonly flinches = new Map<string, THREE.AnimationAction>();

  private readonly gltf: GLTF;

  constructor(gltf: GLTF, height: number) {
    this.gltf = gltf;
    const model = SkeletonUtils.clone(gltf.scene);
    const raw = new THREE.Box3().setFromObject(model);
    model.scale.setScalar(height / (raw.max.y - raw.min.y));
    const box = new THREE.Box3().setFromObject(model);
    model.position.y = -box.min.y; // stand on the tile
    this.height = height;
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false; // bind-pose bounds don't cover every animated pose
        // its own material, so a hit flashes this copy only
        const material = (mesh.material as THREE.MeshStandardMaterial).clone();
        mesh.material = material;
        this.materials.push(material);
      }
    });
    this.root.add(this.body);
    this.body.add(model);
    this.model = model;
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
    // Hit reactions also exist as additive layers: played lightly over whatever the unit is
    // doing, they make it flinch without stopping its attack.
    for (const clip of gltf.animations) {
      if (clip.name !== "hit" && clip.name !== "hit2") continue;
      // made once per loaded clip and shared by every copy (a clip is only read)
      let additive = FLINCHES.get(clip);
      if (!additive) {
        additive = THREE.AnimationUtils.makeClipAdditive(clip.clone());
        additive.name = `${clip.name}+`;
        FLINCHES.set(clip, additive);
      }
      const action = this.mixer.clipAction(additive);
      action.blendMode = THREE.AdditiveAnimationBlendMode;
      action.setLoop(THREE.LoopOnce, 1);
      this.flinches.set(clip.name, action);
    }
    // The amca was rigged before he joined the cast: his pointing clip is his special.
    if (!this.actions.has("special") && this.actions.has("point")) {
      const point = this.actions.get("point")!;
      point.setLoop(THREE.LoopOnce, 1);
      point.clampWhenFinished = true;
      this.actions.set("special", point);
    }
    this.mixer.addEventListener("finished", (event) => {
      if (event.action === this.current && !this.dead) this.play("idle");
    });
    this.play("idle");
  }

  get clip(): string | undefined {
    return this.current?.getClip().name;
  }

  duration(name: string): number {
    return this.actions.get(name)?.getClip().duration ?? 1;
  }

  bone(name: string): THREE.Object3D | undefined {
    return this.root.getObjectByName(name) ?? undefined;
  }

  // Puts a prop in a hand (or on the head) the way it would really be held, judged from the
  // rig in the idle pose:
  // - in the palm: between the wrist and the middle finger's first knuckle, a little to the
  //   palm side, not stuck to the wrist;
  // - "aim": the prop's -y axis points along `aim`, given in the character's own frame (x to
  //   their left, y up, z forward; by default straight ahead), and its z axis toward the
  //   fingers, so what reaches out of the fist points where it should whichever way the rig
  //   turns its hands (they differ a lot); it then moves with the hand;
  //   "upright": it stands as the character stands (a broom or a cane to the ground);
  // - fingers curl round it into a fist, or cup a ball; `level` keeps it level every frame,
  //   as if balanced (a tray), while it still goes where the hand or head goes.
  // `offset` moves it from the grip point: `palm` out of the palm, `along` down the fingers,
  // `up` straight up.
  grasp(
    prop: THREE.Object3D,
    boneName: "LeftHand" | "RightHand" | "Head",
    how: {
      frame: "aim" | "upright";
      aim?: THREE.Vector3;
      grip?: "fist" | "cup";
      level?: boolean;
      palm?: number;
      along?: number;
      up?: number;
      label?: string;
    },
  ): void {
    prop.userData.label = how.label;
    this.own(prop);
    const bone = this.bone(boneName);
    if (!bone) return;
    this.settle();
    this.root.updateMatrixWorld(true);
    const world = (name: string) => this.bone(name)?.getWorldPosition(new THREE.Vector3());
    const rootTurn = this.root.getWorldQuaternion(new THREE.Quaternion());
    let point = bone.getWorldPosition(new THREE.Vector3());
    let turn = rootTurn.clone();
    if (boneName !== "Head") {
      const side = boneName.replace("Hand", "");
      const [wrist, middle, index, pinky, thumb] = [
        "Hand",
        "HandMiddle1",
        "HandIndex1",
        "HandPinky1",
        "HandThumb3",
      ].map((b) => world(`${side}${b}`));
      if (wrist && middle && index && pinky && thumb) {
        const down = middle.clone().sub(wrist).normalize(); // down the fingers
        const across = pinky.clone().sub(index);
        across.addScaledVector(down, -across.dot(down)).normalize(); // across the knuckles
        const palm = new THREE.Vector3().crossVectors(down, across).normalize();
        if (thumb.clone().sub(wrist).dot(palm) < 0) palm.negate(); // the thumb sits on the palm side
        point = wrist
          .clone()
          .lerp(middle, 0.6)
          .addScaledVector(palm, 0.012 + (how.palm ?? 0))
          .addScaledVector(down, how.along ?? 0);
        if (how.frame === "aim") {
          const y = (how.aim ?? new THREE.Vector3(0, 0, 1)).clone().normalize().applyQuaternion(rootTurn).negate();
          let z = down.clone().addScaledVector(y, -down.dot(y));
          if (z.lengthSq() < 1e-4) z = new THREE.Vector3(0, 0, 1).applyQuaternion(rootTurn).addScaledVector(y, -y.z);
          z.normalize();
          turn = new THREE.Quaternion().setFromRotationMatrix(
            new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z),
          );
        }
        if (how.grip) this.curl(side, across, palm, how.grip);
      }
    }
    point.y += how.up ?? 0;
    const boneTurn = bone.getWorldQuaternion(new THREE.Quaternion());
    const scale = bone.getWorldScale(new THREE.Vector3());
    prop.quaternion.premultiply(turn).premultiply(boneTurn.clone().invert());
    prop.position.copy(bone.worldToLocal(point));
    prop.scale.divide(scale);
    prop.userData.held = boneName;
    bone.add(prop);
    if (how.level)
      this.levelled.push({ prop, turn: rootTurn.clone().invert().multiply(boneTurn).multiply(prop.quaternion) });
  }

  // Something set down beside them rather than held (the Kid's football at her right foot):
  // it moves and turns with the character. `at` is in their own frame (x to their left, y up,
  // z forward), in board units at ★1.
  rest(prop: THREE.Object3D, at: THREE.Vector3, label: string, rolls = 0): void {
    prop.userData.held = "Root";
    prop.userData.label = label;
    prop.userData.rolls = rolls; // a ball's radius: it rolls as they move
    this.own(prop);
    if (rolls) this.rolling.push(prop);
    prop.position.copy(at);
    this.root.add(prop);
  }

  // The prop called `label` leaves them for a while (thrown, kicked) and is back after.
  lend(label: string, seconds: number): void {
    this.root.traverse((o) => {
      if (o.userData.label !== label) return;
      o.visible = false;
      this.lent.push({ prop: o, back: seconds });
    });
  }
  private lent: { prop: THREE.Object3D; back: number }[] = [];
  private readonly rolling: THREE.Object3D[] = [];
  private readonly lastAt = new THREE.Vector3(NaN, 0, 0);
  // a resting ball rolls forward as far as they moved (they face where they go)
  private roll(): void {
    const at = this.root.position;
    if (!Number.isNaN(this.lastAt.x)) {
      const step = Math.hypot(at.x - this.lastAt.x, at.z - this.lastAt.z);
      if (step > 1e-4 && step < 0.5)
        for (const ball of this.rolling) ball.rotation.x += step / (ball.userData.rolls * this.root.scale.x);
    }
    this.lastAt.copy(at);
  }

  // Grips and measurements are taken from one fixed moment of the idle, so every copy of a
  // character holds things the same way; the idle then carries on from its own random point
  // (the bones keep this pose until the next update, which is when the clip time counts).
  private posed = false;
  private settle(): void {
    if (this.posed) return;
    this.posed = true;
    const idle = this.actions.get("idle");
    const [phase, tempo] = [idle?.time ?? 0, idle?.timeScale ?? 1];
    if (idle) [idle.time, idle.timeScale] = [0, 1];
    this.mixer.update(0.4); // past the fade-in, 0.4 s into the idle
    if (idle) [idle.time, idle.timeScale] = [phase, tempo];
  }
  private readonly levelled: { prop: THREE.Object3D; turn: THREE.Quaternion }[] = [];
  private readonly curls: { bone: THREE.Object3D; base: THREE.Quaternion; bend: THREE.Quaternion }[] = [];

  // Fingers closed round what the hand holds: each finger joint turns about the knuckle line,
  // whichever way brings its tip toward the palm (a fist), or less for a cupped ball. The
  // clips may move the fingers too; the curl goes on top, each frame.
  private curl(side: string, across: THREE.Vector3, palm: THREE.Vector3, grip: "fist" | "cup"): void {
    const angles = grip === "fist" ? [1.15, 1.25, 0.7] : [0.45, 0.5, 0.35];
    for (const finger of ["Index", "Middle", "Ring", "Pinky"]) {
      const joints = [1, 2, 3].map((j) => this.bone(`${side}Hand${finger}${j}`));
      if (joints.some((j) => !j)) continue;
      const tip = joints[2]!.getWorldPosition(new THREE.Vector3());
      joints.forEach((joint, j) => {
        const at = joint!.getWorldPosition(new THREE.Vector3());
        // turning about `across` moves the tip along across × (tip - joint): toward the palm?
        const sign = new THREE.Vector3().crossVectors(across, tip.clone().sub(at)).dot(palm) >= 0 ? 1 : -1;
        const axis = across
          .clone()
          .multiplyScalar(sign)
          .applyQuaternion(joint!.getWorldQuaternion(new THREE.Quaternion()).invert());
        this.curls.push({
          bone: joint!,
          base: joint!.quaternion.clone(),
          bend: new THREE.Quaternion().setFromAxisAngle(axis, angles[j]),
        });
      });
    }
    for (const c of this.curls) c.bone.quaternion.copy(c.base).multiply(c.bend);
  }

  private readonly q1 = new THREE.Quaternion();
  private readonly q2 = new THREE.Quaternion();
  private keepLevel(): void {
    for (const { prop, turn } of this.levelled) {
      const bone = prop.parent;
      if (!bone) continue;
      bone.updateWorldMatrix(true, false);
      this.root.getWorldQuaternion(this.q1);
      bone.getWorldQuaternion(this.q2);
      // the bone's turn undone, the character's turn done: the prop turns only with the body
      prop.quaternion.copy(this.q2.invert()).multiply(this.q1).multiply(turn);
    }
  }

  // Something balanced on the head (the simitçi's tray): level whatever the head does, centred
  // over the crown, and resting on whatever part of the cap is highest right now. The top of the
  // cap and hair is sampled once per model in the idle pose (a few dozen points, kept in the
  // head's own space); each frame the tray sits a hair above the highest of them, so it rides
  // the head as it bobs, bends and tilts, never tipping off, never floating, never sunk in. It
  // turns with the body, as the character does.
  private carried?: { prop: THREE.Object3D; head: THREE.Object3D; crown: THREE.Vector3; top: THREE.Vector3[] };
  carryOnHead(prop: THREE.Object3D, label: string): void {
    const head = this.bone("Head");
    if (!head) return;
    this.settle();
    this.root.updateMatrixWorld(true);
    let found = CROWNS.get(this.gltf);
    if (!found) {
      const pivot = head.getWorldPosition(new THREE.Vector3());
      const v = new THREE.Vector3();
      const near: THREE.Vector3[] = [];
      this.model.traverse((o) => {
        const mesh = o as THREE.SkinnedMesh;
        if (!mesh.isSkinnedMesh) return;
        const count = mesh.geometry.getAttribute("position").count;
        for (let i = 0; i < count; i++) {
          mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);
          if (v.y > pivot.y && Math.hypot(v.x - pivot.x, v.z - pivot.z) < 0.2) near.push(v.clone());
        }
      });
      // the crown, and the top of the cap and hair around it: the highest points, spread out
      near.sort((a, b) => b.y - a.y);
      const crown = near[0] ?? pivot.clone();
      const cut = crown.y - 0.06;
      const top = near.filter((p) => p.y > cut);
      const step = Math.max(1, Math.floor(top.length / 40));
      found = {
        crown: head.worldToLocal(crown.clone()),
        top: top.filter((_, i) => i % step === 0).map((p) => head.worldToLocal(p.clone())),
      };
      CROWNS.set(this.gltf, found);
    }
    prop.userData.held = "Head";
    prop.userData.label = label;
    this.own(prop);
    this.root.add(prop);
    this.carried = { prop, head, crown: found.crown.clone(), top: found.top };
    this.carry();
  }

  private carry(): void {
    const c = this.carried!;
    c.head.updateWorldMatrix(true, false);
    // head space → the character's own space, in one matrix
    const toRoot = this.m1.copy(this.root.matrixWorld).invert().multiply(c.head.matrixWorld);
    let highest = -Infinity;
    for (const p of c.top) highest = Math.max(highest, this.v2.copy(p).applyMatrix4(toRoot).y);
    const crown = this.v1.copy(c.crown).applyMatrix4(toRoot);
    c.prop.position.set(crown.x, highest + 0.006, crown.z);
  }
  private readonly m1 = new THREE.Matrix4();
  private readonly v1 = new THREE.Vector3();
  private readonly v2 = new THREE.Vector3();

  // For inspection (the dev lab): holds one clip at a moment, with no fades, the fingers'
  // curl and the levelled props applied as in play.
  pose(name: string, time: number): boolean {
    const action = this.actions.get(name);
    if (!action) return false;
    this.mixer.stopAllAction();
    action.reset().setEffectiveWeight(1).play();
    action.paused = true;
    action.time = Math.min(time, action.getClip().duration);
    this.current = action;
    this.cues = [];
    this.update(0);
    return true;
  }

  // speed > 1 plays the clip faster, e.g. to fit an attack into a short attack interval.
  play(name: string, speed = 1): THREE.AnimationAction | undefined {
    const next = this.actions.get(name);
    if (!next || (this.dead && name !== "death")) return undefined;
    if (next === this.current && !ONE_SHOT.has(name)) return next;
    const looping = !ONE_SHOT.has(name);
    next.timeScale = looping ? speed * this.tempo : speed;
    next.reset().setEffectiveWeight(1).fadeIn(FADE).play();
    if (looping) next.time = Math.random() * next.getClip().duration;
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

  private moveBody(dt: number): void {
    const frozen = this.freezeT > 0;
    let forward = 0;
    let lean = 0;
    if (this.strikeT >= 0) {
      if (!frozen) this.strikeT += dt;
      const t = this.strikeT;
      const c = this.strikeContact;
      const back = -0.05;
      if (t < c) forward = back * smooth(t / c);
      else if (t < c + 0.08) forward = THREE.MathUtils.lerp(back, this.strikeDistance, smooth((t - c) / 0.08));
      else if (t < c + 0.38) forward = THREE.MathUtils.lerp(this.strikeDistance, 0, smooth((t - c - 0.08) / 0.3));
      else this.strikeT = -1;
      lean = forward * 0.5; // leaning into it
    }
    let knock = 0;
    if (this.knockT >= 0) {
      if (!frozen) this.knockT += dt;
      const t = this.knockT;
      knock = t < 0.07 ? smooth(t / 0.07) : t < 0.45 ? 1 - smooth((t - 0.07) / 0.38) : 0;
      if (t >= 0.45) this.knockT = -1;
    }
    if (this.shakeT > 0) this.shakeT = Math.max(0, this.shakeT - dt);
    const shake = this.shakeAmount * (this.shakeT / 0.28);
    const k = knock * this.knockAmount;
    this.body.position.set(
      this.knockDir.x * k + (Math.random() - 0.5) * shake,
      0,
      forward + this.knockDir.z * k + (Math.random() - 0.5) * shake,
    );
    // tilt: lean into a strike, or away from a blow
    const tilt = knock * Math.min(0.16, this.knockAmount * 1.1);
    this.body.rotation.set(lean + this.knockDir.z * tilt, 0, -this.knockDir.x * tilt);
  }

  revive(): void {
    this.strikeT = this.knockT = -1;
    this.freezeT = this.shakeT = 0;
    this.body.position.set(0, 0, 0);
    this.body.rotation.set(0, 0, 0);
    this.fade(1);
    this.dead = false;
    this.current = undefined;
    this.mixer.stopAllAction();
    this.play("idle");
  }

  // A short flash of colour over the whole body.
  // A glow round the edges of the body (not what it holds) that stays: how a ★2 (silver) and a
  // ★3 (gold) show they're stronger. Lit from the edges facing away from the camera, so it reads
  // as an outline of light rather than a tint.
  aura(color: THREE.ColorRepresentation, strength: number): void {
    const rim = new THREE.Color(color).multiplyScalar(strength);
    for (const m of this.materials) {
      m.onBeforeCompile = (shader) => {
        shader.uniforms.uRim = { value: rim };
        shader.fragmentShader = shader.fragmentShader
          .replace("void main() {", "uniform vec3 uRim;\nvoid main() {")
          .replace(
            "#include <emissivemap_fragment>",
            "#include <emissivemap_fragment>\n  totalEmissiveRadiance += uRim * pow(1.0 - max(dot(normalize(vViewPosition), normal), 0.0), 2.4);",
          );
      };
      m.customProgramCacheKey = () => "unit-rim";
      m.needsUpdate = true;
    }
  }

  flash(color: THREE.ColorRepresentation, strength = 0.9): void {
    this.flashColor.set(color);
    this.flashStrength = strength;
    this.flashT = 0.22;
  }

  shake(amount = 0.06): void {
    this.shakeAmount = Math.max(this.shakeAmount * (this.shakeT / 0.28), amount);
    this.shakeT = 0.28;
  }

  has(name: string): boolean {
    return this.actions.has(name);
  }

  // A strike: lean back a little until `contact` seconds from now, snap forward by `distance`
  // at the moment of contact, then settle (the model faces +z inside the root).
  strike(contact: number, distance = 0.22): void {
    this.strikeT = 0;
    this.strikeContact = Math.max(0.08, contact);
    this.strikeDistance = distance;
  }

  // Knocked back along a world direction, tilting away from the blow, then easing back.
  knock(direction: THREE.Vector3, amount = 0.1): void {
    const inverse = this.root.getWorldQuaternion(new THREE.Quaternion()).invert();
    this.knockDir.copy(direction).setY(0).normalize().applyQuaternion(inverse);
    this.knockAmount = amount;
    this.knockT = 0;
  }

  // Holds the pose for a moment: the weight of a hit landing.
  freeze(seconds: number): void {
    this.freezeT = Math.max(this.freezeT, seconds);
  }

  // A flinch over the current clip; heavy uses the bigger reaction when there is one.
  flinch(heavy = false): void {
    if (this.dead) return;
    const action = (heavy && this.flinches.get("hit2")) || this.flinches.get("hit");
    if (!action) return;
    action.reset();
    action.timeScale = heavy ? 1.2 : 1.6;
    action.setEffectiveWeight(heavy ? 0.9 : 0.55);
    action.play();
  }

  // Fades the whole body (for a fall that disappears rather than sinks). Turning see-through
  // on or off changes the shader, so the material is told to rebuild only when it changes.
  fade(opacity: number): void {
    const see = (m: THREE.Material, on: boolean) => {
      if (m.transparent === on) return;
      m.transparent = on;
      m.needsUpdate = true;
    };
    for (const m of this.materials) {
      see(m, opacity < 1);
      m.opacity = opacity;
      m.depthWrite = opacity >= 1;
    }
    // what they hold fades with them (glass keeps its own see-through)
    for (const { m, opacity: own, transparent } of this.propMaterials) {
      see(m, transparent || opacity < 1);
      m.opacity = own * opacity;
      m.depthWrite = !transparent && opacity >= 1;
    }
  }

  // Frees what this copy made for itself once it's gone for good: its materials, its props'
  // geometry and materials, its skeleton and its animation state. The body's geometry and
  // textures are shared with the loaded model and every other copy, so they stay, and so does a
  // painted prop's geometry (userData.keep), which every vendor holding one shares.
  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot());
    for (const m of this.materials) m.dispose();
    for (const { m } of this.propMaterials) m.dispose();
    for (const mesh of this.worn) mesh.geometry.dispose();
    for (const prop of this.props) {
      prop.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh && !mesh.geometry.userData.keep) mesh.geometry.dispose(); // not a painted prop's shared shape
      });
    }
    this.root.traverse((o) => {
      const skinned = o as THREE.SkinnedMesh;
      if (skinned.isSkinnedMesh) skinned.skeleton.dispose();
    });
  }

  // A held or resting prop gets its own copies of its materials, so it can fade with this
  // character when they fall (the props' materials are otherwise shared by every copy).
  private readonly propMaterials: { m: THREE.Material; opacity: number; transparent: boolean }[] = [];
  private readonly props: THREE.Object3D[] = [];
  private readonly worn: THREE.Mesh[] = [];

  // Something drawn at their feet (the star rings): it moves with them, fades with them, and
  // goes when they go. Its geometry and material are its own.
  wear(mesh: THREE.Mesh): void {
    const m = mesh.material as THREE.Material;
    this.propMaterials.push({ m, opacity: m.opacity, transparent: m.transparent });
    this.worn.push(mesh);
    this.root.add(mesh);
  }

  get rings(): readonly THREE.Mesh[] {
    return this.worn;
  }
  private own(prop: THREE.Object3D): void {
    this.props.push(prop);
    prop.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || Array.isArray(mesh.material)) return;
      const m = mesh.material.clone();
      mesh.material = m;
      this.propMaterials.push({ m, opacity: m.opacity, transparent: m.transparent });
    });
  }

  update(dt: number): void {
    for (const c of this.curls) c.bone.quaternion.copy(c.base); // the curl comes off for the clip
    if (this.freezeT > 0) this.freezeT = Math.max(0, this.freezeT - dt);
    else this.mixer.update(dt);
    for (const c of this.curls) {
      c.base.copy(c.bone.quaternion);
      c.bone.quaternion.multiply(c.bend);
    }
    if (this.flashT > 0 || this.flashStrength > 0) {
      this.flashT = Math.max(0, this.flashT - dt);
      const k = (this.flashT / 0.22) ** 1.5 * this.flashStrength;
      for (const m of this.materials) m.emissive.copy(this.flashColor).multiplyScalar(k);
      if (this.flashT === 0) this.flashStrength = 0;
    }
    this.moveBody(dt);
    if (this.levelled.length) this.keepLevel();
    if (this.carried) this.carry();
    if (this.rolling.length) this.roll();
    if (this.lent.length) {
      for (const l of this.lent) if ((l.back -= dt) <= 0) l.prop.visible = true;
      this.lent = this.lent.filter((l) => l.back > 0);
    }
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

// Some clips carry the hips across the floor (a lunge, a flying kick, a victory dance). On the
// board a character's hex is where it stands, and a body that wanders off it bumps into others
// and then snaps back when the clip ends. So the hips are kept over the hex: whatever drift a
// clip ends with is taken out gradually over the clip, and what travel is left is scaled down
// to a lean of at most `limit` (in the model's own units, about 0.08 on the board). Up and down
// stay as animated; the loops (idle, move) already stay in place, and a death fall keeps its
// travel, since the fallen don't get up again.
const PINNED = new Set(["attack", "attack2", "special", "point", "hit", "hit2", "victory", "salute"]);
export function pinRootMotion(gltf: GLTF, limit = 0.12): void {
  for (const clip of gltf.animations) {
    if (!PINNED.has(clip.name)) continue;
    for (const track of clip.tracks) {
      if (track.name !== "Hips.position") continue;
      const { times, values: v } = track;
      const n = times.length;
      if (n < 2 || v.length !== n * 3) continue; // linear keys only
      const [x0, z0] = [v[0], v[2]];
      const [ex, ez] = [v[(n - 1) * 3] - x0, v[(n - 1) * 3 + 2] - z0];
      const end = times[n - 1] || 1;
      let furthest = 0;
      for (let i = 0; i < n; i++) {
        const k = smooth(times[i] / end);
        v[i * 3] -= ex * k;
        v[i * 3 + 2] -= ez * k;
        furthest = Math.max(furthest, Math.hypot(v[i * 3] - x0, v[i * 3 + 2] - z0));
      }
      if (furthest <= limit) continue;
      const s = limit / furthest;
      for (let i = 0; i < n; i++) {
        v[i * 3] = x0 + (v[i * 3] - x0) * s;
        v[i * 3 + 2] = z0 + (v[i * 3 + 2] - z0) * s;
      }
    }
  }
}

// Tones down an arm gesture: every key of the shoulder, upper arm, forearm and wrist turns only
// `keep` of the way from the clip's first pose (1 = as made, 0 = the arm holds still). For a
// clip that brings a hand into the body, such as the chin touch in Teyze's and Babaanne's idle,
// whose fingers went into the face.
export function easeArm(gltf: GLTF, clipName: string, keep: number, side: "Left" | "Right" = "Right"): void {
  const clip = gltf.animations.find((c) => c.name === clipName);
  if (!clip) return;
  const tracks = new Set(["Shoulder", "Arm", "ForeArm", "Hand"].map((b) => `${side}${b}.quaternion`));
  const first = new THREE.Quaternion();
  const key = new THREE.Quaternion();
  const eased = new THREE.Quaternion();
  for (const track of clip.tracks) {
    if (!tracks.has(track.name)) continue;
    const v = track.values;
    first.fromArray(v, 0);
    for (let i = 4; i < v.length; i += 4) eased.copy(first).slerp(key.fromArray(v, i), keep).toArray(v, i);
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

// The moment a strike lands: when the striking bone is furthest from the hips (full reach),
// which reads as contact better than the moment it moves fastest.
export function contactTime(gltf: GLTF, clipName = "attack", boneName = "RightHand"): number {
  return contact(gltf, clipName, boneName).at;
}

// For a strike with any limb (a punch with either hand, or a kick): whichever reaches furthest
// lands it, a hand unless a foot reaches clearly further.
export function strikeTime(gltf: GLTF, clipName: string): { at: number; bone: string } {
  const best = (bones: string[]) =>
    bones.map((bone) => ({ bone, ...contact(gltf, clipName, bone) })).reduce((a, b) => (b.reach > a.reach ? b : a));
  const hand = best(["RightHand", "LeftHand"]);
  const foot = best(["RightFoot", "LeftFoot"]);
  const limb = foot.reach > hand.reach * 1.1 ? foot : hand;
  return { at: limb.at, bone: limb.bone };
}

function contact(gltf: GLTF, clipName: string, boneName: string): { at: number; reach: number } {
  const clip = gltf.animations.find((c) => c.name === clipName);
  if (!clip) return { at: 0, reach: 0 };
  const model = SkeletonUtils.clone(gltf.scene);
  const bone = model.getObjectByName(boneName);
  const hips = model.getObjectByName("Hips");
  if (!bone || !hips) return { at: clip.duration / 2, reach: 0 };
  const mixer = new THREE.AnimationMixer(model);
  mixer.clipAction(clip).play();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  let furthest = -1;
  let at = clip.duration / 2;
  // only the first 85% of the clip: the end is the recovery
  for (let t = 0; t <= clip.duration * 0.85; t += 1 / 60) {
    mixer.setTime(t);
    model.updateMatrixWorld(true);
    bone.getWorldPosition(a);
    hips.getWorldPosition(b);
    const reach = Math.hypot(a.x - b.x, a.z - b.z) + Math.max(0, a.y - b.y) * 0.3;
    if (reach > furthest) [furthest, at] = [reach, t];
  }
  mixer.uncacheRoot(model);
  return { at, reach: furthest };
}
