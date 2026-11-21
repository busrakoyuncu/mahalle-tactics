// The cast: twelve neighbours, eight traits. Every character has two or three traits, so a
// team can be built several ways: a Household of Mom, Kid, Dad and Grandma; the Shopkeepers
// who also pay the rent; the Elders who start every fight with half their mana; and so on.
//
// Who they are decides how they fight. Mom throws clothes pegs and, when her mana is full,
// her slipper. The Grocer puts enemies on his tab so they have to hit him. The Uncle
// lectures the enemies around his target until they nod off.

import type { Text } from "./i18n.ts";

export type TraitId = "household" | "esnaf" | "neighbours" | "kahvehane" | "sharpshooter" | "unbothered" | "gossip" | "elder";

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
    name: { en: "Household", tr: "Hane Halkı" },
    breakpoints: [2, 4],
    values: [0.15, 0.25],
    bonus: {
      en: "Nobody touches the family: the Household attacks {15% / 25%} faster, and twice that once anyone on your team is knocked out.",
      tr: "Aileye kimse dokunamaz: Hane Halkı {%15 / %25} daha hızlı saldırır, takımından biri yere düşünce bunun iki katı.",
    },
    unit: "%",
    effect: { en: "The family attacks {v} faster, twice that once anyone falls", tr: "Aile {v} daha hızlı saldırır, biri yere düşünce iki katı" },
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
    effect: { en: "After every fight, win or lose, you earn {v} extra", tr: "Her kavgadan sonra, kazan ya da kaybet, fazladan {v} kazanırsın" },
    flavor: { en: "Business is business.", tr: "Ticaret ticarettir." },
  },
  neighbours: {
    id: "neighbours",
    name: { en: "Neighbours", tr: "Komşular" },
    breakpoints: [2, 4],
    values: [0.12, 0.3],
    bonus: {
      en: "Everyone looks out for everyone: your whole team gets {12% / 30%} more health.",
      tr: "Komşu komşunun külüne muhtaç: bütün takımın canı {%12 / %30} artar.",
    },
    unit: "%",
    effect: { en: "Your whole team gets {v} more health", tr: "Bütün takımın canı {v} artar" },
    flavor: { en: "Everyone looks out for everyone.", tr: "Komşu komşunun külüne muhtaç." },
  },
  kahvehane: {
    id: "kahvehane",
    name: { en: "Kahvehane", tr: "Kahvehane" },
    breakpoints: [2, 3],
    values: [0.07, 0.1],
    bonus: {
      en: "Tea break: every 3 seconds, Kahvehane regulars sip their tea and heal {7% / 10%} of their health.",
      tr: "Çay molası: Kahvehane müdavimleri her 3 saniyede bir çaylarından yudumlar ve canlarının {%7 / %10} kadarını geri kazanır.",
    },
    unit: "%",
    effect: { en: "Every 3 seconds, regulars heal {v} of their health", tr: "Müdavimler her 3 saniyede canlarının {v} kadarını geri kazanır" },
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
    values: [0.15, 0.22],
    bonus: {
      en: "Nothing gets to them: Unbothered units take {15% / 22%} less damage.",
      tr: "Hiçbir şey koymaz: Vurdumduymazlar {%15 / %22} daha az hasar alır.",
    },
    unit: "%",
    effect: { en: "Unbothered units take {v} less damage", tr: "Vurdumduymazlar {v} daha az hasar alır" },
    flavor: { en: "Nothing gets to them.", tr: "Hiçbir şey koymaz." },
  },
  gossip: {
    id: "gossip",
    name: { en: "Gossips", tr: "Dedikoducular" },
    breakpoints: [2, 3],
    values: [0.12, 0.25],
    bonus: {
      en: "Word gets around: whoever a Gossip hits takes {12% / 25%} more damage from everyone for 3 seconds.",
      tr: "Laf çabuk yayılır: Dedikoducunun vurduğu kişi 3 saniye boyunca herkesten {%12 / %25} daha fazla hasar alır.",
    },
    unit: "%",
    effect: { en: "Whoever a Gossip hits takes {v} more damage for 3 seconds", tr: "Dedikoducunun vurduğu kişi 3 saniye boyunca {v} daha fazla hasar alır" },
    flavor: { en: "Word gets around.", tr: "Laf çabuk yayılır." },
  },
  elder: {
    id: "elder",
    name: { en: "Elders", tr: "Büyükler" },
    breakpoints: [2, 3],
    values: [25, 40],
    bonus: {
      en: "Respect your elders: Elders start every fight with {25 / 40} mana.",
      tr: "Büyüklere saygı: Büyükler her kavgaya {25 / 40} mana ile başlar.",
    },
    unit: "",
    effect: { en: "Elders start every fight with {v} mana", tr: "Büyükler her kavgaya {v} mana ile başlar" },
    flavor: { en: "Respect your elders.", tr: "Büyüklere saygı." },
  },
};

