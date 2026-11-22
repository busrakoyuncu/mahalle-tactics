// One fight on the board. Each unit picks the nearest enemy, walks hex by hex until it is in
// range, and attacks; a ranged attack lets go at the clip's release frame and the thing it
// throws flies to the target. Attacks and hits fill mana; a full bar sets off the special.
// Traits are applied at the start (health, mana, damage) or as things happen (the family's
// anger when one of them falls, the kahvehane's tea breaks, gossip spreading).

import * as THREE from "three";
import { StunStars } from "../effects.ts";
import type { Unit } from "../unit.ts";
import { STAR_DAMAGE, STAR_HEALTH, type TraitId, traitCounts, traitValue, type UnitDef } from "./cast.ts";
import { all as allHexes, distance, type Hex, key, neighbours } from "./hex.ts";
import { lang, tx } from "./i18n.ts";
import { type ItemId, itemStats } from "./items.ts";
import type { BarSource, Overlay } from "./overlay.ts";
import * as props from "./props.ts";

const MANA_PER_ATTACK = 10;
const MOVE_SPEED = 2.2;
const FIGHT_SECONDS = 40;
// Overtime: from 25 s every blow lands 15% harder for each second past it and healing halves,
// so a fight tips toward an end before the police come at 40 s.
export const OVERTIME_SECONDS = 25;
const OVERTIME_RAMP = 0.15;
const PROJECTILE_SPEED = 7.5;
const CAST_SPEED = 1.15; // specials play a little faster than recorded, but slow enough to read

// Each special's colour, for its aura and its splash.
export const ABILITY_COLOR: Record<string, number> = {
  slipper: 0xe0787a,
  simit: 0xe3c35a,
  ball: 0xfffaf0,
  tea: 0x8fd0a0,
  remote: 0x4fb3d9,
  tab: 0xe3da98,
  rumour: 0xc58db5,
  shave: 0xf4f1ea,
  yarn: 0xb7a2c9,
  sweep: 0xe6cf9a,
  lecture: 0xc9c2e0,
  announce: 0x4fb3d9,
  lemon: 0xf2d33c,
  water: 0x7fc4e0,
  coals: 0xf08a3c,
  tomato: 0xd0473a,
  slam: 0xe6cf9a,
  loudspeaker: 0xe3c35a,
  boza: 0xffc874,
  twirl: 0xcfe8f5,
};
const SEYYAR = 0xe3c35a; // the vendors' mana passing between them

interface Timed {
  amount: number;
  until: number;
}

export interface FighterSpec {
  def: UnitDef;
  star: 1 | 2 | 3;
  side: 0 | 1;
  hex: Hex;
  unit: Unit;
  release: { attack: number; attackBone?: string; attack2?: number; attack2Bone?: string; special: number }; // seconds into each clip, and the limb that lands it
  items?: readonly ItemId[];
}

export class Fighter implements BarSource {
  readonly def: UnitDef;
  readonly star: 1 | 2 | 3;
  readonly side: 0 | 1;
  readonly unit: Unit;
  readonly release: { attack: number; attackBone?: string; attack2?: number; attack2Bone?: string; special: number };
  hex: Hex;
  hp: number;
  maxHp: number;
  shield = 0;
  shieldUntil = 0;
  mana: number;
  readonly maxMana: number;
  damage: number;
  readonly range: number;
  toughness: number;
  dmgMult = 1;
  takenMult = 1;
  gossip = 0;
  angry = 0; // the Household's extra attack speed
  buffs: Timed[] = [];
  stunUntil = 0;
  slow: Timed = { amount: 0, until: 0 };
  exposed: Timed = { amount: 0, until: 0 };
  rumour: Timed = { amount: 0, until: 0 };
  weak: Timed = { amount: 0, until: 0 }; // hits this much weaker (the Market Woman's tomatoes)
  dodges = 0; // basic attacks on it that still miss (the Ice Cream Man's first)
  taunt?: { by: Fighter; until: number };
  target?: Fighter;
  cooldown = 0.25 + Math.random() * 0.9; // nobody opens on the same beat
  action?: { release: number; end: number; fired: boolean; fire: () => void; casting: boolean };
  move?: { from: THREE.Vector3; to: THREE.Vector3; t: number; seconds: number; arc: number; then?: () => void };
  wait = Math.random() * 0.35; // a moment to size things up before moving
  dead = false;
  diedAt = 0;
  dusted = false;
  fallen = false; // knocked out: the bar goes (see Overlay)
  swings = 0;
  // Fewer things popping out of one target when several hit it at once: basic hits close
  // together are added up into one number, and a starburst waits a moment after the last.
  unshown = 0; // damage not yet shown as a number
  numberAt = 0; // when the next number may show
  burstAt = 0; // when the next basic starburst may show
  // nudged apart from anyone standing too close (applied on top of where it really is)
  readonly push = new THREE.Vector3();
  readonly want = new THREE.Vector3();
  // for the fight report
  dealt = 0;
  dealtBySpecial = 0; // the part of `dealt` that came from their special (for the balance tools)
  taken = 0;
  healed = 0;
  visible = true;
  tabPaid = false;
  mark?: TraitId; // the trait pointed at in the traits list, if they have it (its icon over the head)
  // items (see items.ts): what they hold, and what their effects keep count of
  items: readonly ItemId[];
  speedBonus = 0; // attack speed from items, as a share
  abilityMult = 1; // what a special does, from items
  semaver = 0; // attacks so far, each a little faster (Samovar)
  splashAt = -1; // when 80° Cologne last splashed (once per special, however many it hits)
  strikes = 0; // basic attacks landed (Mother-in-Law's Slipper stuns every third)

  constructor(spec: FighterSpec) {
    this.def = spec.def;
    this.star = spec.star;
    this.side = spec.side;
    this.unit = spec.unit;
    this.release = spec.release;
    this.hex = spec.hex;
    this.maxHp = this.hp = Math.round(spec.def.hp * STAR_HEALTH[spec.star]);
    this.damage = spec.def.damage * STAR_DAMAGE[spec.star];
    this.range = spec.def.range;
    this.toughness = spec.def.toughness ?? 0;
    this.maxMana = spec.def.mana;
    this.mana = spec.def.startMana;
    this.items = spec.items ?? [];
    const st = itemStats(this.items);
    this.maxHp = this.hp = this.maxHp + (st.health ?? 0);
    this.damage *= 1 + (st.damage ?? 0);
    this.speedBonus = st.attackSpeed ?? 0;
    this.abilityMult = 1 + (st.power ?? 0);
    if (spec.def.ability.kind === "twirl") this.dodges = 1;
  }

  holds(item: ItemId): boolean {
    return this.items.includes(item);
  }

  // Items handed over in the middle of a fight: what they add is worked out again from what it
  // holds now. Health added is added to what it has left as well; a finished item's effects
  // count from now on.
  setItems(items: readonly ItemId[]): void {
    const before = itemStats(this.items);
    const after = itemStats(items);
    this.items = [...items];
    const health = (after.health ?? 0) - (before.health ?? 0);
    this.maxHp += health;
    if (this.alive) this.hp = Math.max(1, Math.min(this.maxHp, this.hp + Math.max(0, health)));
    this.damage *= (1 + (after.damage ?? 0)) / (1 + (before.damage ?? 0));
    this.speedBonus = after.attackSpeed ?? 0;
    this.abilityMult = 1 + (after.power ?? 0);
  }

  get root(): THREE.Object3D {
    return this.unit.root;
  }

  get height(): number {
    return this.unit.height * this.unit.root.scale.y;
  }

  get alive(): boolean {
    return !this.dead;
  }

  has(trait: TraitId): boolean {
    return this.def.traits.includes(trait);
  }
}

export interface CombatContext {
  scene: THREE.Scene;
  camera: THREE.Camera;
  overlay: Overlay;
  center(h: Hex): THREE.Vector3; // top of a tile
  gold(side: 0 | 1, amount: number, at: THREE.Vector3): void;
  shake?(amount: number): void; // nudges the camera on big hits
  sound?(id: string, at?: THREE.Vector3): void; // a sound effect, panned by where it happens
  night?: boolean; // a night round (the Boza Seller's call is stronger)
  police?(): void; // time ran out: flash the police lights
  overtime?(): void; // overtime has started
}

// What each special sounds like as it goes off (the slipper's smack waits for it to land).
const ABILITY_SOUND: Record<string, string> = {
  slipper: "throw",
  simit: "simit-roll",
  ball: "ball-kick",
  tea: "tea",
  remote: "remote",
  tab: "tab",
  rumour: "rumour",
  shave: "scissors",
  yarn: "yarn",
  sweep: "broom",
  lecture: "lecture",
  announce: "megaphone",
  lemon: "throw",
  water: "tea",
  coals: "throw",
  tomato: "throw",
  slam: "land",
  loudspeaker: "megaphone",
  boza: "tea",
  twirl: "broom",
};
// Specials that throw what the character was holding: it leaves the hand for a while.
const ABILITY_LENDS: Record<string, string> = { slipper: "slipper", yarn: "yarn", ball: "ball", tomato: "tomato" };
// What a thrown basic attack sounds like when it lands.
const THROWN_SOUND: Record<string, string> = { simit: "hit-soft", stamp: "hit-soft", ball: "ball-bounce" };

// The sound a hit makes, written out comic-style, by what landed.
const IMPACT: Record<string, { en: string[]; tr: string[] }> = {
  melee: { en: ["Pow!", "Whack!", "Bop!"], tr: ["Pat!", "Çat!", "Tak!"] },
  peg: { en: ["Tik!"], tr: ["Tık!"] },
  simit: { en: ["Poof!"], tr: ["Pof!"] },
  ball: { en: ["Boing!"], tr: ["Güm!"] },
  sugar: { en: ["Tik!"], tr: ["Tık!"] },
  seed: { en: ["Pip!"], tr: ["Çıt!"] },
  candy: { en: ["Tok!"], tr: ["Tak!"] },
  checker: { en: ["Clack!"], tr: ["Tak!"] },
  stamp: { en: ["Bop!"], tr: ["Pat!"] },
  slipper: { en: ["WHAP!"], tr: ["ŞAAP!"] },
  ballSpecial: { en: ["BOOM!"], tr: ["GÜM!"] },
  remote: { en: ["ZAP!"], tr: ["ZIRT!"] },
  shave: { en: ["SNIP!"], tr: ["ÇAT!"] },
  yarn: { en: ["BOING!"], tr: ["HOP!"] },
  sweep: { en: ["SWOOSH!"], tr: ["HOOP!"] },
  mussel: { en: ["Plop!"], tr: ["Cup!"] },
  chestnut: { en: ["Tok!"], tr: ["Tok!"] },
  nut: { en: ["Clank!"], tr: ["Tın!"] },
  leblebi: { en: ["Tik!"], tr: ["Tık!"] },
  lemon: { en: ["SQUIRT!"], tr: ["FIŞŞ!"] },
  tomato: { en: ["SPLAT!"], tr: ["ŞLAP!"] },
  slam: { en: ["CLANG!"], tr: ["GÜMM!"] },
  twirl: { en: ["WHIRR!"], tr: ["VIZZ!"] },
};
const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];

