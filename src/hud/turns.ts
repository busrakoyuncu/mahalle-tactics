// Two screens between the turns. The pass card: when two people share the screen, it covers the
// board between their turns ("Elif — your turn"), with how the last round went for them, until
// they tap it. The reward picker: after a threat round, three rewards to pick one from.

import { asset } from "../assets.ts";
import { t, tx } from "../game/i18n.ts";
import { ITEMS } from "../game/items.ts";
import type { Reward } from "../game/match.ts";
import { UNIT } from "../game/cast.ts";
import { icon } from "./icons.ts";
import { itemIcon, statLine } from "./item-icons.ts";
import "./turns.css";
import "./rough.ts";

type Child = Node | string | null | undefined | false;
function el(tag: string, cls: string, ...children: Child[]): HTMLElement {
  const node = document.createElement(tag);
  node.className = cls;
  for (const child of children) if (child) node.append(child);
  return node;
}

// ---- the pass card ------------------------------------------------------------------------

export class PassCard {
  private readonly root = el("div", "pass-card");
  private done?: () => void;

  constructor() {
    this.root.hidden = true;
    this.root.setAttribute("role", "dialog");
    this.root.addEventListener("click", () => this.close());
    document.body.append(this.root);
  }

  get open(): boolean {
    return !this.root.hidden;
  }

  // `last`: how the last round went for them (health lost, money made), if there was one.
  show(name: string, avatar: string, last: { damage: number; income: number } | undefined, then?: () => void): void {
    this.done = then;
    const summary = last ? el("p", "pass-last", t("passLast", { hp: last.damage, gold: last.income })) : null;
    const portrait = document.createElement("img");
    portrait.src = asset(`portraits/${avatar}.webp`);
    portrait.alt = "";
    this.root.replaceChildren(
      el(
        "div",
        "pass-panel",
        el("span", "pass-face", portrait),
        el("strong", "pass-name", name),
        el("p", "pass-turn", t("passTurn")),
        summary,
        el("button", "pass-go", t("passGo")),
      ),
    );
    this.root.hidden = false;
    this.root.querySelector<HTMLButtonElement>(".pass-go")?.focus();
  }

  close(): void {
    if (this.root.hidden) return;
    this.root.hidden = true;
    const then = this.done;
    this.done = undefined;
    then?.();
  }
}

// ---- the reward picker ----------------------------------------------------------------------

function rewardCard(r: Reward): { art: Node; title: string; text: string } {
  switch (r.kind) {
    case "items": {
      const row = el("span", "rw-items", ...r.items.map((id) => itemIcon(id)));
      return {
        art: row,
        title: t("rwItems", { n: r.items.length }),
        text: r.items.map((id) => tx(ITEMS[id].name)).join(", "),
      };
    }
    case "finished":
      return { art: itemIcon(r.item), title: tx(ITEMS[r.item].name), text: statLine(r.item) };
    case "gold":
      return { art: icon("coin", "icon rw-big"), title: `₺${r.gold}`, text: t("rwGold") };
    case "neighbour": {
      const art = document.createElement("img");
      art.src = asset(`cards/${r.id}.webp`);
      art.alt = "";
      art.className = "rw-face";
      return { art, title: tx(UNIT[r.id].name), text: t("rwNeighbour") };
    }
    case "spot":
      return { art: icon("person", "icon rw-big"), title: t("rwSpot"), text: t("rwSpotText") };
    case "health":
      return { art: icon("heart", "icon rw-big rw-heart"), title: t("rwHealth", { n: r.hp }), text: t("rwHealthText") };
  }
}

export class RewardPicker {
  private readonly root = el("div", "reward-overlay");

  constructor() {
    this.root.hidden = true;
    this.root.setAttribute("role", "dialog");
    document.body.append(this.root);
  }

  get open(): boolean {
    return !this.root.hidden;
  }

  // `won`: whether they beat the threat (the title says so); `pick` takes the chosen one.
  show(name: string | undefined, won: boolean, options: Reward[], pick: (r: Reward) => void): void {
    const cards = options.map((r) => {
      const c = rewardCard(r);
      const card = el(
        "button",
        `rw-card rw-kind-${r.kind}`,
        el("span", "rw-art", c.art),
        el("strong", "rw-title", c.title),
        el("span", "rw-text", c.text),
      );
      card.addEventListener("click", () => {
        this.root.hidden = true;
        pick(r);
      });
      return card;
    });
    this.root.replaceChildren(
      el(
        "div",
        "reward-panel",
        el("h2", "rw-head", won ? t("rwWon") : t("rwLost")),
        el("p", "rw-sub", name ? t("rwFor", { name }) : t("rwPick")),
        el("div", "rw-cards", ...cards),
      ),
    );
    this.root.hidden = false;
  }
}
