// The game HUD, made of pieces of the mahalle: the round on a blue enamel street sign with
// a tulip tea glass as the timer, traits as notes pinned to the muhtar's notice board,
// your mahalle on an apartment doorbell panel with rival mahalles on their own street signs,
// and the shop as the bakkal under its striped awning, prices on paper tags, money in lira.
// It only draws state and reports clicks; the game decides what they do.

import { asset } from "../assets.ts";
import { streakBonus } from "../game/match.ts";
import "./hud.css";
import "./rough.ts";
import "./game.css";
import "./shop.css";
import "./players.css";
import "./traits.css";
import "./chest.css";
import { CAST, traitAmount, traitLevel } from "../game/cast.ts";
import { lang, t, tx } from "../game/i18n.ts";
import { type HudState, type PlayerRow, type ReportRow, TRAITS, type TraitDef, type TraitId } from "./data.ts";
import { chestIcon, icon, nazar, setTeaLevel, teaGlass } from "./icons.ts";
import { CHEST_SIZE } from "../game/items.ts";
import { roleDots } from "./roles.ts";
import { itemIcon, itemTip } from "./item-icons.ts";
import { TRAIT_COLOR, traitIcon } from "./trait-icons.ts";
import { statIcon } from "../game/infobox.ts";

type Child = Node | string | null | undefined | false;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number | boolean | undefined> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value === undefined || value === false) continue;
    node.setAttribute(name, value === true ? "" : String(value));
  }
  for (const child of children) if (child) node.append(child);
  return node;
}

export interface HudHandlers {
  buy(slot: number): void;
  reroll(): void;
  toggleLock(): void;
  grow?(): void;
  ready?(): void;
  planner?(): void;
  visit?(name: string): void; // look at a rival's board
  back?(): void;
  dragItem?(index: number, event: PointerEvent): void; // an item picked up from the chest
  pause?(): void; // the pause button (and Escape)
  speed?(): void; // fights at 1× or 2×
  resume?(): void; // the pause menu's own buttons
  items?(): void;
  quit?(): void;
  traitHover?(id: TraitId | null): void; // a trait pointed at in the list: mark who has it
}

function tier(def: TraitDef, count: number): "none" | "bronze" | "gold" {
  const level = traitLevel(def.id, count);
  return level >= def.breakpoints.length ? "gold" : level ? "bronze" : "none";
}

// A trait's card: its name, one line per breakpoint (the one you've reached lit), the flavour,
// and every character who has it: on your board in colour, on your bench faded, the rest grey.
function traitTip(def: TraitDef, count: number, state: HudState): HTMLElement {
  const level = traitLevel(def.id, count);
  const rows = el(
    "div",
    { class: "tt-rows" },
    ...def.breakpoints.map((b, i) =>
      el(
        "p",
        { class: `tt-row ${i + 1 === level ? "on" : i + 1 < level ? "past" : ""}` },
        el("b", {}, `(${b})`),
        " ",
        tx(def.effect).replace("{v}", traitAmount(def, def.values[i], lang.get())),
      ),
    ),
  );
  const members = el(
    "div",
    { class: "tt-members", "aria-label": t("members") },
    ...CAST.filter((c) => c.traits.includes(def.id)).map((c) => {
      const where = state.boardIds.includes(c.id) ? "board" : state.ownedIds.includes(c.id) ? "bench" : "none";
      return el(
        "span",
        { class: `tt-member cost-${c.cost} ${where}`, "data-tip": tx(c.name) },
        el("img", { src: asset(`portraits/${c.id}.webp`), alt: tx(c.name) }),
      );
    }),
  );
  return el(
    "div",
    { class: "tip tt", role: "tooltip" },
    el(
      "div",
      { class: "tt-head" },
      traitIcon(def.id, "icon tt-icon"),
      el("strong", {}, tx(def.name)),
      el("span", { class: "tt-count" }, `${count} / ${def.breakpoints[Math.min(level, def.breakpoints.length - 1)]}`),
    ),
    rows,
    el("p", { class: "tt-flavor" }, tx(def.flavor)),
    members,
  );
}

// Small static icons for the shop. Markup comes only from these constants.
function svg(paths: string, className: string, stroke = true): SVGSVGElement {
  const template = document.createElement("template");
  template.innerHTML = stroke
    ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`
    : `<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
  const node = template.content.firstElementChild as SVGSVGElement;
  node.setAttribute("class", className);
  return node;
}
const REPORT_ICONS = {
  dealt: '<path d="M5 19 15.5 8.5"/><path d="m13 4 7 7-2.5 2.5-7-7z"/><path d="M4 16l4 4"/>',
  taken: '<path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6z"/>',
  healed:
    '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z"/><path d="M12 10v5M9.5 12.5h5"/>',
};
const reportIcon = (k: keyof typeof REPORT_ICONS) => svg(REPORT_ICONS[k], "icon");
export const plannerIcon = (className: string) =>
  svg(
    '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M8.5 10h7M8.5 14h7M8.5 18h4"/>',
    className,
  );
