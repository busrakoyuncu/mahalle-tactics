// Whole matches with four bots, for tuning the economy: the game's own Match (shop, pool, odds,
// income, interest, streaks, team growth, damage) and its bots, with your seat played by a bot
// too. Your fights are the real headless combat (sim.ts); the bots' fights among themselves use
// the game's own quick estimate, as in play.
//
//   node tools/balance/economy.ts [games]

import { fight, type Member } from "./sim.ts";

const { Match, streakBonus } = await import("../../src/game/match.ts");
const { UNIT, traitValue } = await import("../../src/game/cast.ts");

interface Totals {
  games: number;
  rounds: number;
  base: number;
  interest: number;
  win: number;
  streak: number;
  esnaf: number;
  banked: number[]; // gold before income, by round
  cap: number[]; // team size, by round
  streaks: number[]; // how often a streak of n in either direction pays
  outRound: number[];
  threats: Record<number, [number, number]>; // by stage: your [wins, losses] against the threat
}

function play(t: Totals): void {
  const m = new Match("You", ["Yan Mahalle", "Çarşı", "Sanayi"]);
  for (const p of m.players) p.gold = 6;
  for (let round = 0; round < 60; round++) {
    const alive = m.players.filter((p) => !p.out);
    if (alive.length <= 1 || m.you.out) break;
    for (const p of alive) m.botTurn(p);
    const before = new Map(m.players.map((p) => [p, p.gold]));
    // the last round of a stage is a threat: a real fight against it, no rival
    const threat = m.threatNow();
    const opponent = threat ? undefined : m.opponent();
    if (!threat && !opponent) break;
    const team = (p: NonNullable<typeof opponent>): Member[] =>
      m
        .onBoard(p)
        .map((x) => ({
          id: x.id,
          star: x.star,
          hex: (x.place as { hex: { col: number; row: number } }).hex,
          items: x.items,
        }));
    const foes: Member[] = threat
      ? threat.units.map((u) => ({ id: u.def.id, def: u.def, star: 1, hex: u.hex }))
      : team(opponent!);
    const r = fight(team(m.you), foes);
    const won = r.winner === 0 ? true : r.winner === 1 ? false : ("draw" as const);
    const survivors = (side: 0 | 1) =>
      (side === 0 ? m.onBoard(m.you) : opponent ? m.onBoard(opponent) : [])
        .slice(0, r.alive[side])
        .reduce((s, x) => s + x.star, 0);
    if (threat) (t.threats[m.stage] ??= [0, 0])[won === true ? 0 : 1]++;
    m.endRound(opponent, won, { you: survivors(0), them: survivors(1) });
    m.autoPick(m.you); // after a threat: the reward a bot would take
    for (const p of m.players) {
      if (p.out && p.outRound === m.roundsPlayed) t.outRound.push(m.roundsPlayed);
      if (p.out) continue;
      const banked = before.get(p) ?? 0;
      t.base += 5;
      t.interest += Math.min(5, Math.floor(banked / 10));
      t.win += p.streak > 0 ? 1 : 0;
      t.streak += streakBonus(p.streak);
      t.esnaf += traitValue("esnaf", m.traits(p).esnaf ?? 0);
      t.streaks[Math.min(9, Math.abs(p.streak))]++;
      t.banked[round] = (t.banked[round] ?? 0) + banked / 4;
      t.cap[round] = (t.cap[round] ?? 0) + p.teamCap / 4;
    }
    t.rounds++;
  }
  t.games++;
}

const games = Number(process.argv[2] ?? 60);
const t: Totals = {
  games: 0,
  rounds: 0,
  base: 0,
  interest: 0,
  win: 0,
  streak: 0,
  esnaf: 0,
  banked: [],
  cap: [],
  streaks: Array(10).fill(0),
  outRound: [],
  threats: {},
};
const started = Date.now();
for (let i = 0; i < games; i++) play(t);
const income = t.base + t.interest + t.win + t.streak + t.esnaf;
const share = (x: number) => `${Math.round((x / income) * 100)}%`;
console.log(`${games} matches, ${(t.rounds / games).toFixed(1)} rounds each (until you're out or one is left)`);
console.log(
  `income: base ${share(t.base)}, interest ${share(t.interest)}, wins ${share(t.win)}, streaks ${share(t.streak)}, esnaf ${share(t.esnaf)}`,
);
const avg = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);
console.log(`a player is knocked out on round ${avg(t.outRound).toFixed(1)} on average`);
const at = (k: number) =>
  t.banked[k] !== undefined
    ? `round ${k + 1}: ₺${(t.banked[k] / games).toFixed(0)} banked, team ${(t.cap[k] / games).toFixed(1)}`
    : "";
console.log([0, 4, 9, 14, 19].map(at).filter(Boolean).join(" · "));
const streakRounds = t.streaks.reduce((s, x) => s + x, 0);
console.log(
  `streak lengths (share of player-rounds): ${t.streaks.map((x, n) => `${n}:${Math.round((x / streakRounds) * 100)}%`).join(" ")}`,
);
console.log(
  `threats, your wins by stage: ${Object.entries(t.threats)
    .map(([stage, [w, l]]) => `${stage}: ${Math.round((w / (w + l)) * 100)}% of ${w + l}`)
    .join(" · ")}`,
);
void UNIT;
console.log(`(${((Date.now() - started) / 1000).toFixed(0)} s)`);
