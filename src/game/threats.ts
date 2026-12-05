// Threats to the mahalle: the last round of every stage, the neighbours stand together against
// something from outside instead of a rival mahalle. Win and the chest gets two items; lose
// and it still gets one, for only a little health. Bots meet the same threat, in the quick
// estimate. No Three.js here: who comes, how strong, and the words.

import type { UnitDef } from "./cast.ts";
import type { Hex } from "./hex.ts";
import type { Text } from "./i18n.ts";

export const THREAT_ROUND = 5; // the last round of every stage

export type ThreatModel = "gull" | "dog" | "snatcher" | "bulldozer" | "developer";

export interface ThreatUnit {
  def: UnitDef;
  model: ThreatModel;
  hex: Hex; // on their own half, written as a player's rows (3–5); mirrored onto the far side
}

export interface Threat {
  id: ThreatModel;
  name: Text;
  short: Text; // for the round card
  arrive: Text; // the banner as the round begins
  won: Text;
  lost: Text;
  units: ThreatUnit[];
  power: number; // against a board's strength in the bots' quick estimate (match.ts power), set so bots win
  // about as often as a player does (the median bot board: 18, 40, 60, 75, 80 and 88 by stage, now
  // that bots build toward traits)
}

const none = { en: "", tr: "" };
// one of the game's units, for a threat: no traits, no cost, a special only if it has one
function unit(
  id: string,
  name: Text,
  attack: Text,
  stats: Partial<UnitDef> & Pick<UnitDef, "hp" | "damage" | "attackSpeed" | "range" | "height" | "role">,
): UnitDef {
  return {
    id: `threat-${id}`,
    name,
    cost: 1,
    traits: [],
    mana: 999, // no special unless given one
    startMana: 0,
    attackName: attack,
    ability: { kind: "sweep", value: 0, name: none, text: none },
    ...stats,
  };
}

const GULL = unit(
  "gull",
  { en: "Seagull", tr: "Martı" },
  { en: "Peck", tr: "Gagalama" },
  { hp: 860, damage: 84, attackSpeed: 1.1, range: 1, height: 0.42, role: "attack" },
);
const DOG = unit(
  "dog",
  { en: "Stray Dog", tr: "Sokak Köpeği" },
  { en: "Bite", tr: "Isırma" },
  { hp: 2800, damage: 225, attackSpeed: 1.0, range: 1, height: 0.62, role: "attack", toughness: 0.05 },
);
const SNATCHER = unit(
  "snatcher",
  { en: "Snatcher", tr: "Kapkaççı" },
  { en: "Shove", tr: "İtme" },
  {
    hp: 3450,
    damage: 225,
    attackSpeed: 1.0,
    range: 1,
    height: 1.0,
    role: "attack",
    toughness: 0.1,
    mana: 60,
    startMana: 10,
    ability: {
      kind: "shave",
      value: 1070,
      name: { en: "Snatch!", tr: "Kapkaç!" },
      text: {
        en: "Darts to the weakest neighbour nearby: 1070 damage.",
        tr: "Yakındaki en zayıf komşuya atılır: 1070 hasar.",
      },
    },
  },
);
const BULLDOZER = unit(
  "bulldozer",
  { en: "Bulldozer", tr: "Kepçe" },
  { en: "Scoop", tr: "Kepçe darbesi" },
  {
    hp: 20000,
    damage: 410,
    attackSpeed: 0.55,
    range: 1,
    height: 1.1, // about a tile and a half long
    role: "tank",
    toughness: 0.25,
    mana: 60,
    startMana: 0,
    ability: {
      kind: "sweep",
      value: 960,
      name: { en: "Demolition!", tr: "Yıkım!" },
      text: {
        en: "Swings its scoop all round: 960 damage and a 1 second stun to everyone next to it.",
        tr: "Kepçesini etrafında savurur: yanındaki herkese 960 hasar ve 1 saniye sersemletme.",
      },
    },
  },
);
const DEVELOPER = unit(
  "developer",
  { en: "Developer", tr: "Müteahhit" },
  { en: "Contract", tr: "Sözleşme" },
  {
    hp: 5800,
    damage: 265,
    attackSpeed: 0.8,
    range: 3,
    height: 1.25, // a head taller than the neighbours
    role: "skill",
    mana: 70,
    startMana: 20,
    projectile: "stamp",
    ability: {
      kind: "lecture",
      value: 660,
      name: { en: "Demolition Order", tr: "Yıkım Kararı" },
      text: {
        en: "Serves papers to his target and everyone next to it: 660 damage and 2 seconds stunned.",
        tr: "Hedefine ve yanındakilere kâğıt tebliğ eder: 660 hasar ve 2 saniye sersemletme.",
      },
    },
  },
);

