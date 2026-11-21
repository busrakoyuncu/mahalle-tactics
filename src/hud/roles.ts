// A character's role (tank, skill or attack) and reach (melee or ranged), as small badges for
// the shop cards, the character card, the planner and the gallery. Same line icons as the
// stats; colours as in the fight report (attack orange, tank blue), skill in lilac. Each badge
// explains itself in a tooltip (data-tip, see tooltip.ts).

import { REACH, ROLES, type UnitDef } from "../game/cast.ts";
import { tx } from "../game/i18n.ts";
import "./roles.css";

const PATHS = {
  tank: '<path d="M12 3 5 6v6c0 4.6 3 7.6 7 9 4-1.4 7-4.4 7-9V6z"/>',
  skill: '<path d="M12 3c.6 4.2 1.8 5.4 6 6-4.2.6-5.4 1.8-6 6-.6-4.2-1.8-5.4-6-6 4.2-.6 5.4-1.8 6-6z"/><path d="M18.5 14.5c.3 1.5.7 1.9 2.2 2.2-1.5.3-1.9.7-2.2 2.2-.3-1.5-.7-1.9-2.2-2.2 1.5-.3 1.9-.7 2.2-2.2z"/>',
  attack: '<path d="m12 3 1.7 4.4L18 5.2l-1.4 4.4L21 12l-4.4 1.6L18 18.8l-4.3-2.2L12 21l-1.7-4.4L6 18.8l1.4-4.4L3 12l4.4-1.6L6 5.2l4.3 2.2z"/>',
  melee: '<path d="M8 13V8a1.5 1.5 0 0 1 3 0v3.5M11 11V6.5a1.5 1.5 0 0 1 3 0V11M14 11V8a1.5 1.5 0 0 1 3 0v5.5c0 3.6-2.4 6.5-6 6.5-2.6 0-4.4-1.6-5.4-4l-1.3-3.2a1.5 1.5 0 0 1 2.7-1.3L8 13"/>',
  ranged: '<path d="M4 19C6 11 12 6.5 19 6"/><path d="m15.5 3.5 3.8 2.6-2.6 3.9"/><circle cx="5" cy="19" r="1.2"/>',
} as const;

export function roleIcon(name: keyof typeof PATHS): SVGSVGElement {
  const template = document.createElement("template");
  template.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name]}</svg>`;
  return template.content.firstElementChild as SVGSVGElement;
}

const reachOf = (def: UnitDef) => (def.range > 1 ? "ranged" : "melee");
const reachTip = (def: UnitDef) => tx(REACH[reachOf(def)].tip).replace("{n}", String(def.range));

// Two round badges, icons only: for the corners of shop cards and planner tiles.
export function roleDots(def: UnitDef): HTMLElement {
  const box = document.createElement("span");
  box.className = "role-dots";
  for (const [kind, tip] of [
    [def.role, tx(ROLES[def.role].tip)],
    [reachOf(def), reachTip(def)],
  ] as const) {
    const dot = document.createElement("span");
    dot.className = `role-dot ${kind}`;
    dot.dataset.tip = tip;
    dot.append(roleIcon(kind));
    box.append(dot);
  }
  return box;
}

// The same as labelled chips ("Tank", "Melee"): for the character card and the gallery.
export function roleChips(def: UnitDef): HTMLElement {
  const box = document.createElement("span");
  box.className = "role-chips";
  for (const [kind, label, tip] of [
    [def.role, tx(ROLES[def.role].name), tx(ROLES[def.role].tip)],
    [reachOf(def), def.range > 1 ? `${tx(REACH.ranged.name)} · ${def.range}` : tx(REACH.melee.name), reachTip(def)],
  ] as const) {
    const chip = document.createElement("span");
    chip.className = `role-chip ${kind}`;
    chip.dataset.tip = tip;
    chip.append(roleIcon(kind), label);
    box.append(chip);
  }
  return box;
}
