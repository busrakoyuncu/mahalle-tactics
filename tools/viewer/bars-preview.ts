// The unit bars in every state, for styling them without a fight: yours and theirs, hurt,
// shielded, full mana, one to three stars, holding items, and the bench (stars only).
import * as THREE from "three";
import { combine } from "../../src/game/items.ts";
import { type BarSource, Overlay } from "../../src/game/overlay.ts";

const canvas = document.querySelector<HTMLCanvasElement>("#c")!;
const camera = new THREE.OrthographicCamera(-8, 8, 4.5, -4.5, 0.1, 10);
camera.position.set(0, 0, 5);
camera.updateMatrixWorld();
const overlay = new Overlay(document.body, camera, canvas);

type Case = Partial<BarSource> & { label: string };
const cases: Case[] = [
  { label: "yours, full", side: 0, star: 1 },
  { label: "hurt, items", side: 0, star: 2, hp: 420, items: ["tea", combine("quilt", "slipper")] },
  { label: "shield", side: 0, star: 2, hp: 600, shield: 250, mana: 40 },
  {
    label: "★3, full mana",
    side: 0,
    star: 3,
    hp: 1500,
    maxHp: 1800,
    mana: 100,
    items: [combine("tea", "tea"), combine("cologne", "quilt"), "slipper"],
  },
  { label: "theirs", side: 1, star: 1, hp: 700 },
  { label: "theirs ★2", side: 1, star: 2, hp: 300, items: ["cologne"] },
  { label: "threat (big)", side: 1, star: 1, hp: 3200, maxHp: 4000 },
  { label: "bench ★2", side: 0, star: 2, barsHidden: true, items: ["tea"] },
];
// ?zoom=3: drawn bigger, to judge the details
const zoom = Number(new URLSearchParams(location.search).get("zoom") ?? 1);
overlay.root.style.transform = `scale(${zoom})`;
overlay.root.style.transformOrigin = "50% 50%";
cases.forEach((c, i) => {
  const root = new THREE.Object3D();
  root.position.set((-6 + (i % 4) * 4) / zoom, (i < 4 ? 1.2 : -1.6) / zoom, 0);
  root.updateMatrixWorld();
  const source: BarSource = {
    root,
    height: 0,
    hp: 1000,
    maxHp: 1000,
    shield: 0,
    mana: 20,
    maxMana: 100,
    star: 1,
    side: 0,
    visible: true,
    ...c,
  };
  overlay.track(source);
  const label = document.createElement("div");
  label.className = "label";
  label.textContent = c.label;
  const p = root.position.clone().project(camera);
  label.style.left = `${innerWidth / 2 + (((p.x + 1) / 2) * innerWidth - innerWidth / 2) * zoom}px`;
  label.style.top = `${innerHeight / 2 + (((1 - p.y) / 2) * innerHeight - innerHeight / 2) * zoom}px`;
  document.body.append(label);
});
const tick = () => {
  overlay.update();
  requestAnimationFrame(tick);
};
tick();
