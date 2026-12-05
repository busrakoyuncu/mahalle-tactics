// A character's role (tank, skill or attack) and reach (melee or ranged), as small icons for
// the shop cards, the character card, the planner and the gallery. On card corners both sit on
// one little cream paper tag, drawn in calm ink colours (tank blue, attack orange, skill purple,
// melee red, ranged green): a shield, a sword, a sparkle, a fist, an arrow, and for ranged the
// reach in hexes written under the arrow. Each icon explains itself in a tooltip (data-tip, see
// tooltip.ts).

import { REACH, ROLES, type UnitDef } from "../game/cast.ts";
import { tx } from "../game/i18n.ts";
import "./roles.css";

// Solid shapes in the icon's colour; `cut` lines are drawn in the paper colour behind them to
// separate parts (the fingers of the fist).
const PATHS = {
  tank: '<path d="M12 2.6 4.6 5.6v5.9c0 4.9 3.2 8.1 7.4 9.9 4.2-1.8 7.4-5 7.4-9.9V5.6z"/>',
  attack:
    '<g transform="rotate(45 12 12)"><path d="M10.3 14.2V3.4L12 .4l1.7 3v10.8z"/><rect x="6.2" y="13.4" width="11.6" height="3" rx="1.5"/><rect x="10.7" y="16" width="2.6" height="4.6"/><circle cx="12" cy="21.8" r="2"/></g>',
  skill:
    '<path d="M10.5 2.5c.9 5.2 2.6 6.9 7.8 7.8-5.2.9-6.9 2.6-7.8 7.8-.9-5.2-2.6-6.9-7.8-7.8 5.2-.9 6.9-2.6 7.8-7.8z"/><path d="M18.6 13.6c.4 2.2 1.1 2.9 3.3 3.3-2.2.4-2.9 1.1-3.3 3.3-.4-2.2-1.1-2.9-3.3-3.3 2.2-.4 2.9-1.1 3.3-3.3z"/>',
  melee:
    '<rect x="4.6" y="6.6" width="14.8" height="10.8" rx="4"/><rect x="8.2" y="15.4" width="8" height="6" rx="1.6"/><path class="cut" d="M8.4 6.9v4.4M12 6.9v4.4M15.6 6.9v4.4"/>',
  ranged:
    '<path d="M5.2 18.8 16 8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M20.6 3.4 18.6 11.6 12.4 5.4z"/><path d="M3.2 20.8 4 15.4l2.6 2.6zM3.2 20.8l5.4-.8L6 17.4z"/>',
} as const;

export function roleIcon(name: keyof typeof PATHS): SVGSVGElement {
  const template = document.createElement("template");
  template.innerHTML = `<svg class="role-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${PATHS[name]}</svg>`;
  return template.content.firstElementChild as SVGSVGElement;
}

const reachOf = (def: UnitDef) => (def.range > 1 ? "ranged" : "melee");
const reachTip = (def: UnitDef) => tx(REACH[reachOf(def)].tip).replace("{n}", String(def.range));

// Both icons on one small paper tag: for the corners of shop cards and planner tiles.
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
    if (kind === "ranged") dot.dataset.range = String(def.range); // how far, in a little tag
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
