// The welcome screen over the slowly turning street: first the language (English or
// Türkçe), then the menu. "Play vs bots" starts a game; online play and co-op are marked as
// coming soon.
// Under them, the neighbours (every character in 3D), the team planner and the items guide.

import { type Lang, lang, t } from "../game/i18n.ts";
import { settings } from "../settings.ts";
import { VERSION } from "../version.ts";
import { COMPONENTS } from "../game/items.ts";
import { itemIcon } from "../hud/item-icons.ts";
import "./welcome.css";
import "../hud/rough.ts";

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

function nazar(): SVGSVGElement {
  const template = document.createElement("template");
  template.innerHTML =
    '<svg class="w-nazar" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#1d4f91"/><circle cx="12" cy="12" r="7.4" fill="#f7f3ea"/><circle cx="12" cy="12" r="4.8" fill="#7fb7e0"/><circle cx="12" cy="12" r="2.2" fill="#1b1b2a"/></svg>';
  return template.content.firstElementChild as SVGSVGElement;
}

// A game saved to carry on with, as the menu shows it.
export interface SavedGame {
  stage: number;
  round: number;
  hp: number;
  difficulty: "easy" | "normal" | "hard";
}

export interface WelcomeHandlers {
  play(): void;
  saved?(): SavedGame | undefined; // a game to carry on with, if there is one
  together?(names: string[]): void; // two players on one screen
  resume?(): void;
  characters(): void;
  planner(): void;
  items(): void;
}

export class Welcome {
  readonly root = el("div", { class: "welcome" });
  private readonly handlers: WelcomeHandlers;
  private loading = true;
  private coopOpen = false;
  private readonly coopNames: string[] = (() => {
    try {
      const saved = JSON.parse(localStorage.getItem("mahalle-tactics.names") ?? "[]");
      return Array.isArray(saved) ? saved.slice(0, 2).map(String) : [];
    } catch {
      return [];
    }
  })();
  private view: "lang" | "menu" | "end" = lang.chosen() ? "menu" : "lang";
  private end?: { title: string; sub: string; again(): void; menu(): void };

  constructor(parent: HTMLElement, handlers: WelcomeHandlers) {
    this.handlers = handlers;
    parent.append(this.root);
    lang.onChange(() => this.render());
    this.render();
  }

  setLoading(loading: boolean): void {
    this.loading = loading;
    this.render();
  }

  // How far loading has got (0 to 1): the bar in the play button fills, without redrawing the menu.
  private progress = 0;
  setProgress(progress: number): void {
    this.progress = Math.max(this.progress, Math.min(1, progress));
    const percent = Math.round(this.progress * 100);
    this.root.querySelector<HTMLElement>(".w-load-fill")?.style.setProperty("--done", String(this.progress));
    const label = this.root.querySelector<HTMLElement>(".w-load-percent");
    if (label) label.textContent = `${percent}%`;
  }

  show(): void {
    this.view = "menu";
    this.root.classList.remove("gone");
    this.root.inert = false;
    this.shownAt = performance.now();
    this.render();
  }

  // Whether it fully hides the game behind it (it is opaque once its fade-in has finished), so
  // the game can skip drawing a street nobody sees.
  private shownAt = performance.now();
  get covers(): boolean {
    return !this.root.classList.contains("gone") && performance.now() - this.shownAt > 700;
  }

  // Hidden, it fades out and can't be reached any more (no tabbing onto an invisible "Play").
  hide(): void {
    this.root.classList.add("gone");
    this.root.inert = true;
  }

  // The end of a game: champion or out, with play again and the menu.
  showEnd(title: string, sub: string, handlers: { again(): void; menu(): void }): void {
    this.end = { title, sub, ...handlers };
    this.view = "end";
    this.root.classList.remove("gone");
    this.root.inert = false;
    this.shownAt = performance.now();
    this.render();
  }

  private render(): void {
    if (this.view === "lang") return this.renderLanguage();
    if (this.view === "end") return this.renderEnd();
    this.renderMenu();
  }

  private sign(): HTMLElement {
    return el(
      "div",
      { class: "w-sign" },
      el("span", { class: "w-sign-nazar" }, nazar()),
      el("h1", { class: "w-title" }, "Mahalle Tactics"),
      el("span", { class: "w-plate" }, "Taktik Sk. · No 1"),
    );
  }

