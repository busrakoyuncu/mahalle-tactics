// What floats over the 3D scene, drawn in the DOM so it stays crisp and themed: each unit's
// health, shield and mana bars with its stars, damage and heal numbers, and a speech bubble
// when someone shouts their special.

import * as THREE from "three";
import "./overlay.css";
import type { ItemId } from "./items.ts";
import { itemIcon } from "../hud/item-icons.ts";
import { TRAIT_COLOR, traitIcon } from "../hud/trait-icons.ts";
import type { TraitId } from "./cast.ts";

export interface BarSource {
  root: THREE.Object3D;
  height: number;
  hp: number;
  maxHp: number;
  shield: number;
  mana: number;
  maxMana: number;
  star: number;
  side: 0 | 1;
  visible: boolean;
  barsHidden?: boolean; // only the stars (pieces on the bench, or planning)
  fallen?: boolean; // knocked out: the bar goes while the body is still falling
  items?: readonly ItemId[]; // shown as small icons under the bar
  mark?: TraitId; // the trait pointed at in the traits list: its icon bobs over the head
}

const div = (className: string, ...children: Node[]) => {
  const d = document.createElement("div");
  d.className = className;
  d.append(...children);
  return d;
};

class Bar {
  readonly el: HTMLDivElement;
  // what was last written to the page, so a still or hidden bar costs no style writes
  shown = true;
  place = "";
  private readonly hp: HTMLDivElement;
  private readonly trail: HTMLDivElement;
  private readonly shield: HTMLDivElement;
  private readonly mana: HTMLDivElement;
  private readonly stars: HTMLDivElement;
  private readonly hpBar: HTMLDivElement;
  private star = 0;
  private last = "";
  private readonly items = div("ub-items");
  private lastItems = "";
  private readonly mark = div("ub-mark");
  private lastMark: TraitId | undefined;

  constructor() {
    this.hp = div("ub-hp-fill");
    this.trail = div("ub-trail"); // lingers where health was, then catches up: you see the chunk
    this.shield = div("ub-shield");
    this.mana = div("ub-mana-fill");
    // after TFT: a hex badge with the stars on the left, then a dark frame with the health in
    // segments and the mana under it, and the items in a row beneath
    this.stars = div("ub-stars");
    this.hpBar = div("ub-hp", this.trail, this.hp, this.shield, div("ub-ticks"));
    const frame = div("ub-frame", this.hpBar, div("ub-mana", this.mana));
    this.el = div("ub", this.mark, div("ub-row", this.stars, frame), this.items);
  }

  set(source: BarSource, showBars: boolean): void {
    const items = (source.items ?? []).join(",");
    if (items !== this.lastItems) {
      this.lastItems = items;
      this.items.replaceChildren(...(source.items ?? []).map((id) => itemIcon(id)));
    }
    if (source.mark !== this.lastMark) {
      this.lastMark = source.mark;
      this.mark.replaceChildren(...(source.mark ? [traitIcon(source.mark)] : []));
      if (source.mark) this.mark.style.setProperty("--trait", TRAIT_COLOR[source.mark]);
      this.el.classList.toggle("marked", !!source.mark);
    }
    const hp = Math.max(0, source.hp / source.maxHp);
    const shield = Math.min(1 - hp, source.shield / source.maxHp);
    const state = `${source.side}${source.star}${showBars}${hp.toFixed(3)}${shield.toFixed(3)}${(source.mana / source.maxMana).toFixed(2)}`;
    if (state === this.last) return;
    this.last = state;
    this.el.className = `ub side-${source.side} ${showBars ? "" : "stars-only"} ${source.mana >= source.maxMana ? "full-mana" : ""} ${source.mark ? "marked" : ""}`;
    if (source.star !== this.star) {
      this.star = source.star;
      this.stars.replaceChildren(...Array.from({ length: source.star }, () => div("ub-star")));
      this.stars.dataset.star = String(source.star);
    }
    // a segment every 100 health (every 250 for the big threats, or it would be all lines)
    const step = source.maxHp > 2000 ? 250 : 100;
    this.hpBar.style.setProperty("--tick", `${Math.min(100, (step / source.maxHp) * 100)}%`);
    this.hp.style.width = `${hp * 100}%`;
    this.trail.style.width = `${hp * 100}%`;
    this.shield.style.left = `${hp * 100}%`;
    this.shield.style.width = `${shield * 100}%`;
    this.mana.style.width = `${Math.min(1, source.mana / source.maxMana) * 100}%`;
  }
}