const growIcon = () =>
  svg(
    '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.5-3.4 2.7-5.3 5.5-5.3s5 1.9 5.5 5.3"/><path d="M18 8v6M15 11h6"/>',
    "icon sh-big-icon",
  );
function streakIcon(streak: number): SVGSVGElement {
  if (streak < 0)
    return svg(
      '<path d="M7 16a4 4 0 0 1-.6-8 5.5 5.5 0 0 1 10.7 1.2A3.4 3.4 0 0 1 17 16z"/><path d="M9 19l-1 2M13 19l-1 2M17 19l-1 2"/>',
      "icon sh-streak-icon",
    );
  return svg(
    '<path d="M12 21c-3.8 0-6.5-2.6-6.5-6.2 0-3.4 2.6-5.2 3.6-8.3.6 1.7 1.6 2.6 2.6 3 .3-2.6 1.6-4.8 3.6-6.5-.2 3.3 3.2 5.6 3.2 10.2 0 4.3-2.8 7.8-6.5 7.8z"/>',
    "icon sh-streak-icon",
  );
}

export class Hud {
  private readonly top = el("div", { class: "hud-top" });
  private readonly traits = el("aside", { class: "traits-list" });
  private readonly players = el("aside", { class: "doorbells" });
  private readonly bottom = el("div", { class: "hud-bottom" });
  private readonly toasts = el("div", { class: "toasts", role: "status", "aria-live": "polite" });
  private readonly report = el("aside", { class: "report", hidden: true });
  private readonly visitSign = el("div", { class: "visit-sign", hidden: true });
  private readonly chest = el("div", { class: "chest" });
  private reportTab: "dealt" | "taken" | "healed" = "dealt";
  private lastReport: ReportRow[] | null = null;
  private readonly banner = el("div", { class: "banner", "aria-live": "assertive" });
  private readonly handlers: HudHandlers;
  private lastShop: (string | null)[] = [];
  private lastGold?: number;
  readonly root: HTMLElement;

  constructor(root: HTMLElement, handlers: HudHandlers) {
    this.handlers = handlers;
    this.root = root;
    root.append(
      this.top,
      this.traits,
      this.players,
      this.report,
      this.visitSign,
      this.chest,
      this.bottom,
      this.toasts,
      this.banner,
    );
    document.body.append(this.pauseRoot);
    // pointing at a trait (or tabbing to it) marks who has it; the rows are redrawn often, so
    // this listens on the list itself
    let pointed: TraitId | null = null;
    const point = (target: EventTarget | null) => {
      const id = ((target as Element | null)?.closest?.(".tr-row") as HTMLElement | null)?.dataset.trait as
        TraitId | undefined;
      if ((id ?? null) === pointed) return;
      pointed = id ?? null;
      handlers.traitHover?.(pointed);
    };
    this.traits.addEventListener("pointerover", (e) => point(e.target));
    this.traits.addEventListener("pointerleave", () => point(null));
    this.traits.addEventListener("focusin", (e) => point(e.target));
    this.traits.addEventListener("focusout", () => point(null));
  }

  // Overtime: a warm glow breathing in from the edges of the screen until the fight ends.
  private readonly overtimeGlow = el("div", { class: "overtime-glow", "aria-hidden": "true" });
  overtime(on: boolean): void {
    if (on && !this.overtimeGlow.isConnected) document.body.append(this.overtimeGlow);
    this.overtimeGlow.classList.toggle("on", on);
  }

  // The police at the end of a fight that ran out of time: red and blue light washing in from the
  // edges of the screen, taking turns, for a couple of seconds.
  private readonly police = el("div", { class: "police-lights", "aria-hidden": "true" });
  policeLights(): void {
    if (!this.police.isConnected) document.body.append(this.police);
    this.police.classList.remove("on");
    void this.police.offsetWidth; // restart the animation
    this.police.classList.add("on");
  }

  // The pause menu: game time stands still under it. Resume, the how-to, the items guide, and
  // back to the main menu (which ends this game, so it asks once more).
  private readonly pauseRoot = el("div", { class: "planner-overlay pause-overlay", hidden: true });
  showPause(open: boolean): void {
    this.pauseRoot.hidden = !open;
    if (!open) return;
    const resume = el("button", { class: "pause-button primary" }, t("resume"));
    resume.addEventListener("click", () => this.handlers.resume?.());
    const items = el("button", { class: "pause-button" }, t("items"));
    items.addEventListener("click", () => this.handlers.items?.());
    const quit = el("button", { class: "pause-button quiet" }, t("quit"));
    quit.addEventListener("click", () => {
      if (quit.classList.contains("sure")) return this.handlers.quit?.();
      quit.classList.add("sure");
      quit.textContent = t("quitSure");
    });
    const how = el(
      "details",
      { class: "pause-how" },
      el("summary", {}, t("howTitle")),
      el("ol", {}, ...(["how1", "how2", "how3", "how4"] as const).map((k) => el("li", {}, t(k)))),
    );
    this.pauseRoot.replaceChildren(
      el(
        "div",
        { class: "planner pause-panel", role: "dialog", "aria-label": t("paused") },
        el("h2", { class: "pause-title" }, t("paused")),
        resume,
        how,
        items,
        quit,
      ),
    );
    resume.focus();
  }

