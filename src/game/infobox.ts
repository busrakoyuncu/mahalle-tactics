// The card that opens when you click a character, yours or the enemy's: portrait, name and
// stars, traits (lit when active on that side), stats, the basic attack and the special.
// During a fight its health and mana follow the unit.

import { roleChips } from "../hud/roles.ts";
import { traitIcon } from "../hud/trait-icons.ts";
import { STAR_DAMAGE, STAR_HEALTH, TRAITS, type TraitId, traitLevel, type UnitDef } from "./cast.ts";
import { tx } from "./i18n.ts";
import "./infobox.css";

type Child = Node | string | null | undefined | false;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const child of children) if (child) node.append(child);
  return node;
}

export interface InfoSubject {
  def: UnitDef;
  star: 1 | 2 | 3;
  side: 0 | 1;
  traits: Partial<Record<TraitId, number>>; // that side's trait counts
  live?: () => { hp: number; maxHp: number; mana: number; maxMana: number; shield: number } | undefined;
}

const LABELS = {
  health: { en: "Health", tr: "Can" },
  damage: { en: "Attack", tr: "Saldırı" },
  speed: { en: "Speed", tr: "Hız" },
  range: { en: "Range", tr: "Menzil" },
  mana: { en: "Mana", tr: "Mana" },
  melee: { en: "melee", tr: "yakın" },
  hexes: { en: "hexes", tr: "kare" },
  attack: { en: "Attack", tr: "Saldırı" },
  special: { en: "Special", tr: "Özel" },
  yours: { en: "Yours", tr: "Senin" },
  rival: { en: "Rival", tr: "Rakip" },
  close: { en: "Close", tr: "Kapat" },
};

export class InfoBox {
  readonly root = el("div", "infobox");
  private subject?: InfoSubject;
  private hpText?: HTMLElement;
  private hpFill?: HTMLElement;
  private manaFill?: HTMLElement;
  private manaText?: HTMLElement;

  constructor(parent: HTMLElement) {
    this.root.hidden = true;
    this.root.setAttribute("role", "dialog");
    parent.append(this.root);
    document.addEventListener("keydown", (e) => e.key === "Escape" && this.close());
  }

  get open(): boolean {
    return !this.root.hidden;
  }

  show(subject: InfoSubject, x: number, y: number): void {
    this.subject = subject;
    this.render();
    this.root.hidden = false;
    // next to the unit, kept inside the window
    const w = 280;
    const h = this.root.offsetHeight || 360;
    const left = Math.min(window.innerWidth - w - 16, Math.max(16, x + 40));
    const top = Math.min(window.innerHeight - h - 16, Math.max(16, y - h / 2));
    this.root.style.left = `${left}px`;
    this.root.style.top = `${top}px`;
  }

  close(): void {
    this.root.hidden = true;
    this.subject = undefined;
  }

  // Keeps the live numbers current while open.
  tick(): void {
    const live = this.subject?.live?.();
    if (!live || !this.hpText || !this.hpFill || !this.manaFill) return;
    this.hpText.textContent = `${Math.max(0, Math.round(live.hp))} / ${Math.round(live.maxHp)}`;
    this.hpFill.style.width = `${Math.max(0, live.hp / live.maxHp) * 100}%`;
    this.manaFill.style.width = `${Math.min(1, live.mana / live.maxMana) * 100}%`;
    if (this.manaText) this.manaText.textContent = `${Math.round(live.mana)} / ${Math.round(live.maxMana)}`;
  }