interface Effect {
  update(dt: number): boolean;
}

export class Combat {
  readonly fighters: Fighter[];
  time = 0;
  winner?: 0 | 1 | "draw";
  private readonly ctx: CombatContext;
  private readonly occupied = new Map<string, Fighter>();
  private readonly effects: Effect[] = [];
  // everything the fight has put in the scene (sprites, thrown things, trails), so whatever is
  // still in the air when the fight ends can be taken away rather than left hanging there
  private readonly shown = new Set<THREE.Object3D>();
  private readonly later: { at: number; fn: () => void }[] = [];
  private readonly sideTraits: [Partial<Record<TraitId, number>>, Partial<Record<TraitId, number>>];
  private nextTea = 3;
  private nextItemTick = 1;
  ended = false;
  policed = false; // the time ran out: the police came and took both sides (a draw)
  overtime = false; // past OVERTIME_SECONDS: blows land harder, healing halves

  constructor(specs: FighterSpec[], ctx: CombatContext) {
    this.ctx = ctx;
    this.fighters = specs.map((s) => new Fighter(s));
    // each different character on a side counts once towards its traits (read from the fighters'
    // own definitions, so a threat, which isn't in the cast, counts for nothing)
    const sideTraits = (side: 0 | 1) => {
      const out: Partial<Record<TraitId, number>> = {};
      const seen = new Set<string>();
      for (const f of this.fighters) {
        if (f.side !== side || seen.has(f.def.id)) continue;
        seen.add(f.def.id);
        for (const trait of f.def.traits) out[trait] = (out[trait] ?? 0) + 1;
      }
      return out;
    };
    this.sideTraits = [sideTraits(0), sideTraits(1)];
    for (const f of this.fighters) {
      this.occupied.set(key(f.hex), f);
      const v = (trait: TraitId) => traitValue(trait, this.sideTraits[f.side][trait] ?? 0);
      const neighbourly = v("neighbours");
      if (neighbourly) f.maxHp = f.hp = Math.round(f.maxHp * (1 + neighbourly));
      if (f.has("elder")) f.mana += v("elder");
      if (f.has("unbothered")) f.takenMult *= 1 - v("unbothered");
      if (f.has("sharpshooter")) f.dmgMult *= 1 + v("sharpshooter");
      if (f.has("gossip")) f.gossip = v("gossip");
      if (f.has("household")) f.angry = v("household"); // and twice that once anyone falls (kill)
      f.root.position.copy(ctx.center(f.hex));
      ctx.overlay.track(f);
    }
    for (const f of this.fighters) this.faceNearest(f);
    for (const f of this.fighters) if (f.def.ability.kind === "water") this.auraRing(f, ABILITY_COLOR.water);
  }

  private trait(side: 0 | 1, trait: TraitId): number {
    return traitValue(trait, this.sideTraits[side][trait] ?? 0);
  }

  private enemiesOf(f: Fighter): Fighter[] {
    return this.fighters.filter((o) => o.side !== f.side && o.alive);
  }

  private alliesOf(f: Fighter): Fighter[] {
    return this.fighters.filter((o) => o.side === f.side && o.alive);
  }

  private faceNearest(f: Fighter): void {
    const near = this.nearest(f);
    if (near) f.unit.face(this.ctx.center(near.hex));
  }

  private nearest(f: Fighter): Fighter | undefined {
    let best: Fighter | undefined;
    let bestScore = Infinity;
    for (const e of this.enemiesOf(f)) {
      const score = distance(f.hex, e.hex) * 1000 + e.hp / e.maxHp;
      if (score < bestScore) [best, bestScore] = [e, score];
    }
    return best;
  }

  private attackSpeed(f: Fighter): number {
    const buffs = f.buffs.filter((b) => b.until > this.time).reduce((sum, b) => sum + b.amount, 0);
    const slow = f.slow.until > this.time ? 1 - f.slow.amount : 1;
    const items = f.speedBonus + 0.06 * Math.min(10, f.semaver);
    return f.def.attackSpeed * (1 + f.angry + buffs + items) * slow;
  }

  // ---- the loop -----------------------------------------------------------------------

  update(dt: number): void {
    this.time += dt;
    // take off last frame's nudge, so moves and targeting work from where each really stands
    for (const f of this.fighters) {
      f.root.position.x -= f.push.x;
      f.root.position.z -= f.push.z;
    }
    for (let i = this.later.length - 1; i >= 0; i--) {
      if (this.later[i].at <= this.time) {
        const { fn } = this.later[i];
        this.later.splice(i, 1);
        fn();
      }
    }
    for (let i = this.effects.length - 1; i >= 0; i--) if (!this.effects[i].update(dt)) this.effects.splice(i, 1);

    if (this.time >= this.nextTea && this.winner === undefined) {
      this.nextTea += 3;
      for (const f of this.fighters) {
        const sip = f.alive && f.has("kahvehane") ? this.trait(f.side, "kahvehane") : 0;
        if (sip && f.hp < f.maxHp) this.heal(f, f.maxHp * sip);
      }
    }

    if (this.time >= this.nextItemTick && this.winner === undefined) {
      this.nextItemTick += 1;
      for (const f of this.fighters) {
        if (!f.alive) continue;
        if (f.holds("ceyiz")) this.mend(f, f.maxHp * 0.01); // Dowry Chest
        // the Water Man keeps the allies next to him going: a little mana every second
        if (f.def.ability.kind === "water") for (const ally of this.alliesOf(f)) if (ally !== f && distance(ally.hex, f.hex) === 1) this.gainMana(ally, 3 * STAR_DAMAGE[f.star]);
      }
    }

    for (const f of this.fighters) {
      f.unit.update(dt);
      if (f.dead) {
        this.sink(f, dt);
        continue;
      }
      if (f.shield && f.shieldUntil <= this.time) f.shield = 0;
      if (f.unshown && this.time >= f.numberAt) this.showDamage(f); // what added up meanwhile
      f.cooldown -= dt;
      if (f.move) {
        this.stepMove(f, dt);
        continue;
      }
      // keep turned toward whoever it is hitting, smoothly, for the whole swing
      if (f.action && f.target?.alive) this.turnToward(f, f.target, dt);
      if (f.action) {
        f.action.release -= dt;
        f.action.end -= dt;
        if (!f.action.fired && f.stunUntil > this.time) {
          if (f.action.casting) f.mana = f.maxMana; // a special that never went off isn't spent
          f.action = undefined; // interrupted before letting go
        } else {
          if (!f.action.fired && f.action.release <= 0) {
            f.action.fired = true;
            f.action.fire();
          }
          if (f.action.end <= 0) f.action = undefined;
          else continue;
        }
      }
      if (f.stunUntil > this.time || this.winner !== undefined) continue;
      f.wait -= dt;
      if (f.wait > 0) continue;
      this.think(f);
    }

    this.separate(dt);

    if (this.winner === undefined) {
      const left = [0, 1].map((side) => this.fighters.some((f) => f.side === side && f.alive));
      if (!left[0] || !left[1]) this.finish(left[0] ? 0 : left[1] ? 1 : "draw");
      else if (this.time >= FIGHT_SECONDS) this.police();
      else if (this.time >= OVERTIME_SECONDS && !this.overtime) {
        this.overtime = true;
        this.ctx.overtime?.(); // the HUD says so
      }
    }
  }

  private finish(winner: 0 | 1 | "draw"): void {
    this.winner = winner;
    this.later.push({
      at: this.time + 0.5,
      fn: () => {
        for (const f of this.fighters) {
          f.action = undefined;
          if (f.alive && f.side === winner) f.unit.play("victory");
          else if (f.alive) f.unit.play("idle");
        }
      },
    });
    this.later.push({ at: this.time + 2.6, fn: () => (this.ended = true) });
  }

  // Time's up and nobody has won: the police turn up, lights flashing, and take both sides away.
  // It counts as a draw.
  private police(): void {
    this.policed = true;
    this.sfx("megaphone");
    for (const f of this.fighters) {
      if (!f.alive) continue;
      f.action = undefined;
      f.move = undefined;
      this.ctx.overlay.float(f.root.position.clone().setY(f.root.position.y + f.height * 1.15), tx({ en: "Arrested!", tr: "Gözaltı!" }), "status");
    }
    this.ctx.police?.(); // the red and blue lights (drawn by the HUD, so no new lights in the scene)
    this.finish("draw");
  }

  // Survivors of the side that won, for the damage the loser takes.
  survivors(side: 0 | 1): Fighter[] {
    return this.fighters.filter((f) => f.side === side && f.alive);
  }

  // Nobody stands inside anybody else: anyone closer than a body's width is nudged apart a
  // little (only how it looks; the hex it holds stays the same).
  private separate(dt: number): void {
    const MIN = 0.8;
    const alive = this.fighters.filter((f) => f.alive);
    for (const f of this.fighters) f.want.set(0, 0, 0);
    for (let i = 0; i < alive.length; i++) {
      for (let j = i + 1; j < alive.length; j++) {
        const a = alive[i].root.position;
        const b = alive[j].root.position;
        const dx = a.x - b.x;
        const dz = a.z - b.z;
        const d = Math.hypot(dx, dz);
        if (d >= MIN) continue;
        const k = (MIN - d) / 2;
        const [nx, nz] = d > 1e-3 ? [dx / d, dz / d] : [1, 0];
        alive[i].want.x += nx * k;
        alive[i].want.z += nz * k;
        alive[j].want.x -= nx * k;
        alive[j].want.z -= nz * k;
      }
    }
    for (const f of this.fighters) {
      f.push.lerp(f.want, Math.min(1, dt * 10));
      f.root.position.x += f.push.x;
      f.root.position.z += f.push.z;
    }
  }

  private turnToward(f: Fighter, target: Fighter, dt: number): void {
    const dx = target.root.position.x - f.root.position.x;
    const dz = target.root.position.z - f.root.position.z;
    if (dx * dx + dz * dz < 1e-6) return;
    const want = Math.atan2(dx, dz);
    let diff = want - f.root.rotation.y;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    f.root.rotation.y += diff * Math.min(1, dt * 12);
  }

  private think(f: Fighter): void {
    if (f.taunt && (f.taunt.until < this.time || f.taunt.by.dead)) f.taunt = undefined;
    if (f.target?.dead) f.target = undefined;
    const target = f.taunt?.by ?? (f.target && distance(f.hex, f.target.hex) <= f.range ? f.target : this.nearest(f));
    if (!target) return;
    f.target = target;

    if (f.mana >= f.maxMana && this.canCast(f, target)) return this.cast(f, target);
    if (distance(f.hex, target.hex) <= f.range) {
      f.unit.face(target.root.position);
      if (f.cooldown <= 0) this.attack(f, target);
      else if (f.unit.clip === "move") f.unit.play("idle");
      return;
    }
    this.step(f, target);
  }

  // ---- movement -----------------------------------------------------------------------

