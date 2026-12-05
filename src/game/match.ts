// One game: you and three bot mahalles, a shared pool of characters, a shop each, the bench,
// stars (three copies make a ★2, three ★2 a ★3), money and health. No Three.js here: this
// is the rules; main.ts draws them.

import {
  CAST,
  POOL_SIZE,
  SHOP_ODDS,
  STAR_POWER,
  traitCounts,
  traitLevel,
  type TraitId,
  traitValue,
  TRAITS,
  UNIT,
} from "./cast.ts";
import { distance, type Hex, key, PLAYER_ROWS } from "./hex.ts";
import {
  CHEST_SIZE,
  combine as combineItems,
  equipResult,
  isComponent,
  type ItemId,
  ITEMS,
  MAX_ITEMS,
  randomComponent,
  START_ITEMS,
} from "./items.ts";
import { type Threat, THREAT_ROUND, threatFor } from "./threats.ts";

const isItem = (id: unknown): id is ItemId => typeof id === "string" && id in ITEMS;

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
  items: ItemId[]; // at most MAX_ITEMS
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
  items: ItemId[]; // the chest: items not given to anyone yet
  focus?: TraitId; // a bot's trait it is building toward
}

let nextUid = 1;

// What a saved game holds (Match.save); the version goes up when that changes shape.
const SAVE_VERSION = 1;
export interface SavedMatch {
  version: number;
  players: Player[];
  pool: [string, number][];
  difficulty: Difficulty;
  stage: number;
  round: number;
  roundsPlayed: number;
  lastOpponent?: number;
  nextUid: number;
  current?: number;
  versusRounds?: number;
  rewards?: [number, { won: boolean; options: Reward[] }][];
}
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

// What a player can pick after a threat round (pick one of three, see Match.rewardsFor).
export type Reward =
  | { kind: "items"; items: ItemId[] } // basic items for the chest
  | { kind: "finished"; item: ItemId } // a finished item for the chest
  | { kind: "gold"; gold: number }
  | { kind: "neighbour"; id: string } // a character, onto the bench (or its price, if there's no room)
  | { kind: "spot" } // one more team spot
  | { kind: "health"; hp: number }; // health back

// One human's fight in a round: against a bot, the other human, or (no opponent) the threat. A
// ghost is a copy of a bot someone else is already fighting: it takes no damage.
export interface FightResult {
  human: Player;
  opponent?: Player;
  ghost?: boolean;
  won: boolean | "draw";
  left: { you: number; them: number }; // stars still standing on each side
}

// What a round did to one human.
export interface RoundOutcome {
  damage: number;
  income: number;
  rewards?: Reward[]; // after a threat: three to pick one from
}

export interface BuyResult {
  ok: boolean;
  reason?: "gold" | "bench";
  piece?: Piece;
  merged?: Piece[]; // the pieces that went up a star, if the buy completed a set
}

// How the bots play. Easy: they never buy spots or reroll, and field their strongest pieces
// without building toward a trait, so a new player can win. Normal: careful spots, a few
// rerolls, a trait plan. Hard: they buy every spot they can afford and reroll a little more.
export type Difficulty = "easy" | "normal" | "hard";
const BOT_STYLE: Record<Difficulty, { spots: "never" | "careful" | "eager"; rolls: number; plan: boolean }> = {
  easy: { spots: "never", rolls: 0, plan: false },
  normal: { spots: "careful", rolls: 2, plan: true },
  hard: { spots: "eager", rolls: 3, plan: true },
};

export class Match {
  readonly players: Player[];
  readonly pool = new Map<string, number>();
  readonly difficulty: Difficulty;
  stage = 1;
  round = 1;
  roundsPlayed = 0;
  current = 0; // the human whose turn it is (whose board, shop and chest are shown)
  versusRounds = 0; // rounds against people (not threats) so far, for who meets whom
  readonly rewards = new Map<number, { won: boolean; options: Reward[] }>(); // by player: a threat's rewards still to pick
  private lastOpponent?: Player;

