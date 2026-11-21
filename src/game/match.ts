// One game: you and three bot mahalles, a shared pool of characters, a shop each, the bench,
// stars (three copies make a ★2, three ★2 a ★3), money and health. No Three.js here: this
// is the rules; main.ts draws them.

import { CAST, POOL_SIZE, SHOP_ODDS, STAR_POWER, traitCounts, traitLevel, type TraitId, traitValue, UNIT } from "./cast.ts";
import { distance, type Hex, key, PLAYER_ROWS } from "./hex.ts";

export const BENCH_SIZE = 8;
export const SHOP_SIZE = 5;
export const REROLL_COST = 2;
export const MAX_TEAM = 9;
export const START_HP = 100;

export type Place = { kind: "board"; hex: Hex } | { kind: "bench"; slot: number };

export interface Piece {
  uid: number;
  id: string;
  star: 1 | 2 | 3;
  place: Place;
}

export interface Player {
  name: string;
  bot: boolean;
  hp: number;
  gold: number;
  teamCap: number;
  pieces: Piece[];
  shop: (string | null)[];
  locked: boolean;
  out: boolean;
  outRound?: number;
  streak: number; // wins in a row (positive) or losses in a row (negative)
}

let nextUid = 1;
const copies = (star: number) => 3 ** (star - 1);
// A ★2 or ★3 sells for its copies less ₺1, except a one-cost, which sells for all it took.
export const sellValue = (p: Piece) => UNIT[p.id].cost * copies(p.star) - (p.star > 1 && UNIT[p.id].cost > 1 ? 1 : 0);
export const growCost = (player: Player) => 2 * player.teamCap - 2;
// Streaks pay, whichever way they run: 2 in a row +₺1, 3 +₺2, 4 +₺3, 5 or more +₺4. A winning
// streak is rewarded; a losing one buys a way back.
export const streakBonus = (streak: number) => {
  const n = Math.abs(streak);
  return n >= 5 ? 4 : n >= 2 ? n - 1 : 0;
};
// The team grows by itself every second round up to this size; beyond it, spots are bought.
export const FREE_TEAM = 7;

export interface BuyResult {
  ok: boolean;
  reason?: "gold" | "bench";
  piece?: Piece;
  merged?: Piece[]; // the pieces that went up a star, if the buy completed a set
}

export class Match {
  readonly players: Player[];
  readonly pool = new Map<string, number>();
  stage = 1;
  round = 1;
  roundsPlayed = 0;
  private lastOpponent?: Player;

  constructor(you: string, rivals: string[]) {
    for (const u of CAST) this.pool.set(u.id, POOL_SIZE[u.cost]);
    const make = (name: string, bot: boolean): Player => ({ name, bot, hp: START_HP, gold: 4, teamCap: 3, pieces: [], shop: [], locked: false, out: false, streak: 0 });
    this.players = [make(you, false), ...rivals.map((r) => make(r, true))];
    for (const p of this.players) this.roll(p);
  }

  get you(): Player {
    return this.players[0];
  }

  alive(): Player[] {
    return this.players.filter((p) => !p.out);
  }

  // ---- the shop -----------------------------------------------------------------------

  private draw(level: number): string | null {
    const odds = SHOP_ODDS[Math.min(9, Math.max(2, level))];
    let roll = Math.random() * 100;
    let cost = 1;
    for (let c = 0; c < 4; c++) {
      if (roll < odds[c]) {
        cost = c + 1;
        break;
      }
      roll -= odds[c];
    }
    for (let c = cost; c >= 1; c--) {
      const choices = CAST.filter((u) => u.cost === c).flatMap((u) => Array<string>(this.pool.get(u.id) ?? 0).fill(u.id));
      if (choices.length) {
        const id = choices[Math.floor(Math.random() * choices.length)];
        this.pool.set(id, this.pool.get(id)! - 1);
        return id;
      }
    }
    return null;
  }

  roll(p: Player): void {
    for (const id of p.shop) if (id) this.pool.set(id, this.pool.get(id)! + 1);
    p.shop = Array.from({ length: SHOP_SIZE }, () => this.draw(p.teamCap));
  }

  reroll(p: Player): boolean {
    if (p.gold < REROLL_COST) return false;
    p.gold -= REROLL_COST;
    this.roll(p);
    return true;
  }