  private step(f: Fighter, target: Fighter): void {
    let next = this.firstStep(f.hex, (h) => distance(h, target.hex) <= f.range);
    if (!next && !f.taunt) {
      // the nearest one is boxed in by others: go for the nearest one there's a way to
      const others = this.enemiesOf(f).filter((e) => e !== target);
      others.sort((a, b) => distance(f.hex, a.hex) - distance(f.hex, b.hex));
      for (const other of others) {
        next = this.firstStep(f.hex, (h) => distance(h, other.hex) <= f.range);
        if (next) {
          f.target = other;
          break;
        }
      }
    }
    if (!next) {
      if (f.unit.clip === "move") f.unit.play("idle");
      f.wait = 0.25;
      return;
    }
    this.moveTo(f, next, 0);
  }

  private moveTo(f: Fighter, hex: Hex, arc: number, seconds?: number, then?: () => void): void {
    this.occupied.delete(key(f.hex));
    f.hex = hex;
    this.occupied.set(key(hex), f);
    const to = this.ctx.center(hex);
    const slow = f.slow.until > this.time ? 1 - f.slow.amount : 1;
    const from = f.root.position.clone();
    f.move = { from, to, t: 0, seconds: seconds ?? from.distanceTo(to) / (MOVE_SPEED * slow), arc, then };
    f.unit.face(to);
    if (!arc) f.unit.play("move");
  }

  private stepMove(f: Fighter, dt: number): void {
    const m = f.move!;
    m.t = Math.min(1, m.t + dt / Math.max(m.seconds, 0.01));
    f.root.position.lerpVectors(m.from, m.to, m.t);
    f.root.position.y += m.arc * 4 * m.t * (1 - m.t);
    if (m.t < 1) return;
    f.move = undefined;
    m.then?.();
  }

  // Breadth-first search over free hexes; returns the first step toward a hex that passes.
  private firstStep(from: Hex, goal: (h: Hex) => boolean): Hex | undefined {
    const seen = new Set([key(from)]);
    const queue: { hex: Hex; first?: Hex }[] = [{ hex: from }];
    while (queue.length) {
      const { hex, first } = queue.shift()!;
      for (const n of neighbours(hex)) {
        const k = key(n);
        if (seen.has(k) || this.occupied.has(k)) continue;
        seen.add(k);
        const step = first ?? n;
        if (goal(n)) return step;
        queue.push({ hex: n, first: step });
      }
    }
    return undefined;
  }

  private sink(f: Fighter, _dt: number): void {
    const since = this.time - f.diedAt;
    if (!f.visible) return;
    // a quick fall: the emptied bar goes almost at once, they hit the ground, fade and are gone
    // in about a second and a half
    if (since > 0.25) f.fallen = true;
    if (since > 0.5 && !f.dusted) {
      f.dusted = true; // they've hit the ground
      this.dustFx(f.root.position);
    }
    if (since > 1.0) f.unit.fade(Math.max(0, 1 - (since - 1.0) / 0.45));
    if (since > 1.45) f.visible = f.root.visible = false;
  }

  // ---- attacks ------------------------------------------------------------------------

  private attack(f: Fighter, target: Fighter): void {
    const interval = (1 / this.attackSpeed(f)) * (0.93 + Math.random() * 0.14); // never quite a metronome
    // every so often the other attack, so it never looks like a loop
    f.swings++;
    const second = f.unit.has("attack2") && f.release.attack2 !== undefined && (f.swings % 3 === 0 || Math.random() < 0.2);
    const name = second ? "attack2" : "attack";
    const clip = f.unit.duration(name);
    const speed = Math.max(1, clip / (interval * 0.95)) * (0.95 + Math.random() * 0.1);
    f.unit.play(name, speed);
    f.cooldown = interval;
    const release = (second ? f.release.attack2! : f.release.attack) / speed;
    // wind up and strike: melee takes a short step that never reaches into the target, a
    // throw only leans into it
    const gap = f.root.position.distanceTo(target.root.position);
    f.unit.strike(release, f.def.projectile ? 0.05 : THREE.MathUtils.clamp(gap - 0.88, 0, 0.1));
    if (!f.def.projectile) this.sfx("swing", f.root.position);
    const limb = second ? f.release.attack2Bone : (f.release.attackBone ?? f.def.attackBone);
    f.action = {
      release,
      end: release + 0.12,
      fired: false,
      casting: false,
      fire: () => {
        if (f.dead) return;
        this.gainMana(f, MANA_PER_ATTACK);
        if (f.def.projectile) {
          const thing = props.projectile(f.def.projectile);
          const kind = f.def.projectile;
          this.sfx("throw", f.root.position);
          if (kind === "ball") f.unit.lend("ball", 0.7); // the Kid's own football, kicked
          this.throw(f, thing, target, f.def.attackBone, 0.35, () => {
            this.sfx(THROWN_SOUND[kind] ?? "hit-small", target.root.position);
            this.basicBurst(target, f, 0.24);
            this.hit(f, target, f.damage, false, { word: this.wordNow(0.1) ? kind : undefined });
          });
        } else {
          if (target.alive) {
            this.sfx(limb?.endsWith("Foot") ? "kick" : "punch", target.root.position);
            this.basicBurst(target, f, 0.3);
            f.unit.freeze(0.06); // the striker holds the moment of contact
          }
          this.hit(f, target, f.damage, false, { word: this.wordNow(0.16) ? "melee" : undefined });
        }
      },
    };
  }

  // A thrown thing flies from the bone to the target, following it if it moves.
  private throw(f: Fighter, thing: THREE.Object3D, target: Fighter, boneName = "RightHand", arc: number, onHit: () => void): void {
    const from = new THREE.Vector3();
    (f.unit.bone(boneName) ?? f.root).getWorldPosition(from);
    const chest = () => target.root.position.clone().setY(target.root.position.y + target.height * 0.6);
    this.show(thing);
    thing.position.copy(from);
    let t = 0;
    const seconds = Math.max(0.25, from.distanceTo(chest()) / PROJECTILE_SPEED);
    const spin = new THREE.Vector3(Math.random() * 10 + 6, Math.random() * 6, 0);
    this.addEffect({
      update: (dt) => {
        t = Math.min(1, t + dt / seconds);
        thing.position.lerpVectors(from, chest(), t);
        thing.position.y += arc * 4 * t * (1 - t);
        thing.rotation.x += spin.x * dt;
        thing.rotation.y += spin.y * dt;
        if (t < 1) return true;
        this.discard(thing);
        if (target.alive) onHit();
        return false;
      },
    });
  }

  // `feel.item`: a blow an item made, which sets off no more; `feel.quiet`: a special's small
  // repeated damage (burning coals), added up and shown like basic hits.
  private hit(source: Fighter, target: Fighter, amount: number, ability: boolean, feel: { word?: string; item?: boolean; quiet?: boolean } = {}): void {
    if (target.dead || this.winner !== undefined) return; // decided: what's still in the air lands harmlessly
    if (!ability && !feel.item && target.dodges > 0) {
      target.dodges--; // the Ice Cream Man pulls it away, like the cone
      this.ctx.overlay.float(target.root.position.clone().setY(target.root.position.y + target.height * 1.1), tx({ en: "Missed!", tr: "Iska!" }), "status");
      return;
    }
    const base = amount; // what items that pass a blow on start from (they apply these again)
    if (source.weak.until > this.time) amount *= 1 - source.weak.amount;
    // items that change a blow before it lands
    if (source.holds("kantar") && target.hp > target.maxHp / 2) amount *= 1.45; // Grocer's Scales
    const amp = 1 + (target.exposed.until > this.time ? target.exposed.amount : 0) + (target.rumour.until > this.time ? target.rumour.amount : 0);
    let damage = amount * source.dmgMult * amp * (1 - target.toughness) * target.takenMult * this.overtimeDamage();
    const raw = damage;
    if (target.shield > 0) {
      const absorbed = Math.min(target.shield, damage);
      target.shield -= absorbed;
      damage -= absorbed;
    }
    target.hp -= damage;
    source.dealt += raw;
    if (ability) source.dealtBySpecial += raw;
    target.taken += raw;
    if (source.holds("demlik")) this.mend(source, raw * 0.1); // Teapot
    if (!feel.item) this.itemsOnHit(source, target, base, ability);
    // The one hit doesn't react: with this many blows landing, any knock or flinch reads as
    // shaking. The strike, the sparks, the number and the word carry the hit.
    const specialWord = source.def.ability.kind === "ball" ? "ballSpecial" : source.def.ability.kind;
    const loud = ability && !feel.quiet;
    const word = feel.word ?? (loud && IMPACT[specialWord] ? specialWord : undefined);
    if (word && IMPACT[word]) this.ctx.overlay.impact(target.root.position.clone().setY(target.root.position.y + target.height * 0.75), pick(IMPACT[word][lang.get()]), ability);
    if (!target.action?.casting) this.gainMana(target, Math.min(12, 2 + raw * 0.04));
    if (!ability && source.gossip) target.rumour = { amount: source.gossip, until: this.time + 3 };
    if (loud) this.impactFx(this.contact(target, source), 0.5, ABILITY_COLOR[source.def.ability.kind] ?? 0xffffff);
    // a special's number shows at once (with anything still adding up); basic hits are added
    // up and shown at most every 0.4 s per target
    target.unshown += raw;
    if (loud || this.time >= target.numberAt) this.showDamage(target, loud);
    if (target.hp <= 0) this.kill(target);
  }

  private showDamage(target: Fighter, big = false): void {
    if (target.unshown < 0.5) return;
    const at = target.root.position.clone().setY(target.root.position.y + target.height * 0.9);
    this.ctx.overlay.float(at, String(Math.round(target.unshown)), big ? "big" : "damage");
    target.unshown = 0;
    target.numberAt = this.time + 0.4;
  }

  // A basic hit's starburst, unless one just went off on the same target.
  private basicBurst(target: Fighter, source: Fighter, size: number): void {
    if (this.time < target.burstAt) return;
    target.burstAt = this.time + 0.3;
    this.impactFx(this.contact(target, source), size);
  }

  // Comic words on basic hits: now and then, and never two within a moment of each other.
  private wordAt = 0;
  private wordNow(chance: number): boolean {
    if (this.time < this.wordAt || Math.random() >= chance) return false;
    this.wordAt = this.time + 0.7;
    return true;
  }

  // How much harder blows land in overtime (1 before it).
  private overtimeDamage(): number {
    return this.time < OVERTIME_SECONDS ? 1 : 1 + OVERTIME_RAMP * (this.time - OVERTIME_SECONDS);
  }

  private heal(f: Fighter, amount: number, by: Fighter = f): void {
    if (this.time >= OVERTIME_SECONDS) amount *= 0.5; // overtime: healing halves
    const healed = Math.min(amount, f.maxHp - f.hp);
    if (healed <= 0) return;
    f.hp += healed;
    by.healed += healed;
    this.risingFx(f.root.position, "plus");
    this.sfx("heal", f.root.position);
    this.ctx.overlay.float(f.root.position.clone().setY(f.root.position.y + f.height * 0.9), `+${Math.round(healed)}`, "heal");
  }

  // Health back with no show: for what heals a little all the time (items).
  private mend(f: Fighter, amount: number): void {
    if (this.time >= OVERTIME_SECONDS) amount *= 0.5;
    const healed = Math.min(amount, f.maxHp - f.hp);
    if (healed <= 0 || f.dead) return;
    f.hp += healed;
    f.healed += healed;
  }

