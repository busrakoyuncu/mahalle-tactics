// The cast: twenty neighbours, nine traits. Every character has two or three traits, so a
// team can be built several ways: a Household of Mom, Kid, Dad and Grandma; the Shopkeepers
// who also pay the rent; the Elders who start every fight with half their mana; and so on.
// Three traits go up to six: the Street Vendors (Seyyar), the Gossips and the Neighbours, each
// with seven members, so a team can be built around one of them.
//
// Who they are decides how they fight. Mom throws clothes pegs and, when her mana is full,
// her slipper. The Grocer puts enemies on his tab so they have to hit him. The Uncle
// lectures the enemies around his target until they nod off.

import { asset } from "../assets.ts";
import type { Text } from "./i18n.ts";

export type TraitId =
  "household" | "esnaf" | "neighbours" | "kahvehane" | "sharpshooter" | "unbothered" | "gossip" | "elder" | "seyyar";

export interface TraitDef {
  id: TraitId;
  name: Text;
  breakpoints: number[];
  values: number[]; // the bonus at each breakpoint
  bonus: Text; // {a / b} marks the value per breakpoint
  unit: "%" | "₺" | ""; // how a value reads
  effect: Text; // one breakpoint's effect, {v} for its value
  flavor: Text;
}

// A trait value as it reads in each language: 30% / %30, ₺2, 60.
export function traitAmount(def: TraitDef, value: number, lang: "en" | "tr"): string {
  if (def.unit === "%") return lang === "tr" ? `%${Math.round(value * 100)}` : `${Math.round(value * 100)}%`;
  if (def.unit === "₺") return `₺${value}`;
  return String(value);
}

