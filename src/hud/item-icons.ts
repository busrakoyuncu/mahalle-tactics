// Item icons and their tooltip words. Every item is a painted picture (cut from one painted
// sheet: tools/assets/item-sheet.ts, tools/assets/item_icons.py) on a solid tile of its own
// colour with a dark rim, so it reads on the board, the street and the HUD alike; a finished
// item's tile also has a gold ring.

import { asset } from "../assets.ts";
import { lang, t, tx } from "../game/i18n.ts";
import { COMPONENTS, combine, type Component, isComponent, ITEMS, type ItemId, type ItemStats } from "../game/items.ts";
import { richTip } from "./tooltip.ts";

type Finished = Exclude<ItemId, Component>;

// Each item's tile: its own colour from the game's palette, chosen so its picture stands out.
export const TILE: Record<Component, string> = {
  tea: "#b6c8bb", // sage, under the red tea
  slipper: "#b9d9e6", // pale blue, under the coral slipper
  quilt: "#e8dc9a", // pale mustard, under the mauve quilt
  cologne: "#4f97ad", // teal, under the pale bottle
};
const FINISHED_TILE: Record<Finished, string> = {
  semaver: "#3f8496", // teal, under the copper
  kaynana: "#efe4a6", // pale lemon, under the purple slipper
  ceyiz: "#cfe0c6", // pale green, under the wooden chest
  kolonya80: "#eeb4a8", // soft coral, under the teal bottle
  tabla: "#d6cbe0", // lavender, under the golden simits
  demlik: "#7a6680", // plum grey, under the copper and the steam
  mendil: "#d9837c", // coral, under the cream handkerchief
  supurge: "#96707d", // mauve, under the straw
  kantar: "#5e8fb0", // blue, under the brass
  ihlamur: "#8aa89a", // green, under the glass of linden tea
};
const RIM = "#2f2636";
const GOLD = "#e0bf6a";

export const itemPicture = (id: ItemId) => asset(`items/${id}.webp`);

export function itemIcon(id: ItemId): SVGSVGElement {
  const template = document.createElement("template");
  const basic = isComponent(id);
  const tile = basic ? TILE[id] : FINISHED_TILE[id];
  const inset = basic ? 3.2 : 4.6; // the picture sits inside the rim, or inside the gold ring
  template.innerHTML =
    `<svg class="item-icon ${basic ? "basic" : "finished"}" viewBox="0 0 32 32" aria-hidden="true">` +
    `<rect x="1" y="1" width="30" height="30" rx="7" fill="${tile}" stroke="${RIM}" stroke-width="2"/>` +
    (basic
      ? ""
      : `<rect x="3" y="3" width="26" height="26" rx="5.2" fill="none" stroke="${GOLD}" stroke-width="1.6"/>`) +
    `<image href="${itemPicture(id)}" x="${inset}" y="${inset}" width="${32 - inset * 2}" height="${32 - inset * 2}"/></svg>`;
  return template.content.firstElementChild as SVGSVGElement;
}

const STAT_WORDS: Record<keyof ItemStats, (v: number) => { en: string; tr: string }> = {
  attackSpeed: (v) => ({ en: `+${Math.round(v * 100)}% attack speed`, tr: `+%${Math.round(v * 100)} saldırı hızı` }),
  damage: (v) => ({ en: `+${Math.round(v * 100)}% attack damage`, tr: `+%${Math.round(v * 100)} saldırı gücü` }),
  health: (v) => ({ en: `+${v} health`, tr: `+${v} can` }),
  power: (v) => ({ en: `+${Math.round(v * 100)}% special power`, tr: `+%${Math.round(v * 100)} özel hareket gücü` }),
};

// What an item adds, in one line ("+18% attack speed · +110 health").
export function statLine(id: ItemId): string {
  return (Object.entries(ITEMS[id].stats) as [keyof ItemStats, number][])
    .map(([k, v]) => tx(STAT_WORDS[k](v)))
    .join(" · ");
}

// The words of an item's tooltip: its name, what it adds, what it does, and how it's made or
// what it makes.
export function itemTip(id: ItemId): string {
  const def = ITEMS[id];
  const lines = [tx(def.name), statLine(id)];
  if (def.effect) lines.push(tx(def.effect));
  if (def.recipe) {
    lines.push(`${tx(ITEMS[def.recipe[0]].name)} + ${tx(ITEMS[def.recipe[1]].name)}`);
  } else if (isComponent(id)) {
    const makes = COMPONENTS.map((other) => `+ ${tx(ITEMS[other].name)} → ${tx(ITEMS[combine(id, other)].name)}`);
    lines.push(
      (lang.get() === "tr" ? "Başka bir temel eşyayla birleşir:\n" : "Combines with another basic item:\n") +
        makes.join("\n"),
    );
  }
  return lines.join("\n");
}

// An item's tooltip card (data-tip-rich="item:<id>"): its picture, name, what it adds and does,
// and either its recipe or, for a basic item, everything it makes, each with what that does.
type Child = Node | string;
function el(tag: string, cls: string, ...children: Child[]): HTMLElement {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  node.append(...children);
  return node;
}

export function itemCard(id: ItemId): HTMLElement {
  const def = ITEMS[id];
  const card = el(
    "div",
    "it-card",
    el(
      "div",
      "it-head",
      itemIcon(id),
      el(
        "div",
        "",
        el("strong", "", tx(def.name)),
        el("span", "it-kind", t(isComponent(id) ? "itemBasic" : "itemFinished")),
      ),
    ),
    el("p", "it-stats", statLine(id)),
  );
  if (def.effect) card.append(el("p", "it-effect", tx(def.effect)));
  if (def.recipe) {
    const [a, b] = def.recipe;
    card.append(
      el(
        "p",
        "it-recipe",
        el("span", "it-label", t("itemFrom")),
        itemIcon(a),
        tx(ITEMS[a].name),
        " + ",
        itemIcon(b),
        tx(ITEMS[b].name),
      ),
    );
  }
  if (isComponent(id)) {
    const makes = el("div", "it-makes");
    for (const other of COMPONENTS) {
      const made = combine(id, other);
      makes.append(
        el(
          "div",
          "it-row",
          el("span", "it-pair", itemIcon(other), "→", itemIcon(made)),
          el("div", "", el("strong", "", tx(ITEMS[made].name)), el("span", "", tx(ITEMS[made].effect!))),
        ),
      );
    }
    card.append(el("p", "it-label", t("itemMakes")), makes);
  }
  return card;
}

richTip("item", (id) => itemCard(id as ItemId));
