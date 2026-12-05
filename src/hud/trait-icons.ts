// Line icons for the nine traits, on the same 24×24 grid as icons.ts. Static markup only.

import type { TraitId } from "../game/cast.ts";

const PATHS: Record<TraitId, string> = {
  // a little house with a door
  household: '<path d="M3.5 11.5 12 4l8.5 7.5"/><path d="M5.5 10v10h13V10"/><path d="M10 20v-5.5h4V20"/>',
  // a shop awning over a counter
  esnaf:
    '<path d="M3 9.5 4.5 4h15L21 9.5"/><path d="M3 9.5c0 1.4 1.3 2.3 3 2.3s3-.9 3-2.3c0 1.4 1.3 2.3 3 2.3s3-.9 3-2.3c0 1.4 1.3 2.3 3 2.3s3-.9 3-2.3"/><path d="M5 12v8h14v-8"/><path d="M10 20v-4.5h4V20"/>',
  // two houses side by side
  neighbours:
    '<path d="M2.5 11 7 7l4.5 4"/><path d="M3.8 10v10h6.4V10"/><path d="M12.5 11 17 7l4.5 4"/><path d="M13.8 10v10h6.4V10"/><path d="M2 20h20"/>',
  // a tulip tea glass on a saucer
  kahvehane:
    '<path d="M8 4h8c0 3-2.2 4.3-2.2 6.8S16.5 14 16.5 17c0 2-2 3-4.5 3s-4.5-1-4.5-3c0-3 2.7-3.7 2.7-6.2S8 7 8 4Z"/><path d="M4.5 21h15"/>',
  // a target
  sharpshooter: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.8"/><circle cx="12" cy="12" r="1.2"/>',
  // a sleepy, unbothered face
  unbothered: '<circle cx="12" cy="12" r="8.5"/><path d="M7.8 10.5h2.8M13.4 10.5h2.8"/><path d="M9.5 15.5h5"/>',
  // a speech bubble with three dots
  gossip:
    '<path d="M4 6.5c0-1.4 1.1-2.5 2.5-2.5h11c1.4 0 2.5 1.1 2.5 2.5v7c0 1.4-1.1 2.5-2.5 2.5H11l-4.5 4v-4h0c-1.4 0-2.5-1.1-2.5-2.5Z"/><path d="M8.5 10h.01M12 10h.01M15.5 10h.01" stroke-width="2.6"/>',
  // a walking cane
  elder: '<path d="M9 21V8.5a4 4 0 0 1 8 0v1"/><path d="M6.5 21h5"/>',
  // a street vendor's handcart with an awning and a wheel
  seyyar:
    '<path d="M4 9.5 5.5 5h11L18 9.5Z"/><path d="M5 9.5V16h12V9.5"/><circle cx="8" cy="18.5" r="2"/><circle cx="14.5" cy="18.5" r="2"/><path d="M17 12.5h3.5l1 -2.5"/>',
};

// Each trait's own colour, the same wherever it shows (the traits list, shop cards, the planner,
// the character card, the gallery, the marks in the scene), so characters who share a trait
// visibly belong together. Red, orange and yellow for the family, the vendors and the shops;
// greens and blues for the street; purple and magenta for the elders and the gossips.
export const TRAIT_COLOR: Record<TraitId, string> = {
  household: "#d24f45",
  seyyar: "#e07a1f",
  esnaf: "#c99a14",
  sharpshooter: "#4f9a3a",
  neighbours: "#21968a",
  unbothered: "#4a6fc0",
  elder: "#7a58b8",
  gossip: "#c04a92",
  kahvehane: "#8a5634",
};

// The icon carries its trait's colour as --trait, for the badge it sits in to use.
export function traitIcon(id: TraitId, className = "icon"): SVGSVGElement {
  const template = document.createElement("template");
  template.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[id]}</svg>`;
  const svg = template.content.firstElementChild as SVGSVGElement;
  svg.setAttribute("class", className);
  svg.style.setProperty("--trait", TRAIT_COLOR[id]);
  return svg;
}