  // `you`: your name, or two names for two players on one screen (they come first, in turn).
  constructor(you: string | string[], rivals: string[], difficulty: Difficulty = "normal") {
    this.difficulty = difficulty;
    for (const u of CAST) this.pool.set(u.id, POOL_SIZE[u.cost]);
    const make = (name: string, bot: boolean): Player => ({
      name,
      bot,
      hp: START_HP,
      gold: 4,
      teamCap: 3,
      pieces: [],
      shop: [],
      locked: false,
      out: false,
      streak: 0,
      items: [],
    });
    this.players = [
      ...(Array.isArray(you) ? you : [you]).map((name) => make(name, false)),
      ...rivals.map((r) => make(r, true)),
    ];
    for (const p of this.players) this.roll(p);
    // everyone starts with a couple of basic items, so items are part of the game from the first round
    for (const p of this.players) this.loot(p, Array.from({ length: START_ITEMS }, randomComponent));
  }

  get you(): Player {
    return this.players[this.current];
  }

  // The people playing (one, or two on one screen), in turn order.
  get humans(): Player[] {
    return this.players.filter((p) => !p.bot);
  }

  // ---- saving -------------------------------------------------------------------------

  // Everything the game needs to carry on later: plain data, ready for JSON.
  save(): SavedMatch {
    return {
      version: SAVE_VERSION,
      players: structuredClone(this.players),
      pool: [...this.pool],
      difficulty: this.difficulty,
      stage: this.stage,
      round: this.round,
      roundsPlayed: this.roundsPlayed,
      lastOpponent: this.lastOpponent ? this.players.indexOf(this.lastOpponent) : undefined,
      nextUid,
      current: this.current,
      versusRounds: this.versusRounds,
      rewards: structuredClone([...this.rewards]),
    };
  }

  // A game saved earlier, or undefined if it can't be (an older save, or one naming
  // characters or items this build doesn't have).
  static restore(saved: unknown): Match | undefined {
    const s = saved as Partial<SavedMatch> | undefined;
    if (!s || s.version !== SAVE_VERSION || !Array.isArray(s.players) || s.players.length < 2 || !Array.isArray(s.pool))
      return undefined;
    const known = (p: Player) =>
      Array.isArray(p.pieces) &&
      p.pieces.every((x) => UNIT[x.id] && [1, 2, 3].includes(x.star) && x.items.every((i) => isItem(i))) &&
      p.shop.every((id) => id === null || UNIT[id]) &&
      p.items.every((i) => isItem(i));
    if (!s.players.every(known) || !s.pool.every(([id]) => UNIT[id])) return undefined;
    const match = new Match(
      s.players.filter((p) => !p.bot).map((p) => p.name),
      s.players.filter((p) => p.bot).map((p) => p.name),
      s.difficulty ?? "normal",
    );
    match.players.splice(0, match.players.length, ...structuredClone(s.players));
    match.pool.clear();
    for (const [id, left] of s.pool) match.pool.set(id, left);
    match.stage = s.stage ?? 1;
    match.round = s.round ?? 1;
    match.roundsPlayed = s.roundsPlayed ?? 0;
    match.lastOpponent = s.lastOpponent === undefined ? undefined : match.players[s.lastOpponent];
    match.current = Math.min(Math.max(0, s.current ?? 0), match.players.length - 1);
    match.versusRounds = s.versusRounds ?? 0;
    for (const [who, waiting] of s.rewards ?? []) if (waiting?.options?.length) match.rewards.set(who, waiting);
    nextUid = Math.max(nextUid, s.nextUid ?? 1, ...s.players.flatMap((p) => p.pieces.map((x) => x.uid + 1)));
    return match;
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
      const choices = CAST.filter((u) => u.cost === c).flatMap((u) =>
        Array<string>(this.pool.get(u.id) ?? 0).fill(u.id),
      );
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
    const used = new Set(
      p.pieces.filter((x) => x.place.kind === "bench").map((x) => (x.place as { slot: number }).slot),
    );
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
    const piece: Piece = {
      uid: nextUid++,
      id,
      star: 1,
      place: bench === undefined ? owned[0].place : { kind: "bench", slot: bench },
      items: [],
    };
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
        if (fighting && !now && p.pieces.some((x) => x.place.kind === "board" && `${x.id}:${x.star}` === kind))
          continue;
        const three = set
          .sort((a, b) => (a.place.kind === "board" ? 0 : 1) - (b.place.kind === "board" ? 0 : 1))
          .slice(0, 3);
        const keep = three[0];
        for (const gone of three.slice(1)) {
          p.pieces.splice(p.pieces.indexOf(gone), 1);
          // what the copies held goes to the one that stays, as far as it has room; the rest to the chest
          for (const item of gone.items) if (!this.give(p, keep, item)) p.items.push(item);
        }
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
    p.items.push(...piece.items); // what it held goes back to the chest
    piece.items = [];
    return value;
  }

