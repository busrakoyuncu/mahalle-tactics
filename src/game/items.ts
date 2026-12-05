// Items, as in TFT but smaller: four basic items, each a plain stat; any two of them on one
// character combine into a finished item with the stats of both and an effect of its own (10
// in all, few enough to keep in your head).
// A character holds at most three. They come from the threats to the mahalle (boss rounds)
// and wait in your chest until you give them to someone. No Three.js here: the rules and the
// words; combat.ts plays the effects, items-hud draws them.

import type { Text } from "./i18n.ts";

export const COMPONENTS = ["tea", "slipper", "quilt", "cologne"] as const;
export type Component = (typeof COMPONENTS)[number];

export type ItemId =
  | Component
  | "semaver"
  | "kaynana"
  | "ceyiz"
  | "kolonya80"
  | "tabla"
  | "demlik"
  | "mendil"
  | "supurge"
  | "kantar"
  | "ihlamur";

export const MAX_ITEMS = 3; // per character
export const CHEST_SIZE = 10; // items waiting to be given out
export const START_ITEMS = 2; // basic items in every chest when a game begins

// What an item adds. Shares are fractions (0.15 = +15%).
export interface ItemStats {
  attackSpeed?: number; // basic attacks per second, as a share
  damage?: number; // basic attack damage, as a share
  health?: number; // flat
  power?: number; // what a special does (damage, healing, shields), as a share
}

export interface ItemDef {
  id: ItemId;
  name: Text;
  recipe?: readonly [Component, Component];
  stats: ItemStats;
  effect?: Text; // what a finished item does beyond its stats
}

const BASIC: Record<Component, { name: Text; stats: ItemStats }> = {
  tea: { name: { en: "Tea Glass", tr: "Çay Bardağı" }, stats: { attackSpeed: 0.18 } },
  slipper: { name: { en: "Slipper", tr: "Terlik" }, stats: { damage: 0.18 } },
  quilt: { name: { en: "Quilt", tr: "Yorgan" }, stats: { health: 110 } },
  cologne: { name: { en: "Lemon Cologne", tr: "Kolonya" }, stats: { power: 0.25 } },
};

// Finished items: [id, first part, second part, name, effect]
const FINISHED: [ItemId, Component, Component, Text, Text][] = [
  [
    "semaver",
    "tea",
    "tea",
    { en: "Samovar", tr: "Semaver" },
    { en: "Every attack makes it 6% faster, up to 60%.", tr: "Her saldırıda %6 hızlanır, en çok %60." },
  ],
  [
    "kaynana",
    "slipper",
    "slipper",
    { en: "Mother-in-Law's Slipper", tr: "Kaynananın Terliği" },
    {
      en: "Every third attack stuns the target for 0.8 seconds.",
      tr: "Her üçüncü saldırı hedefi 0,8 saniye sersemletir.",
    },
  ],
  [
    "ceyiz",
    "quilt",
    "quilt",
    { en: "Dowry Chest", tr: "Çeyiz Sandığı" },
    { en: "Heals 1% of its health every second.", tr: "Her saniye canının %1'ini yeniler." },
  ],
  [
    "kolonya80",
    "cologne",
    "cologne",
    { en: "80° Cologne", tr: "80 Derece Kolonya" },
    {
      en: "Its specials also hit enemies next to the target for 50%.",
      tr: "Özel hareketleri hedefin yanındaki düşmanlara da %50 vurur.",
    },
  ],
  [
    "tabla",
    "tea",
    "slipper",
    { en: "Simit Tray", tr: "Simit Tablası" },
    {
      en: "Every attack also hits another enemy nearby for 50%.",
      tr: "Her saldırı yakındaki bir düşmana da %50 vurur.",
    },
  ],
  [
    "demlik",
    "tea",
    "quilt",
    { en: "Teapot", tr: "Demlik" },
    { en: "Heals for 10% of the damage it deals.", tr: "Verdiği hasarın %10'u kadar iyileşir." },
  ],
  [
    "mendil",
    "tea",
    "cologne",
    { en: "Cologne Hanky", tr: "Kolonyalı Mendil" },
    {
      en: "After its special, attacks 60% faster for 4 seconds.",
      tr: "Özelinden sonra 4 saniye %60 daha hızlı saldırır.",
    },
  ],
  [
    "supurge",
    "slipper",
    "quilt",
    { en: "Caretaker's Broom", tr: "Kapıcının Süpürgesi" },
    {
      en: "Every attack also hits the enemy behind the target for 75%.",
      tr: "Her saldırı hedefin arkasındaki düşmana da %75 vurur.",
    },
  ],
  [
    "kantar",
    "slipper",
    "cologne",
    { en: "Grocer's Scales", tr: "Bakkal Kantarı" },
    {
      en: "Deals 45% more damage to enemies above half health.",
      tr: "Canı yarıdan fazla olan düşmanlara %45 fazla hasar verir.",
    },
  ],
  [
    "ihlamur",
    "quilt",
    "cologne",
    { en: "Linden Tea", tr: "Ihlamur" },
    {
      en: "Its special also heals it for 12% of its health.",
      tr: "Özel hareketinden sonra canının %12'si kadar iyileşir.",
    },
  ],
];

const sum = (a: ItemStats, b: ItemStats): ItemStats => {
  const out: ItemStats = { ...a };
  for (const [k, v] of Object.entries(b) as [keyof ItemStats, number][]) out[k] = (out[k] ?? 0) + v;
  return out;
};

export const ITEMS = {} as Record<ItemId, ItemDef>;
for (const c of COMPONENTS) ITEMS[c] = { id: c, name: BASIC[c].name, stats: BASIC[c].stats };
for (const [id, a, b, name, effect] of FINISHED)
  ITEMS[id] = { id, name, recipe: [a, b], stats: sum(BASIC[a].stats, BASIC[b].stats), effect };

export const isComponent = (id: ItemId): id is Component => (COMPONENTS as readonly string[]).includes(id);

// What two basic items make, in either order.
export function combine(a: Component, b: Component): ItemId {
  const found = FINISHED.find(([, x, y]) => (x === a && y === b) || (x === b && y === a));
  return found![0];
}

// Everything the items on one character add up to.
export function itemStats(items: readonly ItemId[]): ItemStats {
  return items.reduce<ItemStats>((total, id) => sum(total, ITEMS[id].stats), {});
}

// Whether `item` can go onto a character holding `held`, and what it holds after.
export function equipResult(held: readonly ItemId[], item: ItemId): ItemId[] | undefined {
  if (isComponent(item)) {
    const at = held.findIndex((h) => isComponent(h));
    if (at >= 0) {
      const next = [...held];
      next[at] = combine(held[at] as Component, item);
      return next;
    }
  }
  return held.length < MAX_ITEMS ? [...held, item] : undefined;
}

export const randomComponent = (): Component => COMPONENTS[Math.floor(Math.random() * COMPONENTS.length)];
