// Headless fights for balancing: the game's own Combat (rules, AI, traits, specials, thrown
// things in flight), with stand-in units (no models or animation), a stubbed canvas, and the
// board's real tile positions. Nothing is drawn; a fight runs in a few milliseconds.
//
//   node tools/balance/sim.ts duels [reps]     every ★1 pair, 1 v 1, both ways round
//   node tools/balance/sim.ts mirrors [reps]   3 copies v 3 copies, every pair
//   node tools/balance/sim.ts teams [fights]   random teams of equal gold value, per unit
//   node tools/balance/sim.ts traits [fights]  each trait level on and off, the difference
//   node tools/balance/sim.ts all              the three, in short

import * as THREE from "three";

// ---- stubs: the bits of a browser the fight code touches -----------------------------------

const noop = () => {};
const ctx2d: unknown = new Proxy(
  {},
  {
    get: (_target, name) => {
      if (name === "createImageData") return (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) });
      if (name === "createLinearGradient" || name === "createRadialGradient") return () => ({ addColorStop: noop });
      if (name === "measureText") return () => ({ width: 0 });
      return noop;
    },
    set: () => true,
  },
);
Object.assign(globalThis, {
  document: { documentElement: {}, createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx2d }) },
});

console.warn = noop; // the props' geometry notes, made for nobody to see here
const cast = await import("../../src/game/cast.ts");
const { CAST, UNIT, traitCounts, traitLevel } = cast;
const { Combat } = await import("../../src/game/combat.ts");
const { mirror } = await import("../../src/game/hex.ts");
type Hex = { col: number; row: number };
type UnitDef = (typeof CAST)[number];

// A character with no body: it only keeps the facing and the clip name the fight looks at.
class FakeUnit {
  readonly root = new THREE.Group();
  readonly body = new THREE.Group();
  readonly height: number;
  dead = false;
  clip = "idle";
  constructor(height: number) {
    this.height = height;
    this.root.add(this.body);
  }
  play(name: string) {
    if (this.dead && name !== "death") return undefined;
    this.clip = name;
    if (name === "death") this.dead = true;
    return {};
  }
  face(p: THREE.Vector3) {
    const dx = p.x - this.root.position.x;
    const dz = p.z - this.root.position.z;
    if (dx * dx + dz * dz > 1e-6) this.root.rotation.y = Math.atan2(dx, dz);
  }
  has(name: string) {
    return name === "attack" || name === "attack2" || name === "special";
  }
  duration(name: string) {
    return name === "special" ? 2 : 1.2;
  }
  bone() {
    return undefined;
  }
  strike = noop;
  freeze = noop;
  fade = noop;
  lend = noop;
  update = noop;
  revive = noop;
}

// the board's tile centres (see Board): pointy-top hexes in offset rows
const HEX = 0.62;
const WIDTH = Math.sqrt(3) * HEX;
const center = (h: Hex) =>
  new THREE.Vector3(
    WIDTH * (h.col + 0.5 * (h.row & 1)) - (WIDTH * 6.5) / 2,
    0,
    1.5 * HEX * h.row - (1.5 * HEX * 5) / 2,
  );

const overlay = new Proxy({}, { get: () => noop });
const context = () => ({
  scene: new THREE.Scene(),
  camera: new THREE.PerspectiveCamera(),
  overlay,
  center,
  gold: noop,
  shake: noop,
  sound: noop,
});

// typical moments in the clips (the real ones are measured from each model)
const RELEASE = { attack: 0.45, attack2: 0.5, attack2Bone: "RightHand", special: 0.7 };

export interface Member {
  id: string;
  star: 1 | 2 | 3;
  hex?: Hex;
  items?: string[]; // item ids (src/game/items.ts)
  def?: UnitDef; // a unit from outside the cast (a threat, src/game/threats.ts)
}

// Front row for melee, back rows for range, filled from the middle out, as a player would.
const COLUMNS = [3, 2, 4, 1, 5, 0, 6];
function place(team: Member[]): (Member & { hex: Hex })[] {
  const free = new Set<string>();
  for (const row of [3, 4, 5]) for (const col of COLUMNS) free.add(`${col},${row}`);
  const take = (rows: number[]) => {
    for (const row of rows)
      for (const col of COLUMNS)
        if (free.has(`${col},${row}`)) {
          free.delete(`${col},${row}`);
          return { col, row };
        }
    throw new Error("board full");
  };
  return team.map((m) => ({ ...m, hex: m.hex ?? take((m.def ?? UNIT[m.id]).range === 1 ? [3, 4, 5] : [5, 4, 3]) }));
}

