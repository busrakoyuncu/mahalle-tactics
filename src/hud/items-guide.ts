// The items guide, opened from the welcome screen: how items are won and given out, and every
// recipe in one table (the four basic items along the top and down the side, what each pair
// makes where they meet). Pointing at or picking an item shows what it does beside the table.
// It wears the team planner's paper panel.

import { lang, t, tx } from "../game/i18n.ts";
import { COMPONENTS, combine, isComponent, ITEMS, type ItemId } from "../game/items.ts";
import { itemIcon, statLine } from "./item-icons.ts";
import "./items-guide.css";

type Child = Node | string | null | undefined | false;
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | boolean | undefined> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value === undefined || value === false) continue;
    node.setAttribute(name, value === true ? "" : value);
  }
  for (const child of children) if (child) node.append(child);
  return node;
}

interface Cell {
  button: HTMLButtonElement;
  id: ItemId;
  row?: number; // for a finished item: the two basic items it's made of, as indexes
  col?: number;
  header?: number; // for a basic item along the top or down the side: which one
}

export class ItemsGuide {
  readonly root = el("div", { class: "planner-overlay", hidden: true });
  private readonly panel = el("div", { class: "planner items-guide", role: "dialog" });
  private picked: ItemId = "demlik";
  private cells: Cell[] = [];
  private card = el("div", { class: "ig-card" });

  constructor(parent: HTMLElement) {
    this.root.append(this.panel);
    parent.append(this.root);
    this.root.addEventListener("click", (e) => e.target === this.root && this.close());
    document.addEventListener("keydown", (e) => e.key === "Escape" && !this.root.hidden && this.close());
    lang.onChange(() => !this.root.hidden && this.render());
  }

  get open(): boolean {
    return !this.root.hidden;
  }

  show(): void {
    this.root.hidden = false;
    this.panel.classList.remove("opening");
    void this.panel.offsetWidth; // restart the opening animation
    this.panel.classList.add("opening");
    this.render();
  }

  close(): void {
    this.root.hidden = true;
  }

  private render(): void {
    this.panel.setAttribute("aria-label", t("items"));
    const close = el("button", { class: "pl-close", "aria-label": t("done") }, "×");
    close.addEventListener("click", () => this.close());
    const head = el(
      "div",
      { class: "pl-head" },
      el("span", { class: "ig-head-icon" }, itemIcon("demlik")),
      el("div", {}, el("h2", {}, t("items")), el("p", {}, t("itemsSub"))),
      close,
    );

    this.cells = [];
    const table = el("div", { class: "ig-table" }, el("span", { class: "ig-corner", "aria-hidden": "true" }, "+"));
    table.style.setProperty("--cols", String(COMPONENTS.length + 1));
    COMPONENTS.forEach((c, i) => table.append(this.cell({ id: c, header: i }, "ig-head")));
    COMPONENTS.forEach((rowItem, row) => {
      table.append(this.cell({ id: rowItem, header: row }, "ig-head"));
      COMPONENTS.forEach((colItem, col) => table.append(this.cell({ id: combine(rowItem, colItem), row, col }, "")));
    });

    this.panel.replaceChildren(
      head,
      el("p", { class: "ig-intro" }, t("itemsIntro")),
      el(
        "div",
        { class: "ig-body" },
        el("div", { class: "ig-left" }, table, el("p", { class: "ig-hint" }, t("itemsTable"))),
        this.card,
      ),
    );
    this.pick(this.picked, true);
  }

  private cell(spec: Omit<Cell, "button">, kind: string): HTMLButtonElement {
    const button = el(
      "button",
      { class: `ig-cell ${kind}`.trim(), "aria-label": tx(ITEMS[spec.id].name) },
      itemIcon(spec.id),
    );
    button.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && this.pick(spec.id));
    button.addEventListener("focus", () => this.pick(spec.id));
    button.addEventListener("click", () => this.pick(spec.id));
    this.cells.push({ button, ...spec });
    return button;
  }

  // Shows one item in the card; the table marks it, and how it's made (a finished item's two
  // parts) or what it makes (a basic item's row and column).
  private pick(id: ItemId, force = false): void {
    if (id === this.picked && !force) return;
    this.picked = id;
    const basic = isComponent(id);
    const index = basic ? COMPONENTS.indexOf(id) : -1;
    const recipe = ITEMS[id].recipe;
    for (const c of this.cells) {
      const on = c.id === id;
      const lit = basic
        ? c.row === index || c.col === index
        : c.header !== undefined && !!recipe && (recipe[0] === c.id || recipe[1] === c.id);
      c.button.classList.toggle("on", on);
      c.button.classList.toggle("lit", lit && !on);
      c.button.setAttribute("aria-pressed", String(on));
    }
    this.card.replaceChildren(...this.describe(id));
  }

  private describe(id: ItemId): HTMLElement[] {
    const def = ITEMS[id];
    const out: HTMLElement[] = [
      el(
        "div",
        { class: "ig-card-top" },
        itemIcon(id),
        el(
          "div",
          {},
          el("span", { class: "ig-kind" }, t(isComponent(id) ? "itemBasic" : "itemFinished")),
          el("h3", {}, tx(def.name)),
        ),
      ),
      el("p", { class: "ig-stats" }, statLine(id)),
    ];
    if (def.effect) out.push(el("p", { class: "ig-effect" }, tx(def.effect)));
    if (def.recipe) {
      const [a, b] = def.recipe;
      out.push(
        el(
          "p",
          { class: "ig-recipe" },
          el("span", { class: "ig-label" }, t("itemFrom")),
          itemIcon(a),
          el("span", {}, tx(ITEMS[a].name)),
          el("span", { class: "ig-plus" }, "+"),
          itemIcon(b),
          el("span", {}, tx(ITEMS[b].name)),
        ),
      );
    }
    if (isComponent(id)) {
      const list = el("div", { class: "ig-makes" });
      for (const other of COMPONENTS) {
        const made = combine(id, other);
        const row = el(
          "button",
          { class: "ig-make" },
          itemIcon(other),
          el("span", { class: "ig-plus" }, "→"),
          itemIcon(made),
          el("span", {}, tx(ITEMS[made].name)),
        );
        row.addEventListener("click", () => this.pick(made));
        list.append(row);
      }
      out.push(el("p", { class: "ig-label" }, t("itemMakes")), list);
    }
    return out;
  }
}
