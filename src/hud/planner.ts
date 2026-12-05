// The team planner: every character by cost on the left, the team you're aiming for and the
// traits it would wake on the right. Shop cards of planned characters get a pin. The plan is
// kept in this browser (a convenience; the game works without it).

import { asset } from "../assets.ts";
import { CAST, TRAITS, type TraitId, traitCounts, traitLevel } from "../game/cast.ts";
import { t, tx } from "../game/i18n.ts";
import { plannerIcon } from "./hud.ts";
import "./planner.css";
import "./rough.ts";
import { roleDots } from "./roles.ts";
import { traitIcon } from "./trait-icons.ts";

const KEY = "mahalle-tactics.plan";
const MAX = 9;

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

function load(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((id) => CAST.some((c) => c.id === id)).slice(0, MAX) : [];
  } catch {
    return [];
  }
}

export class Planner {
  readonly root = el("div", { class: "planner-overlay", hidden: true });
  // the panel stays; a click only redraws what's inside it, so it doesn't pop in again
  private readonly panel = el("div", { class: "planner", role: "dialog" });
  planned: string[] = load();
  private readonly onChange: () => void;

  constructor(parent: HTMLElement, onChange: () => void) {
    this.onChange = onChange;
    this.root.append(this.panel);
    parent.append(this.root);
    this.root.addEventListener("click", (e) => e.target === this.root && this.close());
    document.addEventListener("keydown", (e) => e.key === "Escape" && !this.root.hidden && this.close());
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

  private save(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.planned));
    } catch {
      // storage blocked: the plan lasts for this visit
    }
    this.onChange();
    this.refresh();
  }

  private toggle(id: string): void {
    if (this.planned.includes(id)) this.planned = this.planned.filter((p) => p !== id);
    else if (this.planned.length < MAX) this.planned = [...this.planned, id];
    this.save();
  }

  // The tiles stay put; a click only changes the clicked tile and the plan on the right.
  // (Rebuilding everything restarted the tiles' hover lift, which read as a shake.)
  private readonly tiles = new Map<string, HTMLButtonElement>();
  private readonly side = el("div", { class: "pl-side" });

  render(): void {
    if (this.root.hidden) return;
    const close = el("button", { class: "pl-close", "aria-label": t("done") }, "×");
    close.addEventListener("click", () => this.close());

    // everyone, by cost
    this.tiles.clear();
    const pool = el("div", { class: "pl-pool" });
    for (const cost of [1, 2, 3, 4]) {
      const tiles = el("div", { class: "pl-tiles" });
      for (const c of CAST.filter((u) => u.cost === cost)) {
        const tile = el(
          "button",
          { class: `pl-tile cost-${cost}`, "data-tip": `${tx(c.ability.name)}: ${tx(c.ability.text)}` },
          el("span", { class: "pl-art" }, el("img", { src: asset(`cards/${c.id}.webp`), alt: "" })),
          el("span", { class: "pl-tile-traits" }, ...c.traits.map((tr) => traitIcon(tr))),
          roleDots(c),
          el("span", { class: "pl-tile-name" }, tx(c.name)),
        );
        tile.addEventListener("click", () => this.toggle(c.id));
        this.tiles.set(c.id, tile);
        tiles.append(tile);
      }
      pool.append(el("div", { class: "pl-group" }, el("h3", { class: `pl-cost cost-${cost}` }, `₺${cost}`), tiles));
    }

    this.panel.setAttribute("aria-label", t("planner"));
    this.panel.replaceChildren(
      el(
        "header",
        { class: "pl-head" },
        plannerIcon("pl-head-icon"),
        el("div", {}, el("h2", {}, t("planner")), el("p", {}, t("plannerHint"))),
        close,
      ),
      el("div", { class: "pl-body" }, pool, this.side),
    );
    this.refresh();
  }

  private refresh(): void {
    for (const [id, tile] of this.tiles) {
      const picked = this.planned.includes(id);
      tile.classList.toggle("picked", picked);
      tile.setAttribute("aria-pressed", String(picked));
    }

    // the traits the plan would wake
    const counts = traitCounts(this.planned);
    const tallies = (Object.keys(counts) as TraitId[])
      .map((id) => ({ id, count: counts[id] ?? 0 }))
      .sort((a, b) => traitLevel(b.id, b.count) - traitLevel(a.id, a.count) || b.count - a.count);
    const traits = el(
      "ul",
      { class: "pl-traits" },
      ...tallies.map(({ id, count }) => {
        const def = TRAITS[id];
        const level = traitLevel(id, count);
        const next = def.breakpoints[Math.min(level, def.breakpoints.length - 1)];
        return el(
          "li",
          { class: `pl-trait ${level ? "on" : ""}` },
          traitIcon(id),
          el("span", {}, tx(def.name)),
          el("strong", {}, `${count}/${next}`),
        );
      }),
    );

    // the plan itself
    const team = el("div", { class: "pl-team" });
    for (let i = 0; i < MAX; i++) {
      const id = this.planned[i];
      const c = CAST.find((u) => u.id === id);
      if (!c) {
        team.append(el("div", { class: "pl-slot empty" }, el("span", {}, t("planEmpty"))));
        continue;
      }
      const slot = el(
        "button",
        { class: `pl-slot cost-${c.cost}`, "aria-label": `${tx(c.name)} ×` },
        el("img", { src: asset(`portraits/${c.id}.webp`), alt: "" }),
        el("span", {}, tx(c.name)),
      );
      slot.addEventListener("click", () => this.toggle(c.id));
      team.append(slot);
    }

    const clear = el("button", { class: "pl-button" }, t("clear"));
    clear.addEventListener("click", () => {
      this.planned = [];
      this.save();
    });
    const done = el("button", { class: "pl-button primary" }, t("done"));
    done.addEventListener("click", () => this.close());

    this.side.replaceChildren(
      el("div", { class: "pl-side-head" }, el("strong", {}, `${t("team")} (${this.planned.length}/${MAX})`)),
      team,
      traits,
      el("div", { class: "pl-actions" }, clear, done),
    );
  }
}