export interface Result {
  winner: 0 | 1 | "draw";
  policed: boolean; // the time ran out: the police ended it (a draw)
  time: number;
  dealt: number[][]; // per side, per member
  alive: number[]; // survivors per side
}

// `prepare` gets the fight before it starts (the tests make it last, or hand out items).
export function fight(
  a: Member[],
  b: Member[],
  limit = 60,
  prepare?: (combat: InstanceType<typeof Combat>) => void,
): Result {
  const specs = [
    ...place(a).map((m) => ({
      def: m.def ?? UNIT[m.id],
      star: m.star,
      side: 0 as const,
      hex: m.hex,
      unit: new FakeUnit((m.def ?? UNIT[m.id]).height),
      release: RELEASE,
      items: m.items,
    })),
    ...place(b).map((m) => ({
      def: m.def ?? UNIT[m.id],
      star: m.star,
      side: 1 as const,
      hex: mirror(m.hex),
      unit: new FakeUnit((m.def ?? UNIT[m.id]).height),
      release: RELEASE,
      items: m.items,
    })),
  ];
  // biome-ignore lint: the stand-ins only have what the fight uses
  const combat = new Combat(specs as never, context() as never);
  prepare?.(combat);
  const dt = 1 / 30;
  for (let i = 0; i < limit / dt && combat.winner === undefined; i++) combat.update(dt);
  const fighters = combat.fighters;
  return {
    winner: combat.winner ?? "draw",
    policed: combat.policed,
    time: combat.time,
    dealt: [0, 1].map((side) => fighters.filter((f) => f.side === side).map((f) => Math.round(f.dealt))),
    alive: [0, 1].map((side) => fighters.filter((f) => f.side === side && f.alive).length),
  };
}

// ---- experiments --------------------------------------------------------------------------

const pct = (x: number) => `${Math.round(x * 100)}%`.padStart(4);
const byCost = (cost: number) => CAST.filter((c: UnitDef) => c.cost === cost);

// Every pair of ★1 characters, one each, both ways round: the share of wins (draws half).
export function duels(reps = 20, size = 1): Map<string, Map<string, number>> {
  const table = new Map<string, Map<string, number>>();
  for (const a of CAST) {
    const row = new Map<string, number>();
    for (const b of CAST) {
      if (a.id === b.id) continue;
      let score = 0;
      for (let r = 0; r < reps; r++) {
        const team = (id: string) => Array.from({ length: size }, () => ({ id, star: 1 as const }));
        const one = fight(team(a.id), team(b.id));
        const two = fight(team(b.id), team(a.id));
        score +=
          (one.winner === 0 ? 1 : one.winner === "draw" ? 0.5 : 0) +
          (two.winner === 1 ? 1 : two.winner === "draw" ? 0.5 : 0);
      }
      row.set(b.id, score / (reps * 2));
    }
    table.set(a.id, row);
  }
  return table;
}

function printDuels(table: Map<string, Map<string, number>>, title: string): void {
  console.log(`\n${title}: share of wins, against the same cost / against everyone`);
  for (const cost of [1, 2, 3, 4]) {
    for (const a of byCost(cost)) {
      const row = table.get(a.id)!;
      const same = byCost(cost)
        .filter((b: UnitDef) => b.id !== a.id)
        .map((b: UnitDef) => row.get(b.id)!);
      const all = [...row.values()];
      const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN);
      console.log(
        `  ₺${cost} ${a.id.padEnd(10)} same cost ${same.length ? pct(avg(same)) : "  - "}   all ${pct(avg(all))}`,
      );
    }
  }
}