  private shield(f: Fighter, amount: number, seconds: number): void {
    f.shield = Math.max(f.shield, Math.round(amount));
    f.shieldUntil = Math.max(f.shieldUntil, this.time + seconds);
  }

  // What items do when their holder lands a blow: a basic attack, or a special.
  private itemsOnHit(source: Fighter, target: Fighter, amount: number, ability: boolean): void {
    if (!ability) {
      if (source.holds("semaver")) source.semaver++; // Samovar
      if (source.holds("kaynana") && ++source.strikes % 3 === 0) this.stun(target, 0.8); // Mother-in-Law's Slipper
      if (source.holds("tabla")) {
        // Simit Tray: another enemy near the target
        const other = this.enemiesOf(source)
          .filter((e) => e !== target && distance(e.hex, target.hex) <= 2)
          .sort((a, b) => distance(a.hex, target.hex) - distance(b.hex, target.hex))[0];
        if (other) this.hit(source, other, amount * 0.5, false, { item: true });
      }
      if (source.holds("supurge")) {
        // Caretaker's Broom: the enemy right behind the target
        const behind = this.enemiesOf(source).find((e) => e !== target && distance(e.hex, target.hex) === 1 && distance(e.hex, source.hex) > distance(target.hex, source.hex));
        if (behind) this.hit(source, behind, amount * 0.75, false, { item: true });
      }
    } else if (source.holds("kolonya80") && source.splashAt !== this.time) {
      // 80° Cologne: a special splashes onto the target's neighbours, once (an area special hits
      // several at the same moment: only the first splashes)
      source.splashAt = this.time;
      for (const e of this.enemiesOf(source)) if (e !== target && distance(e.hex, target.hex) === 1) this.hit(source, e, amount * 0.5, true, { item: true });
    }
  }

  // What items do once their holder's special has gone off.
  private itemsAfterCast(f: Fighter): void {
    if (f.holds("mendil")) f.buffs.push({ amount: 0.6, until: this.time + 4 }); // Cologne Hanky
    if (f.holds("ihlamur")) this.heal(f, f.maxHp * 0.12); // Linden Tea
  }

  private gainMana(f: Fighter, amount: number): void {
    if (f.action?.casting) return;
    f.mana = Math.min(f.maxMana, f.mana + amount);
  }

  // Effects take their first step when made, so nothing is ever drawn for a frame as it was
  // made (at the board's middle, full size) before its first update.
  private addEffect(effect: Effect): void {
    if (effect.update(0)) this.effects.push(effect);
  }

  private sfx(id: string, at?: THREE.Vector3): void {
    this.ctx.sound?.(id, at);
  }

  private kill(f: Fighter): void {
    this.sfx("fall", f.root.position);
    f.hp = 0;
    f.dead = true;
    f.diedAt = this.time;
    f.action = undefined;
    f.move = undefined;
    this.occupied.delete(key(f.hex));
    f.unit.play("death", 1.7);
    // Anyone on the team falls: the family gets angry, twice their usual hurry.
    const anger = 2 * this.trait(f.side, "household");
    if (anger) {
      for (const ally of this.alliesOf(f)) {
        if (!ally.has("household") || ally.angry >= anger) continue;
        ally.angry = anger;
        this.ctx.overlay.float(ally.root.position.clone().setY(ally.height * 1.2), "💢", "status");
      }
    }
  }

  private stun(target: Fighter, seconds: number): void {
    if (target.dead) return;
    target.stunUntil = Math.max(target.stunUntil, this.time + seconds);
    target.action = target.action?.fired ? target.action : undefined;
    if (target.move && !target.move.arc) {
      // finish the step it is on, so it never stops between two tiles
    } else if (!target.move) {
      target.unit.play("hit");
    }
    this.addEffect(new StunStars({ add: (o) => this.show(o), remove: (o) => this.hide(o) }, target.unit, seconds));
  }


  // A swoosh: a fading ribbon behind a bone through the moment of a strike.
  private swoosh(f: Fighter, boneName: string, contact: number, color: number): void {
    const bone = f.unit.bone(boneName);
    if (bone) this.trail(() => (f.dead ? undefined : bone.getWorldPosition(new THREE.Vector3())), color, 0.09, Math.max(0, contact - 0.14), contact + 0.1);
  }

  // A ribbon that follows a point between `from` and `to` seconds from now, then fades.
  private trail(follow: () => THREE.Vector3 | undefined, color: number, width: number, from: number, to: number): void {
    const N = 12;
    const points: THREE.Vector3[] = [];
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3);
    const colors = new THREE.BufferAttribute(new Float32Array(N * 2 * 4), 4);
    geometry.setAttribute("position", position);
    geometry.setAttribute("color", colors);
    const index: number[] = [];
    for (let i = 0; i < N - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    geometry.setIndex(index);
    const c = new THREE.Color(color);
    const ribbon = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    ribbon.frustumCulled = false;
    ribbon.visible = false;
    this.show(ribbon);
    let t = 0;
    let fade = 1;
    this.addEffect({
      update: (dt) => {
        t += dt;
        if (t >= from && t <= to) {
          const p = follow();
          if (p) points.unshift(p);
          if (points.length > N) points.pop();
        } else if (t > to) {
          fade -= dt / 0.18;
          if (points.length > 1) points.pop();
        }
        if (points.length > 1) {
          ribbon.visible = true;
          for (let i = 0; i < N; i++) {
            const p = points[Math.min(i, points.length - 1)];
            const k = 1 - i / (N - 1); // wide and solid at the head, thin and clear at the tail
            position.setXYZ(i * 2, p.x, p.y + width * k, p.z);
            position.setXYZ(i * 2 + 1, p.x, p.y - width * k, p.z);
            const a = Math.max(0, fade) * k * 0.75;
            colors.setXYZW(i * 2, c.r, c.g, c.b, a);
            colors.setXYZW(i * 2 + 1, c.r, c.g, c.b, a);
          }
          position.needsUpdate = true;
          colors.needsUpdate = true;
        }
        if (fade > 0) return true;
        this.drop(ribbon);
        return false;
      },
    });
  }