const at = (col: number, row: number): Hex => ({ col, row });
// a stronger copy for the later stages
const scaled = (def: UnitDef, k: number): UnitDef =>
  k === 1
    ? def
    : {
        ...def,
        hp: Math.round(def.hp * k),
        damage: Math.round(def.damage * k),
        ability: { ...def.ability, value: Math.round(def.ability.value * k) },
      };

// Who comes at the end of a stage. From stage 5 on, the developer himself, stronger each stage.
// The numbers were set with the fight simulator against boards the bots build in simulated
// matches (with their items, the twenty characters, and bots that build toward traits): a board
// of the time wins about 89% against the gulls, 80% the dogs, 70% the snatchers, 62% the
// bulldozer and 51% the developer at stage 5 (tools/balance/economy.ts).
export function threatFor(stage: number): Threat {
  switch (stage) {
    case 1:
      return {
        id: "gull",
        name: { en: "Simit-Stealing Seagulls", tr: "Simit Hırsızı Martılar" },
        short: { en: "Seagulls", tr: "Martılar" },
        arrive: { en: "Seagulls are after the simits!", tr: "Martılar simitlerin peşinde!" },
        won: { en: "The gulls flew off", tr: "Martılar kaçtı" },
        lost: { en: "The gulls got the simits", tr: "Martılar simitleri kaptı" },
        units: [at(1, 3), at(2, 3), at(3, 3), at(4, 3), at(5, 3), at(3, 4)].map((hex) => ({
          def: GULL,
          model: "gull" as const,
          hex,
        })),
        power: 6.2,
      };
    case 2:
      return {
        id: "dog",
        name: { en: "Stray Dog Pack", tr: "Sokak Köpekleri" },
        short: { en: "Stray dogs", tr: "Köpekler" },
        arrive: { en: "A dog pack is in the street!", tr: "Sokağa köpek sürüsü girdi!" },
        won: { en: "The dogs ran off", tr: "Köpekler kaçtı" },
        lost: { en: "The dogs took the street", tr: "Sokak köpeklere kaldı" },
        units: [at(2, 3), at(3, 3), at(4, 3), at(3, 4)].map((hex) => ({ def: DOG, model: "dog" as const, hex })),
        power: 20,
      };
    case 3:
      return {
        id: "snatcher",
        name: { en: "Snatchers", tr: "Kapkaççılar" },
        short: { en: "Snatchers", tr: "Kapkaççılar" },
        arrive: { en: "Snatchers in the mahalle!", tr: "Mahallede kapkaççılar var!" },
        won: { en: "Caught them!", tr: "Yakalandılar!" },
        lost: { en: "They got away", tr: "Kaçtılar" },
        units: [at(2, 3), at(4, 3), at(3, 4)].map((hex) => ({ def: SNATCHER, model: "snatcher" as const, hex })),
        power: 39,
      };
    case 4:
      return {
        id: "bulldozer",
        name: { en: "The Developer's Bulldozer", tr: "Müteahhidin Kepçesi" },
        short: { en: "Bulldozer", tr: "Kepçe" },
        arrive: { en: "A bulldozer is coming for the mahalle!", tr: "Kepçe mahalleyi yıkmaya geliyor!" },
        won: { en: "The mahalle stands!", tr: "Mahalle ayakta!" },
        lost: { en: "It knocked a wall down", tr: "Bir duvarı yıktı" },
        units: [{ def: BULLDOZER, model: "bulldozer", hex: at(3, 3) }],
        power: 58,
      };
    default: {
      const k = 1 + 0.1 * (stage - 5);
      return {
        id: "developer",
        name: { en: "The Developer", tr: "Müteahhit" },
        short: { en: "Developer", tr: "Müteahhit" },
        arrive: { en: "The developer wants your street!", tr: "Müteahhit sokağını istiyor!" },
        won: { en: "No towers today!", tr: "Bugün kule yok!" },
        lost: { en: "He measured the street", tr: "Sokağı ölçtü" },
        units: [
          { def: scaled(BULLDOZER, 0.8 * k), model: "bulldozer", hex: at(3, 3) }, // lighter: he's here too
          { def: scaled(DEVELOPER, k), model: "developer", hex: at(3, 5) },
        ],
        power: 78 * (1 + 0.23 * (stage - 5)),
      };
    }
  }
}