export const TRAITS: Record<TraitId, TraitDef> = {
  household: {
    id: "household",
    name: { en: "Household", tr: "Aile" },
    breakpoints: [2, 4],
    values: [0.15, 0.19],
    bonus: {
      en: "Nobody touches the family: the Household attacks {15% / 19%} faster, and twice that once anyone on your team is knocked out.",
      tr: "Aileye kimse dokunamaz: Aile {%15 / %19} daha hızlı saldırır, takımından biri yere düşünce bunun iki katı.",
    },
    unit: "%",
    effect: {
      en: "The family attacks {v} faster, twice that once anyone falls",
      tr: "Aile {v} daha hızlı saldırır, biri yere düşünce iki katı",
    },
    flavor: { en: "Nobody touches the family.", tr: "Aileye kimse dokunamaz." },
  },
  esnaf: {
    id: "esnaf",
    name: { en: "Shopkeepers", tr: "Esnaf" },
    breakpoints: [2, 4],
    values: [1, 3],
    bonus: {
      en: "Business is business: after every fight, win or lose, you earn {₺1 / ₺3} extra.",
      tr: "Ticaret ticarettir: her kavgadan sonra, kazan ya da kaybet, fazladan {₺1 / ₺3} kazanırsın.",
    },
    unit: "₺",
    effect: {
      en: "After every fight, win or lose, you earn {v} extra",
      tr: "Her kavgadan sonra, kazan ya da kaybet, fazladan {v} kazanırsın",
    },
    flavor: { en: "Business is business.", tr: "Ticaret ticarettir." },
  },
  neighbours: {
    id: "neighbours",
    name: { en: "Neighbours", tr: "Komşular" },
    breakpoints: [2, 4, 6],
    values: [0.12, 0.3, 0.5],
    bonus: {
      en: "Everyone looks out for everyone: your whole team gets {12% / 30% / 50%} more health.",
      tr: "Komşu komşunun külüne muhtaç: bütün takımın canı {%12 / %30 / %50} artar.",
    },
    unit: "%",
    effect: { en: "Your whole team gets {v} more health", tr: "Bütün takımın canı {v} artar" },
    flavor: { en: "Everyone looks out for everyone.", tr: "Komşu komşunun külüne muhtaç." },
  },
  kahvehane: {
    id: "kahvehane",
    name: { en: "Kahvehane", tr: "Kahvehane" },
    breakpoints: [2, 4],
    values: [0.07, 0.12],
    bonus: {
      en: "Tea break: every 3 seconds, Kahvehane regulars sip their tea and heal {7% / 12%} of their health.",
      tr: "Çay molası: Kahvehane müdavimleri her 3 saniyede bir çaylarından yudumlar ve canlarının {%7 / %12} kadarını geri kazanır.",
    },
    unit: "%",
    effect: {
      en: "Every 3 seconds, regulars heal {v} of their health",
      tr: "Müdavimler her 3 saniyede canlarının {v} kadarını geri kazanır",
    },
    flavor: { en: "Tea break!", tr: "Çay molası!" },
  },
  sharpshooter: {
    id: "sharpshooter",
    name: { en: "Sharpshooters", tr: "Nişancılar" },
    breakpoints: [2, 4],
    values: [0.25, 0.4],
    bonus: {
      en: "Years of practice with slippers and footballs: Sharpshooters deal {25% / 40%} more damage.",
      tr: "Terlikle, topla yılların tecrübesi: Nişancılar {%25 / %40} daha fazla hasar verir.",
    },
    unit: "%",
    effect: { en: "Sharpshooters deal {v} more damage", tr: "Nişancılar {v} daha fazla hasar verir" },
    flavor: { en: "Years of practice with slippers and footballs.", tr: "Terlikle, topla yılların tecrübesi." },
  },
  unbothered: {
    id: "unbothered",
    name: { en: "Unbothered", tr: "Vurdumduymaz" },
    breakpoints: [2, 3],
    values: [0.12, 0.22],
    bonus: {
      en: "Nothing gets to them: Unbothered units take {12% / 22%} less damage.",
      tr: "Hiçbir şey koymaz: Vurdumduymazlar {%12 / %22} daha az hasar alır.",
    },
    unit: "%",
    effect: { en: "Unbothered units take {v} less damage", tr: "Vurdumduymazlar {v} daha az hasar alır" },
    flavor: { en: "Nothing gets to them.", tr: "Hiçbir şey koymaz." },
  },
  gossip: {
    id: "gossip",
    name: { en: "Gossips", tr: "Dedikoducular" },
    breakpoints: [2, 4, 6],
    values: [0.18, 0.28, 0.6],
    bonus: {
      en: "Word gets around: whoever a Gossip hits takes {18% / 28% / 60%} more damage from everyone for 3 seconds.",
      tr: "Laf çabuk yayılır: Dedikoducunun vurduğu kişi 3 saniye boyunca herkesten {%18 / %28 / %60} daha fazla hasar alır.",
    },
    unit: "%",
    effect: {
      en: "Whoever a Gossip hits takes {v} more damage for 3 seconds",
      tr: "Dedikoducunun vurduğu kişi 3 saniye boyunca {v} daha fazla hasar alır",
    },
    flavor: { en: "Word gets around.", tr: "Laf çabuk yayılır." },
  },
  elder: {
    id: "elder",
    name: { en: "Elders", tr: "Büyükler" },
    breakpoints: [2, 4],
    values: [25, 50],
    bonus: {
      en: "Respect your elders: Elders start every fight with {25 / 50} mana.",
      tr: "Büyüklere saygı: Büyükler her kavgaya {25 / 50} mana ile başlar.",
    },
    unit: "",
    effect: { en: "Elders start every fight with {v} mana", tr: "Büyükler her kavgaya {v} mana ile başlar" },
    flavor: { en: "Respect your elders.", tr: "Büyüklere saygı." },
  },
  seyyar: {
    id: "seyyar",
    name: { en: "Street Vendors", tr: "Seyyar" },
    breakpoints: [2, 4, 6],
    values: [26, 32, 60],
    bonus: {
      en: "Shouting over each other: when a Street Vendor uses its special, the other Street Vendors gain {26 / 32 / 60} mana.",
      tr: "Birbirinden yüksek bağırırlar: bir Seyyar özel hareketini yapınca diğer Seyyarlar {26 / 32 / 60} mana kazanır.",
    },
    unit: "",
    effect: {
      en: "When one uses its special, the others gain {v} mana",
      tr: "Biri özel hareketini yapınca diğerleri {v} mana kazanır",
    },
    flavor: { en: "Simiiit! Tüüüpçüüü! Boozaaa!", tr: "Simiiit! Tüüüpçüüü! Boozaaa!" },
  },
};