// Random teams of the same gold value; a character's share of wins on the teams it's in, and
// what share of its team's damage it dealt, against the average.
export function teams(fights = 2000, small = false): void {
  const copies = [0, 1, 3, 9];
  const value = (t: Member[]) => t.reduce((s, m) => s + UNIT[m.id].cost * copies[m.star], 0);
  const random = (size: number, target: number): Member[] => {
    for (;;) {
      const t: Member[] = Array.from({ length: size }, () => {
        const def = CAST[Math.floor(Math.random() * CAST.length)];
        return { id: def.id, star: Math.random() < 0.3 ? 2 : 1 };
      });
      if (Math.abs(value(t) - target) <= 1) return t;
    }
  };
  const stats = new Map<string, { n: number; wins: number; share: number }>();
  const stars = new Map<number, { n: number; wins: number }>();
  const traits = new Map<string, { n: number; wins: number }>();
  let draws = 0;
  let time = 0;
  for (let i = 0; i < fights; i++) {
    const size = small ? 2 + Math.floor(Math.random() * 2) : 4 + Math.floor(Math.random() * 4); // 2–3 early, 4–7 later
    const target = Math.round(size * (1.9 + Math.random() * 1.2));
    const a = random(size, target);
    const b = random(size, target);
    const r = fight(a, b);
    time += r.time;
    if (r.winner === "draw") draws++;
    for (const [side, team] of [a, b].entries()) {
      const total = r.dealt[side].reduce((s, x) => s + x, 0) || 1;
      const won = r.winner === side ? 1 : r.winner === "draw" ? 0.5 : 0;
      // a team's ★2s, and its active traits (by level)
      const twos = team.filter((m) => m.star === 2).length;
      const st = stars.get(twos) ?? { n: 0, wins: 0 };
      stars.set(twos, { n: st.n + 1, wins: st.wins + won });
      const counts = traitCounts(team.map((m) => m.id));
      for (const [trait, count] of Object.entries(counts)) {
        const level = traitLevel(trait as never, count ?? 0);
        if (!level) continue;
        const k = `${trait} ${level}`;
        const t = traits.get(k) ?? { n: 0, wins: 0 };
        traits.set(k, { n: t.n + 1, wins: t.wins + won });
      }
      team.forEach((m, k) => {
        const s = stats.get(m.id) ?? { n: 0, wins: 0, share: 0 };
        s.n++;
        s.wins += won;
        // its share of its team's damage, per gold it's worth
        s.share += r.dealt[side][k] / total / ((UNIT[m.id].cost * copies[m.star]) / value(team));
        stats.set(m.id, s);
      });
    }
  }
  console.log(
    `\nRandom ${small ? "small " : ""}teams of equal value (${fights} fights, ${pct(draws / fights)} draws, ${(time / fights).toFixed(1)} s a fight)`,
  );
  console.log("  win share when on a team · damage per gold vs the team's (1.0 = fair)");
  for (const cost of [1, 2, 3, 4])
    for (const a of byCost(cost)) {
      const s = stats.get(a.id)!;
      console.log(`  ₺${cost} ${a.id.padEnd(10)} ${pct(s.wins / s.n)}   ${(s.share / s.n).toFixed(2)}`);
    }
  console.log("  teams by how many ★2s they have (same gold): win share");
  for (const [k, s] of [...stars].sort((x, y) => x[0] - y[0]))
    if (s.n > 50) console.log(`    ${k} ★2: ${pct(s.wins / s.n)} (${s.n})`);
  console.log("  teams with a trait active, by level: win share");
  for (const [k, s] of [...traits].sort())
    if (s.n > 50) console.log(`    ${k.padEnd(15)} ${pct(s.wins / s.n)} (${s.n})`);
}

// What each trait is worth on its own: teams that reach a trait level against random teams of
// the same gold, once with the trait working and once with it switched off. The difference is
// the trait's own effect, with who is on the team taken out of it.
export function traitEffects(fights = 600): void {
  const { TRAITS } = cast;
  const copies = [0, 1, 3, 9];
  const value = (t: Member[]) => t.reduce((s, m) => s + UNIT[m.id].cost * copies[m.star], 0);
  console.log(`\nTraits on their own (${fights} fights each way): win share with it, without it, difference`);
  for (const [id, def] of Object.entries(TRAITS) as [string, { breakpoints: number[]; values: number[] }][]) {
    if (id === "esnaf") continue; // gold, not fighting
    const members = CAST.filter((c: UnitDef) => (c.traits as string[]).includes(id));
    def.breakpoints.forEach((need, k) => {
      if (members.length < need) return;
      const run = (on: boolean) => {
        const saved = def.values.slice();
        if (!on) def.values = def.values.map(() => 0);
        let score = 0;
        for (let i = 0; i < fights; i++) {
          const picked = [...members]
            .sort(() => Math.random() - 0.5)
            .slice(0, need)
            .map((c: UnitDef) => ({ id: c.id, star: 1 as const }));
          const size = Math.max(need + 1, 5);
          const a: Member[] = [...picked];
          while (a.length < size) {
            const c = CAST[Math.floor(Math.random() * CAST.length)];
            if (!(c.traits as string[]).includes(id)) a.push({ id: c.id, star: 1 });
          }
          const target = value(a);
          let b: Member[];
          do
            b = Array.from({ length: size }, () => ({
              id: CAST[Math.floor(Math.random() * CAST.length)].id,
              star: 1 as const,
            }));
          while (Math.abs(value(b) - target) > 1);
          const r = fight(a, b);
          score += r.winner === 0 ? 1 : r.winner === "draw" ? 0.5 : 0;
        }
        def.values = saved;
        return score / fights;
      };
      const on = run(true);
      const off = run(false);
      console.log(
        `  ${`${id} ${k + 1} (${need})`.padEnd(18)} ${pct(on)} ${pct(off)}  ${on - off >= 0 ? "+" : ""}${Math.round((on - off) * 100)}`,
      );
    });
  }
}