  // The shop's area on screen: a unit dropped here is sold.
  get shopRect(): DOMRect {
    return this.bottom.getBoundingClientRect();
  }

  // The clock and the fight report tick on their own; the shop, traits and players are only
  // rebuilt when something they show changed (a hovered card, an open trait card and keyboard
  // focus stay put while the clock runs or nothing else moved).
  private drawnKey = "";
  render(state: HudState): void {
    this.traits.setAttribute("aria-label", t("synergies"));
    this.players.setAttribute("aria-label", t("yourMahalle"));
    this.renderTop(state);
    const key = JSON.stringify([lang.get(), { ...state, timeLeft: 0, report: null }]);
    if (key !== this.drawnKey) {
      this.drawnKey = key;
      this.renderTraits(state);
      this.renderPlayers(state);
      this.renderShop(state);
      this.renderChest(state);
    }
    this.renderReport(state.report ?? null);
    this.renderVisit(state.visiting);
  }

  // A blue enamel street sign for the round, and a tea glass draining as the clock runs.
  // Built once and updated in place, so the Ready button is never swapped under a click.
  private topParts?: {
    kicker: HTMLElement;
    main: HTMLElement;
    phase: HTMLElement;
    track: HTMLOListElement;
    tea: HTMLElement;
    time: HTMLElement;
    ready: HTMLButtonElement;
    pause: HTMLButtonElement;
    speed: HTMLButtonElement;
    key: string;
  };

  renderTop(state: HudState): void {
    if (!this.topParts) {
      const ready = el("button", { class: "ready-button" });
      ready.addEventListener("click", () => this.handlers.ready?.());
      // pause, and the fight speed, beside the clock
      const pause = el(
        "button",
        { class: "top-control pause" },
        el("span", { class: "pause-bars", "aria-hidden": "true" }),
      );
      pause.addEventListener("click", () => this.handlers.pause?.());
      const speed = el("button", { class: "top-control speed" });
      speed.addEventListener("click", () => this.handlers.speed?.());
      const parts = {
        kicker: el("span", { class: "sign-kicker" }),
        main: el("span", { class: "sign-main" }),
        phase: el("span", { class: "sign-phase" }),
        track: el("ol", { class: "round-track" }),
        tea: el("div", { class: "tea", role: "timer" }),
        time: el("span", { class: "tea-time" }),
        ready,
        pause,
        speed,
        key: "",
      };
      this.top.replaceChildren(
        el(
          "div",
          { class: "street-sign" },
          el("span", { class: "sign-nazar" }, nazar()),
          parts.kicker,
          parts.main,
          parts.phase,
          parts.track,
        ),
        parts.tea,
        ready,
        el("div", { class: "top-controls" }, pause, speed),
      );
      this.topParts = parts;
    }
    const p = this.topParts;
    // this runs four times a second: only what changed is written, as every write repaints
    const text = (node: Element, value: string) => {
      if (node.textContent !== value) node.textContent = value;
    };
    const attr = (node: Element, name: string, value: string) => {
      if (node.getAttribute(name) !== value) node.setAttribute(name, value);
    };
    const fight = state.phase === "Fight";
    const urgent = state.timeLeft <= 5 && state.phase === "Planning";
    const seconds = Math.max(0, Math.ceil(state.timeLeft));
    text(p.kicker, t("round"));
    text(p.main, `${state.stage}-${state.round}`);
    text(
      p.phase,
      state.threat && state.phase !== "Result"
        ? `${state.threat}${fight ? "" : "!"}`
        : fight
          ? t("fight")
          : state.phase === "Result"
            ? t("result")
            : t("planning"),
    );
    attr(p.phase, "class", `sign-phase ${fight ? "fight" : ""} ${state.threat ? "threat" : ""}`);
    attr(p.phase, "data-tip", state.threat ? t("threatRound") : "");
    text(p.ready, t("ready"));
    attr(p.ready, "aria-label", t("readyLabel"));
    attr(p.ready, "data-tip", t("readyLabel"));
    if (p.ready.hidden !== (state.phase !== "Planning")) p.ready.hidden = state.phase !== "Planning";
    const key = `${t("round")} ${state.stage}-${state.round}`;
    if (key !== p.key) {
      // a new round: the street sign flips over on its hinge to show it (not on the first draw)
      if (p.key && p.key.split(" ")[1] !== key.split(" ")[1]) {
        const sign = this.top.querySelector(".street-sign");
        sign?.classList.remove("flip");
        void (sign as HTMLElement | null)?.offsetWidth;
        sign?.classList.add("flip");
      }
      p.key = key;
      p.track.setAttribute("aria-label", `${t("round")} ${state.stage}`);
      p.track.replaceChildren();
      for (let r = 1; r <= 5; r++) {
        const status = r < state.round ? "done" : r === state.round ? "now" : "later";
        // the last round of every stage is a threat to the mahalle (a diamond)
        const threat = r === 5;
        p.track.append(
          el("li", {
            class: `round-dot ${status} ${threat ? "threat" : ""}`,
            "data-tip": `${t("round")} ${state.stage}-${r}${threat ? ` · ${t("threatRound")}` : ""}`,
          }),
        );
      }
    }
    // no clock in relaxed planning: a full glass and no number
    const untimed = state.relaxed && state.phase === "Planning";
    const level = untimed ? 1 : state.timeLeft / state.timeTotal;
    attr(p.tea, "aria-label", untimed ? t("noClock") : t("secondsLeft", { n: seconds }));
    attr(p.tea, "data-tip", untimed ? t("noClock") : fight ? t("tipFightClock") : t("tipPlanClock"));
    attr(p.time, "class", `tea-time ${urgent && !untimed ? "urgent" : ""}`);
    text(p.time, untimed ? "" : String(seconds));
    // the glass is made once and its tea moved after, so the steam and the pulse run smoothly
    const glass = p.tea.querySelector<SVGSVGElement>("svg.tea-glass");
    if (glass) setTeaLevel(glass, level, urgent && !untimed);
    else p.tea.replaceChildren(teaGlass(level, urgent && !untimed), p.time);
    attr(p.pause, "aria-label", t("pause"));
    attr(p.pause, "data-tip", t("pause"));
    text(p.speed, state.fast ? "2×" : "1×");
    if (p.speed.classList.contains("on") !== !!state.fast) p.speed.classList.toggle("on", !!state.fast);
    attr(p.speed, "data-tip", t("fightSpeed", { n: state.fast ? 2 : 1 }));
    attr(p.speed, "aria-label", t("fightSpeed", { n: state.fast ? 2 : 1 }));
  }

