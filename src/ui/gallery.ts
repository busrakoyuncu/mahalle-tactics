// The neighbours, from the welcome menu: everyone by cost on the left; on the right the chosen
// one in 3D on a little hex of paving, standing at ease and turning slowly (drag to turn them
// yourself), and their card: traits, stats, basic attack and special. It has its own small renderer, made when opened and let go when closed, so the
// game's scene is untouched (and the game's own drawing pauses behind the menu meanwhile).

import { asset } from "../assets.ts";
import * as THREE from "three";
import { CAST, TRAITS, type UnitDef } from "../game/cast.ts";
import { t, tx } from "../game/i18n.ts";
import { statIcon } from "../game/infobox.ts";
import { roleChips } from "../hud/roles.ts";
import { traitIcon } from "../hud/trait-icons.ts";
import type { Unit } from "../scene/unit.ts";
import "./gallery.css";

type Child = Node | string | null | undefined | false;
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | boolean | undefined> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value === undefined || value === false) continue;
    node.setAttribute(name, value === true ? "" : value);
  }
  for (const child of children) if (child) node.append(child);
  return node;
}

const LABELS = {
  health: { en: "Health", tr: "Can" },
  damage: { en: "Attack", tr: "Saldırı" },
  speed: { en: "Speed", tr: "Hız" },
  mana: { en: "Mana", tr: "Mana" },
  range: { en: "Range", tr: "Menzil" },
  melee: { en: "melee", tr: "yakın" },
  attack: { en: "Attack", tr: "Saldırı" },
  special: { en: "Special", tr: "Özel" },
};

export class Gallery {
  readonly root = el("div", { class: "gallery-overlay", hidden: true });
  private readonly panel = el("div", { class: "gallery", role: "dialog" });
  private readonly make: (id: string) => Unit | undefined;
  private stage?: Stage;
  private chosen = CAST[0].id;
  private readonly tiles = new Map<string, HTMLButtonElement>();
  private readonly card = el("div", { class: "ga-card" });

  constructor(parent: HTMLElement, make: (id: string) => Unit | undefined) {
    this.make = make;
    this.root.append(this.panel);
    parent.append(this.root);
    this.root.addEventListener("click", (e) => e.target === this.root && this.close());
    document.addEventListener("keydown", (e) => e.key === "Escape" && !this.root.hidden && this.close());
  }

  get open(): boolean {
    return !this.root.hidden;
  }

  show(): void {
    this.root.hidden = false;
    this.build();
    this.choose(this.chosen);
  }

  close(): void {
    this.root.hidden = true;
    this.stage?.dispose();
    this.stage = undefined;
  }

  private build(): void {
    const close = el("button", { class: "ga-close", "aria-label": t("done") }, "×");
    close.addEventListener("click", () => this.close());
    this.tiles.clear();
    const list = el("div", { class: "ga-list" });
    for (const cost of [1, 2, 3, 4]) {
      const row = el("div", { class: "ga-row" });
      for (const c of CAST.filter((u) => u.cost === cost)) {
        const tile = el(
          "button",
          { class: `ga-tile cost-${cost}`, "aria-label": tx(c.name) },
          el("img", { src: asset(`portraits/${c.id}.webp`), alt: "" }),
          el("span", {}, tx(c.name)),
        );
        tile.addEventListener("click", () => this.choose(c.id));
        this.tiles.set(c.id, tile);
        row.append(tile);
      }
      list.append(el("div", { class: "ga-group" }, el("h3", { class: `ga-cost cost-${cost}` }, `₺${cost}`), row));
    }
    const canvas = el("canvas", { class: "ga-canvas", "aria-label": t("dragToTurn") });
    const stageBox = el("div", { class: "ga-stage" }, canvas, el("span", { class: "ga-hint" }, t("dragToTurn")));
    this.panel.setAttribute("aria-label", t("neighbours"));
    this.panel.replaceChildren(
      el("header", { class: "ga-head" }, el("h2", {}, t("neighbours")), close),
      el("div", { class: "ga-body" }, list, el("div", { class: "ga-show" }, stageBox, this.card)),
    );
    this.stage?.dispose();
    this.stage = new Stage(canvas);
  }

  private choose(id: string): void {
    this.chosen = id;
    const def = CAST.find((c) => c.id === id)!;
    for (const [tid, tile] of this.tiles) {
      tile.classList.toggle("on", tid === id);
      tile.setAttribute("aria-pressed", String(tid === id));
    }
    const unit = this.make(id);
    if (unit) this.stage?.show(unit);
    this.renderCard(def);
  }