export type Projectile =
  | "peg"
  | "simit"
  | "ball"
  | "sugar"
  | "seed"
  | "candy"
  | "checker"
  | "stamp"
  | "mussel"
  | "chestnut"
  | "nut"
  | "leblebi";
export type AbilityKind =
  | "slipper"
  | "simit"
  | "ball"
  | "tea"
  | "remote"
  | "tab"
  | "rumour"
  | "shave"
  | "yarn"
  | "sweep"
  | "lecture"
  | "announce"
  | "lemon"
  | "water"
  | "coals"
  | "tomato"
  | "slam"
  | "loudspeaker"
  | "boza"
  | "twirl";

// What a character is for, shown on every card next to melee or ranged. Set from the balance
// sims (tools/balance/sim.ts roles): tanks take by far the most damage for their team; for
// skill characters the special does the work (half their damage or more, or their healing or
// help); attack characters do most of their damage with basic attacks.
export type Role = "tank" | "skill" | "attack";
export const ROLES: Record<Role, { name: Text; tip: Text }> = {
  tank: {
    name: { en: "Tank", tr: "Tank" },
    tip: { en: "Tank: built to take the hits for the team.", tr: "Tank: takım için darbeleri karşılar." },
  },
  skill: {
    name: { en: "Skill", tr: "Yetenek" },
    tip: {
      en: "Skill: their special does most of the work (damage, healing or help).",
      tr: "Yetenek: işi çoğunlukla özel hareketi görür (hasar, iyileştirme ya da destek).",
    },
  },
  attack: {
    name: { en: "Attack", tr: "Saldırı" },
    tip: {
      en: "Attack: most of their damage comes from basic attacks.",
      tr: "Saldırı: hasarının çoğu normal saldırılarından gelir.",
    },
  },
};
export const REACH = {
  melee: {
    name: { en: "Melee", tr: "Yakın" },
    tip: { en: "Melee: fights up close.", tr: "Yakın dövüş: burun buruna dövüşür." },
  },
  ranged: {
    name: { en: "Ranged", tr: "Uzak" },
    tip: { en: "Ranged: hits from {n} hexes away.", tr: "Uzaktan: {n} kare öteden vurur." },
  },
};

export interface UnitDef {
  id: string;
  name: Text;
  cost: 1 | 2 | 3 | 4;
  traits: TraitId[];
  hp: number;
  damage: number;
  attackSpeed: number; // attacks a second
  range: number; // in hexes; 1 is melee
  mana: number;
  startMana: number;
  toughness?: number; // share of damage shrugged off
  height: number; // world units, before stars
  projectile?: Projectile; // what the basic attack throws; none for melee
  attackBone?: string; // the bone that lets go or lands it (default: a throw's right hand; a strike's furthest-reaching limb)
  attack2Bone?: string; // the same for the second attack, where the measure gets it wrong (a kick with flailing arms)
  specialBone?: string;
  role: Role; // what they're for: see ROLES
  attackName: Text; // what the basic attack is, for the card
  ability: { kind: AbilityKind; name: Text; text: Text; value: number };
}