  // Traits as a clean list down the left: a hexagon badge (bronze or gold once active), the
  // count, the name and its breakpoints with the ones reached lit; traits not yet active
  // follow, dimmer, as "1 / 2". Hovering one opens its card.
  private traitLevels = new Map<TraitId, number>();
  private traitsOf: string | undefined | null = null; // whose traits were drawn last (null: none yet)
  private renderTraits(state: HudState): void {
    // a badge pops when a trait wakes or goes up a step, on the same board as last time
    const before = this.traitsOf === (state.visiting ?? undefined) ? this.traitLevels : undefined;
    this.traitsOf = state.visiting ?? undefined;
    this.traitLevels = new Map();
    const rows = (Object.keys(TRAITS) as TraitId[])
      .map((id) => ({ def: TRAITS[id], count: state.traitCounts[id] ?? 0 }))
      .filter((r) => r.count > 0)
      .map((r) => ({ ...r, level: traitLevel(r.def.id, r.count) }))
      .sort((a, b) => b.level - a.level || b.count - a.count);
    if (!rows.length) {
      this.traits.replaceChildren(el("p", { class: "tr-empty" }, t("noTraits")));
      return;
    }
    this.traits.replaceChildren(
      ...rows.map(({ def, count, level }) => {
        const active = level > 0;
        this.traitLevels.set(def.id, level);
        const woke = !!before && level > (before.get(def.id) ?? 0);
        const steps = el("span", { class: "tr-steps" });
        if (active) {
          def.breakpoints.forEach((b, k) => {
            if (k) steps.append(el("span", { class: "tr-sep" }, "›"));
            steps.append(el("span", { class: count >= b ? (k + 1 === level ? "now" : "on") : "" }, String(b)));
          });
        } else steps.append(`${count} / ${def.breakpoints[0]}`);
        return el(
          "div",
          {
            class: `tr-row ${active ? "active" : "inactive"} tier-${tier(def, count)} ${woke ? "woke" : ""}`,
            tabindex: 0,
            "aria-label": `${tx(def.name)} ${count}`,
            "data-trait": def.id,
            style: `--trait: ${TRAIT_COLOR[def.id]}`,
          },
          el("span", { class: "tr-hex" }, el("span", { class: "tr-hex-in" }, traitIcon(def.id))),
          el(
            "span",
            { class: "tr-pill" },
            active ? el("span", { class: "tr-count" }, String(count)) : null,
            el("span", { class: "tr-text" }, el("span", { class: "tr-name" }, tx(def.name)), steps),
          ),
          traitTip(def, count, state),
        );
      }),
    );
  }