  private renderCard(def: UnitDef): void {
    const stat = (icon: SVGSVGElement, label: string, value: string) =>
      el("div", { class: "ga-stat", "data-tip": label }, icon, el("strong", {}, value), el("span", {}, label));
    this.card.replaceChildren(
      el(
        "div",
        { class: "ga-title" },
        el("strong", {}, tx(def.name)),
        el("span", { class: `ga-price cost-${def.cost}` }, `₺${def.cost}`),
      ),
      el(
        "div",
        { class: "ga-traits" },
        ...def.traits.map((id) =>
          el("span", { class: "ga-trait", "data-tip": tx(TRAITS[id].bonus) }, traitIcon(id), tx(TRAITS[id].name)),
        ),
      ),
      roleChips(def),
      el(
        "div",
        { class: "ga-stats" },
        stat(statIcon("health"), tx(LABELS.health), String(def.hp)),
        stat(statIcon("damage"), tx(LABELS.damage), String(def.damage)),
        stat(statIcon("speed"), tx(LABELS.speed), def.attackSpeed.toFixed(2)),
        stat(statIcon("mana"), tx(LABELS.mana), `${def.startMana}/${def.mana}`),
        stat(statIcon("range"), tx(LABELS.range), def.range > 1 ? String(def.range) : tx(LABELS.melee)),
      ),
      el(
        "div",
        { class: "ga-move-text" },
        el("span", { class: "ga-kicker" }, tx(LABELS.attack)),
        el("p", {}, tx(def.attackName)),
      ),
      el(
        "div",
        { class: "ga-special" },
        el("span", { class: "ga-kicker" }, tx(LABELS.special)),
        el("strong", {}, tx(def.ability.name)),
        el("p", {}, tx(def.ability.text)),
      ),
    );
  }
}

// The little 3D stage: one character on a hex of paving under a warm light, turning slowly.
class Stage {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  private readonly target = new THREE.Vector3(0, 0.6, 0);
  private unit?: Unit;
  private yaw = 0.5;
  private spin = 0.35; // radians a second while nobody is turning it
  private dragging?: { x: number; yaw: number };
  private last = performance.now();
  private frame = 0;
  private readonly observer: ResizeObserver;

  private readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap; // three r187 dropped the soft kind (it fell back to this, with a warning)
    this.scene.add(new THREE.HemisphereLight(0xfff6e8, 0x8f8088, 1.9));
    const sun = new THREE.DirectionalLight(0xfff0dc, 2.4);
    sun.position.set(-2.5, 5, 3.5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -1.5, right: 1.5, top: 1.5, bottom: -1.5, near: 0.5, far: 12 });
    sun.shadow.radius = 4;
    this.scene.add(sun);
    // a hex of paving, like a tile of the board
    const stone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.78, 0.82, 0.16, 6),
      new THREE.MeshStandardMaterial({ color: 0x9a9294, roughness: 0.95 }),
    );
    stone.position.y = -0.08;
    stone.receiveShadow = true;
    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.84, 0.86, 0.1, 6),
      new THREE.MeshStandardMaterial({ color: 0xb06a5f, roughness: 0.95 }),
    );
    rim.position.y = -0.13;
    this.scene.add(stone, rim);

    canvas.addEventListener("pointerdown", (e) => {
      canvas.setPointerCapture(e.pointerId);
      this.dragging = { x: e.clientX, yaw: this.yaw };
    });
    canvas.addEventListener("pointermove", (e) => {
      if (this.dragging) this.yaw = this.dragging.yaw + (e.clientX - this.dragging.x) * 0.012;
    });
    const release = () => (this.dragging = undefined);
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas);
    this.resize();
    this.loop();
  }

  show(unit: Unit): void {
    if (this.unit) this.scene.remove(this.unit.root);
    this.unit = unit;
    unit.root.position.set(0, 0, 0);
    this.scene.add(unit.root);
    unit.play("idle");
    // frame them: the whole body with a little room, whatever their height
    const h = unit.height * unit.root.scale.y;
    this.target.set(0, h * 0.5, 0);
    const distance = h * 2.3 + 0.55;
    this.camera.position.set(0, h * 0.7 + 0.3, distance);
    this.camera.lookAt(this.target);
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // its copies of the textures go with it
  }

  private resize(): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private loop = (): void => {
    this.frame = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (!this.dragging) this.yaw += this.spin * dt;
    if (this.unit) {
      this.unit.root.rotation.y = this.yaw;
      this.unit.update(dt);
    }
    this.renderer.render(this.scene, this.camera);
  };
}