  grow(p: Player): boolean {
    const cost = growCost(p);
    if (p.teamCap >= MAX_TEAM || p.gold < cost) return false;
    p.gold -= cost;
    p.teamCap++;
    return true;
  }

  freeBenchSlot(p: Player): number | undefined {
    const used = new Set(p.pieces.filter((x) => x.place.kind === "bench").map((x) => (x.place as { slot: number }).slot));
    for (let s = 0; s < BENCH_SIZE; s++) if (!used.has(s)) return s;
    return undefined;
  }

  buy(p: Player, slot: number, fighting = false): BuyResult {
    const id = p.shop[slot];
    if (!id) return { ok: false };
    const cost = UNIT[id].cost;
    if (p.gold < cost) return { ok: false, reason: "gold" };
    const bench = this.freeBenchSlot(p);
    // A full bench still takes a buy that completes a ★2 right away.
    const owned = p.pieces.filter((x) => x.id === id && x.star === 1 && (!fighting || x.place.kind === "bench"));
    if (bench === undefined && owned.length < 2) return { ok: false, reason: "bench" };
    p.gold -= cost;
    p.shop[slot] = null;
    const piece: Piece = { uid: nextUid++, id, star: 1, place: bench === undefined ? owned[0].place : { kind: "bench", slot: bench } };
    // With no room it stands with the first copy for a moment and goes into a set with the
    // first two (sets are taken in order), so it is never left sharing a slot.
    if (bench === undefined) p.pieces.splice(p.pieces.indexOf(owned[1]) + 1, 0, piece);
    else p.pieces.push(piece);
    const merged = this.combine(p, fighting, bench === undefined);
    return { ok: true, piece, merged };
  }

  // Three of a kind at one star become one at the next star, where the best-placed of them
  // stood (the board before the bench). During a fight, pieces on the board stay put, so a set
  // with a copy on the board waits for planning and comes together there, on the board; only a
  // buy with no room left on the bench (`now`) merges on the bench at once.
  combine(p: Player, fighting = false, now = false): Piece[] {
    const result: Piece[] = [];
    for (let pass = 0; pass < 2; pass++) {
      const groups = new Map<string, Piece[]>();
      for (const x of p.pieces) {
        if (x.star >= 3 || (fighting && x.place.kind === "board")) continue;
        const k = `${x.id}:${x.star}`;
        groups.set(k, [...(groups.get(k) ?? []), x]);
      }
      for (const [kind, set] of groups) {
        if (set.length < 3) continue;
        if (fighting && !now && p.pieces.some((x) => x.place.kind === "board" && `${x.id}:${x.star}` === kind)) continue;
        const three = set.sort((a, b) => (a.place.kind === "board" ? 0 : 1) - (b.place.kind === "board" ? 0 : 1)).slice(0, 3);
        const keep = three[0];
        for (const gone of three.slice(1)) p.pieces.splice(p.pieces.indexOf(gone), 1);
        keep.star = (keep.star + 1) as 2 | 3;
        if (!result.includes(keep)) result.push(keep);
      }
    }
    return result;
  }

  sell(p: Player, piece: Piece): number {
    const at = p.pieces.indexOf(piece);
    if (at < 0) return 0; // already gone (merged away): nothing to sell
    const value = sellValue(piece);
    p.gold += value;
    p.pieces.splice(at, 1);
    this.pool.set(piece.id, (this.pool.get(piece.id) ?? 0) + copies(piece.star));
    return value;
  }

  onBoard(p: Player): Piece[] {
    return p.pieces.filter((x) => x.place.kind === "board");
  }

  pieceAt(p: Player, place: Place): Piece | undefined {
    return p.pieces.find((x) =>
      place.kind === "board" ? x.place.kind === "board" && key(x.place.hex) === key(place.hex) : x.place.kind === "bench" && x.place.slot === place.slot,
    );
  }

  // Moves a piece, swapping with whoever stands there. Returns false if it breaks the team cap.
  move(p: Player, piece: Piece, to: Place): boolean {
    const there = this.pieceAt(p, to);
    if (there === piece) return true;
    const joining = to.kind === "board" && piece.place.kind === "bench" && !(there && there.place.kind === "board");
    if (joining && this.onBoard(p).length >= p.teamCap) return false;
    if (there) there.place = piece.place;
    piece.place = to;
    return true;
  }

  traits(p: Player): Partial<Record<TraitId, number>> {
    return traitCounts(this.onBoard(p).map((x) => x.id));
  }