  // The players column: a name tag, health, and a round portrait ringed by what health is
  // left, with the team size and the last result. Your row is bigger, in gold. Clicking a
  // rival's row shows their board (during planning).
  private renderPlayers(state: HudState): void {
    const rows: PlayerRow[] = state.table ?? [
      { name: state.you.name, hp: state.you.hp, you: true, level: state.teamCap, avatar: "anne" },
      ...state.rivals.map((r, i) => ({
        name: r.name,
        hp: r.hp,
        next: r.next,
        out: r.out,
        level: 3,
        avatar: ["amca", "bakkalci", "kapici"][i % 3],
      })),
    ];
    this.players.className = "players";
    const before = this.playerHp;
    this.playerHp = new Map(rows.map((p) => [p.name, p.hp]));
    this.players.replaceChildren(
      ...rows.map((p) => {
        const ring = Math.max(0, Math.min(100, p.hp));
        const was = before.get(p.name);
        const hurt = was !== undefined && p.hp < was;
        const row = el(
          p.you || p.out ? "div" : "button",
          {
            class: `player ${p.you ? "you" : ""} ${p.out ? "out" : ""} ${p.next ? "next" : ""} ${p.visiting ? "visiting" : ""} ${hurt ? "hurt" : ""}`,
            "data-tip": p.you ? undefined : p.out ? t("out") : t("visit", { name: p.name }),
            "aria-label": p.you ? `${p.name}, ${ring}` : `${t("visit", { name: p.name })}, ${ring}`,
          },
          el("span", { class: "pl-name" }, p.name),
          el(
            "span",
            { class: "pl-hp" },
            String(Math.max(0, p.hp)),
            p.last ? el("span", { class: `pl-last ${p.last}` }, p.last === "win" ? "✓" : "✕") : null,
          ),
          el(
            "span",
            // drawn at the health it had, then eased down to what's left (see players.css)
            {
              class: "pl-avatar",
              style: `--hp: ${hurt ? Math.max(0, Math.min(100, was)) : ring}`,
              "data-hp": String(ring),
            },
            el("img", { src: asset(`portraits/${p.avatar}.webp`), alt: "" }),
            el("span", { class: "pl-level", "data-tip": t("level", { n: p.level }) }, String(p.level)),
            p.next ? el("span", { class: "pl-next", "data-tip": t("nextFight") }, "⚔") : null,
          ),
        );
        if (!p.you && !p.out) row.addEventListener("click", () => this.handlers.visit?.(p.name));
        return row;
      }),
    );
    // the drained rings ease to their new health on the next frame
    requestAnimationFrame(() => {
      for (const a of this.players.querySelectorAll<HTMLElement>(".pl-avatar[data-hp]"))
        a.style.setProperty("--hp", a.dataset.hp!);
    });
  }
  private playerHp = new Map<string, number>();

  // Who you're visiting, with the way back.
  private renderVisit(name: string | undefined): void {
    this.visitSign.hidden = !name;
    if (!name) return;
    const back = el("button", { class: "visit-back" }, t("back"));
    back.addEventListener("click", () => this.handlers.back?.());
    this.visitSign.replaceChildren(el("span", {}, t("visiting", { name })), back);
  }

  // What your characters did in the fight: damage dealt, taken, and healing, as bars. Called
  // on its own during a fight, so the shop isn't redrawn under the pointer.
  updateReport(rows: ReportRow[] | null): void {
    this.renderReport(rows);
  }