  private renderLanguage(): void {
    const choose = (next: Lang) => {
      lang.set(next);
      this.view = "menu";
      this.render();
    };
    const en = el(
      "button",
      { class: "w-lang", lang: "en" },
      el("strong", {}, "English"),
      el("span", {}, "Play in English"),
    );
    const tr = el("button", { class: "w-lang", lang: "tr" }, el("strong", {}, "Türkçe"), el("span", {}, "Türkçe oyna"));
    en.addEventListener("click", () => choose("en"));
    tr.addEventListener("click", () => choose("tr"));
    this.root.replaceChildren(
      el(
        "div",
        { class: "w-panel w-lang-panel" },
        this.sign(),
        el("h2", { class: "w-ask" }, "Choose your language · Dilini seç"),
        el("div", { class: "w-langs" }, en, tr),
      ),
    );
  }

  private renderMenu(): void {
    const play = el(
      "button",
      { class: "w-option primary", disabled: this.loading },
      el("strong", {}, this.loading ? t("loadingTitle") : t("playBot")),
      el("span", {}, this.loading ? t("loadingSub") : t("playBotSub")),
      // while it loads: a bar along the bottom of the button, with the share done
      this.loading
        ? el(
            "span",
            { class: "w-load", role: "progressbar", "aria-label": t("loadingTitle") },
            el(
              "span",
              { class: "w-load-track" },
              el("span", { class: "w-load-fill", style: `--done: ${this.progress}` }),
            ),
            el("span", { class: "w-load-percent" }, `${Math.round(this.progress * 100)}%`),
          )
        : null,
    );
    play.addEventListener("click", () => !this.loading && this.handlers.play());
    // a game left half-way: carry on with it (the round's planning starts again)
    const saved = this.handlers.saved?.();
    let resume: HTMLElement | null = null;
    if (saved && !this.loading) {
      resume = el(
        "button",
        { class: "w-option primary w-resume" },
        el("strong", {}, t("carryOn")),
        el(
          "span",
          {},
          t("carryOnSub", { stage: saved.stage, round: saved.round, hp: saved.hp, level: t(saved.difficulty) }),
        ),
      );
      resume.addEventListener("click", () => this.handlers.resume?.());
      play.classList.remove("primary"); // a new game is the second choice now
      play.querySelector("strong")!.textContent = t("newGame");
    }
    // how the game against the bots plays: their difficulty, and whether planning has a clock
    const choice = (label: string, on: boolean, tip: string, pick: () => void) => {
      const b = el("button", { "aria-pressed": String(on), class: on ? "on" : "", "data-tip": tip }, label);
      b.addEventListener("click", () => {
        pick();
        this.render();
      });
      return b;
    };
    const now = settings.get();
    const levels = el(
      "div",
      { class: "w-switch", role: "group", "aria-label": t("difficulty") },
      ...(["easy", "normal", "hard"] as const).map((d) =>
        choice(t(d), now.difficulty === d, t(`${d}Tip`), () => settings.set({ difficulty: d })),
      ),
    );
    const clock = el(
      "div",
      { class: "w-switch", role: "group", "aria-label": t("clock") },
      choice(t("clockOn"), !now.relaxed, t("clockOnTip"), () => settings.set({ relaxed: false })),
      choice(t("clockOff"), now.relaxed, t("clockOffTip"), () => settings.set({ relaxed: true })),
    );
    const options = el(
      "div",
      { class: "w-play-options" },
      el("span", { class: "w-opt" }, el("span", { class: "w-opt-label" }, t("difficulty")), levels),
      el("span", { class: "w-opt" }, el("span", { class: "w-opt-label" }, t("clock")), clock),
    );
    // online play isn't there yet: marked like co-op rather than a queue that never fills
    const online = el(
      "button",
      { class: "w-option soon", disabled: true },
      el("strong", {}, t("playOnline")),
      el("span", { class: "w-soon" }, t("soon")),
    );
    // two of you on one screen: the names first, then the game (two bots make up the four)
    const coop = el("div", { class: `w-coop ${this.coopOpen ? "open" : ""}` });
    const coopButton = el(
      "button",
      { class: "w-option", disabled: this.loading, "aria-expanded": String(this.coopOpen) },
      el("strong", {}, t("coop")),
      el("span", {}, t("coopSub")),
    );
    coopButton.addEventListener("click", () => {
      this.coopOpen = !this.coopOpen;
      this.render();
      this.root.querySelector<HTMLInputElement>(".w-coop input")?.focus();
    });
    coop.append(coopButton);
    if (this.coopOpen && !this.loading) {
      const names = this.coopNames;
      const field = (i: number, placeholder: string) => {
        const input = el("input", {
          type: "text",
          maxlength: "14",
          placeholder,
          value: names[i] ?? "",
          "aria-label": placeholder,
        });
        input.addEventListener("input", () => (names[i] = input.value));
        return input;
      };
      const start = el("button", { class: "w-coop-start", type: "submit" }, t("coopStart"));
      const form = el(
        "form",
        { class: "w-coop-form" },
        el("span", { class: "w-opt-label" }, t("coopNames")),
        field(0, t("playerOne")),
        field(1, t("playerTwo")),
        start,
      );
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const chosen = [names[0]?.trim() || t("playerOne"), names[1]?.trim() || t("playerTwo")];
        if (chosen[0] === chosen[1]) chosen[1] += " 2";
        try {
          localStorage.setItem("mahalle-tactics.names", JSON.stringify(chosen));
        } catch {
          // storage blocked: the names are asked again next time
        }
        this.handlers.together?.(chosen);
      });
      coop.append(form);
    }
    // the neighbours stand in 3D, so they wait for the models like the game does
    const characters = el(
      "button",
      { class: "w-extra", disabled: this.loading },
      el("strong", {}, t("neighbours")),
      el("span", {}, t("neighboursSub")),
    );
    characters.addEventListener("click", () => !this.loading && this.handlers.characters());
    const plan = el("button", { class: "w-extra" }, el("strong", {}, t("planner")), el("span", {}, t("plannerSub")));
    plan.addEventListener("click", () => this.handlers.planner());
    const items = el(
      "button",
      { class: "w-extra w-items" },
      el("span", { class: "w-items-text" }, el("strong", {}, t("items")), el("span", {}, t("itemsSub"))),
      el("span", { class: "w-items-row", "aria-hidden": "true" }, ...COMPONENTS.map((c) => itemIcon(c))),
    );
    items.addEventListener("click", () => this.handlers.items());

    const switcher = el("div", { class: "w-switch", role: "group", "aria-label": t("language") });
    for (const [code, label] of [
      ["en", "EN"],
      ["tr", "TR"],
    ] as const) {
      const b = el(
        "button",
        { "aria-pressed": String(lang.get() === code), class: lang.get() === code ? "on" : "" },
        label,
      );
      b.addEventListener("click", () => lang.set(code));
      switcher.append(b);
    }

    this.root.replaceChildren(
      el(
        "div",
        { class: "w-panel" },
        this.sign(),
        el("p", { class: "w-tagline" }, t("tagline")),
        el("p", { class: "w-small-note" }, t("smallScreen")),
        el(
          "nav",
          { class: "w-options" },
          resume,
          play,
          options,
          online,
          coop,
          el("div", { class: "w-extras" }, characters, plan, items),
        ),
        el(
          "div",
          { class: "w-foot" },
          el(
            "details",
            { class: "w-how" },
            el("summary", {}, t("howTitle")),
            el(
              "ol",
              {},
              el("li", {}, t("how1")),
              el("li", {}, t("how2")),
              el("li", {}, t("how3")),
              el("li", {}, t("how4")),
            ),
          ),
          switcher,
        ),
        el("span", { class: "w-version", "aria-label": `version ${VERSION}` }, VERSION),
      ),
    );
  }

  private renderEnd(): void {
    const end = this.end!;
    const again = el("button", { class: "w-option primary" }, el("strong", {}, t("playAgain")));
    again.addEventListener("click", () => end.again());
    const menu = el("button", { class: "w-link" }, t("toMenu"));
    menu.addEventListener("click", () => end.menu());
    this.root.replaceChildren(
      el(
        "div",
        { class: "w-panel w-end" },
        this.sign(),
        el("h2", { class: "w-end-title" }, end.title),
        el("p", { class: "w-tagline" }, end.sub),
        again,
        menu,
      ),
    );
  }
}