// Where each character's damage comes from: its special or its basic attacks, and how much
// damage it takes for its team (for tagging roles: tank, skill, attack).
export function roles(fights = 1500): void {
  const sums = new Map<string, { dealt: number; special: number; taken: number; healed: number; n: number }>();
  for (let i = 0; i < fights; i++) {
    const size = 5;
    const pick = () =>
      Array.from({ length: size }, () => ({ id: CAST[Math.floor(Math.random() * CAST.length)].id, star: 1 as const }));
    const specs = fightDetail(pick(), pick());
    for (const f of specs) {
      const s = sums.get(f.id) ?? { dealt: 0, special: 0, taken: 0, healed: 0, n: 0 };
      s.dealt += f.dealt;
      s.special += f.special;
      s.taken += f.taken;
      s.healed += f.healed;
      s.n++;
      sums.set(f.id, s);
    }
  }
  console.log("\nWhere damage comes from (5 v 5, ★1): share from the special · damage taken a fight · healing a fight");
  for (const c of CAST) {
    const s = sums.get(c.id)!;
    console.log(
      `  ₺${c.cost} ${c.id.padEnd(10)} special ${pct(s.special / Math.max(1, s.dealt))}   taken ${Math.round(s.taken / s.n)}   healed ${Math.round(s.healed / s.n)}`,
    );
  }
}

// One fight, with what every fighter did.
function fightDetail(
  a: Member[],
  b: Member[],
): { id: string; dealt: number; special: number; taken: number; healed: number }[] {
  const specs = [
    ...place(a).map((m) => ({
      def: m.def ?? UNIT[m.id],
      star: m.star,
      side: 0 as const,
      hex: m.hex,
      unit: new FakeUnit((m.def ?? UNIT[m.id]).height),
      release: RELEASE,
      items: m.items,
    })),
    ...place(b).map((m) => ({
      def: m.def ?? UNIT[m.id],
      star: m.star,
      side: 1 as const,
      hex: mirror(m.hex),
      unit: new FakeUnit((m.def ?? UNIT[m.id]).height),
      release: RELEASE,
      items: m.items,
    })),
  ];
  const combat = new Combat(specs as never, context() as never);
  for (let i = 0; i < 60 * 30 && combat.winner === undefined; i++) combat.update(1 / 30);
  return combat.fighters.map(
    (f: { def: UnitDef; dealt: number; dealtBySpecial: number; taken: number; healed: number }) => ({
      id: f.def.id,
      dealt: f.dealt,
      special: f.dealtBySpecial,
      taken: f.taken,
      healed: f.healed,
    }),
  );
}

// Fight lengths and draws at a few sizes, mirror matches of random teams.
export function pace(fights = 300): void {
  for (const size of [3, 5, 7]) {
    let time = 0;
    let draws = 0;
    for (let i = 0; i < fights; i++) {
      const t = Array.from({ length: size }, () => ({
        id: CAST[Math.floor(Math.random() * CAST.length)].id,
        star: 1 as const,
      }));
      const u = Array.from({ length: size }, () => ({
        id: CAST[Math.floor(Math.random() * CAST.length)].id,
        star: 1 as const,
      }));
      const r = fight(t, u);
      time += r.time;
      if (r.winner === "draw") draws++;
    }
    console.log(`  ${size} v ${size}: ${(time / fights).toFixed(1)} s a fight, ${pct(draws / fights)} draws`);
  }
}

if (import.meta.main) {
  const [what = "all", n] = process.argv.slice(2);
  const started = Date.now();
  if (what === "duels" || what === "all") printDuels(duels(n ? Number(n) : what === "all" ? 8 : 20), "Duels, 1 v 1");
  if (what === "mirrors" || what === "all")
    printDuels(duels(n ? Number(n) : what === "all" ? 4 : 10, 3), "Mirrors, 3 copies v 3 copies");
  if (what === "teams" || what === "all") teams(n ? Number(n) : what === "all" ? 1500 : 3000);
  if (what === "traits") traitEffects(n ? Number(n) : 600);
  if (what === "early") teams(n ? Number(n) : 6000, true);
  if (what === "roles") roles(n ? Number(n) : 1500);
  if (what === "pace" || what === "all") {
    console.log("\nPace");
    pace();
  }
  console.log(`\n(${((Date.now() - started) / 1000).toFixed(0)} s)`);
}
