// Short-lived things in the scene: a thrown object flying in an arc, and stun stars.

import * as THREE from "three";
import type { Unit } from "./unit.ts";

export interface Effect {
  update(dt: number): boolean; // false when finished
}

export class Flight implements Effect {
  private t = 0;
  private readonly object: THREE.Object3D;
  private readonly from: THREE.Vector3;
  private readonly to: THREE.Vector3;
  private readonly seconds: number;
  private readonly arc: number;
  private readonly onHit: () => void;

  constructor(
    object: THREE.Object3D,
    from: THREE.Vector3,
    to: THREE.Vector3,
    seconds: number,
    arc: number,
    onHit: () => void,
  ) {
    this.object = object;
    this.from = from;
    this.to = to;
    this.seconds = seconds;
    this.arc = arc;
    this.onHit = onHit;
  }

  update(dt: number): boolean {
    this.t = Math.min(1, this.t + dt / this.seconds);
    this.object.position.lerpVectors(this.from, this.to, this.t);
    this.object.position.y += this.arc * 4 * this.t * (1 - this.t);
    this.object.rotateX(dt * 16); // tumbling slipper
    if (this.t < 1) return true;
    this.onHit();
    return false;
  }
}

// Where an effect puts its things: the scene, or a fight that keeps track of them.
export interface Stage {
  add(thing: THREE.Object3D): unknown;
  remove(thing: THREE.Object3D): unknown;
}

// One star shape and one material for every stun, made when first needed.
let starParts: { geometry: THREE.OctahedronGeometry; material: THREE.MeshStandardMaterial } | undefined;

export class StunStars implements Effect {
  private readonly group = new THREE.Group();
  private age = 0;
  private readonly scene: Stage;
  private readonly unit: Unit;
  private readonly seconds: number;

  constructor(scene: Stage, unit: Unit, seconds: number) {
    this.scene = scene;
    this.unit = unit;
    this.seconds = seconds;
    if (!starParts) {
      // shared by every stun: kept when a fight ends with one still showing
      starParts = {
        geometry: new THREE.OctahedronGeometry(0.06),
        material: new THREE.MeshStandardMaterial({ color: 0xf3d36b, emissive: 0x6b5a1a, roughness: 0.6 }),
      };
      starParts.geometry.userData.keep = true;
      starParts.material.userData.keep = true;
    }
    for (let i = 0; i < 3; i++) {
      const mesh = new THREE.Mesh(starParts.geometry, starParts.material);
      const angle = (i / 3) * Math.PI * 2;
      mesh.position.set(Math.cos(angle) * 0.22, 0, Math.sin(angle) * 0.22);
      this.group.add(mesh);
    }
    scene.add(this.group);
  }

  update(dt: number): boolean {
    this.age += dt;
    this.group.position.copy(this.unit.root.position).setY(this.unit.height * 1.08);
    this.group.rotation.y += dt * 5;
    if (this.age < this.seconds && !this.unit.dead) return true; // the fallen see no more stars
    this.scene.remove(this.group);
    return false;
  }
}