  private render(): void {
    const s = this.subject!;
    const { def, star } = s;
    const live = s.live?.();
    const maxHp = live?.maxHp ?? Math.round(def.hp * STAR_HEALTH[star]);
    const close = el("button", "ib-close", "×");
    close.setAttribute("aria-label", tx(LABELS.close));
    close.addEventListener("click", () => this.close());

    const img = el("img", "ib-portrait");
    img.src = `/assets/portraits/${def.id}.webp`;
    img.alt = "";

    this.hpText = el("span", "ib-bar-text");
    this.hpFill = el("span", "ib-bar-fill hp");
    this.manaFill = el("span", "ib-bar-fill mana");
    this.manaText = el("span", "ib-bar-text small");

    const traits = el("div", "ib-traits");
    for (const id of def.traits) {
      const count = s.traits[id] ?? 0;
      const active = traitLevel(id, count) > 0;
      traits.append(el("span", `ib-trait ${active ? "on" : ""}`, traitIcon(id), `${tx(TRAITS[id].name)} ${count}/${TRAITS[id].breakpoints[0]}`));
    }

    const stat = (icon: SVGSVGElement, label: string, value: string) => el("div", "ib-stat", icon, el("span", "ib-stat-text", el("strong", "", value), el("span", "", label)));
    this.root.className = `infobox side-${s.side} cost-${def.cost}`;
    this.root.replaceChildren(
      close,
      el(
        "div",
        "ib-head",
        el("div", "ib-frame", img, el("span", "ib-cost", `₺${def.cost}`)),
        el(
          "div",
          "ib-title",
          el("span", "ib-owner", tx(s.side === 0 ? LABELS.yours : LABELS.rival)),
          el("strong", "ib-name", tx(def.name)),
          el("span", `ib-stars star-${star}`, "★".repeat(star) + "☆".repeat(3 - star)),
        ),
      ),
      roleChips(def),
      traits,
      el("div", "ib-bars", el("div", "ib-bar", this.hpFill, this.hpText), el("div", "ib-bar mana", this.manaFill, this.manaText)),
      el(
        "div",
        "ib-stats",
        stat(statIcon("health"), tx(LABELS.health), String(maxHp)),
        stat(statIcon("damage"), tx(LABELS.damage), String(Math.round(def.damage * STAR_DAMAGE[star]))),
        stat(statIcon("speed"), tx(LABELS.speed), def.attackSpeed.toFixed(2)),
        stat(statIcon("mana"), tx(LABELS.mana), `${def.startMana}/${def.mana}`),
        stat(statIcon("range"), tx(LABELS.range), def.range > 1 ? `${def.range}` : tx(LABELS.melee)),
      ),
      el("div", "ib-move", el("span", "ib-kicker", tx(LABELS.attack)), el("p", "", tx(def.attackName))),
      el("div", "ib-special", el("span", "ib-kicker", tx(LABELS.special)), el("strong", "ib-special-name", tx(def.ability.name)), el("p", "", tx(def.ability.text))),
    );
    const hp = Math.round(live?.hp ?? maxHp);
    const mana = Math.round(live?.mana ?? def.startMana);
    this.hpText.textContent = `${hp} / ${maxHp}`;
    this.hpFill.style.width = `${live ? Math.max(0, live.hp / live.maxHp) * 100 : 100}%`;
    this.manaText.textContent = `${mana} / ${def.mana}`;
    this.manaFill.style.width = `${Math.min(1, mana / def.mana) * 100}%`;
  }
}

// Small stat icons on the 24×24 grid. Static markup only.
const STAT_PATHS = {
  health: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z"/>',
  damage: '<path d="M5 19 15.5 8.5"/><path d="m13 4 7 7-2.5 2.5-7-7z"/><path d="M4 16l4 4"/>',
  speed: '<path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/>',
  mana: '<path d="M12 3c3.5 4.6 6 8 6 11a6 6 0 0 1-12 0c0-3 2.5-6.4 6-11z"/><path d="M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5"/>',
  range: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="0.8"/>',
} as const;

export function statIcon(name: keyof typeof STAT_PATHS): SVGSVGElement {
  const template = document.createElement("template");
  template.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${STAT_PATHS[name]}</svg>`;
  const svg = template.content.firstElementChild as SVGSVGElement;
  svg.setAttribute("class", `ib-icon ${name}`);
  return svg;
}