export const CAST: UnitDef[] = [
  {
    id: "anne",
    name: { en: "Mom", tr: "Anne" },
    cost: 1,
    traits: ["household", "sharpshooter"],
    role: "attack",
    hp: 500,
    damage: 40,
    attackSpeed: 0.75,
    range: 3,
    mana: 60,
    startMana: 0,
    height: 1.12,
    projectile: "peg",
    attackName: { en: "Throws clothes pegs", tr: "Mandal fırlatır" },
    ability: {
      kind: "slipper",
      value: 190,
      name: { en: "Flying Slipper", tr: "Uçan Terlik" },
      text: {
        en: "Her slipper: 190 damage and a 1.5 second stun.",
        tr: "Terliği: 190 hasar ve 1,5 saniye sersemletme.",
      },
    },
  },
  {
    id: "simitci",
    name: { en: "Simit Seller", tr: "Simitçi" },
    cost: 1,
    traits: ["esnaf", "sharpshooter", "seyyar"],
    role: "attack",
    hp: 530,
    damage: 44,
    attackSpeed: 0.75,
    range: 3,
    mana: 70,
    startMana: 10,
    height: 1.14,
    projectile: "simit",
    attackName: { en: "Tosses small simits", tr: "Küçük simit atar" },
    ability: {
      kind: "simit",
      value: 190,
      name: { en: "Fresh Simit!", tr: "Taze Simit!" },
      text: {
        en: "Rolls a giant simit down the street: 190 damage to every enemy in its path.",
        tr: "Dev bir simidi sokaktan yuvarlar: yolundaki her düşmana 190 hasar.",
      },
    },
  },
  {
    id: "cocuk",
    name: { en: "Kid", tr: "Çocuk" },
    cost: 1,
    traits: ["household", "sharpshooter"],
    role: "skill",
    hp: 480,
    damage: 38,
    attackSpeed: 0.85,
    range: 3,
    mana: 60,
    startMana: 0,
    height: 0.86,
    projectile: "ball",
    attackBone: "RightFoot",
    specialBone: "RightFoot",
    attackName: { en: "Kicks her football", tr: "Topunu şutlar" },
    ability: {
      kind: "ball",
      value: 105,
      name: { en: "Window Breaker", tr: "Cam Kıran" },
      text: {
        en: "A huge kick that bounces between 3 enemies: 105 damage each.",
        tr: "3 düşman arasında seken dev bir şut: her birine 105 hasar.",
      },
    },
  },
  {
    id: "cayci",
    name: { en: "Tea Boy", tr: "Çaycı" },
    cost: 1,
    traits: ["esnaf", "kahvehane"],
    role: "skill",
    hp: 610,
    damage: 41,
    attackSpeed: 0.7,
    range: 3,
    mana: 60,
    startMana: 20,
    height: 1.16,
    projectile: "sugar",
    attackName: { en: "Flicks sugar cubes", tr: "Kesme şeker fırlatır" },
    ability: {
      kind: "tea",
      value: 250,
      name: { en: "Tea's on Me", tr: "Çaylar Benden" },
      text: {
        en: "Fresh tea for the two most hurt allies: each heals 250.",
        tr: "En yaralı iki arkadaşına taze çay: her biri 250 can toplar.",
      },
    },
  },
  {
    id: "baba",
    name: { en: "Dad", tr: "Baba" },
    cost: 2,
    traits: ["household", "kahvehane", "unbothered"],
    role: "tank",
    hp: 880,
    damage: 58,
    attackSpeed: 0.6,
    range: 1,
    mana: 90,
    startMana: 20,
    toughness: 0.1,
    height: 1.18,
    attack2Bone: "RightFoot", // the second attack is a kick
    attackName: { en: "Swats with the newspaper", tr: "Gazeteyle vurur" },
    ability: {
      kind: "remote",
      value: 160,
      name: { en: "Remote Control", tr: "Kumanda" },
      text: {
        en: "Changes his target's channel: 160 damage and a 2 second stun.",
        tr: "Hedefinin kanalını değiştirir: 160 hasar ve 2 saniye sersemletme.",
      },
    },
  },
  {
    id: "bakkalci",
    name: { en: "Grocer", tr: "Bakkal Abi" },
    cost: 2,
    traits: ["esnaf", "unbothered"],
    role: "tank",
    hp: 960,
    damage: 54,
    attackSpeed: 0.65,
    range: 1,
    mana: 70,
    startMana: 30,
    toughness: 0.1,
    height: 1.16,
    attackBone: "RightFoot", // the kick off the doorstep: the arms flail further, the foot lands it
    attackName: { en: "Kicks them off the doorstep", tr: "Dükkânın önünden tekmeyle kovar" },
    ability: {
      kind: "tab",
      value: 300,
      name: { en: "On the Tab", tr: "Veresiye" },
      text: {
        en: "Enemies within 2 hexes must attack him for 3 seconds; he gets a 300 shield and you get ₺1.",
        tr: "2 kare içindeki düşmanlar 3 saniye ona saldırmak zorunda kalır; 300 kalkan alır, sana ₺1 gelir.",
      },
    },
  },
  {
    id: "teyze",
    name: { en: "Auntie", tr: "Teyze" },
    cost: 2,
    traits: ["neighbours", "gossip", "sharpshooter"],
    role: "attack",
    hp: 640,
    damage: 44,
    attackSpeed: 0.7,
    range: 3,
    mana: 60,
    startMana: 0,
    height: 1.08,
    projectile: "seed",
    attackName: { en: "Spits sunflower seed shells", tr: "Çekirdek kabuğu fırlatır" },
    ability: {
      kind: "rumour",
      value: 125,
      name: { en: "Did You Hear?", tr: "Duydun mu?" },
      text: {
        en: "A juicy rumour: 125 damage to the target and everyone next to it, who take 30% more damage for 4 seconds.",
        tr: "Sulu bir dedikodu: hedefe ve yanındakilere 125 hasar; 4 saniye boyunca %30 daha fazla hasar alırlar.",
      },
    },
  },
  {
    id: "berber",
    name: { en: "Barber", tr: "Berber" },
    cost: 2,
    traits: ["esnaf", "gossip"],
    role: "skill",
    hp: 760,
    damage: 63,
    attackSpeed: 0.72,
    range: 1,
    mana: 55,
    startMana: 0,
    height: 1.16,
    attackName: { en: "Snips with his scissors", tr: "Makasla keser" },
    ability: {
      kind: "shave",
      value: 320,
      name: { en: "Close Shave", tr: "Sıfır Numara" },
      text: {
        en: "Leaps to the weakest enemy nearby and gives them a very close shave: 320 damage; a splash of cologne then shields him for 3 seconds.",
        tr: "Yakındaki en zayıf düşmanın yanına sıçrar ve onu sıfıra vurur: 320 hasar; ardından kolonyası kendisini 3 saniye korur.",
      },
    },
  },
  {
    id: "babaanne",
    name: { en: "Grandma", tr: "Babaanne" },
    cost: 3,
    traits: ["household", "elder", "gossip"],
    role: "skill",
    hp: 740,
    damage: 56,
    attackSpeed: 0.7,
    range: 3,
    mana: 70,
    startMana: 20,
    height: 0.98,
    projectile: "candy",
    attackName: { en: "Throws hard candies", tr: "Akide şekeri atar" },
    ability: {
      kind: "yarn",
      value: 200,
      name: { en: "Ball of Yarn", tr: "Yün Yumağı" },
      text: {
        en: "Tangles the target and everyone next to it: 200 damage, 40% slower for 3 seconds.",
        tr: "Hedefi ve yanındakileri dolaştırır: 200 hasar, 3 saniye boyunca %40 yavaşlık.",
      },
    },
  },
  {
    id: "kapici",
    name: { en: "Caretaker", tr: "Kapıcı" },
    cost: 3,
    traits: ["neighbours", "unbothered"],
    role: "tank",
    hp: 1030,
    damage: 56,
    attackSpeed: 0.6,
    range: 1,
    mana: 90,
    startMana: 30,
    toughness: 0.12,
    height: 1.24,
    attackBone: "RightFoot",
    specialBone: "RightFoot",
    attackName: { en: "Shoos with his foot", tr: "Ayağıyla kovalar" },
    ability: {
      kind: "sweep",
      value: 170,
      name: { en: "Everybody Out!", tr: "Herkes Dışarı!" },
      text: {
        en: "Sweeps all the way round: 170 damage and a 1 second stun to every enemy next to him.",
        tr: "Etrafını süpürür: yanındaki her düşmana 170 hasar ve 1 saniye sersemletme.",
      },
    },
  },
  {
    id: "amca",
    name: { en: "Uncle", tr: "Amca" },
    cost: 3,
    traits: ["neighbours", "kahvehane", "elder"],
    role: "skill",
    hp: 840,
    damage: 52,
    attackSpeed: 0.65,
    range: 2,
    mana: 80,
    startMana: 30,
    height: 1.12,
    projectile: "checker",
    attackName: { en: "Flicks tavla checkers", tr: "Tavla pulu fırlatır" },
    ability: {
      kind: "lecture",
      value: 140,
      name: { en: "In My Day…", tr: "Bizim Zamanımızda…" },
      text: {
        en: "Lectures his target and everyone next to it until they nod off: 140 damage and 2 seconds asleep.",
        tr: "Hedefine ve yanındakilere uyuklayana kadar nutuk çeker: 140 hasar ve 2 saniye uyku.",
      },
    },
  },
  {
    id: "muhtar",
    name: { en: "Headman", tr: "Muhtar" },
    cost: 4,
    traits: ["neighbours", "elder"],
    role: "skill",
    hp: 1080,
    damage: 76,
    attackSpeed: 0.75,
    range: 3,
    mana: 90,
    startMana: 40,
    height: 1.16,
    projectile: "stamp",
    attackName: { en: "Throws his official stamp", tr: "Mührünü fırlatır" },
    ability: {
      kind: "announce",
      value: 0.45,
      name: { en: "Announcement", tr: "Anons" },
      text: {
        en: '"Attention, neighbours!" The whole team attacks 45% faster for 5 seconds.',
        tr: '"Sayın komşularımız!" Bütün takım 5 saniye boyunca %45 daha hızlı saldırır.',
      },
    },
  },
  // ---- the street vendors and the delivery men -----------------------------------------
  {
    id: "midyeci",
    name: { en: "Mussel Seller", tr: "Midyeci" },
    cost: 1,
    traits: ["seyyar", "sharpshooter"],
    role: "skill",
    hp: 500,
    damage: 42,
    attackSpeed: 0.78,
    range: 3,
    mana: 60,
    startMana: 0,
    height: 1.12,
    projectile: "mussel",
    attackName: { en: "Flicks stuffed mussels", tr: "Midye dolması fırlatır" },
    ability: {
      kind: "lemon",
      value: 150,
      name: { en: "With Lemon!", tr: "Limonlu!" },
      text: {
        en: "A lemon that bursts over the target and everyone next to it: 150 damage, 30% slower for 2.5 seconds.",
        tr: "Hedefin ve yanındakilerin üstünde patlayan bir limon: 150 hasar, 2,5 saniye %30 yavaşlık.",
      },
    },
  },
  {
    id: "sucu",
    name: { en: "Water Man", tr: "Sucu" },
    cost: 1,
    traits: ["gossip", "neighbours"],
    role: "tank",
    hp: 600,
    damage: 40,
    attackSpeed: 0.65,
    range: 1,
    mana: 80,
    startMana: 20,
    toughness: 0.08,
    height: 1.14,
    attackName: { en: "Splashes them from his jug", tr: "Bidonundan su çarpar" },
    ability: {
      kind: "water",
      value: 120,
      name: { en: "Water's Here!", tr: "Su Geldi!" },
      text: {
        en: "Splashes water over the allies within 2 hexes: each heals 120 and gains 15 mana. Allies next to him always gain mana a little faster.",
        tr: "2 kare içindeki arkadaşlarına su serper: her biri 120 can ve 15 mana kazanır. Yanındaki arkadaşları hep biraz daha hızlı mana toplar.",
      },
    },
  },
  {
    id: "misirci",
    name: { en: "Corn Seller", tr: "Mısırcı" },
    cost: 2,
    traits: ["seyyar", "kahvehane"],
    role: "skill",
    hp: 700,
    damage: 48,
    attackSpeed: 0.7,
    range: 3,
    mana: 60,
    startMana: 10,
    height: 1.1,
    projectile: "chestnut",
    attackName: { en: "Throws roast chestnuts", tr: "Kestane fırlatır" },
    ability: {
      kind: "coals",
      value: 100,
      name: { en: "Piping Hot!", tr: "Sıcak Sıcak!" },
      text: {
        en: "Hot coals over the target and the tiles around it: enemies on them burn for 100 damage a second for 3 seconds.",
        tr: "Hedefin ve çevresindeki karelerin üstüne kor saçar: üstündeki düşmanlar 3 saniye boyunca saniyede 100 hasar alır.",
      },
    },
  },
  {
    id: "pazarci",
    name: { en: "Market Woman", tr: "Pazarcı" },
    cost: 2,
    traits: ["esnaf", "gossip"],
    role: "skill",
    hp: 860,
    damage: 60,
    attackSpeed: 0.7,
    range: 1,
    mana: 70,
    startMana: 10,
    toughness: 0.05,
    height: 1.12,
    attack2Bone: "RightFoot", // the second attack is a kick
    attackName: { en: "Swats with her strong arms", tr: "Güçlü kollarıyla vurur" },
    ability: {
      kind: "tomato",
      value: 190,
      name: { en: "Fresh Ones!", tr: "Taze Bunlar!" },
      text: {
        en: "A crate of tomatoes bursts over the target and everyone next to it: 190 damage, and they hit 25% weaker for 3 seconds.",
        tr: "Bir kasa domates hedefin ve yanındakilerin üstünde patlar: 190 hasar, 3 saniye boyunca %25 daha zayıf vururlar.",
      },
    },
  },
  {
    id: "tupcu",
    name: { en: "Gas Man", tr: "Tüpçü" },
    cost: 3,
    traits: ["seyyar", "neighbours"],
    role: "tank",
    hp: 1000,
    damage: 58,
    attackSpeed: 0.6,
    range: 1,
    mana: 90,
    startMana: 30,
    toughness: 0.12,
    height: 1.24,
    specialBone: "RightFoot",
    attack2Bone: "RightFoot", // the second attack is a kick
    attackName: { en: "Swings like a mule", tr: "Katır gibi savurur" },
    ability: {
      kind: "slam",
      value: 160,
      name: { en: "Gaaas!", tr: "Tüüüpçüüü!" },
      text: {
        en: "Slams his gas cylinder down: 160 damage and a 1.5 second stun to every enemy next to him.",
        tr: "Tüpünü yere çarpar: yanındaki her düşmana 160 hasar ve 1,5 saniye sersemletme.",
      },
    },
  },
  {
    id: "hurdaci",
    name: { en: "Junk Man", tr: "Hurdacı" },
    cost: 3,
    traits: ["seyyar", "gossip"],
    role: "skill",
    hp: 840,
    damage: 58,
    attackSpeed: 0.65,
    range: 2,
    mana: 70,
    startMana: 20,
    height: 1.12,
    projectile: "nut",
    attackName: { en: "Throws old nuts and bolts", tr: "Eski vida somun atar" },
    ability: {
      kind: "loudspeaker",
      value: 210,
      name: { en: "Junk Buyer!", tr: "Hurdacııı!" },
      text: {
        en: "Shouts through his loudspeaker: 210 damage to every enemy in a cone 3 hexes long, who also lose 30 mana.",
        tr: "Hoparlöründen önündeki 3 karelik alana bağırır: oradaki her düşmana 210 hasar ve 30 mana kaybı.",
      },
    },
  },
  {
    id: "bozaci",
    name: { en: "Boza Seller", tr: "Bozacı" },
    cost: 4,
    traits: ["seyyar", "elder", "neighbours"],
    role: "skill",
    hp: 1140,
    damage: 72,
    attackSpeed: 0.7,
    range: 3,
    mana: 90,
    startMana: 30,
    height: 1.16,
    projectile: "leblebi",
    attackName: { en: "Flicks roasted chickpeas", tr: "Leblebi fırlatır" },
    ability: {
      kind: "boza",
      value: 340,
      name: { en: "Boozaa!", tr: "Boozaaa!" },
      text: {
        en: "His night call: a warm lantern light heals the allies within 2 hexes for 340 over 4 seconds; half as much again on a night round.",
        tr: "Gece seslenişi: fenerinin ılık ışığı 2 kare içindeki arkadaşlarını 4 saniyede 340 iyileştirir; gece turlarında bunun bir buçuk katı.",
      },
    },
  },
  {
    id: "dondurmaci",
    name: { en: "Ice Cream Man", tr: "Dondurmacı" },
    cost: 4,
    traits: ["seyyar", "gossip"],
    role: "attack",
    hp: 1000,
    damage: 72,
    attackSpeed: 0.78,
    range: 1,
    mana: 70,
    startMana: 10,
    toughness: 0.08,
    height: 1.16,
    attack2Bone: "RightFoot", // the second attack is a kick
    attackName: { en: "Jabs with his ice cream paddle", tr: "Dondurma küreğiyle dürter" },
    ability: {
      kind: "twirl",
      value: 190,
      name: { en: "Maraş Trick", tr: "Maraş Numarası" },
      text: {
        en: "Twirls his ice cream paddle: 190 damage to every enemy next to him, 40% slower for 2.5 seconds, and he steals 25 mana from each. The first attack on him each fight misses.",
        tr: "Dondurma küreğini çevirir: yanındaki her düşmana 190 hasar, 2,5 saniye %40 yavaşlık, her birinden 25 mana çalar. Her kavgada ona yapılan ilk saldırı boşa gider.",
      },
    },
  },
];