  private reportKey = "";
  private renderReport(rows: ReportRow[] | null): void {
    this.lastReport = rows;
    this.report.hidden = !rows || rows.length === 0;
    if (!rows || !rows.length) {
      this.reportKey = "";
      return;
    }
    const tab = this.reportTab;
    const value = (r: ReportRow) => Math.round(tab === "dealt" ? r.dealt : tab === "taken" ? r.taken : r.healed);
    const sorted = [...rows].sort((a, b) => value(b) - value(a));
    const max = Math.max(1, ...sorted.map(value));
    // Called four times a second in a fight: while the same characters stand in the same
    // order, only the numbers and bars move (the list keeps its scroll, a click on a tab
    // isn't lost to a rebuild, tooltips stay).
    const key = `${lang.get()}|${tab}|${sorted.map((r) => `${r.id}:${r.star}`).join(",")}`;
    const items = this.report.querySelectorAll<HTMLElement>(".rp-row");
    if (key === this.reportKey && items.length === sorted.length) {
      sorted.forEach((r, i) => {
        items[i].querySelector(".rp-num")!.textContent = value(r).toLocaleString();
        items[i].querySelector<HTMLElement>(".rp-bar > span")!.style.width = `${(value(r) / max) * 100}%`;
      });
      return;
    }
    this.reportKey = key;
    const tabs = el(
      "div",
      { class: "rp-tabs", role: "tablist" },
      ...(["dealt", "taken", "healed"] as const).map((k) => {
        const b = el(
          "button",
          {
            class: `rp-tab ${k} ${k === tab ? "on" : ""}`,
            role: "tab",
            "aria-selected": String(k === tab),
            "data-tip": t(k),
          },
          reportIcon(k),
        );
        b.addEventListener("click", () => {
          this.reportTab = k;
          this.renderReport(this.lastReport);
        });
        return b;
      }),
    );
    this.report.replaceChildren(
      el("h3", { class: "rp-title" }, el("strong", {}, t("report")), el("span", {}, t(tab))),
      el(
        "ol",
        { class: "rp-rows" },
        ...sorted.map((r) =>
          el(
            "li",
            { class: "rp-row" },
            el(
              "span",
              { class: "rp-face" },
              el("img", { src: asset(`portraits/${r.id}.webp`), alt: "" }),
              el("span", { class: `rp-stars star-${r.star}` }, "★".repeat(r.star)),
            ),
            el("span", { class: "rp-num" }, value(r).toLocaleString()),
            el("span", { class: `rp-bar ${tab}` }, el("span", { style: `width: ${(value(r) / max) * 100}%` })),
          ),
        ),
      ),
      tabs,
    );
  }