export type Projectile = "peg" | "simit" | "ball" | "sugar" | "seed" | "candy" | "checker" | "stamp";
export type AbilityKind = "slipper" | "simit" | "ball" | "tea" | "remote" | "tab" | "rumour" | "shave" | "yarn" | "sweep" | "lecture" | "announce";

// What a character is for, shown on every card next to melee or ranged. Set from the balance
// sims (tools/balance/sim.ts roles): tanks take by far the most damage for their team; for
// skill characters the special does the work (half their damage or more, or their healing or
// help); attack characters do most of their damage with basic attacks.
export type Role = "tank" | "skill" | "attack";
export const ROLES: Record<Role, { name: Text; tip: Text }> = {
  tank: { name: { en: "Tank", tr: "Tank" }, tip: { en: "Tank: built to take the hits for the team.", tr: "Tank: takım için darbeleri karşılar." } },
  skill: {
    name: { en: "Skill", tr: "Yetenek" },
    tip: { en: "Skill: their special does most of the work (damage, healing or help).", tr: "Yetenek: işi çoğunlukla özel hareketi görür (hasar, iyileştirme ya da destek)." },
  },
  attack: { name: { en: "Attack", tr: "Saldırı" }, tip: { en: "Attack: most of their damage comes from basic attacks.", tr: "Saldırı: hasarının çoğu normal saldırılarından gelir." } },
};
export const REACH = {
  melee: { name: { en: "Melee", tr: "Yakın" }, tip: { en: "Melee: fights up close.", tr: "Yakın dövüş: burun buruna dövüşür." } },
  ranged: { name: { en: "Ranged", tr: "Uzak" }, tip: { en: "Ranged: hits from {n} hexes away.", tr: "Uzaktan: {n} kare öteden vurur." } },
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
  attackBone?: string; // the bone that lets go (default RightHand)
  specialBone?: string;
  role: Role; // what they're for: see ROLES
  attackName: Text; // what the basic attack is, for the card
  ability: { kind: AbilityKind; name: Text; text: Text; value: number };
}