export const UNIT = Object.fromEntries(CAST.map((u) => [u.id, u])) as Record<string, UnitDef>;
// What a star does, as in most auto battlers: health ×1.8 at ★2 and ×3.24 at ★3, attack damage
// and ability values ×1.5 and ×2.25. (With both at ×1.8, a ★2 one-cost beat a ★1 three-cost
// of the same gold by a wide margin in the balance sims, tools/balance/sim.ts.)
export const STAR_HEALTH = [0, 1, 1.8, 3.24];
export const STAR_DAMAGE = [0, 1, 1.5, 2.25];
export const STAR_POWER = [0, 1, 1.65, 2.7]; // a rough overall strength, for the bots' choices
export const portrait = (id: string) => asset(`portraits/${id}.webp`);

// Copies of each character in the shared pool, by cost.
export const POOL_SIZE: Record<number, number> = { 1: 22, 2: 18, 3: 14, 4: 10 };

// Shop odds by team size (the player's level), cost 1 → 4.
export const SHOP_ODDS: Record<number, number[]> = {
  2: [100, 0, 0, 0],
  3: [75, 25, 0, 0],
  4: [55, 32, 13, 0],
  5: [45, 33, 20, 2],
  6: [30, 40, 25, 5],
  7: [20, 35, 35, 10],
  8: [15, 27, 38, 20],
  9: [10, 25, 40, 25],
};

// Distinct characters per trait: copies of one character count once. Anyone not in the cast (a
// threat to the mahalle) counts for nothing.
export function traitCounts(ids: Iterable<string>): Partial<Record<TraitId, number>> {
  const counts: Partial<Record<TraitId, number>> = {};
  for (const id of new Set(ids)) for (const trait of UNIT[id]?.traits ?? []) counts[trait] = (counts[trait] ?? 0) + 1;
  return counts;
}

// The active level of a trait: 0 = off, 1 = first breakpoint, …
export function traitLevel(trait: TraitId, count: number): number {
  return TRAITS[trait].breakpoints.filter((b) => count >= b).length;
}

export function traitValue(trait: TraitId, count: number): number {
  const level = traitLevel(trait, count);
  return level ? TRAITS[trait].values[level - 1] : 0;
}