  // If the board has room and the bench has people, fill the board before the fight.
  autoFill(p: Player): void {
    const free = freeHexes(p);
    const bench = p.pieces.filter((x) => x.place.kind === "bench").sort((a, b) => value(b) - value(a));
    while (this.onBoard(p).length < p.teamCap && bench.length && free.length) {
      const piece = bench.shift()!;
      piece.place = { kind: "board", hex: pickHex(free, UNIT[piece.id].range) };
    }
  }

  // ---- rounds -------------------------------------------------------------------------

  // Index (among the alive bots) of who you fight next.
  // Who you'll fight next, as an index into the bots still in.
  peekOpponent(): number {
    const next = this.nextOpponent();
    return next ? this.players.filter((p) => p.bot && !p.out).indexOf(next) : 0;
  }

  // Who you fight this round: the bots still in take turns in seat order, and one dropping
  // out doesn't make anyone come round twice or get skipped.
  opponent(): Player | undefined {
    const next = this.nextOpponent();
    if (next) this.lastOpponent = next;
    return next;
  }

  private nextOpponent(): Player | undefined {
    const bots = this.players.filter((p) => p.bot);
    const start = this.lastOpponent ? bots.indexOf(this.lastOpponent) + 1 : 0;
    for (let i = 0; i < bots.length; i++) {
      const bot = bots[(start + i) % bots.length];
      if (!bot.out) return bot;
    }
    return undefined;
  }

  damageFor(survivorStars: number): number {
    return 1 + this.stage + survivorStars;
  }

  // After the fight: the bots not fighting you fight each other, everyone is paid, and the
  // next round's shops are dealt.
  // `left` is the stars still standing on each side at the end: the loser takes damage for the
  // winner's, and in a draw each side for the other's.
  endRound(opponent: Player, youWon: boolean | "draw", left: { you: number; them: number }): { damage: number; income: number } {
    const you = this.you;
    let damage = 0;
    const results = new Map<Player, boolean>([
      [you, youWon === true],
      [opponent, youWon === false],
    ]);
    if (youWon === true) opponent.hp -= this.damageFor(left.you);
    else {
      damage = this.damageFor(left.them);
      you.hp -= damage;
      if (youWon === "draw") opponent.hp -= this.damageFor(left.you);
    }
    const others = this.players.filter((p) => p.bot && !p.out && p !== opponent);
    for (let i = 0; i + 1 < others.length; i += 2) {
      const aWon = this.virtualFight(others[i], others[i + 1]);
      results.set(others[i], aWon);
      results.set(others[i + 1], !aWon);
    }
    if (others.length % 2 === 1 && others.length > 0) {
      // the odd one out fights a ghost of the strongest other team
      const odd = others[others.length - 1];
      const ghost = this.players.filter((p) => !p.out && p !== odd).sort((a, b) => power(this, b) - power(this, a))[0];
      if (ghost) results.set(odd, this.virtualFight(odd, ghost, true));
    }
    for (const [p, won] of results) p.streak = won ? Math.max(0, p.streak) + 1 : Math.min(0, p.streak) - 1;

    let income = 0;
    for (const p of this.players) {
      if (p.out) continue;
      const won = results.get(p) ?? false;
      const pay = 5 + Math.min(5, Math.floor(p.gold / 10)) + (won ? 1 : 0) + streakBonus(p.streak) + traitValue("esnaf", this.traits(p).esnaf ?? 0);
      p.gold += pay;
      if (p === you) income = pay;
    }
    this.roundsPlayed++;
    for (const p of this.players) {
      if (!p.out && p.hp <= 0) {
        p.out = true;
        p.outRound = this.roundsPlayed;
        for (const piece of [...p.pieces]) this.sell(p, piece);
        for (const id of p.shop) if (id) this.pool.set(id, this.pool.get(id)! + 1);
        p.shop = [];
      }
    }
    if (++this.round > 5) {
      this.stage++;
      this.round = 1;
    }
    for (const p of this.alive()) {
      if (this.roundsPlayed % 2 === 0 && p.teamCap < FREE_TEAM) p.teamCap++;
      if (!p.locked) this.roll(p);
      p.locked = false;
    }
    return { damage, income };
  }

