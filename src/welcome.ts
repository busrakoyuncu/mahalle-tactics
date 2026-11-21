// The welcome screen over the slowly turning street: first the language (English or
// Türkçe), then the menu. "Play vs bots" starts a game; "Play online" opens the queue, which
// for now says online play is coming and offers the bots; co-op is marked as coming soon.
// Under them, the neighbours (every character in 3D) and the team planner.

import { type Lang, lang, t } from "./game/i18n.ts";
import { teaGlass } from "./hud/icons.ts";
import "./welcome.css";

type Child = Node | string | null | undefined | false;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string | boolean | undefined> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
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

export interface WelcomeHandlers {
  play(): void;
  characters(): void;
  planner(): void;
}

export class Welcome {
  readonly root = el("div", { class: "welcome" });
  private readonly handlers: WelcomeHandlers;
  private loading = true;
  private queueTimer = 0;
  private queueStarted = 0;
  private view: "lang" | "menu" | "queue" | "end" = lang.chosen() ? "menu" : "lang";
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

  show(): void {
    this.view = "menu";
    this.root.classList.remove("gone");
    this.shownAt = performance.now();
    this.render();
  }

  // Whether it fully hides the game behind it (it is opaque once its fade-in has finished), so
  // the game can skip drawing a street nobody sees.
  private shownAt = performance.now();
  get covers(): boolean {
    return !this.root.classList.contains("gone") && performance.now() - this.shownAt > 700;
  }

  hide(): void {
    this.root.classList.add("gone");
    window.clearInterval(this.queueTimer);
  }

  // The end of a game: champion or out, with play again and the menu.
  showEnd(title: string, sub: string, handlers: { again(): void; menu(): void }): void {
    this.end = { title, sub, ...handlers };
    this.view = "end";
    this.root.classList.remove("gone");
    this.shownAt = performance.now();
    this.render();
  }

  private render(): void {
    if (this.view === "lang") return this.renderLanguage();
    if (this.view === "end") return this.renderEnd();
    if (this.view === "queue") return this.renderQueue();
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
    const en = el("button", { class: "w-lang", lang: "en" }, el("strong", {}, "English"), el("span", {}, "Play in English"));
    const tr = el("button", { class: "w-lang", lang: "tr" }, el("strong", {}, "Türkçe"), el("span", {}, "Türkçe oyna"));
    en.addEventListener("click", () => choose("en"));
    tr.addEventListener("click", () => choose("tr"));
    this.root.replaceChildren(
      el("div", { class: "w-panel w-lang-panel" }, this.sign(), el("h2", { class: "w-ask" }, "Choose your language · Dilini seç"), el("div", { class: "w-langs" }, en, tr)),
    );
  }

  private renderMenu(): void {
    const play = el(
      "button",
      { class: "w-option primary", disabled: this.loading },
      el("strong", {}, this.loading ? "…" : t("playBot")),
      el("span", {}, this.loading ? (lang.get() === "tr" ? "Mahalle hazırlanıyor" : "Getting the mahalle ready") : t("playBotSub")),
    );
    play.addEventListener("click", () => !this.loading && this.handlers.play());
    const online = el("button", { class: "w-option" }, el("strong", {}, t("playOnline")), el("span", {}, t("playOnlineSub")));
    online.addEventListener("click", () => {
      this.view = "queue";
      this.queueStarted = performance.now();
      this.render();
    });
    const coop = el("button", { class: "w-option soon", disabled: true }, el("strong", {}, t("coop")), el("span", { class: "w-soon" }, t("soon")));
    const characters = el("button", { class: "w-extra" }, el("strong", {}, t("neighbours")), el("span", {}, t("neighboursSub")));
    characters.addEventListener("click", () => this.handlers.characters());
    const plan = el("button", { class: "w-extra" }, el("strong", {}, t("planner")), el("span", {}, t("plannerSub")));
    plan.addEventListener("click", () => this.handlers.planner());

    const switcher = el("div", { class: "w-switch", role: "group", "aria-label": t("language") });
    for (const [code, label] of [["en", "EN"], ["tr", "TR"]] as const) {
      const b = el("button", { "aria-pressed": String(lang.get() === code), class: lang.get() === code ? "on" : "" }, label);
      b.addEventListener("click", () => lang.set(code));
      switcher.append(b);
    }

    this.root.replaceChildren(
      el(
        "div",
        { class: "w-panel" },
        this.sign(),
        el("p", { class: "w-tagline" }, t("tagline")),
        el("nav", { class: "w-options" }, play, online, coop, el("div", { class: "w-extras" }, characters, plan)),
        el("div", { class: "w-foot" }, el("details", { class: "w-how" }, el("summary", {}, t("howTitle")), el("ol", {}, el("li", {}, t("how1")), el("li", {}, t("how2")), el("li", {}, t("how3")))), switcher),
      ),
    );
  }

  private renderEnd(): void {
    const end = this.end!;
    const again = el("button", { class: "w-option primary" }, el("strong", {}, t("playAgain")));
    again.addEventListener("click", () => end.again());
    const menu = el("button", { class: "w-link" }, t("toMenu"));
    menu.addEventListener("click", () => end.menu());
    this.root.replaceChildren(el("div", { class: "w-panel w-end" }, this.sign(), el("h2", { class: "w-end-title" }, end.title), el("p", { class: "w-tagline" }, end.sub), again, menu));
  }

  private renderQueue(): void {
    const time = el("span", { class: "w-queue-time" }, "0:00");
    const tick = () => {
      const s = Math.floor((performance.now() - this.queueStarted) / 1000);
      time.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    };
    tick();
    window.clearInterval(this.queueTimer);
    this.queueTimer = window.setInterval(tick, 1000);
    const bots = el("button", { class: "w-option primary", disabled: this.loading }, el("strong", {}, t("queuePlayBot")));
    bots.addEventListener("click", () => {
      window.clearInterval(this.queueTimer);
      if (!this.loading) this.handlers.play();
    });
    const leave = el("button", { class: "w-link" }, t("cancel"));
    leave.addEventListener("click", () => {
      window.clearInterval(this.queueTimer);
      this.view = "menu";
      this.render();
    });
    this.root.replaceChildren(
      el(
        "div",
        { class: "w-panel w-queue" },
        el("div", { class: "w-steam", "aria-hidden": "true" }, teaGlass(0.85, false), el("span", {}), el("span", {}), el("span", {})),
        el("h2", { class: "w-queue-title" }, t("queueTitle")),
        time,
        el("p", { class: "w-queue-note" }, t("queueNote")),
        bots,
        leave,
      ),
    );
  }
}