  // ---- items --------------------------------------------------------------------------

  // Puts an item on a piece: a basic item joins a basic item it already holds into a finished
  // one; otherwise it takes a free hand (three at most). Returns whether it fit.
  private give(p: Player, piece: Piece, item: ItemId): boolean {
    const next = equipResult(piece.items, item);
    if (!next) return false;
    piece.items = next;
    return true;
  }

  // Gives the chest's item at `index` to a piece; false if it has no room for it. Fighters can be
  // handed things in the middle of a fight too (the fight takes their new items in, see
  // Fighter.setItems).
  equip(p: Player, piece: Piece, index: number): boolean {
    const item = p.items.at(index);
    if (!item || !p.pieces.includes(piece)) return false;
    if (!this.give(p, piece, item)) return false;
    p.items.splice(index, 1);
    return true;
  }

  // Two basic items in the chest put together: the finished item takes the place of the one it
  // was dropped on. Returns what it made, or undefined if they don't go together.
  combineInChest(p: Player, from: number, onto: number): ItemId | undefined {
    const a = p.items[from];
    const b = p.items[onto];
    if (from === onto || !a || !b || !isComponent(a) || !isComponent(b)) return undefined;
    const made = combineItems(a, b);
    p.items[onto] = made;
    p.items.splice(from, 1);
    return made;
  }

  // Adds dropped items to a chest, as many as fit (selling a character always gives its items back,
  // even past CHEST_SIZE; the chest then shows a second row, and drops wait until there's room).
  loot(p: Player, items: ItemId[]): ItemId[] {
    const got = items.slice(0, Math.max(0, CHEST_SIZE - p.items.length));
    p.items.push(...got);
    return got;
  }

  onBoard(p: Player): Piece[] {
    return p.pieces.filter((x) => x.place.kind === "board");
  }

