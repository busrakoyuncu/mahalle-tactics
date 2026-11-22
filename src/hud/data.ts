// The HUD's state: everything it draws, filled in by the game (main.ts) from the match.
// initialState() is a sample for the standalone HUD preview page.

import { CAST, TRAITS, type TraitDef, type TraitId, type UnitDef, UNIT } from "../game/cast.ts";
import type { ItemId } from "../game/items.ts";

export { CAST, TRAITS };
export type { TraitDef, TraitId, UnitDef };

export interface ShopCard {
  def: UnitDef | null; // null once bought
  owned: number; // ★1 copies you already have, to show a set in the making
  have: number; // copies you have at any star
  best: number; // the highest star among them (0 if none)
  makes: 0 | 2 | 3; // the star buying this one makes (it completes a set), or 0
}

export interface RivalState {
  name: string;
  hp: number;
  next?: boolean;
  out?: boolean;
}

export interface PlayerRow {
  name: string;
  hp: number;
  you?: boolean;
  out?: boolean;
  next?: boolean; // your next opponent
  level: number; // team size
  last?: "win" | "loss"; // the last fight
  avatar: string; // a character id, for the round portrait
  visiting?: boolean; // their board is the one on show
}

// What each of your characters did in the fight, for the report.
export interface ReportRow {
  id: string;
  star: number;
  dealt: number;
  taken: number;
  healed: number;
}

export interface HudState {
  stage: number;
  round: number; // within the stage, 1–5
  phase: "Planning" | "Fight" | "Result";
  timeLeft: number;
  timeTotal: number;
  gold: number;
  rerollCost: number;
  locked: boolean;
  team: number; // units on the board
  teamCap: number;
  growCost: number | null; // null when the team can't grow any more
  traitCounts: Partial<Record<TraitId, number>>;
  shop: ShopCard[];
  you: { name: string; hp: number };
  rivals: RivalState[];
  selling: number | null; // a unit is being dragged over the shop: what it sells for
  odds: number[]; // chance of each cost (1–4) in the shop at this team size, in %
  streak: number; // wins in a row (positive) or losses (negative)
  planned: string[]; // characters in your team plan
  boardIds: string[]; // characters on your board, and all you own, for the trait tooltips
  ownedIds: string[];
  table?: PlayerRow[]; // the players column; built from you and rivals when missing
  report?: ReportRow[] | null; // this fight's numbers, while it's on and just after
  visiting?: string; // the rival whose board is on show, if not your next opponent
  chest?: ItemId[]; // items not given to anyone yet
  threat?: string; // this round is a threat to the mahalle: what it is called
  relaxed?: boolean; // planning has no clock
  fast?: boolean; // fights at double speed
  growNudge?: boolean; // adding a spot would put a waiting piece into the fight: the button pulses
}

export function initialState(): HudState {
  return {
    stage: 1,
    round: 3,
    phase: "Planning",
    timeLeft: 22,
    timeTotal: 30,
    gold: 12,
    rerollCost: 2,
    locked: false,
    team: 3,
    teamCap: 4,
    growCost: 6,
    traitCounts: { household: 2, sharpshooter: 2, kahvehane: 1, unbothered: 1, esnaf: 1 },
    shop: ["anne", "simitci", "teyze", "kapici", "muhtar"].map((id, i) => ({ def: i === 2 ? null : UNIT[id], owned: id === "anne" ? 2 : 0, have: id === "anne" ? 2 : 0, best: id === "anne" ? 1 : 0, makes: id === "anne" ? 2 : 0 })),
    you: { name: "You", hp: 86 },
    rivals: [
      { name: "Yan Mahalle", hp: 100, next: true },
      { name: "Çarşı", hp: 74 },
      { name: "Sanayi", hp: 0, out: true },
    ],
    selling: null,
    odds: [55, 32, 13, 0],
    streak: 2,
    planned: ["anne", "baba", "kapici"],
    boardIds: ["anne", "cocuk", "baba"],
    ownedIds: ["anne", "cocuk", "baba", "cayci"],
  };
}

// Kept for older callers: the whole cast, cheapest first.
export const CAST_BY_COST = [...CAST].sort((a, b) => a.cost - b.cost);