  // Bands of sound rolling out of the Headman's megaphone (bigger, `size`, for the Junk Man's
  // loudspeaker).
  private soundWaves(f: Fighter, color: number, size = 1): void {
    const arcs = [0, 1, 2].map((i) => {
      const arc = new THREE.Mesh(
        new THREE.TorusGeometry(0.35, 0.025, 6, 20, Math.PI * 0.7),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false }),
      );
      arc.rotation.set(0, f.root.rotation.y, Math.PI / 2 - Math.PI * 0.35);
      this.show(arc);
      return { arc, delay: i * 0.18 };
    });
    const forward = new THREE.Vector3(Math.sin(f.root.rotation.y), 0, Math.cos(f.root.rotation.y));
    let t = 0;
    this.addEffect({
      update: (dt) => {
        t += dt;
        for (const { arc, delay } of arcs) {
          const k = Math.max(0, Math.min(1, (t - delay) / 0.7));
          arc.position.copy(f.root.position).addScaledVector(forward, 0.25 + k * 1.2 * size).setY(f.root.position.y + f.height * 0.82);
          arc.scale.setScalar((0.6 + k * 1.6) * size);
          (arc.material as THREE.MeshBasicMaterial).opacity = k > 0 && k < 1 ? 0.8 * (1 - k) : 0;
        }
        if (t < 1.2) return true;
        this.drop(...arcs.map((a) => a.arc));
        return false;
      },
    });
  }

  // The TV remote's zap: a little old telly over the target's head, its screen full of
  // flickering static until the stun wears off. The static is redrawn a dozen times a second.
  private staticOn(target: Fighter, seconds: number): void {
    const W = 64;
    const H = 60;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d")!;
    const texture = new THREE.CanvasTexture(c);
    texture.colorSpace = THREE.SRGBColorSpace;
    const ink = "#4a3f50";
    // antennas, then the set: a rounded wooden box with a dark rim
    ctx.lineCap = "round";
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(32, 16);
    ctx.lineTo(20, 3);
    ctx.moveTo(32, 16);
    ctx.lineTo(45, 4);
    ctx.stroke();
    ctx.fillStyle = "#c98a55";
    ctx.beginPath();
    ctx.roundRect(5, 15, 54, 40, 9);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(52, 47, 2.4, 0, Math.PI * 2);
    ctx.fill();
    const screen = { x: 11, y: 21, w: 36, h: 28 };
    const noise = ctx.createImageData(screen.w, screen.h);
    const flicker = () => {
      for (let i = 0; i < noise.data.length; i += 4) {
        const v = 150 + Math.random() * 105;
        noise.data[i] = v;
        noise.data[i + 1] = v;
        noise.data[i + 2] = v + 8;
        noise.data[i + 3] = 255;
      }
      ctx.putImageData(noise, screen.x, screen.y);
      // the rounded glass edge over the static
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(screen.x, screen.y, screen.w, screen.h, 6);
      ctx.stroke();
      texture.needsUpdate = true;
    };
    flicker();
    const tv = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false }));
    tv.renderOrder = 9;
    this.show(tv);
    let t = 0;
    let next = 0;
    this.addEffect({
      update: (dt) => {
        t += dt;
        if (t >= next) {
          flicker();
          next = t + 0.08;
        }
        const pop = Math.min(1, t / 0.12);
        const size = 0.3 * (0.6 + 0.4 * pop);
        tv.scale.set(size, (size * H) / W, 1);
        // just above the health bar
        tv.position.copy(target.root.position).setY(target.root.position.y + target.height + 0.62 + Math.sin(t * 5) * 0.015);
        tv.material.opacity = Math.min(1, (seconds - t) * 4);
        if (t < seconds && target.alive) return true;
        this.drop(tv);
        texture.dispose();
        return false;
      },
    });
  }

  // A comic hit: a starburst snapping open where the blow lands and a few speed lines shooting
  // out, gone in a fifth of a second. White for ordinary hits; specials in their own colour.
  private impactFx(at: THREE.Vector3, size: number, color?: number): void {
    const camera = this.ctx.camera;
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const sprite = (map: THREE.Texture) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false }));
      s.renderOrder = 10; // drawn over the bodies, like a comic panel
      s.position.copy(at);
      this.show(s);
      return s;
    };
    const star = sprite(props.impactTexture(color));
    star.material.rotation = Math.random() * Math.PI;
    const count = color === undefined ? 4 : 6;
    const lines = Array.from({ length: count }, (_, i) => {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.6;
      const line = sprite(props.streakTexture());
      line.material.rotation = a;
      return { line, dir: right.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a)) };
    });
    let t = 0;
    const life = color === undefined ? 0.22 : 0.3;
    this.addEffect({
      update: (dt) => {
        t += dt;
        const k = Math.min(1, t / life);
        const open = k < 0.25 ? 1 - (1 - k / 0.25) ** 3 : 1 - 0.25 * ((k - 0.25) / 0.75);
        star.scale.setScalar(size * open * 1.1);
        star.material.opacity = k < 0.55 ? 1 : 1 - (k - 0.55) / 0.45;
        for (const { line, dir } of lines) {
          line.position.copy(at).addScaledVector(dir, size * (0.35 + k * 0.7));
          line.scale.setScalar(size * 0.55 * (1 - k * 0.5));
          line.material.opacity = 1 - k;
        }
        if (k < 1) return true;
        this.drop(star, ...lines.map((l) => l.line));
        return false;
      },
    });
  }

  // Small shapes rising from someone's feet: green plus signs for a heal, twinkles for a cast.
  private risingFx(at: THREE.Vector3, kind: "plus" | "twinkle", color = 0xffffff, count = 5): void {
    const map = kind === "plus" ? props.plusTexture() : props.twinkleTexture(color);
    const bits = Array.from({ length: count }, (_, i) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
      const a = (i / count) * Math.PI * 2;
      const r = 0.18 + Math.random() * 0.12;
      this.show(s);
      return { s, x: Math.cos(a) * r, z: Math.sin(a) * r, delay: i * 0.07, speed: 0.7 + Math.random() * 0.3 };
    });
    let t = 0;
    this.addEffect({
      update: (dt) => {
        t += dt;
        let alive = false;
        for (const b of bits) {
          const k = Math.max(0, Math.min(1, (t - b.delay) / 0.75));
          if (k < 1) alive = true;
          b.s.position.set(at.x + b.x, at.y + 0.15 + k * b.speed, at.z + b.z);
          b.s.scale.setScalar(0.16 * Math.sin(Math.min(1, k * 1.6) * Math.PI * 0.5) * (1 - k * 0.4));
          b.s.material.opacity = k <= 0 ? 0 : k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
        }
        if (alive) return true;
        this.drop(...bits.map((b) => b.s));
        return false;
      },
    });
  }

  // Drops flying out from a point and falling: a lemon's squirt, water, tomato.
  private splashFx(at: THREE.Vector3, color: number, size: number, count: number): void {
    const drops = Array.from({ length: count }, (_, i) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: props.dotTexture(), color, transparent: true, depthWrite: false }));
      this.show(s);
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const out = (0.9 + Math.random() * 0.8) * size;
      return { s, v: new THREE.Vector3(Math.cos(a) * out, 1.4 + Math.random() * 1.2, Math.sin(a) * out), p: at.clone().setY(at.y + 0.3), r: 0.06 + Math.random() * 0.05 };
    });
    let t = 0;
    this.addEffect({
      update: (dt) => {
        t += dt;
        for (const d of drops) {
          d.v.y -= 6 * dt;
          d.p.addScaledVector(d.v, dt);
          d.s.position.copy(d.p);
          d.s.scale.setScalar(d.r * (1 - t * 0.6));
          d.s.material.opacity = Math.max(0, 1 - t / 0.65);
        }
        if (t < 0.65) return true;
        this.drop(...drops.map((d) => d.s));
        return false;
      },
    });
  }

  // A flat splat on the ground that fades: lemon juice, tomato.
  private groundMark(at: THREE.Vector3, color: number, radius: number, seconds: number): void {
    const mark = new THREE.Mesh(new THREE.CircleGeometry(radius, 20), new THREE.MeshBasicMaterial({ map: props.dotTexture(), color, transparent: true, opacity: 0, depthWrite: false }));
    mark.rotation.x = -Math.PI / 2;
    mark.position.copy(at).setY(at.y + 0.03);
    this.show(mark);
    let t = 0;
    this.addEffect({
      update: (dt) => {
        t += dt;
        const grow = Math.min(1, t / 0.12);
        mark.scale.setScalar(0.4 + 0.6 * grow);
        mark.material.opacity = 0.7 * Math.min(1, (seconds - t) / 0.5);
        if (t < seconds) return true;
        this.drop(mark);
        return false;
      },
    });
  }

  // An area special lands: every hex it reaches lights up in its colour, rippling out from the
  // middle (a filled hex with a bright rim that pops in and fades), so you can see what it hit.
  // A blow ("hit") also flashes a starburst in the middle, rolls a shockwave out and throws a
  // couple of puffs in its colour off every hex; a heal ("heal") sends pluses up from every hex
  // instead, gently. `tiles` overrides the round area (the Junk Man's cone).
  private areaBurst(center: Hex, radius: number, color: number, opts: { tiles?: Hex[]; style?: "hit" | "heal"; quiet?: boolean } = {}): void {
    const style = opts.style ?? "hit";
    const hexes = opts.tiles ?? allHexes().filter((h) => distance(h, center) <= radius);
    const light = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.5);
    const pieces = hexes.map((h) => {
      const at = this.ctx.center(h);
      const fill = new THREE.Mesh(new THREE.CircleGeometry(0.5, 6, Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false }));
      const rim = new THREE.Mesh(new THREE.RingGeometry(0.43, 0.55, 6, 1, Math.PI / 2), new THREE.MeshBasicMaterial({ color: light, transparent: true, opacity: 0, depthWrite: false }));
      for (const m of [fill, rim]) {
        m.rotation.x = -Math.PI / 2;
        m.position.copy(at).setY(at.y + 0.035);
        m.renderOrder = 2;
        this.show(m);
      }
      const delay = distance(h, center) * 0.07;
      // what comes off the hex as it lights
      if (!opts.quiet) {
        this.later.push({
          at: this.time + delay,
          fn: () => (style === "heal" ? this.risingFx(at, "plus", 0xffffff, 2) : this.debrisFx(at, color, 3)),
        });
      }
      return { fill, rim, delay };
    });
    const last = Math.max(0, ...pieces.map((p) => p.delay)) + 0.9;
    const peak = style === "heal" ? 0.32 : 0.45;
    let t = 0;
    this.addEffect({
      update: (dt) => {
        t += dt;
        for (const p of pieces) {
          const k = t - p.delay;
          const pop = THREE.MathUtils.clamp(k / 0.14, 0, 1);
          const fade = THREE.MathUtils.clamp((0.9 - k) / 0.45, 0, 1);
          const size = 0.5 + 0.5 * (1 + 2.2 * (pop - 1) ** 3 + 1.2 * (pop - 1) ** 2); // pops a little past full size
          p.fill.scale.setScalar(size);
          p.rim.scale.setScalar(size);
          p.fill.material.opacity = k < 0 ? 0 : peak * fade;
          p.rim.material.opacity = k < 0 ? 0 : 0.95 * fade;
        }
        if (t < last) return true;
        this.drop(...pieces.flatMap((p) => [p.fill, p.rim]));
        return false;
      },
    });
    const middle = this.ctx.center(center);
    if (opts.quiet) return;
    if (style === "hit") {
      this.waveFx(middle, color, 0.9 + radius * 1.05, 0.5);
      this.flashFx(middle.clone().setY(middle.y + 0.45), color, 0.9 + radius * 0.25);
    } else {
      this.waveFx(middle, color, 0.7 + radius * 1.05, 0.8);
    }
    this.risingFx(middle, "twinkle", color, 8);
  }

  // One hex lighting up under something a special does as it passes (the rolling simit, the
  // ball where it hits, the slipper where it lands).
  private hexFlash(hex: Hex, color: number): void {
    this.areaBurst(hex, 0, color, { quiet: true });
  }

  // The hex a point on the board is over (the nearest centre).
  private hexUnder(at: THREE.Vector3): Hex {
    let best = allHexes()[0];
    let bestD = Infinity;
    for (const h of allHexes()) {
      const c = this.ctx.center(h);
      const d = (c.x - at.x) ** 2 + (c.z - at.z) ** 2;
      if (d < bestD) [best, bestD] = [h, d];
    }
    return best;
  }

  // A comic starburst in a special's colour, popping up big and gone in a third of a second.
  private flashFx(at: THREE.Vector3, color: number, size: number): void {
    const star = new THREE.Sprite(new THREE.SpriteMaterial({ map: props.impactTexture(color), transparent: true, depthWrite: false }));
    star.position.copy(at);
    star.material.rotation = Math.random() * Math.PI;
    star.renderOrder = 4;
    this.show(star);
    let t = 0;
    this.addEffect({
      update: (dt) => {
        t += dt;
        const k = Math.min(1, t / 0.34);
        star.scale.setScalar(size * (0.35 + 0.65 * Math.min(1, k / 0.35)));
        star.material.opacity = k < 0.45 ? 1 : 1 - (k - 0.45) / 0.55;
        if (k < 1) return true;
        this.drop(star);
        return false;
      },
    });
  }

  // Puffs in a colour flying up and out of a spot and falling back: what a blow knocks off
  // the ground.
  private debrisFx(at: THREE.Vector3, color: number, count: number): void {
    const bits = Array.from({ length: count }, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: props.puffTexture(), color: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.35), transparent: true, depthWrite: false }));
      this.show(s);
      const a = Math.random() * Math.PI * 2;
      const out = 0.5 + Math.random() * 0.6;
      return { s, p: at.clone().setY(at.y + 0.08), v: new THREE.Vector3(Math.cos(a) * out, 1.6 + Math.random() * 1.1, Math.sin(a) * out), r: 0.12 + Math.random() * 0.08 };
    });
    let t = 0;
    this.addEffect({
      update: (dt) => {
        t += dt;
        for (const b of bits) {
          b.v.y -= 7 * dt;
          b.p.addScaledVector(b.v, dt);
          b.s.position.copy(b.p);
          b.s.scale.setScalar(b.r * (1 + t * 0.8));
          b.s.material.opacity = Math.max(0, 1 - t / 0.6);
        }
        if (t < 0.6) return true;
        this.drop(...bits.map((b) => b.s));
        return false;
      },
    });
  }

  // Where a thrown area special will come down: the hexes round the target, outlined in its
  // colour and pulsing, following the target while it moves, until the thing lands (the
  // returned function takes them away).
  private telegraph(target: Fighter, radius: number, color: number): () => void {
    const outlines: THREE.Mesh[] = [];
    const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false });
    let placed = "";
    const place = () => {
      const hexes = allHexes().filter((h) => distance(h, target.hex) <= radius);
      while (outlines.length < hexes.length) {
        const m = new THREE.Mesh(new THREE.RingGeometry(0.47, 0.53, 6, 1, Math.PI / 2), material);
        m.rotation.x = -Math.PI / 2;
        m.renderOrder = 2;
        this.show(m);
        outlines.push(m);
      }
      outlines.forEach((m, i) => {
        m.visible = i < hexes.length;
        if (i < hexes.length) {
          const at = this.ctx.center(hexes[i]);
          m.position.copy(at).setY(at.y + 0.04);
        }
      });
    };
    let t = 0;
    let done = false;
    this.addEffect({
      update: (dt) => {
        t += dt;
        if (key(target.hex) !== placed) {
          placed = key(target.hex);
          place();
        }
        if (!target.alive || this.winner !== undefined) done = true; // nothing will land there now
        material.opacity = done ? 0 : Math.min(1, t / 0.15) * (0.55 + 0.35 * Math.sin(t * 18));
        if (!done && t < 3) return true;
        for (const m of outlines) {
          this.hide(m);
          m.geometry.dispose();
        }
        material.dispose();
        return false;
      },
    });
    return () => (done = true);
  }

  // The circle a special is cast from: laid at the caster's feet in its colour, turning as it
  // grows, gone once the special goes off.
  private castGlyph(f: Fighter, color: number, seconds: number): void {
    const glyph = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: props.glyphTexture(), color, transparent: true, opacity: 0, depthWrite: false }));
    glyph.rotation.x = -Math.PI / 2;
    glyph.renderOrder = 2;
    this.show(glyph);
    let t = 0;
    this.addEffect({
      update: (dt) => {
        t += dt;
        glyph.position.copy(f.root.position).setY(f.root.position.y + 0.04);
        glyph.rotation.z = t * 2.2;
        const grow = Math.min(1, t / 0.2);
        glyph.scale.setScalar(0.55 + 0.45 * grow + Math.max(0, t - seconds) * 1.5);
        glyph.material.opacity = 0.95 * grow * THREE.MathUtils.clamp((seconds + 0.25 - t) / 0.25, 0, 1);
        if (t < seconds + 0.25 && !f.dead) return true;
        this.drop(glyph);
        return false;
      },
    });
  }

  // A heavy blow cracks the ground: dark cracks running out from it, a few stones flying, and
  // the cracks fading after a second and a half.
  private crackFx(at: THREE.Vector3, size: number): void {
    const cracks = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: props.crackTexture(), transparent: true, opacity: 0, depthWrite: false }));
    cracks.rotation.x = -Math.PI / 2;
    cracks.rotation.z = Math.random() * Math.PI * 2;
    cracks.position.copy(at).setY(at.y + 0.038);
    cracks.renderOrder = 3;
    this.show(cracks);
    const stones = Array.from({ length: 7 }, () => {
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.035 + Math.random() * 0.03, 0), new THREE.MeshStandardMaterial({ color: 0x8f8590, roughness: 0.9, flatShading: true }));
      m.castShadow = true;
      this.show(m);
      const a = Math.random() * Math.PI * 2;
      const out = 0.8 + Math.random() * 0.9;
      return { m, p: at.clone().setY(at.y + 0.05), v: new THREE.Vector3(Math.cos(a) * out, 2 + Math.random() * 1.4, Math.sin(a) * out), spin: new THREE.Vector3(Math.random() * 9, Math.random() * 9, 0) };
    });
    let t = 0;
    this.addEffect({
      update: (dt) => {
        t += dt;
        cracks.material.opacity = Math.min(1, t / 0.06) * THREE.MathUtils.clamp((1.6 - t) / 0.5, 0, 1);
        cracks.scale.setScalar(0.7 + 0.3 * Math.min(1, t / 0.1));
        for (const s of stones) {
          if (s.p.y <= at.y + 0.03 && s.v.y < 0) continue; // landed
          s.v.y -= 9 * dt;
          s.p.addScaledVector(s.v, dt);
          s.p.y = Math.max(at.y + 0.03, s.p.y);
          s.m.position.copy(s.p);
          s.m.rotation.x += s.spin.x * dt;
          s.m.rotation.y += s.spin.y * dt;
        }
        if (t < 1.6) return true;
        this.drop(cracks, ...stones.map((s) => s.m));
        return false;
      },
    });
  }

  // The Caretaker's broom going round: a flat swoosh at ankle height sweeping a full turn
  // round him, with dust kicked up along it.
  private sweepArc(f: Fighter, color: number): void {
    const arc = new THREE.Mesh(new THREE.RingGeometry(0.35, 1.05, 32, 1, 0, Math.PI * 0.7), new THREE.MeshBasicMaterial({ map: props.dotTexture(), color, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    arc.rotation.x = -Math.PI / 2;
    arc.renderOrder = 2;
    this.show(arc);
    let t = 0;
    let puff = 0;
    this.addEffect({
      update: (dt) => {
        t += dt;
        puff -= dt;
        arc.position.copy(f.root.position).setY(f.root.position.y + 0.12);
        arc.rotation.z = -t * 16;
        arc.material.opacity = 0.75 * Math.min(1, t / 0.05) * THREE.MathUtils.clamp((0.42 - t) / 0.15, 0, 1);
        if (puff <= 0 && t < 0.35) {
          puff = 0.06;
          const a = t * 16;
          this.dustFx(f.root.position.clone().add(new THREE.Vector3(Math.cos(a) * 0.75, 0, -Math.sin(a) * 0.75)));
        }
        if (t < 0.42) return true;
        this.drop(arc);
        return false;
      },
    });
  }

  // Grandma's yarn: a thread from each slowed enemy to the next, tangling them for as long as
  // they're slowed.
  private threads(enemies: Fighter[], color: number, seconds: number): void {
    if (enemies.length < 2) return;
    const positions = new Float32Array(enemies.length * 2 * 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const line = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false }));
    line.frustumCulled = false;
    this.ctx.scene.add(line);
    this.shown.add(line);
    let t = 0;
    this.addEffect({
      update: (dt) => {
        t += dt;
        enemies.forEach((e, i) => {
          const next = enemies[(i + 1) % enemies.length];
          const a = e.root.position;
          const b = next.alive && e.alive ? next.root.position : a; // a thread to someone knocked out goes
          positions.set([a.x, a.y + e.height * 0.35, a.z, b.x, b.y + e.height * 0.35, b.z], i * 6);
        });
        geometry.attributes.position.needsUpdate = true;
        (line.material as THREE.LineBasicMaterial).opacity = 0.9 * THREE.MathUtils.clamp((seconds - t) / 0.4, 0, 1);
        if (t < seconds && this.winner === undefined) return true;
        this.hide(line);
        geometry.dispose();
        (line.material as THREE.Material).dispose();
        return false;
      },
    });
  }

  // A small lavender cloud bobbing over someone asleep (the Uncle's lecture), for as long as
  // they're out.
  private sleepCloud(f: Fighter, color: number, seconds: number): void {
    const cloud = new THREE.Sprite(new THREE.SpriteMaterial({ map: props.puffTexture(), color, transparent: true, opacity: 0, depthWrite: false }));
    cloud.renderOrder = 4;
    this.show(cloud);
    let t = 0;
    this.addEffect({
      update: (dt) => {
        t += dt;
        cloud.position.copy(f.root.position).setY(f.root.position.y + f.height * 1.18 + Math.sin(t * 3) * 0.04);
        cloud.scale.setScalar(0.42 + Math.sin(t * 2) * 0.03);
        cloud.material.opacity = f.alive ? 0.9 * Math.min(1, t / 0.2) * THREE.MathUtils.clamp((seconds - t) / 0.3, 0, 1) : 0;
        if (t < seconds && f.alive && this.winner === undefined) return true;
        this.drop(cloud);
        return false;
      },
    });
  }

  // A glowing ring at someone's feet for a while: a buff they carry (the Headman's announcement).
  private buffRing(f: Fighter, color: number, seconds: number): void {
    const ring = props.ring(color, 0.42, 0.5);
    (ring.material as THREE.MeshBasicMaterial).opacity = 0;
    this.show(ring);
    let t = 0;
    this.addEffect({
      update: (dt) => {
        t += dt;
        ring.position.copy(f.root.position).setY(f.root.position.y + 0.035);
        ring.scale.setScalar(1 + Math.sin(t * 5) * 0.04);
        (ring.material as THREE.MeshBasicMaterial).opacity = f.alive ? 0.85 * Math.min(1, t / 0.2) * THREE.MathUtils.clamp((seconds - t) / 0.4, 0, 1) : 0;
        if (t < seconds && f.alive && this.winner === undefined) return true;
        this.drop(ring);
        return false;
      },
    });
  }

  // A ring rolling out across the ground from someone: a shockwave, a splash of water.
  private waveFx(at: THREE.Vector3, color: number, radius: number, seconds: number): void {
    const wave = props.ring(color, 0.86, 1);
    wave.position.copy(at).setY(at.y + 0.04);
    this.show(wave);
    let t = 0;
    this.addEffect({
      update: (dt) => {
        t += dt;
        const k = Math.min(1, t / seconds);
        wave.scale.setScalar(0.25 + (radius - 0.25) * (1 - (1 - k) ** 2));
        (wave.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - k);
        if (k < 1) return true;
        this.drop(wave);
        return false;
      },
    });
  }

  // A tile of glowing coals, flickering, with sparks going up, for `seconds`.
  private emberPatch(at: THREE.Vector3, seconds: number): void {
    const glow = new THREE.Mesh(new THREE.CircleGeometry(0.48, 6), new THREE.MeshBasicMaterial({ map: props.dotTexture(), color: 0xff8a3c, transparent: true, opacity: 0, depthWrite: false }));
    glow.rotation.x = -Math.PI / 2;
    glow.position.copy(at).setY(at.y + 0.035);
    this.show(glow);
    let t = 0;
    let spark = Math.random() * 0.4;
    this.addEffect({
      update: (dt) => {
        t += dt;
        spark -= dt;
        if (spark <= 0 && t < seconds - 0.3) {
          spark = 0.45 + Math.random() * 0.3;
          this.risingFx(at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.5, 0, (Math.random() - 0.5) * 0.5)), "twinkle", 0xffa24a, 2);
        }
        const fadeIn = Math.min(1, t / 0.2);
        const fadeOut = Math.min(1, (seconds - t) / 0.4);
        glow.material.opacity = (0.6 + Math.sin(t * 17 + at.x * 5) * 0.12) * fadeIn * fadeOut;
        if (t < seconds) return true;
        this.drop(glow);
        return false;
      },
    });
  }

  // The Boza Seller's lantern light: a warm glow on the ground two hexes round him, while it heals.
  private lanternAura(f: Fighter, seconds: number): void {
    const light = new THREE.Mesh(new THREE.CircleGeometry(2.3, 32), new THREE.MeshBasicMaterial({ map: props.dotTexture(), color: ABILITY_COLOR.boza, transparent: true, opacity: 0, depthWrite: false }));
    light.rotation.x = -Math.PI / 2;
    this.show(light);
    let t = 0;
    let motes = 0;
    this.addEffect({
      update: (dt) => {
        t += dt;
        motes -= dt;
        light.position.copy(f.root.position).setY(f.root.position.y + 0.03);
        const k = Math.min(1, t / 0.35) * Math.min(1, (seconds - t) / 0.5);
        light.material.opacity = (0.5 + Math.sin(t * 4) * 0.08) * k;
        if (motes <= 0 && t < seconds - 0.4) {
          motes = 0.5;
          this.risingFx(f.root.position, "twinkle", ABILITY_COLOR.boza, 4);
        }
        if (t < seconds && f.alive) return true;
        this.drop(light);
        return false;
      },
    });
  }

  // The Ice Cream Man's twirl: a frosty ribbon going round him and snowflakes flying off.
  private swirlFx(f: Fighter, color: number): void {
    const centre = () => f.root.position.clone().setY(f.root.position.y + f.height * 0.55);
    let angle = f.root.rotation.y;
    let t = 0;
    const point = () => {
      const c = centre();
      return c.add(new THREE.Vector3(Math.sin(angle) * 0.75, Math.sin(t * 9) * 0.05, Math.cos(angle) * 0.75));
    };
    this.trail(() => (f.dead ? undefined : point()), color, 0.1, 0, 0.6);
    this.addEffect({
      update: (dt) => {
        t += dt;
        angle += dt * 13;
        if (t < 0.6) return true;
        return false;
      },
    });
    this.risingFx(f.root.position, "twinkle", color, 8);
  }

  // A faint ring round someone's feet for as long as they stand: an aura (the Water Man's).
  private auraRing(f: Fighter, color: number): void {
    const ring = props.ring(color, 0.95, 1.05);
    (ring.material as THREE.MeshBasicMaterial).opacity = 0;
    this.show(ring);
    let t = Math.random() * 3;
    this.addEffect({
      update: (dt) => {
        t += dt;
        ring.position.copy(f.root.position).setY(f.root.position.y + 0.03);
        (ring.material as THREE.MeshBasicMaterial).opacity = f.alive ? 0.22 + Math.sin(t * 2.2) * 0.08 : 0;
        if (f.alive && this.winner === undefined) return true;
        this.drop(ring);
        return false;
      },
    });
  }

  // A soft puff of dust where someone falls.
  private dustFx(at: THREE.Vector3): void {
    const puffs = Array.from({ length: 7 }, (_, i) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: props.dotTexture(), color: 0xd8ccb8, transparent: true, opacity: 0.7, depthWrite: false }));
      this.show(s);
      const a = (i / 7) * Math.PI * 2;
      return { s, dir: new THREE.Vector3(Math.cos(a), 0, Math.sin(a)) };
    });
    let t = 0;
    this.addEffect({
      update: (dt) => {
        t += dt;
        const k = Math.min(1, t / 0.55);
        for (const p of puffs) {
          p.s.position.copy(at).addScaledVector(p.dir, 0.45 * (1 - (1 - k) ** 2)).setY(at.y + 0.08 + k * 0.1);
          p.s.scale.setScalar(0.16 + k * 0.22);
          p.s.material.opacity = 0.7 * (1 - k);
        }
        if (k < 1) return true;
        this.drop(...puffs.map((p) => p.s));
        return false;
      },
    });
  }

  // Takes finished effect pieces off the stage and frees what only they used: their own
  // material, and a mesh's own shape (sprites share one quad; drawn textures stay cached).
  private show(thing: THREE.Object3D): void {
    this.ctx.scene.add(thing);
    this.shown.add(thing);
  }

  private hide(thing: THREE.Object3D): void {
    this.ctx.scene.remove(thing);
    this.shown.delete(thing);
  }

  // A thrown thing is made for its one flight (new geometry and materials each time): it goes
  // from the scene and from the graphics card. Shared textures stay (the props cache them).
  private discard(thing: THREE.Object3D): void {
    this.hide(thing);
    thing.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) m.dispose();
    });
  }

  private drop(...things: (THREE.Sprite | THREE.Mesh)[]): void {
    for (const thing of things) {
      this.hide(thing);
      (thing.material as THREE.Material).dispose();
      if (!(thing instanceof THREE.Sprite)) thing.geometry.dispose();
    }
  }

  // Where a blow lands: the target's chest, a little toward whoever struck.
  private contact(target: Fighter, source: Fighter): THREE.Vector3 {
    const chest = target.root.position.clone().setY(target.root.position.y + target.height * 0.58);
    const toward = source.root.position.clone().sub(target.root.position).setY(0);
    if (toward.lengthSq() > 1e-4) chest.addScaledVector(toward.normalize(), 0.16);
    return chest;
  }

  // ---- specials -----------------------------------------------------------------------

  private canCast(f: Fighter, target: Fighter): boolean {
    switch (f.def.ability.kind) {
      case "tea":
      case "announce":
      case "shave":
        return true;
      case "tab":
        return this.enemiesOf(f).some((e) => distance(e.hex, f.hex) <= 2);
      case "sweep":
      case "slam":
      case "twirl":
        return this.enemiesOf(f).some((e) => distance(e.hex, f.hex) <= 1);
      case "water":
      case "boza":
        return true;
      default:
        return distance(f.hex, target.hex) <= f.range;
    }
  }

  private cast(f: Fighter, aimed: Fighter): void {
    let target = aimed;
    f.mana = 0;
    f.unit.face(target.root.position);
    const speed = CAST_SPEED;
    f.unit.play("special", speed);
    // the special announces itself: a coloured ring at their feet and sparks rising
    const color = ABILITY_COLOR[f.def.ability.kind] ?? 0xffffff;
    this.risingFx(f.root.position, "twinkle", color, 6);
    this.sfx("cast", f.root.position);
    const release = Math.min(f.release.special / speed, 1.1);
    const end = Math.min(f.unit.duration("special") / speed, release + 0.7);
    this.castGlyph(f, color, release);
    this.ctx.overlay.shout(f, tx(f.def.ability.name));
    f.action = {
      release,
      end,
      fired: false,
      casting: true,
      fire: () => {
        if (f.dead) return;
        if (!target.alive) {
          // the one it wound up at fell meanwhile: it goes off at the nearest one instead
          const instead = this.nearest(f);
          if (!instead) return;
          target = instead;
          f.unit.face(target.root.position);
        }
        f.unit.freeze(0.12); // the caster holds the pose as it goes off
        this.ctx.shake?.(0.05);
        const voice = ABILITY_SOUND[f.def.ability.kind];
        if (voice) this.sfx(voice, f.root.position);
        const thrown = ABILITY_LENDS[f.def.ability.kind];
        if (thrown) f.unit.lend(thrown, 1.4);
        this.ability(f, target);
        this.itemsAfterCast(f);
        this.vendorsShout(f);
      },
    };
  }

  // Street Vendors: one calls out and the others, hearing it, gain mana.
  private vendorsShout(f: Fighter): void {
    if (!f.has("seyyar")) return;
    const amount = this.trait(f.side, "seyyar");
    if (!amount) return;
    for (const ally of this.alliesOf(f)) {
      if (ally === f || !ally.has("seyyar")) continue;
      this.gainMana(ally, amount);
      this.risingFx(ally.root.position, "twinkle", SEYYAR, 3);
    }
  }

  private ability(f: Fighter, target: Fighter): void {
    const value = f.def.ability.value * STAR_DAMAGE[f.star] * f.abilityMult; // items add to what a special does
    const enemiesNear = (hex: Hex, radius: number) => this.enemiesOf(f).filter((e) => distance(e.hex, hex) <= radius);
    switch (f.def.ability.kind) {
      case "slipper": {
        const slipper = props.slipper(0.3);
        this.trail(() => (slipper.parent ? slipper.position.clone() : undefined), 0xe0787a, 0.07, 0, 1.2);
        return this.throw(f, slipper, target, "RightHand", 0.6, () => {
          this.hexFlash(target.hex, ABILITY_COLOR.slipper);
          this.sfx("slipper", target.root.position);
          this.hit(f, target, value, true);
          this.stun(target, 1.5);
          this.ctx.shake?.(0.08);
        });
      }
      case "simit":
        return this.rollSimit(f, target, value);
      case "ball":
        return this.bounce(f, target, value, 3, new Set());
      case "tea": {
        const hurt = this.alliesOf(f).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp).slice(0, 2);
        for (const ally of hurt) {
          this.throw(f, props.tea(), ally, "RightHand", 0.8, () => {
            this.heal(ally, value, f);
            this.buffRing(ally, ABILITY_COLOR.tea, 1.2); // a warm green ring as the tea goes down
          });
        }
        return;
      }
      case "remote":
        this.staticOn(target, 2);
        this.hit(f, target, value, true);
        return this.stun(target, 2);
      case "tab": {
        this.areaBurst(f.hex, 2, ABILITY_COLOR.tab);
        for (const e of enemiesNear(f.hex, 2)) {
          e.taunt = { by: f, until: this.time + 3 };
          e.target = f;
          this.ctx.overlay.float(e.root.position.clone().setY(e.height * 1.1), "!", "status");
        }
        f.shield = value;
        f.shieldUntil = this.time + 4;
        f.healed += value; // shields count with healing in the report
        this.risingFx(f.root.position, "twinkle", 0xe3da98, 6);
        if (!f.tabPaid) {
          f.tabPaid = true;
          this.ctx.gold(f.side, 1, f.root.position.clone().setY(f.height * 1.3));
        }
        return;
      }
      case "rumour": {
        const landing = this.telegraph(target, 1, ABILITY_COLOR.rumour);
        return this.throw(f, props.projectile("seed"), target, "RightHand", 0.4, () => {
          landing();
          this.areaBurst(target.hex, 1, ABILITY_COLOR.rumour);
          for (const e of enemiesNear(target.hex, 1)) {
            this.hit(f, e, value, true);
            e.exposed = { amount: 0.3, until: this.time + 4 };
            this.ctx.overlay.float(e.root.position.clone().setY(e.height * 1.25), tx({ en: "psst!", tr: "pışt!" }), "status");
          }
        });
      }
      case "shave":
        return this.shave(f, value);
      case "yarn": {
        const ball = props.yarnBall(0.12);
        // the thread it unrolls on its way
        this.trail(() => (ball.parent ? ball.position.clone() : undefined), 0xb7a2c9, 0.015, 0, 1.4);
        const landing = this.telegraph(target, 1, ABILITY_COLOR.yarn);
        return this.throw(f, ball, target, "RightHand", 0.9, () => {
          landing();
          this.areaBurst(target.hex, 1, ABILITY_COLOR.yarn);
          this.splashFx(target.root.position, ABILITY_COLOR.yarn, 0.8, 10);
          const caught = enemiesNear(target.hex, 1);
          for (const e of caught) {
            this.hit(f, e, value, true);
            e.slow = { amount: 0.4, until: this.time + 3 };
          }
          this.threads(caught.filter((e) => e.alive), ABILITY_COLOR.yarn, 3); // tangled together while slowed
        });
      }
      case "sweep":
        this.areaBurst(f.hex, 1, ABILITY_COLOR.sweep);
        this.sweepArc(f, ABILITY_COLOR.sweep);
        for (const e of enemiesNear(f.hex, 1)) {
          this.hit(f, e, value, true);
          this.stun(e, 1);
        }
        return;
      case "lecture":
        this.areaBurst(target.hex, 1, ABILITY_COLOR.lecture);
        for (const e of enemiesNear(target.hex, 1)) {
          this.hit(f, e, value, true);
          this.stun(e, 2);
          this.sleepCloud(e, ABILITY_COLOR.lecture, 2);
          this.ctx.overlay.float(e.root.position.clone().setY(e.height * 1.3), "Zzz", "status");
        }
        return;
      case "lemon": {
        const fruit = props.lemon();
        this.trail(() => (fruit.parent ? fruit.position.clone() : undefined), ABILITY_COLOR.lemon, 0.05, 0, 1.2);
        const landing = this.telegraph(target, 1, ABILITY_COLOR.lemon);
        return this.throw(f, fruit, target, "RightHand", 0.7, () => {
          landing();
          this.sfx("slipper", target.root.position);
          this.splashFx(target.root.position, ABILITY_COLOR.lemon, 1, 14);
          this.groundMark(target.root.position, ABILITY_COLOR.lemon, 0.95, 1.2);
          this.areaBurst(target.hex, 1, ABILITY_COLOR.lemon);
          for (const e of enemiesNear(target.hex, 1)) {
            this.hit(f, e, value, true);
            e.slow = { amount: 0.3, until: this.time + 2.5 };
          }
        });
      }
      case "water": {
        this.waveFx(f.root.position, ABILITY_COLOR.water, 2.3, 0.6);
        this.areaBurst(f.hex, 2, ABILITY_COLOR.water, { style: "heal" });
        this.splashFx(f.root.position.clone().setY(f.root.position.y + f.height * 0.7), 0x8fd0e8, 0.9, 18);
        for (const ally of this.alliesOf(f).filter((a) => distance(a.hex, f.hex) <= 2)) {
          this.heal(ally, value, f);
          if (ally !== f) this.gainMana(ally, 15);
        }
        return;
      }
      case "coals": {
        const lumps = props.coals();
        const landing = this.telegraph(target, 1, ABILITY_COLOR.coals);
        return this.throw(f, lumps, target, "RightHand", 0.8, () => {
          landing();
          this.areaBurst(target.hex, 1, ABILITY_COLOR.coals);
          const tiles = [target.hex, ...neighbours(target.hex)];
          const burning = new Set(tiles.map(key));
          for (const h of tiles) this.emberPatch(this.ctx.center(h), 3);
          this.sfx("hit-soft", target.root.position);
          // half a second at a time for three seconds, whoever stands on the coals then
          for (let i = 1; i <= 6; i++) {
            this.later.push({
              at: this.time + i * 0.5,
              fn: () => {
                if (f.dead && i > 1) return;
                for (const e of this.enemiesOf(f)) if (burning.has(key(e.hex))) this.hit(f, e, value * 0.5, true, { item: true, quiet: true });
              },
            });
          }
        });
      }
      case "tomato": {
        const crate = props.tomatoCrate();
        const landing = this.telegraph(target, 1, ABILITY_COLOR.tomato);
        return this.throw(f, crate, target, "RightHand", 0.9, () => {
          landing();
          this.sfx("slipper", target.root.position);
          this.ctx.shake?.(0.06);
          this.splashFx(target.root.position.clone().setY(target.root.position.y + 0.4), ABILITY_COLOR.tomato, 1.2, 20);
          this.areaBurst(target.hex, 1, ABILITY_COLOR.tomato);
          for (const e of enemiesNear(target.hex, 1)) {
            this.hit(f, e, value, true);
            e.weak = { amount: 0.25, until: this.time + 3 };
            this.groundMark(e.root.position, ABILITY_COLOR.tomato, 0.42, 3);
          }
        });
      }
      case "slam":
        this.ctx.shake?.(0.14);
        this.waveFx(f.root.position, ABILITY_COLOR.slam, 1.5, 0.45);
        this.dustFx(f.root.position);
        this.areaBurst(f.hex, 1, ABILITY_COLOR.slam);
        this.crackFx(f.root.position, 2.2);
        for (const e of enemiesNear(f.hex, 1)) {
          this.hit(f, e, value, true);
          this.stun(e, 1.5);
        }
        return;
      case "loudspeaker": {
        this.soundWaves(f, ABILITY_COLOR.loudspeaker, 1.7);
        const ahead = target.root.position.clone().sub(f.root.position).setY(0).normalize();
        // the cone it fills, lit hex by hex
        const from = this.ctx.center(f.hex);
        const cone = allHexes().filter((h) => {
          const d = distance(f.hex, h);
          if (d < 1 || d > 3) return false;
          return d === 1 || this.ctx.center(h).sub(from).setY(0).normalize().dot(ahead) >= Math.cos((40 * Math.PI) / 180);
        });
        this.areaBurst(f.hex, 3, ABILITY_COLOR.loudspeaker, { tiles: cone });
        for (const e of this.enemiesOf(f)) {
          const d = distance(f.hex, e.hex);
          if (d > 3) continue;
          const to = e.root.position.clone().sub(f.root.position).setY(0).normalize();
          if (d > 1 && to.dot(ahead) < Math.cos((40 * Math.PI) / 180)) continue; // outside the cone
          this.hit(f, e, value, true);
          e.mana = Math.max(0, e.mana - 30);
        }
        return;
      }
      case "boza": {
        const total = value * (this.ctx.night ? 1.5 : 1);
        this.lanternAura(f, 4);
        this.areaBurst(f.hex, 2, ABILITY_COLOR.boza, { style: "heal" });
        for (let i = 1; i <= 4; i++) {
          this.later.push({
            at: this.time + i,
            fn: () => {
              if (f.dead || this.winner !== undefined) return;
              for (const ally of this.alliesOf(f)) if (distance(ally.hex, f.hex) <= 2) this.heal(ally, total / 4, f);
            },
          });
        }
        return;
      }
      case "twirl": {
        this.swirlFx(f, ABILITY_COLOR.twirl);
        this.areaBurst(f.hex, 1, ABILITY_COLOR.twirl);
        let stolen = 0;
        for (const e of enemiesNear(f.hex, 1)) {
          this.hit(f, e, value, true);
          e.slow = { amount: 0.4, until: this.time + 2.5 };
          const take = Math.min(25, e.mana);
          e.mana -= take;
          stolen += take;
        }
        f.mana = Math.min(f.maxMana, f.mana + stolen); // the special has already been paid for
        return;
      }
      case "announce": {
        this.soundWaves(f, 0x4fb3d9);
        const amount = f.def.ability.value * (f.star === 1 ? 1 : f.star === 2 ? 1.35 : 1.8) * f.abilityMult;
        for (const ally of this.alliesOf(f)) {
          ally.buffs.push({ amount, until: this.time + 5 });
          this.risingFx(ally.root.position, "twinkle", 0x4fb3d9, 4);
          this.buffRing(ally, 0x4fb3d9, 5); // as long as the faster attacks last
        }
        return;
      }
    }
  }

  // A giant simit rolls from the Simit Seller through the target and on, hitting everyone
  // it passes.
  private rollSimit(f: Fighter, target: Fighter, value: number): void {
    const simit = props.bigSimit();
    const start = f.root.position.clone().setY(f.root.position.y + 0.26);
    const direction = target.root.position.clone().sub(f.root.position).setY(0).normalize();
    simit.position.copy(start);
    simit.rotation.y = Math.atan2(direction.x, direction.z) + Math.PI / 2;
    this.show(simit);
    const hit = new Set<Fighter>();
    let travelled = 0;
    let crossed = "";
    this.addEffect({
      update: (dt) => {
        const step = dt * 6;
        travelled += step;
        simit.position.addScaledVector(direction, step);
        simit.rotateZ(-step / 0.24);
        // each hex it rolls onto lights up
        const under = this.hexUnder(simit.position);
        if (key(under) !== crossed && this.ctx.center(under).setY(0).distanceTo(simit.position.clone().setY(0)) < 0.6) {
          crossed = key(under);
          this.hexFlash(under, ABILITY_COLOR.simit);
        }
        for (const e of this.enemiesOf(f)) {
          if (hit.has(e)) continue;
          const d = e.root.position.clone().setY(0).distanceTo(simit.position.clone().setY(0));
          if (d < 0.55) {
            hit.add(e);
            this.hit(f, e, value, true);
          }
        }
        if (travelled < 6.5) return true;
        this.discard(simit);
        return false;
      },
    });
  }

  private bounce(f: Fighter, target: Fighter, value: number, left: number, hit: Set<Fighter>): void {
    hit.add(target);
    const ball = props.bigBall();
    this.trail(() => (ball.parent ? ball.position.clone() : undefined), 0xfffaf0, 0.06, 0, 1);
    this.throw(f, ball, target, f.def.specialBone ?? "RightFoot", 0.5, () => {
      this.hexFlash(target.hex, ABILITY_COLOR.ball);
      this.hit(f, target, value, true);
      const next = this.enemiesOf(f)
        .filter((e) => !hit.has(e) && distance(e.hex, target.hex) <= 3)
        .sort((a, b) => distance(a.hex, target.hex) - distance(b.hex, target.hex))[0];
      if (left > 1 && next) {
        // the ball flies on from where it hit
        hit.add(next);
        const from = target.root.position.clone().setY(target.root.position.y + target.height * 0.6);
        this.flyFrom(from, props.bigBall(), next, 0.6, () => {
          this.hexFlash(next.hex, ABILITY_COLOR.ball);
          this.hit(f, next, value, true);
          const third = this.enemiesOf(f)
            .filter((e) => !hit.has(e) && distance(e.hex, next.hex) <= 3)
            .sort((a, b) => distance(a.hex, next.hex) - distance(b.hex, next.hex))[0];
          if (left > 2 && third) {
            hit.add(third);
            this.flyFrom(next.root.position.clone().setY(next.root.position.y + next.height * 0.6), props.bigBall(), third, 0.6, () => {
              this.hexFlash(third.hex, ABILITY_COLOR.ball);
              this.hit(f, third, value, true);
            });
          }
        });
      }
    });
  }

  private flyFrom(from: THREE.Vector3, thing: THREE.Object3D, target: Fighter, arc: number, onHit: () => void): void {
    this.show(thing);
    thing.position.copy(from);
    let t = 0;
    const chest = () => target.root.position.clone().setY(target.root.position.y + target.height * 0.6);
    const seconds = Math.max(0.25, from.distanceTo(chest()) / PROJECTILE_SPEED);
    this.addEffect({
      update: (dt) => {
        t = Math.min(1, t + dt / seconds);
        thing.position.lerpVectors(from, chest(), t);
        thing.position.y += arc * 4 * t * (1 - t);
        thing.rotation.x += dt * 12;
        if (t < 1) return true;
        this.discard(thing);
        if (target.alive) onHit();
        return false;
      },
    });
  }

  // The Barber leaps next to the weakest enemy and strikes.
  private shave(f: Fighter, value: number): void {
    // the weakest enemy within a short leap (3 hexes), or the weakest anywhere if none is close
    const enemies = this.enemiesOf(f);
    const close = enemies.filter((e) => distance(e.hex, f.hex) <= 3);
    const victim = (close.length ? close : enemies).sort((a, b) => a.hp - b.hp)[0];
    if (!victim) return;
    const spot = neighbours(victim.hex)
      .filter((h) => !this.occupied.has(key(h)))
      .sort((a, b) => distance(a, f.hex) - distance(b, f.hex))[0];
    const strike = () => {
      if (f.dead || victim.dead) return;
      f.unit.face(victim.root.position);
      f.unit.play("attack", 1.6);
      f.unit.strike(0.12, 0.3);
      this.swoosh(f, "RightHand", 0.12, 0xf4f1ea);
      this.hit(f, victim, value, true);
      f.target = victim;
      // a splash of cologne after the shave: a shield while the victim's friends turn on him
      f.shield = Math.max(f.shield, Math.round(value * 0.5));
      f.shieldUntil = this.time + 3;
    };
    if (!spot || distance(f.hex, victim.hex) <= 1) return strike();
    this.moveTo(f, spot, 0.9, 0.45, strike);
  }

  // The fight is over: anything still on its way (a heal's pluses, a thrown slipper, a spark)
  // goes too, without its effect playing out.
  dispose(): void {
    for (const f of this.fighters) this.ctx.overlay.untrack(f);
    for (const thing of [...this.shown]) {
      if (thing instanceof THREE.Sprite) this.drop(thing);
      else this.discard(thing);
    }
    this.shown.clear();
    this.effects.length = 0;
  }
}