  pieceAt(p: Player, place: Place): Piece | undefined {
    return p.pieces.find((x) =>
      place.kind === "board"
        ? x.place.kind === "board" && key(x.place.hex) === key(place.hex)
        : x.place.kind === "bench" && x.place.slot === place.slot,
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
  // The last round of a stage brings a threat to the mahalle instead of a rival (threats.ts).
  threatNow(): Threat | undefined {
    return this.round === THREAT_ROUND ? threatFor(this.stage) : undefined;
  }

  // What a threat takes from those who couldn't stop it: a little, so nobody falls far behind.
  threatDamage(): number {
    return 2 + this.stage;
  }

  // `opponent` is the rival you fought, or none in a threat round. `loot` is what your chest got.
  // This round's fights for the people playing. A threat round: everyone meets the threat. With
  // one of you: the bots take turns in seat order. With two: the first of you meets each bot
  // and then the other of you, in turn (so every third round you face each other, with two bots
  // left), and the second of you meets a bot the first isn't fighting (a ghost of the same bot
  // when only one is left). Asking moves the turn on, so ask once a round.
  fights(): { human: Player; opponent?: Player; ghost?: boolean }[] {
    const humans = this.alive().filter((p) => !p.bot);
    if (this.threatNow()) return humans.map((human) => ({ human }));
    return this.pairUp(humans, true);
  }

  // The same without moving the turn on: who each of you will meet next (for the HUD).
  peekFights(): { human: Player; opponent?: Player; ghost?: boolean }[] {
    const humans = this.alive().filter((p) => !p.bot);
    if (this.threatNow()) return humans.map((human) => ({ human }));
    return this.pairUp(humans, false);
  }

  private pairUp(humans: Player[], commit: boolean): { human: Player; opponent?: Player; ghost?: boolean }[] {
    if (humans.length < 2) {
      const opponent = commit ? this.opponent() : this.nextOpponent();
      return humans.length ? [{ human: humans[0], opponent }] : [];
    }
    const [first, second] = humans;
    const bots = this.alive().filter((p) => p.bot);
    const cycle = [...bots, second];
    const meets = cycle[this.versusRounds % cycle.length];
    if (meets === second) return [{ human: first, opponent: second }];
    const others = bots.filter((b) => b !== meets);
    const forSecond = others.length ? others[this.versusRounds % others.length] : meets;
    return [
      { human: first, opponent: meets },
      { human: second, opponent: forSecond, ghost: forSecond === meets },
    ];
  }

  // The round is over: health, streaks and income for everyone, the bots' own fights (a quick
  // estimate of who'd win), knockouts, the next round's shops. `results`: how each of the
  // people's fights went. Old one-player form: endRound(opponent, won, left).
  endRound(
    opponent: Player | undefined,
    youWon: boolean | "draw",
    left: { you: number; them: number },
  ): RoundOutcome & { loot: ItemId[] } {
    const out = this.endRoundAll([{ human: this.you, opponent, won: youWon, left }]).get(this.you)!;
    return { ...out, loot: [] };
  }

  endRoundAll(results: FightResult[]): Map<Player, RoundOutcome> {
    const outcomes = new Map<Player, RoundOutcome>();
    const won = new Map<Player, boolean>();
    for (const r of results) outcomes.set(r.human, { damage: 0, income: 0 });
    const hurt = (p: Player, n: number) => {
      p.hp -= n;
      const o = outcomes.get(p);
      if (o) o.damage += n;
    };
    if (results.length && !results[0].opponent && this.threatNow()) {
      // Everyone meets the threat (the bots in the quick estimate). Everyone then picks one of
      // three rewards: the people from the menu, the bots at once. Win and loss streaks run on
      // through it.
      const threat = threatFor(this.stage);
      for (const r of results) {
        won.set(r.human, r.won === true);
        if (r.won !== true) hurt(r.human, this.threatDamage());
      }
      for (const p of this.alive().filter((x) => x.bot)) {
        const ours = power(this, p) ** 2;
        const beat = Math.random() < ours / (ours + threat.power ** 2);
        won.set(p, beat);
        if (!beat) p.hp -= this.threatDamage();
      }
      for (const [p, beat] of won) {
        const options = this.rewardsFor(p, beat);
        if (p.bot) this.claim(p, botPick(this, p, options));
        else {
          this.rewards.set(this.players.indexOf(p), { won: beat, options });
          outcomes.get(p)!.rewards = options;
        }
      }
    } else {
      const fought = new Set<Player>();
      for (const r of results) {
        fought.add(r.human);
        won.set(r.human, r.won === true);
        const them = r.opponent;
        if (!them) continue;
        const real = !r.ghost; // a ghost doesn't take damage or count as having fought
        if (real) {
          fought.add(them);
          if (!won.has(them)) won.set(them, r.won === false);
        }
        if (r.won === true) {
          if (real) hurt(them, this.damageFor(r.left.you));
        } else {
          hurt(r.human, this.damageFor(r.left.them));
          if (r.won === "draw" && real) hurt(them, this.damageFor(r.left.you));
        }
      }
      const others = this.players.filter((p) => p.bot && !p.out && !fought.has(p));
      for (let i = 0; i + 1 < others.length; i += 2) {
        const aWon = this.virtualFight(others[i], others[i + 1]);
        won.set(others[i], aWon);
        won.set(others[i + 1], !aWon);
      }
      if (others.length % 2 === 1 && others.length > 0) {
        // the odd one out fights a ghost of the strongest other team
        const odd = others[others.length - 1];
        const ghost = this.players
          .filter((p) => !p.out && p !== odd)
          .sort((a, b) => power(this, b) - power(this, a))[0];
        if (ghost) won.set(odd, this.virtualFight(odd, ghost, true));
      }
      for (const [p, w] of won) p.streak = w ? Math.max(0, p.streak) + 1 : Math.min(0, p.streak) - 1;
      this.versusRounds++;
    }

    for (const p of this.players) {
      if (p.out) continue;
      const pay =
        5 +
        Math.min(5, Math.floor(p.gold / 10)) +
        (won.get(p) ? 1 : 0) +
        streakBonus(p.streak) +
        traitValue("esnaf", this.traits(p).esnaf ?? 0);
      p.gold += pay;
      const o = outcomes.get(p);
      if (o) o.income = pay;
    }
    this.roundsPlayed++;
    for (const p of this.players) {
      if (!p.out && p.hp <= 0) {
        p.out = true;
        p.outRound = this.roundsPlayed;
        this.rewards.delete(this.players.indexOf(p));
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
    return outcomes;
  }

  // ---- threat rewards: pick one of three ---------------------------------------------------

  // Three different rewards for `p` after a threat: better for beating it, a little better
  // again for whoever is lowest on health (a way back), and health itself only for someone hurt.
  rewardsFor(p: Player, won: boolean): Reward[] {
    const stage = this.stage;
    const lowest = this.alive().every((q) => q === p || q.hp >= p.hp) || p.hp <= 40;
    const finished = () => {
      const all = (Object.keys(ITEMS) as ItemId[]).filter((id) => !isComponent(id));
      return all[Math.floor(Math.random() * all.length)];
    };
    const neighbour = (cost: number) => {
      const ids = CAST.filter((c) => c.cost === cost && (this.pool.get(c.id) ?? 0) > 0).map((c) => c.id);
      return ids.length ? ids[Math.floor(Math.random() * ids.length)] : undefined;
    };
    const offers: Reward[] = [];
    const add = (r: Reward | undefined) => r && offers.push(r);
    if (won) {
      add({ kind: "items", items: Array.from({ length: lowest ? 3 : 2 }, randomComponent) });
      add({ kind: "finished", item: finished() });
      add({ kind: "gold", gold: 6 + 2 * stage + (lowest ? 3 : 0) });
      const id = neighbour(Math.min(4, stage + 1));
      add(id ? { kind: "neighbour", id } : undefined);
      if (p.teamCap < MAX_TEAM && stage >= 2) add({ kind: "spot" });
    } else {
      add({ kind: "items", items: Array.from({ length: lowest ? 2 : 1 }, randomComponent) });
      add({ kind: "gold", gold: 3 + stage + (lowest ? 3 : 0) });
      const id = neighbour(Math.min(3, Math.max(1, stage)));
      add(id ? { kind: "neighbour", id } : undefined);
      if (p.hp < START_HP) add({ kind: "health", hp: 4 + 2 * stage + (lowest ? 4 : 0) });
      if (lowest) add({ kind: "finished", item: finished() });
    }
    // three of them, all different kinds
    for (let i = offers.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [offers[i], offers[j]] = [offers[j], offers[i]];
    }
    return offers.slice(0, 3);
  }

  // Picks `p`'s waiting reward the way a bot would (the balance tools, and anyone who leaves it).
  autoPick(p: Player): void {
    const options = this.rewards.get(this.players.indexOf(p))?.options;
    if (options?.length) this.claim(p, botPick(this, p, options));
  }

  // Takes a reward. A neighbour with no room on the bench comes as its price instead.
  claim(p: Player, reward: Reward): void {
    this.rewards.delete(this.players.indexOf(p));
    switch (reward.kind) {
      case "items":
        this.loot(p, reward.items);
        return;
      case "finished":
        this.loot(p, [reward.item]);
        return;
      case "gold":
        p.gold += reward.gold;
        return;
      case "spot":
        p.teamCap = Math.min(MAX_TEAM, p.teamCap + 1);
        return;
      case "health":
        p.hp = Math.min(START_HP, p.hp + reward.hp);
        return;
      case "neighbour": {
        const slot = this.freeBenchSlot(p);
        const left = this.pool.get(reward.id) ?? 0;
        if (slot === undefined || left <= 0) {
          p.gold += UNIT[reward.id].cost;
          return;
        }
        this.pool.set(reward.id, left - 1);
        p.pieces.push({ uid: nextUid++, id: reward.id, star: 1, place: { kind: "bench", slot }, items: [] });
        this.combine(p);
        return;
      }
    }
  }

  // Returns whether `a` won.
  private virtualFight(a: Player, b: Player, ghost = false): boolean {
    const pa = power(this, a) ** 2;
    const pb = power(this, b) ** 2;
    const aWins = Math.random() < pa / (pa + pb || 1);
    const loser = aWins ? b : a;
    // the stars the winner has left, as a real fight would count them for you: about 3 to 5 (a
    // ghost never takes damage)
    if (!(ghost && loser === b)) loser.hp -= this.damageFor(3 + Math.floor(Math.random() * 3));
    return aWins;
  }

  // ---- bots ---------------------------------------------------------------------------

  // A bot's planning turn: level up when rich, buy what fits its team, reroll when it has
  // money to spare, and put its best team on the board.
  botTurn(p: Player): void {
    if (p.out) return;
    const style = BOT_STYLE[this.difficulty];
    if (style.spots === "eager") {
      // every spot it can afford, as soon as it can
      while (p.teamCap < MAX_TEAM && p.gold >= growCost(p)) this.grow(p);
    } else if (style.spots === "careful") {
      // grow when it can keep ₺10 for interest after: early on only when rich, and the bought
      // spots past FREE_TEAM from stage 3 (the 9th from stage 4)
      const keep = this.stage >= 3 ? 10 : 20;
      const allowed = p.teamCap < FREE_TEAM ? this.stage >= 2 : p.teamCap < 8 ? this.stage >= 3 : this.stage >= 4;
      if (allowed && p.gold >= growCost(p) + keep) this.grow(p);
    }
    for (let rolls = 0; rolls <= style.rolls; rolls++) {
      this.botBuy(p, style.plan);
      const keep = this.stage >= 2 ? 20 : 4;
      if (p.gold - REROLL_COST < keep || rolls === style.rolls) break;
      this.reroll(p);
    }
    this.botPlace(p, style.plan);
    this.botEquip(p);
  }

  // A bot hands out its chest to its strongest characters on the board: a basic item first
  // to someone who holds one already (making a finished item), else to the strongest with room.
  private botEquip(p: Player): void {
    const board = this.onBoard(p).sort((a, b) => value(b) - value(a));
    for (let i = p.items.length - 1; i >= 0; i--) {
      const item = p.items[i];
      const pairs = isComponent(item) ? board.find((x) => x.items.some(isComponent)) : undefined;
      const to = pairs ?? board.find((x) => x.items.length < MAX_ITEMS);
      if (to) this.equip(p, to, i);
    }
  }

  // The trait a bot builds toward, like a player would: the one it has the most different
  // members of (with room to grow past its next level), kept until another is clearly ahead.
  private botFocus(p: Player): TraitId | undefined {
    const counts = traitCounts(p.pieces.map((x) => x.id));
    const room = (t: TraitId) => (counts[t] ?? 0) < TRAITS[t].breakpoints[TRAITS[t].breakpoints.length - 1];
    const score = (t: TraitId) => (counts[t] ?? 0) + (t === p.focus ? 1.5 : 0) + Math.random() * 0.5;
    const options = (Object.keys(counts) as TraitId[]).filter((t) => room(t) && TRAITS[t].breakpoints.length > 1);
    if (p.focus && !room(p.focus)) return p.focus; // done: keep it on the board
    return options.sort((a, b) => score(b) - score(a))[0] ?? p.focus;
  }

  private botBuy(p: Player, plan = true): void {
    const team = traitCounts(p.pieces.map((x) => x.id));
    p.focus = plan ? this.botFocus(p) : undefined;
    const wants = (id: string) => {
      const owned = p.pieces.filter((x) => x.id === id).length;
      const shared = UNIT[id].traits.reduce((sum, t) => sum + (team[t] ? 1 : 0), 0);
      const focus = p.focus && UNIT[id].traits.includes(p.focus) ? (owned ? 2 : 5) : 0; // a new member raises the count
      return owned * 6 + shared * 2 + focus + UNIT[id].cost * 1.5 + Math.random();
    };
    const keep = (x: Piece) => value(x) + (p.focus && UNIT[x.id].traits.includes(p.focus) ? UNIT[x.id].cost * 2 : 0);
    const wanted = new Map(p.shop.filter((id): id is string => !!id).map((id) => [id, wants(id)]));
    const want = (id: string) => wanted.get(id) ?? 0;
    const order = p.shop
      .map((id, slot) => ({ id, slot }))
      .filter((s) => s.id)
      .sort((a, b) => want(b.id!) - want(a.id!));
    for (const { id, slot } of order) {
      const cost = UNIT[id!].cost;
      if (p.gold < cost) continue;
      if (this.freeBenchSlot(p) === undefined) {
        const worst = p.pieces.filter((x) => x.place.kind === "bench").sort((a, b) => keep(a) - keep(b))[0];
        if (!worst || value(worst) >= cost * 1.2 || want(id!) < 8) continue;
        this.sell(p, worst);
      }
      if (p.pieces.length >= p.teamCap + 3 && want(id!) < 8) continue;
      this.buy(p, slot);
    }
  }

  // The board a bot fields: its strongest pieces, then swaps with the bench while a swap makes
  // the team stronger counting its traits (the same estimate its fights among bots use), so it
  // plays a trait's members to wake the trait the way a player would.
  botPlace(p: Player, plan = true): void {
    for (const x of p.pieces) x.place = { kind: "bench", slot: -1 };
    const best = [...p.pieces].sort((a, b) => value(b) - value(a));
    let board = best.slice(0, p.teamCap);
    let bench = best.slice(p.teamCap);
    for (let pass = 0; pass < (plan ? 12 : 0) && bench.length; pass++) {
      let gain = 0;
      let swap: [number, number] | undefined;
      const now = strength(board);
      board.forEach((_, i) =>
        bench.forEach((b, j) => {
          const next = strength(board.map((x, k) => (k === i ? b : x))) - now;
          if (next > gain + 1e-9) {
            gain = next;
            swap = [i, j];
          }
        }),
      );
      if (!swap) break;
      const [i, j] = swap;
      [board, bench] = [board.map((x, k) => (k === i ? bench[j] : x)), bench.map((x, k) => (k === j ? board[i] : x))];
    }
    const free = freeHexes(p);
    board.forEach((x) => (x.place = { kind: "board", hex: pickHex(free, UNIT[x.id].range) }));
    let slot = 0;
    for (const x of bench) x.place = { kind: "bench", slot: slot++ };
  }
}

// A piece's strength for the bots' choices and their fights among themselves: its cost by
// its stars, a little more for each basic item, more for a finished one.
function value(x: Piece): number {
  const items = x.items.reduce((sum, id) => sum + (isComponent(id) ? 0.08 : 0.2), 0);
  return UNIT[x.id].cost * STAR_POWER[x.star] * (1 + items);
}

function power(match: Match, p: Player): number {
  return strength(match.onBoard(p)) + 0.5;
}

// A board's strength in the bots' estimate: its pieces, and 8% more for every trait level awake.
function strength(board: Piece[]): number {
  const traits = traitCounts(board.map((x) => x.id));
  const levels = Object.entries(traits).reduce((sum, [t, n]) => sum + traitLevel(t as TraitId, n ?? 0), 0);
  return board.reduce((sum, x) => sum + value(x), 0) * (1 + 0.08 * levels);
}

function freeHexes(p: Player): Hex[] {
  const taken = new Set(
    p.pieces.filter((x) => x.place.kind === "board").map((x) => key((x.place as { hex: Hex }).hex)),
  );
  const out: Hex[] = [];
  for (const row of PLAYER_ROWS)
    for (let col = 0; col < 7; col++) if (!taken.has(key({ col, row }))) out.push({ col, row });
  return out;
}

// Melee in the front row, longer reach further back, from the middle outward.
function pickHex(free: Hex[], range: number): Hex {
  const row = range <= 1 ? 3 : range === 2 ? 4 : 5;
  const centre = { col: 3, row };
  free.sort(
    (a, b) => Math.abs(a.row - row) * 3 + distance(a, centre) - (Math.abs(b.row - row) * 3 + distance(b, centre)),
  );
  return free.shift()!;
}

// A bot's pick of three threat rewards: a spot once it can use one, then a finished item, then
// what it lacks most.
function botPick(match: Match, p: Player, options: Reward[]): Reward {
  const score = (r: Reward) => {
    switch (r.kind) {
      case "spot":
        return match.stage >= 2 && p.teamCap < MAX_TEAM ? 5 : 1;
      case "finished":
        return 4;
      case "items":
        return 2 + r.items.length * 0.6;
      case "neighbour":
        return 2 + UNIT[r.id].cost * 0.4;
      case "gold":
        return r.gold / 4;
      case "health":
        return (START_HP - p.hp) / 12;
    }
  };
  return options.reduce((best, r) => (score(r) > score(best) ? r : best), options[0]);
}
