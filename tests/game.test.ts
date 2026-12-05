// The game's rules, run headless (no models, nothing drawn): items, the shop and stars, the
// chest, saving, and fights through the balance tools' stand-in units (tools/balance/sim.ts).
//
//   npm test

import assert from "node:assert/strict";
import { test } from "node:test";
import { fight } from "../tools/balance/sim.ts";
import { CAST, TRAITS, UNIT } from "../src/game/cast.ts";
import { ABILITY_COLOR } from "../src/game/combat.ts";
import {
  CHEST_SIZE,
  COMPONENTS,
  combine,
  equipResult,
  isComponent,
  ITEMS,
  type ItemId,
  MAX_ITEMS,
} from "../src/game/items.ts";
import { BENCH_SIZE, Match, type Player, sellValue } from "../src/game/match.ts";
import { THREAT_ROUND } from "../src/game/threats.ts";

const newMatch = () => new Match("you", ["a", "b", "c"], "normal");
// puts `id` in the first shop slot and buys it, with the gold to do so
function buyOne(match: Match, p: Player, id: string, fighting = false) {
  p.gold = 99;
  p.shop[0] = id;
  return match.buy(p, 0, fighting);
}

// ---- items ----------------------------------------------------------------------------------

test("any two basic items make a finished item, whichever comes first", () => {
  for (const a of COMPONENTS) {
    for (const b of COMPONENTS) {
      const made = combine(a, b);
      assert.equal(made, combine(b, a));
      assert.ok(!isComponent(made), `${a} + ${b} makes a finished item`);
      assert.deepEqual([...(ITEMS[made].recipe ?? [])].sort(), [a, b].sort());
    }
  }
});

test("a basic item on someone holding one finishes it; a full hand takes nothing more", () => {
  assert.deepEqual(equipResult(["tea"], "quilt"), [combine("tea", "quilt")]);
  const full = [combine("tea", "tea"), combine("quilt", "quilt"), combine("slipper", "slipper")] as ItemId[];
  assert.equal(full.length, MAX_ITEMS);
  assert.equal(equipResult(full, combine("tea", "slipper")), undefined);
});

// ---- the shop and stars ------------------------------------------------------------------------

test("three copies become a ★2 on the spot where the first stood", () => {
  const match = newMatch();
  const you = match.you;
  you.pieces = [];
  for (let i = 0; i < 2; i++) assert.ok(buyOne(match, you, "anne").ok);
  const third = buyOne(match, you, "anne");
  assert.ok(third.ok);
  assert.equal(third.merged?.length, 1);
  assert.deepEqual(
    you.pieces.filter((p) => p.id === "anne").map((p) => p.star),
    [2],
  );
});

test("a full bench still takes a buy that completes a set", () => {
  const match = newMatch();
  const you = match.you;
  you.pieces = [];
  for (let i = 0; i < 2; i++) buyOne(match, you, "anne");
  for (let i = 0; you.pieces.length < BENCH_SIZE; i++) buyOne(match, you, CAST[(i % 5) + 5].id);
  assert.equal(match.freeBenchSlot(you), undefined);
  assert.equal(buyOne(match, you, "baba").reason, "bench");
  assert.ok(buyOne(match, you, "anne").ok);
});

test("selling pays the piece's value and puts its items back in the chest", () => {
  const match = newMatch();
  const you = match.you;
  you.items = [];
  const piece = buyOne(match, you, "teyze").piece!;
  piece.items = ["tea"];
  const gold = you.gold;
  const value = sellValue(piece);
  assert.equal(match.sell(you, piece), value);
  assert.equal(you.gold, gold + value);
  assert.deepEqual(you.items, ["tea"]);
});

// ---- the chest ----------------------------------------------------------------------------------

test("the chest holds ten; two basic items in it make the finished one", () => {
  const match = newMatch();
  const you = match.you;
  you.items = [];
  assert.equal(match.loot(you, Array(CHEST_SIZE + 3).fill("tea")).length, CHEST_SIZE);
  you.items = ["tea", "quilt", combine("slipper", "slipper")];
  assert.equal(match.combineInChest(you, 0, 1), combine("tea", "quilt"));
  assert.deepEqual(you.items, [combine("tea", "quilt"), combine("slipper", "slipper")]);
  assert.equal(match.combineInChest(you, 0, 1), undefined, "finished items don't combine");
});

test("an item can be given to a piece on the board (in a fight too)", () => {
  const match = newMatch();
  const you = match.you;
  you.items = ["quilt"];
  const piece = buyOne(match, you, "kapici").piece!;
  piece.place = { kind: "board", hex: { col: 3, row: 4 } };
  assert.ok(match.equip(you, piece, 0));
  assert.deepEqual(piece.items, ["quilt"]);
});

// ---- saving -------------------------------------------------------------------------------------

test("a saved game comes back the same, and new pieces don't reuse ids", () => {
  const match = newMatch();
  for (const id of ["anne", "kapici", "muhtar"]) buyOne(match, match.you, id);
  match.stage = 2;
  match.round = 3;
  match.roundsPlayed = 7;
  const saved = JSON.parse(JSON.stringify(match.save()));
  const back = Match.restore(saved);
  assert.ok(back);
  assert.deepEqual(back.save(), match.save());
  const ids = new Set(back.you.pieces.map((p) => p.uid));
  const fresh = buyOne(back, back.you, "baba").piece!;
  assert.ok(!ids.has(fresh.uid));
});