export class Overlay {
  readonly root = div("overlay");
  private readonly bars = new Map<BarSource, Bar>();
  private readonly camera: THREE.Camera;
  private readonly canvas: HTMLCanvasElement;
  private readonly v = new THREE.Vector3();

  constructor(parent: HTMLElement, camera: THREE.Camera, canvas: HTMLCanvasElement) {
    this.camera = camera;
    this.canvas = canvas;
    parent.append(this.root);
  }

  track(source: BarSource): void {
    if (this.bars.has(source)) return;
    const bar = new Bar();
    this.bars.set(source, bar);
    this.root.append(bar.el);
  }

  untrack(source: BarSource): void {
    this.bars.get(source)?.el.remove();
    this.bars.delete(source);
  }

  // The canvas's place on the page, measured once a frame: measuring it after moving a bar
  // would make the browser lay the page out again for every bar.
  private rect?: DOMRect;

  private project(position: THREE.Vector3): { x: number; y: number; behind: boolean } {
    this.v.copy(position).project(this.camera);
    const rect = this.rect ?? this.canvas.getBoundingClientRect();
    return {
      x: ((this.v.x + 1) / 2) * rect.width + rect.left,
      y: ((1 - this.v.y) / 2) * rect.height + rect.top,
      behind: this.v.z > 1,
    };
  }

  update(): void {
    this.rect = this.canvas.getBoundingClientRect();
    for (const [source, bar] of this.bars) {
      const show = (on: boolean) => {
        if (bar.shown === on) return;
        bar.shown = on;
        bar.el.style.display = on ? "" : "none";
      };
      if (!source.visible || !source.root.visible || source.fallen) {
        show(false);
        continue;
      }
      source.root.getWorldPosition(this.v);
      this.v.y += source.height + 0.22;
      const p = this.project(this.v);
      show(!p.behind);
      if (p.behind) continue;
      const place = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -100%)`;
      if (place !== bar.place) {
        bar.place = place;
        bar.el.style.transform = place;
      }
      bar.set(source, !source.barsHidden);
    }
  }

  // A number or word rising from a point in the world.
  float(at: THREE.Vector3, text: string, kind: "damage" | "big" | "heal" | "gold" | "status"): void {
    const p = this.project(at);
    if (p.behind) return;
    const el = div(`float float-${kind}`);
    el.textContent = text;
    el.style.left = `${p.x + (Math.random() - 0.5) * 18}px`;
    el.style.top = `${p.y}px`;
    el.addEventListener("animationend", () => el.remove());
    this.root.append(el);
  }

  // A speech bubble over a unit for its special.
  shout(source: BarSource, text: string): void {
    source.root.getWorldPosition(this.v);
    this.v.y += source.height + 0.55;
    const p = this.project(this.v);
    if (p.behind) return;
    const el = div(`shout side-${source.side}`);
    el.textContent = text;
    el.style.left = `${p.x}px`;
    el.style.top = `${p.y}px`;
    el.addEventListener("animationend", () => el.remove());
    this.root.append(el);
  }

  // A comic impact word ("Pat!", "ŞAAP!") popping out of a hit, tilted, big for specials.
  impact(at: THREE.Vector3, word: string, big: boolean): void {
    const p = this.project(at);
    if (p.behind) return;
    const el = div(`impact ${big ? "big" : ""}`);
    el.textContent = word;
    el.style.left = `${p.x + (Math.random() - 0.5) * 30}px`;
    el.style.top = `${p.y}px`;
    el.style.setProperty("--tilt", `${(Math.random() - 0.5) * 24}deg`);
    el.addEventListener("animationend", () => el.remove());
    this.root.append(el);
  }

  // A speech bubble at a point in the world (a poked cat, the çeşme, a neighbour at her window).
  say(at: THREE.Vector3, text: string): void {
    const p = this.project(at);
    if (p.behind) return;
    const el = div("shout side-0");
    el.textContent = text;
    el.style.left = `${p.x}px`;
    el.style.top = `${p.y}px`;
    el.addEventListener("animationend", () => el.remove());
    this.root.append(el);
  }

  clearFloats(): void {
    for (const el of [...this.root.querySelectorAll(".float, .shout, .impact")]) el.remove();
  }
}
