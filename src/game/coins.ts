// Gold at the edge of the board, one row for you and one for your opponent, like TFT's
// interest orbs: each coin is ₺10, five at most (₺50, where interest stops growing). The
// coins are çeyrek altın on red ribbons, the gold pinned on people at Turkish weddings.

import * as THREE from "three";

export const LIRA_PER_COIN = 10;
export const MAX_COINS = 5;

// Matte painted gold with a little glow of its own, so it reads by day and shines at night.
const gold = new THREE.MeshStandardMaterial({
  color: 0xf2c95c,
  metalness: 0.1,
  roughness: 0.45,
  emissive: 0x8a5a12,
  emissiveIntensity: 0.55,
});
const goldRim = new THREE.MeshStandardMaterial({
  color: 0xd9a63f,
  metalness: 0.1,
  roughness: 0.5,
  emissive: 0x6a440c,
  emissiveIntensity: 0.5,
});
const ribbon = new THREE.MeshStandardMaterial({ color: 0xb8333d, roughness: 0.8 });
const empty = new THREE.MeshBasicMaterial({ color: 0xf7f1dc, transparent: true, opacity: 0.35, depthWrite: false });

function coin(): THREE.Group {
  const face = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.022, 28), gold);
  face.rotation.x = Math.PI / 2;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.012, 6, 28), goldRim);
  const star = new THREE.Mesh(new THREE.CircleGeometry(0.05, 5), goldRim); // the stamped crescent-and-star, simplified
  star.position.z = 0.012;
  const back = star.clone();
  back.position.z = -0.012;
  back.rotation.y = Math.PI;
  const bow = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.11, 0.008), ribbon);
  bow.position.set(-0.025, 0.17, 0);
  bow.rotation.z = 0.35;
  const bow2 = bow.clone();
  bow2.position.x = 0.025;
  bow2.rotation.z = -0.35;
  const g = new THREE.Group().add(face, rim, star, back, bow, bow2);
  g.traverse((o) => (o.castShadow = true));
  return g;
}

export class CoinRow {
  readonly group = new THREE.Group();
  private readonly coins: { coin: THREE.Group; slot: THREE.Mesh; lit: boolean; pop: number }[] = [];

  // A row along z from `start`, one coin every `step`.
  constructor(x: number, start: number, step: number, y: number) {
    for (let i = 0; i < MAX_COINS; i++) {
      const slot = new THREE.Mesh(new THREE.RingGeometry(0.14, 0.19, 24), empty);
      slot.rotation.x = -Math.PI / 2;
      slot.position.set(x, y + 0.01, start + i * step);
      const c = coin();
      c.scale.setScalar(1.45);
      c.position.set(x, y + 0.3, start + i * step);
      c.visible = false;
      this.group.add(slot, c);
      this.coins.push({ coin: c, slot, lit: false, pop: 0 });
    }
  }

  set(lira: number): void {
    const lit = Math.min(MAX_COINS, Math.floor(Math.max(0, lira) / LIRA_PER_COIN));
    this.coins.forEach((c, i) => {
      const on = i < lit;
      if (on && !c.lit) c.pop = 1;
      c.lit = on;
      c.coin.visible = on;
    });
  }

  update(time: number, dt: number): void {
    this.coins.forEach((c, i) => {
      if (!c.lit) return;
      c.pop = Math.max(0, c.pop - dt * 2.5);
      c.coin.rotation.y = time * 1.2 + i * 0.7;
      c.coin.position.y = c.slot.position.y + 0.36 + Math.sin(time * 2 + i) * 0.025;
      c.coin.scale.setScalar(1.45 * (1 + Math.sin(c.pop * Math.PI) * 0.45));
    });
  }
}