test("a save this build can't read is ignored", () => {
  const saved = newMatch().save();
  assert.equal(Match.restore({ ...saved, version: 999 }), undefined);
  const stranger = structuredClone(saved);
  stranger.players[0].pieces.push({ uid: 1, id: "nobody", star: 1, place: { kind: "bench", slot: 0 }, items: [] });
  assert.equal(Match.restore(stranger), undefined);
  assert.equal(Match.restore(null), undefined);
});

// ---- fights -------------------------------------------------------------------------------------

test("a fight between two teams ends", () => {
  const result = fight(
    [
      { id: "kapici", star: 1 },
      { id: "anne", star: 1 },
    ],
    [
      { id: "baba", star: 1 },
      { id: "teyze", star: 1 },
    ],
  );
  assert.ok(result.time <= 41);
  assert.ok(result.winner === 0 || result.winner === 1 || result.policed);
});

test("overtime starts at 25 s; at 40 the police end a fight nobody can win: a draw", () => {
  let overtime = false;
  const result = fight([{ id: "kapici", star: 1 }], [{ id: "tupcu", star: 1 }], 60, (combat) => {
    for (const f of combat.fighters) f.maxHp = f.hp = 1e9;
    const update = combat.update.bind(combat);
    combat.update = (dt: number) => {
      update(dt);
      if (combat.time < 25) assert.equal(combat.overtime, false);
      overtime ||= combat.overtime;
    };
  });
  assert.ok(overtime);
  assert.equal(result.winner, "draw");
  assert.ok(result.policed);
  assert.ok(result.time >= 40 && result.time < 41);
});

test("an item handed over mid-fight adds its health at once", () => {
  let added = 0;
  fight([{ id: "kapici", star: 1 }], [{ id: "anne", star: 1 }], 0, (combat) => {
    const f = combat.fighters[0];
    const before = f.maxHp;
    f.setItems(["quilt"]);
    added = f.maxHp - before;
  });
  assert.equal(added, ITEMS.quilt.stats.health);
});

// ---- the cast -------------------------------------------------------------------------------------

test("every character's traits exist and every special has a colour", () => {
  for (const c of CAST) {
    for (const trait of c.traits) assert.ok(TRAITS[trait], `${c.id}: ${trait}`);
    assert.ok(ABILITY_COLOR[c.ability.kind] !== undefined, `${c.id}: ${c.ability.kind} has a colour`);
    assert.equal(UNIT[c.id], c);
  }
});

// ---- two players on one screen, and threat rewards -------------------------------------------------

const together = () => new Match(["Elif", "Can"], ["a", "b"], "normal");

test("two of you meet each bot in turn, then each other every third round", () => {
  const match = together();
  const [elif, can] = match.humans;
  const [a, b] = match.players.filter((p) => p.bot);
  const seen: string[][] = [];
  for (let i = 0; i < 3; i++) {
    match.versusRounds = i;
    seen.push(match.peekFights().map((f) => `${f.human.name}-${f.opponent?.name}`));
  }
  assert.deepEqual(seen, [["Elif-a", "Can-b"], ["Elif-b", "Can-a"], ["Elif-Can"]]);
  assert.ok(elif && can && a && b);
});

test("when the two of you meet, the loser takes the damage and the bots fight each other", () => {
  const match = together();
  const [elif, can] = match.humans;
  const outcomes = match.endRoundAll([{ human: elif, opponent: can, won: true, left: { you: 3, them: 0 } }]);
  assert.equal(outcomes.get(elif)?.damage, 0);
  assert.equal(can.hp, 100 - match.damageFor(3));
  assert.equal(elif.streak, 1);
  assert.equal(can.streak, -1);
  const bots = match.players.filter((p) => p.bot);
  assert.ok(
    bots.every((p) => p.streak !== 0),
    "the bots had a fight of their own",
  );
  assert.equal(match.versusRounds, 1);
});

test("after a threat everyone has three different rewards: the people pick, the bots take one", () => {
  const match = together();
  match.round = THREAT_ROUND;
  const [elif, can] = match.humans;
  const outcomes = match.endRoundAll([
    { human: elif, won: true, left: { you: 3, them: 0 } },
    { human: can, won: false, left: { you: 0, them: 2 } },
  ]);
  const options = outcomes.get(elif)?.rewards ?? [];
  assert.equal(options.length, 3);
  assert.equal(new Set(options.map((r) => r.kind)).size, 3);
  assert.ok(match.rewards.has(0) && match.rewards.has(1));
  assert.ok(match.players.filter((p) => p.bot).every((_, i) => !match.rewards.has(2 + i)));
  // and it's kept with a save
  const back = Match.restore(JSON.parse(JSON.stringify(match.save())));
  assert.deepEqual(back?.rewards.get(0), match.rewards.get(0));
});

test("each kind of reward does what it says", () => {
  const match = newMatch();
  const you = match.you;
  const gold = you.gold;
  match.claim(you, { kind: "gold", gold: 9 });
  assert.equal(you.gold, gold + 9);
  const cap = you.teamCap;
  match.claim(you, { kind: "spot" });
  assert.equal(you.teamCap, cap + 1);
  you.hp = 50;
  match.claim(you, { kind: "health", hp: 8 });
  assert.equal(you.hp, 58);
  you.pieces = [];
  const left = match.pool.get("muhtar")!;
  match.claim(you, { kind: "neighbour", id: "muhtar" });
  assert.deepEqual(
    you.pieces.map((p) => p.id),
    ["muhtar"],
  );
  assert.equal(match.pool.get("muhtar"), left - 1);
  you.items = [];
  match.claim(you, { kind: "items", items: ["tea", "quilt"] });
  assert.deepEqual(you.items, ["tea", "quilt"]);
});