  // The bakkal: under its striped awning, a counter with the shop's odds, your purse and your
  // streak along the top, the two buttons on the left (another team spot, new stock), and five
  // character cards whose art fills the card, traits on the art, name and price on a strip in
  // the colour of their cost.
  private renderShop(state: HudState): void {
    const cards = el("div", { class: "sh-cards" });
    state.shop.forEach((slot, i) => {
      const c = slot.def;
      if (!c) {
        const fresh = this.lastShop[i] ? "just-sold" : "";
        cards.append(
          el(
            "div",
            { class: `sh-card sold card ${fresh}`, "aria-label": t("sold") },
            el("span", { class: "sold-stamp" }, t("sold")),
          ),
        );
        return;
      }
      const affordable = state.gold >= c.cost;
      const planned = state.planned.includes(c.id);
      // a card that wasn't in this slot a moment ago is dealt in (new stock, a new round)
      const dealt = this.lastShop[i] !== c.id;
      // what you already have of it: "yours" with the copies towards a set, or, when buying it
      // completes a set, the star it makes, in gold
      const pips = slot.owned
        ? el(
            "span",
            { class: "owned-pips" },
            ...Array.from({ length: 3 }, (_, k) => el("span", { class: k < slot.owned ? "on" : "" })),
          )
        : null;
      const own = slot.makes
        ? el(
            "span",
            { class: "sh-own up", "aria-hidden": "true" },
            el("span", {}, t("makesStar")),
            el("span", { class: "sh-own-stars" }, "★".repeat(slot.makes)),
          )
        : slot.have
          ? el(
              "span",
              { class: "sh-own", "aria-hidden": "true" },
              el("span", {}, t("yours")),
              pips ?? el("span", { class: "sh-own-stars" }, "★".repeat(slot.best)),
            )
          : null;
      const ownTip = slot.makes
        ? t("shopUp", { n: slot.owned, s: slot.makes })
        : slot.have
          ? t("shopHave", { n: slot.have })
          : null;
      const card = el(
        "button",
        {
          class: `sh-card cost-${c.cost} ${affordable ? "" : "poor"} ${slot.have ? "owned" : ""} ${slot.makes ? "up" : ""} ${planned ? "planned" : ""} ${dealt ? "dealt" : ""}`,
          style: dealt ? `--deal: ${i * 45}ms` : undefined,
          "aria-label": t("buy", { name: tx(c.name), n: c.cost }),
        },
        el("span", { class: "sh-art" }, el("img", { src: asset(`cards/${c.id}.webp`), alt: "", draggable: "false" })),
        // role and reach on a paper tag in the top-right corner, the plan pin under it
        el(
          "span",
          { class: "sh-corner" },
          roleDots(c),
          planned ? el("span", { class: "sh-planned", "data-tip": t("inPlan") }, plannerIcon("sh-pin")) : null,
        ),
        own,
        el(
          "span",
          { class: "sh-traits" },
          ...c.traits.map((tr) => el("span", { class: "sh-trait" }, traitIcon(tr), tx(TRAITS[tr].name))),
        ),
        el(
          "span",
          { class: "sh-foot" },
          el("span", { class: "sh-name" }, tx(c.name)),
          el("span", { class: "sh-cost" }, icon("coin", "icon"), String(c.cost)),
        ),
        el(
          "span",
          { class: "card-tip", role: "tooltip" },
          ownTip ? el("span", { class: `card-tip-own ${slot.makes ? "up" : ""}` }, ownTip) : null,
          el("strong", {}, `${tx(c.ability.name)}`),
          el("span", { class: "card-tip-text" }, tx(c.ability.text)),
          el("span", { class: "card-tip-attack" }, `${tx(c.attackName)} · ${c.range > 1 ? `${c.range} ⬡` : "⚔"}`),
          el(
            "span",
            { class: "card-tip-stats" },
            el("span", { "data-tip": t("statHealth") }, statIcon("health"), String(c.hp)),
            el("span", { "data-tip": t("statDamage") }, statIcon("damage"), String(c.damage)),
            el("span", { "data-tip": t("statSpeed") }, statIcon("speed"), c.attackSpeed.toFixed(2)),
            el("span", { "data-tip": t("statMana") }, statIcon("mana"), `${c.startMana}/${c.mana}`),
          ),
        ),
      );
      card.addEventListener("click", () => this.handlers.buy(i));
      cards.append(card);
    });

    const grow = el(
      "button",
      {
        class: `sh-button grow ${state.growNudge ? "nudge" : ""}`,
        disabled: state.growCost === null || state.gold < state.growCost,
        "aria-label": state.growCost === null ? undefined : t("growLabel", { n: state.growCost }),
        "data-tip": state.growCost === null ? undefined : t("growLabel", { n: state.growCost }),
      },
      el(
        "span",
        { class: "sh-button-text" },
        el("strong", {}, t("grow")),
        state.growCost === null
          ? null
          : el("span", { class: "sh-price" }, icon("coin", "icon"), String(state.growCost)),
      ),
      growIcon(),
    );
    grow.addEventListener("click", () => this.handlers.grow?.());
    const reroll = el(
      "button",
      {
        class: "sh-button reroll",
        disabled: state.gold < state.rerollCost,
        "aria-label": t("newStockLabel", { n: state.rerollCost }),
        "data-tip": t("newStockLabel", { n: state.rerollCost }),
      },
      el(
        "span",
        { class: "sh-button-text" },
        el("strong", {}, t("newStock")),
        el("span", { class: "sh-price" }, icon("coin", "icon"), String(state.rerollCost)),
      ),
      icon("reroll", "icon sh-big-icon"),
    );
    reroll.addEventListener("click", () => this.handlers.reroll());

    const lock = el(
      "button",
      {
        class: `sh-chip lock ${state.locked ? "on" : ""}`,
        "aria-pressed": String(state.locked),
        "aria-label": state.locked ? t("setAsideOn") : t("setAsideOff"),
        "data-tip": state.locked ? t("setAsideOn") : t("setAsideOff"),
      },
      icon(state.locked ? "lock" : "unlock"),
      el("span", {}, t("lock")),
    );
    lock.addEventListener("click", () => this.handlers.toggleLock());
    const plan = el(
      "button",
      { class: "sh-chip plan", "aria-label": t("planner"), "data-tip": t("plannerHint") },
      plannerIcon("icon"),
      el("span", {}, t("plan")),
    );
    plan.addEventListener("click", () => this.handlers.planner?.());

    const odds = el(
      "div",
      { class: "sh-odds", "data-tip": t("odds") },
      ...state.odds.map((p, i) =>
        el("span", { class: `sh-odd cost-${i + 1} ${p ? "" : "zero"}` }, el("i", {}), `${p}%`),
      ),
    );
    const n = Math.abs(state.streak);
    const bonus = streakBonus(state.streak);
    const streak = el(
      "div",
      {
        class: `sh-streak ${state.streak > 0 ? "win" : state.streak < 0 ? "loss" : ""}`,
        "data-tip": n < 1 ? t("noStreak") : t(state.streak > 0 ? "winStreak" : "lossStreak", { n, g: bonus }),
      },
      streakIcon(state.streak),
      el("strong", {}, String(n)),
    );

    this.lastShop = state.shop.map((slot) => slot.def?.id ?? null);
    const goldNow = state.gold;
    this.bottom.classList.toggle("selling", state.selling !== null);
    this.bottom.replaceChildren(
      el("span", { class: "shop-sign", "aria-hidden": "true" }, "BAKKAL"),
      el("div", { class: "awning", "aria-hidden": "true" }),
      el(
        "div",
        { class: "shop sh-shop" },
        el(
          "div",
          { class: "sh-top" },
          el(
            "div",
            { class: "sh-team", "data-tip": t("tipTeam") },
            el("span", {}, t("team")),
            el("strong", {}, `${state.team}/${state.teamCap}`),
          ),
          odds,
          el(
            "div",
            {
              class: `sh-purse ${this.lastGold !== undefined && state.gold !== this.lastGold ? (state.gold > this.lastGold ? "up" : "down") : ""}`,
              "aria-label": `${state.gold} lira`,
              "data-tip": t("tipPurse"),
            },
            icon("coin", "icon coin"),
            el("strong", {}, String(state.gold)),
          ),
          streak,
          el("div", { class: "sh-top-actions" }, lock, plan),
        ),
        el("div", { class: "sh-main" }, el("div", { class: "sh-side" }, grow, reroll), cards),
        state.selling !== null
          ? el("div", { class: "sell-zone" }, el("span", {}, t("sellHere", { n: state.selling })))
          : null,
      ),
    );
    this.lastGold = goldNow;
  }