export const CAST: UnitDef[] = [
  {
    id: "anne", name: { en: "Mom", tr: "Anne" }, cost: 1, traits: ["household", "sharpshooter"], role: "attack",
    hp: 500, damage: 40, attackSpeed: 0.75, range: 3, mana: 60, startMana: 0, height: 1.12, projectile: "peg",
    attackName: { en: "Throws clothes pegs", tr: "Mandal fırlatır" },
    ability: { kind: "slipper", value: 190, name: { en: "Flying Slipper", tr: "Uçan Terlik" }, text: { en: "Her slipper: 190 damage and a 1.5 second stun.", tr: "Terliği: 190 hasar ve 1,5 saniye sersemletme." } },
  },
  {
    id: "simitci", name: { en: "Simit Seller", tr: "Simitçi" }, cost: 1, traits: ["esnaf", "sharpshooter"], role: "attack",
    hp: 530, damage: 44, attackSpeed: 0.75, range: 3, mana: 70, startMana: 10, height: 1.14, projectile: "simit",
    attackName: { en: "Tosses small simits", tr: "Küçük simit atar" },
    ability: { kind: "simit", value: 190, name: { en: "Fresh Simit!", tr: "Taze Simit!" }, text: { en: "Rolls a giant simit down the street: 190 damage to every enemy in its path.", tr: "Dev bir simidi sokaktan yuvarlar: yolundaki her düşmana 190 hasar." } },
  },
  {
    id: "cocuk", name: { en: "Kid", tr: "Çocuk" }, cost: 1, traits: ["household", "sharpshooter"], role: "skill",
    hp: 480, damage: 38, attackSpeed: 0.85, range: 3, mana: 60, startMana: 0, height: 0.86, projectile: "ball",
    attackBone: "RightFoot", specialBone: "RightFoot",
    attackName: { en: "Kicks her football", tr: "Topunu şutlar" },
    ability: { kind: "ball", value: 105, name: { en: "Window Breaker", tr: "Cam Kıran" }, text: { en: "A huge kick that bounces between 3 enemies: 105 damage each.", tr: "3 düşman arasında seken dev bir şut: her birine 105 hasar." } },
  },
  {
    id: "cayci", name: { en: "Tea Boy", tr: "Çaycı" }, cost: 1, traits: ["esnaf", "kahvehane"], role: "skill",
    hp: 560, damage: 38, attackSpeed: 0.7, range: 3, mana: 60, startMana: 20, height: 1.16, projectile: "sugar",
    attackName: { en: "Flicks sugar cubes", tr: "Kesme şeker fırlatır" },
    ability: { kind: "tea", value: 220, name: { en: "Tea's on Me", tr: "Çaylar Benden" }, text: { en: "Fresh tea for the two most hurt allies: each heals 220.", tr: "En yaralı iki arkadaşına taze çay: her biri 220 can toplar." } },
  },
  {
    id: "baba", name: { en: "Dad", tr: "Baba" }, cost: 2, traits: ["household", "kahvehane", "unbothered"], role: "tank",
    hp: 820, damage: 54, attackSpeed: 0.6, range: 1, mana: 90, startMana: 20, toughness: 0.1, height: 1.18,
    attackName: { en: "Swats with the newspaper", tr: "Gazeteyle vurur" },
    ability: { kind: "remote", value: 160, name: { en: "Remote Control", tr: "Kumanda" }, text: { en: "Changes his target's channel: 160 damage and a 2 second stun.", tr: "Hedefinin kanalını değiştirir: 160 hasar ve 2 saniye sersemletme." } },
  },
  {
    id: "bakkalci", name: { en: "Grocer", tr: "Bakkal" }, cost: 2, traits: ["esnaf", "unbothered"], role: "tank",
    hp: 840, damage: 50, attackSpeed: 0.65, range: 1, mana: 70, startMana: 30, toughness: 0.1, height: 1.16,
    attackName: { en: "Smacks with the tab book", tr: "Veresiye defteriyle vurur" },
    ability: { kind: "tab", value: 300, name: { en: "On the Tab", tr: "Veresiye" }, text: { en: "Enemies within 2 hexes must attack him for 3 seconds; he gets a 300 shield and you get ₺1.", tr: "2 kare içindeki düşmanlar 3 saniye ona saldırmak zorunda kalır; 300 kalkan alır, sana ₺1 gelir." } },
  },
  {
    id: "teyze", name: { en: "Auntie", tr: "Teyze" }, cost: 2, traits: ["neighbours", "gossip", "sharpshooter"], role: "attack",
    hp: 640, damage: 48, attackSpeed: 0.7, range: 3, mana: 60, startMana: 0, height: 1.08, projectile: "seed",
    attackName: { en: "Spits sunflower seed shells", tr: "Çekirdek kabuğu fırlatır" },
    ability: { kind: "rumour", value: 140, name: { en: "Did You Hear?", tr: "Duydun mu?" }, text: { en: "A juicy rumour: 140 damage to the target and everyone next to it, who take 30% more damage for 4 seconds.", tr: "Sulu bir dedikodu: hedefe ve yanındakilere 140 hasar; 4 saniye boyunca %30 daha fazla hasar alırlar." } },
  },
  {
    id: "berber", name: { en: "Barber", tr: "Berber" }, cost: 2, traits: ["esnaf", "gossip"], role: "skill",
    hp: 760, damage: 58, attackSpeed: 0.72, range: 1, mana: 55, startMana: 0, height: 1.16,
    attackName: { en: "Snips with his scissors", tr: "Makasla keser" },
    ability: { kind: "shave", value: 320, name: { en: "Close Shave", tr: "Sıfır Numara" }, text: { en: "Leaps to the weakest enemy nearby and gives them a very close shave: 320 damage; a splash of cologne then shields him for 3 seconds.", tr: "Yakındaki en zayıf düşmanın yanına sıçrar ve onu sıfıra vurur: 320 hasar; ardından bir kolonya onu 3 saniye korur." } },
  },
  {
    id: "babaanne", name: { en: "Grandma", tr: "Babaanne" }, cost: 3, traits: ["household", "elder", "gossip"], role: "skill",
    hp: 740, damage: 56, attackSpeed: 0.7, range: 3, mana: 70, startMana: 20, height: 0.98, projectile: "candy",
    attackName: { en: "Throws hard candies", tr: "Akide şekeri atar" },
    ability: { kind: "yarn", value: 200, name: { en: "Ball of Yarn", tr: "Yün Yumağı" }, text: { en: "Tangles the target and everyone next to it: 200 damage, 40% slower for 3 seconds.", tr: "Hedefi ve yanındakileri dolaştırır: 200 hasar, 3 saniye boyunca %40 yavaşlık." } },
  },
  {
    id: "kapici", name: { en: "Caretaker", tr: "Kapıcı" }, cost: 3, traits: ["neighbours", "unbothered"], role: "tank",
    hp: 950, damage: 56, attackSpeed: 0.6, range: 1, mana: 90, startMana: 30, toughness: 0.12, height: 1.24,
    attackBone: "RightFoot", specialBone: "RightFoot",
    attackName: { en: "Shoos with his foot", tr: "Ayağıyla kovalar" },
    ability: { kind: "sweep", value: 170, name: { en: "Everybody Out!", tr: "Herkes Dışarı!" }, text: { en: "Sweeps all the way round: 170 damage and a 1 second stun to every enemy next to him.", tr: "Etrafını süpürür: yanındaki her düşmana 170 hasar ve 1 saniye sersemletme." } },
  },
  {
    id: "amca", name: { en: "Uncle", tr: "Amca" }, cost: 3, traits: ["neighbours", "kahvehane", "elder"], role: "skill",
    hp: 840, damage: 52, attackSpeed: 0.65, range: 2, mana: 80, startMana: 30, height: 1.12, projectile: "checker",
    attackName: { en: "Flicks tavla checkers", tr: "Tavla pulu fırlatır" },
    ability: { kind: "lecture", value: 140, name: { en: "In My Day…", tr: "Bizim Zamanımızda…" }, text: { en: "Lectures his target and everyone next to it until they nod off: 140 damage and 2 seconds asleep.", tr: "Hedefine ve yanındakilere nutuk çeker, uyuklayana kadar: 140 hasar ve 2 saniye uyku." } },
  },
  {
    id: "muhtar", name: { en: "Headman", tr: "Muhtar" }, cost: 4, traits: ["neighbours", "elder"], role: "skill",
    hp: 1080, damage: 76, attackSpeed: 0.75, range: 3, mana: 90, startMana: 40, height: 1.16, projectile: "stamp",
    attackName: { en: "Throws his official stamp", tr: "Mührünü fırlatır" },
    ability: { kind: "announce", value: 0.45, name: { en: "Announcement", tr: "Anons" }, text: { en: "\"Attention, neighbours!\" The whole team attacks 45% faster for 5 seconds.", tr: "\"Sayın komşularımız!\" Bütün takım 5 saniye boyunca %45 daha hızlı saldırır." } },
  },
];

export const UNIT = Object.fromEntries(CAST.map((u) => [u.id, u])) as Record<string, UnitDef>;
// What a star does, as in most auto battlers: health ×1.8 at ★2 and ×3.24 at ★3, attack damage
// and ability values ×1.5 and ×2.25. (With both at ×1.8, a ★2 one-cost beat a ★1 three-cost
// of the same gold by a wide margin in the balance sims, tools/balance/sim.ts.)
export const STAR_HEALTH = [0, 1, 1.8, 3.24];
export const STAR_DAMAGE = [0, 1, 1.5, 2.25];
export const STAR_POWER = [0, 1, 1.65, 2.7]; // a rough overall strength, for the bots' choices
export const portrait = (id: string) => `/assets/portraits/${id}.webp`;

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

// Distinct characters per trait: copies of one character count once.
export function traitCounts(ids: Iterable<string>): Partial<Record<TraitId, number>> {
  const counts: Partial<Record<TraitId, number>> = {};
  for (const id of new Set(ids)) for (const trait of UNIT[id].traits) counts[trait] = (counts[trait] ?? 0) + 1;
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
