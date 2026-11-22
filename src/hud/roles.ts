// A character's role (tank, skill or attack) and reach (melee or ranged), as small badges for
// the shop cards, the character card, the planner and the gallery: solid game badges, each in its
// own colour (tank blue, attack orange, skill purple, melee red, ranged green), with a shape that
// says it (a shield, a sword, a sparkle, a fist, a bow with the reach in a tag). Each badge
// explains itself in a tooltip (data-tip, see tooltip.ts).

import { REACH, ROLES, type UnitDef } from "../game/cast.ts";
import { tx } from "../game/i18n.ts";
import "./roles.css";

// Solid shapes, drawn in the badge's light colour; `cut` lines are drawn in the badge colour
// to separate parts (the shield's ridge, the fingers of the fist).
const PATHS = {
  tank: '<path d="M12 2.2 4.2 5.4v6.2c0 5.1 3.4 8.5 7.8 10.2 4.4-1.7 7.8-5.1 7.8-10.2V5.4z"/><path class="cut" d="M12 5.5v13"/>',
  attack:
    '<g transform="rotate(45 12 12)"><path d="M10.3 14.2V3.4L12 .4l1.7 3v10.8z"/><rect x="6.2" y="13.4" width="11.6" height="3" rx="1.5"/><rect x="10.7" y="16" width="2.6" height="4.6"/><circle cx="12" cy="21.8" r="2"/></g>',
  skill: '<path d="M10.5 2.5c.9 5.2 2.6 6.9 7.8 7.8-5.2.9-6.9 2.6-7.8 7.8-.9-5.2-2.6-6.9-7.8-7.8 5.2-.9 6.9-2.6 7.8-7.8z"/><path d="M18.6 13.6c.4 2.2 1.1 2.9 3.3 3.3-2.2.4-2.9 1.1-3.3 3.3-.4-2.2-1.1-2.9-3.3-3.3 2.2-.4 2.9-1.1 3.3-3.3z"/>',
  melee:
    '<rect x="4.6" y="7.4" width="14.8" height="10.6" rx="3.6"/><rect x="8" y="16" width="8.4" height="6" rx="1.4"/><path class="cut" d="M8.3 7.6v4.2M12 7.6v4.2M15.7 7.6v4.2M5.4 13.6h7.4"/>',
  ranged:
    '<path d="M6.5 2.5c8.4 4.6 8.4 14.4 0 19" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/><path d="M6.5 2.5v19" fill="none" stroke="currentColor" stroke-width="1.1"/><path d="M2.5 12h15" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M22.2 12 16.4 8.2v7.6z"/><path d="M4.6 12 1.8 9h2.6L7 12zM4.6 12l-2.8 3h2.6L7 12z"/>',
} as const;

export function roleIcon(name: keyof typeof PATHS): SVGSVGElement {
  const template = document.createElement("template");
  template.innerHTML = `<svg class="role-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${PATHS[name]}</svg>`;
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