  // Updates only the sell sign while a unit is dragged, so the shop isn't redrawn under the pointer.
  // "+₺n" rising out of the purse, for money that comes in at the shop (a sale).
  gain(amount: number): void {
    const purse = this.bottom.querySelector(".sh-purse");
    if (!purse || amount <= 0) return;
    const chip = el("span", { class: "purse-gain", "aria-hidden": "true" }, `+₺${amount}`);
    chip.addEventListener("animationend", () => chip.remove());
    purse.append(chip);
  }

  setSelling(value: number | null, over: boolean): void {
    let zone = this.bottom.querySelector<HTMLElement>(".sell-zone");
    if (value === null) {
      zone?.remove();
      this.bottom.classList.remove("selling", "sell-over");
      return;
    }
    if (!zone) {
      zone = el("div", { class: "sell-zone" }, el("span", {}));
      this.bottom.querySelector(".shop")?.append(zone);
    }
    zone.firstElementChild!.textContent = t("sellHere", { n: value });
    this.bottom.classList.add("selling");
    this.bottom.classList.toggle("sell-over", over);
  }

  toast(text: string, kind: "info" | "warn" | "good" = "info"): void {
    const note = el("div", { class: `toast toast-${kind}` }, text);
    note.addEventListener("animationend", () => note.remove());
    this.toasts.append(note);
    while (this.toasts.children.length > 3) this.toasts.firstElementChild!.remove();
  }

  // A paper card in the middle: the title, then small notes under it (health lost in coral,
  // income in gold, anything else plain).
  showBanner(
    title: string,
    notes: { text: string; kind?: "hp" | "gold" }[] = [],
    kind: "win" | "loss" | "info" = "info",
  ): void {
    const row = notes.length
      ? el(
          "div",
          { class: "banner-notes" },
          ...notes.map((n) => el("span", { class: `banner-note ${n.kind ?? ""}` }, n.text)),
        )
      : null;
    this.banner.replaceChildren(el("div", { class: `banner-card banner-${kind}` }, el("strong", {}, title), row));
    this.banner.classList.remove("show");
    void this.banner.offsetWidth; // restart the animation
    this.banner.classList.add("show");
  }

  // The chest: items not given to anyone yet, in a wooden dowry chest with a slot for each of
  // the ten it holds (the empty ones too, so it reads as an inventory). Drag one onto a
  // character to give it to them, or onto another basic item in here to make the finished one.
  // A newly arrived item pops in.
  private chestBefore: string[] = [];
  private renderChest(state: HudState): void {
    const items = state.chest ?? [];
    const fresh: string[] = [...items];
    for (const id of this.chestBefore) {
      const k = fresh.indexOf(id);
      if (k >= 0) fresh[k] = "";
    }
    this.chestBefore = [...items];
    const slots: HTMLElement[] = items.map((id, i) => {
      const isNew = fresh[i] === id;
      const slot = el(
        "button",
        {
          class: `chest-slot ${isNew ? "new" : ""}`,
          "data-tip-rich": `item:${id}`,
          "data-chest": String(i),
          "aria-label": itemTip(id).split("\n")[0],
        },
        itemIcon(id),
      );
      slot.addEventListener("pointerdown", (event) => this.handlers.dragItem?.(i, event));
      return slot;
    });
    for (let k = items.length; k < CHEST_SIZE; k++)
      slots.push(el("span", { class: "chest-slot empty", "aria-hidden": "true" }));
    this.chest.classList.toggle("full", items.length >= CHEST_SIZE);
    this.chest.replaceChildren(
      el(
        "div",
        { class: "chest-lid", "data-tip": t("chestTip") },
        chestIcon(),
        el("span", { class: "chest-title" }, t("chest")),
        el("span", { class: "chest-count" }, `${items.length}/${CHEST_SIZE}`),
      ),
      el("div", { class: "chest-slots" }, ...slots),
    );
  }

  hide(hidden: boolean): void {
    this.root.classList.toggle("hud-hidden", hidden);
    this.root.inert = hidden; // out of reach while hidden, not only out of sight
  }
}