  // Returns whether `a` won.
  private virtualFight(a: Player, b: Player, ghost = false): boolean {
    const pa = power(this, a) ** 2;
    const pb = power(this, b) ** 2;
    const aWins = Math.random() < pa / (pa + pb || 1);
    const loser = aWins ? b : a;
    if (!(ghost && loser === b)) loser.hp -= this.damageFor(1 + Math.floor(Math.random() * 4)); // a ghost never takes damage
    return aWins;
  }

  // ---- bots ---------------------------------------------------------------------------

  // A bot's planning turn: level up when rich, buy what fits its team, reroll when it has
  // money to spare, and put its best team on the board.
  botTurn(p: Player): void {
    if (p.out) return;
    // grow when it can keep ₺10 for interest after: early on only when rich, and the bought
    // spots past FREE_TEAM from stage 3 (the 9th from stage 4)
    const keep = this.stage >= 3 ? 10 : 20;
    const allowed = p.teamCap < FREE_TEAM ? this.stage >= 2 : p.teamCap < 8 ? this.stage >= 3 : this.stage >= 4;
    if (allowed && p.gold >= growCost(p) + keep) this.grow(p);
    for (let rolls = 0; rolls < 3; rolls++) {
      this.botBuy(p);
      const keep = this.stage >= 2 ? 20 : 4;
      if (p.gold - REROLL_COST < keep || rolls === 2) break;
      this.reroll(p);
    }
    this.botPlace(p);
  }

  private botBuy(p: Player): void {
    const team = traitCounts(p.pieces.map((x) => x.id));
    const wants = (id: string) => {
      const owned = p.pieces.filter((x) => x.id === id).length;
      const shared = UNIT[id].traits.reduce((sum, t) => sum + (team[t] ? 1 : 0), 0);
      return owned * 6 + shared * 3 + UNIT[id].cost * 1.5 + Math.random();
    };
    const wanted = new Map(p.shop.filter((id): id is string => !!id).map((id) => [id, wants(id)]));
    const want = (id: string) => wanted.get(id) ?? 0;
    const order = p.shop.map((id, slot) => ({ id, slot })).filter((s) => s.id).sort((a, b) => want(b.id!) - want(a.id!));
    for (const { id, slot } of order) {
      const cost = UNIT[id!].cost;
      if (p.gold < cost) continue;
      if (this.freeBenchSlot(p) === undefined) {
        const worst = p.pieces.filter((x) => x.place.kind === "bench").sort((a, b) => value(a) - value(b))[0];
        if (!worst || value(worst) >= cost * 1.2 || want(id!) < 8) continue;
        this.sell(p, worst);
      }
      if (p.pieces.length >= p.teamCap + 3 && want(id!) < 8) continue;
      this.buy(p, slot);
    }
  }

  botPlace(p: Player): void {
    for (const x of p.pieces) x.place = { kind: "bench", slot: -1 };
    const best = [...p.pieces].sort((a, b) => value(b) - value(a));
    const free = freeHexes(p);
    best.slice(0, p.teamCap).forEach((x) => (x.place = { kind: "board", hex: pickHex(free, UNIT[x.id].range) }));
    let slot = 0;
    for (const x of best.slice(p.teamCap)) x.place = { kind: "bench", slot: slot++ };
  }
}

function value(x: Piece): number {
  return UNIT[x.id].cost * STAR_POWER[x.star];
}

function power(match: Match, p: Player): number {
  const board = match.onBoard(p);
  const traits = traitCounts(board.map((x) => x.id));
  const levels = Object.entries(traits).reduce((sum, [t, n]) => sum + traitLevel(t as TraitId, n ?? 0), 0);
  return board.reduce((sum, x) => sum + value(x), 0) * (1 + 0.08 * levels) + 0.5;
}

function freeHexes(p: Player): Hex[] {
  const taken = new Set(p.pieces.filter((x) => x.place.kind === "board").map((x) => key((x.place as { hex: Hex }).hex)));
  const out: Hex[] = [];
  for (const row of PLAYER_ROWS) for (let col = 0; col < 7; col++) if (!taken.has(key({ col, row }))) out.push({ col, row });
  return out;
}

// Melee in the front row, longer reach further back, from the middle outward.
function pickHex(free: Hex[], range: number): Hex {
  const row = range <= 1 ? 3 : range === 2 ? 4 : 5;
  const centre = { col: 3, row };
  free.sort((a, b) => Math.abs(a.row - row) * 3 + distance(a, centre) - (Math.abs(b.row - row) * 3 + distance(b, centre)));
  return free.shift()!;
}
