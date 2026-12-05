// Small line icons for the HUD, drawn on a 24×24 grid. Static markup only.

const PATHS = {
  household: '<path d="M3.5 11.5 12 4l8.5 7.5"/><path d="M5.5 10v10h13V10"/><path d="M10 20v-5.5h4V20"/>',
  neighbourhood:
    '<path d="M3 20V9.5h6V20"/><path d="M9 20V5h8v15"/><path d="M17 20v-8h4v8"/><path d="M11.5 8.5h3M11.5 12h3M11.5 15.5h3"/><path d="M2 20h20"/>',
  // a lira: a gold coin with a dark ₺ on it (the stem, its foot sweeping up to the right, and
  // the two slanted strokes across it), drawn with round ends like the rest. Its own colours,
  // whatever colour the icon around it is given.
  coin: '<circle cx="12" cy="12" r="9.6" fill="#f2c64e" stroke="#a8762a" stroke-width="1.3"/><circle cx="12" cy="12" r="7.6" stroke="#fff1b8" stroke-opacity=".55" stroke-width="1"/><g stroke="#4a3210"><path d="M10.6 6.9v9.6c3 0 5-1.6 5.3-4.4" stroke-width="1.9"/><path d="M8.2 11.3l5-2M8.2 14.1l5-2" stroke-width="1.6"/></g>',
  reroll:
    '<path d="M19.5 9A8 8 0 0 0 5 7.5"/><path d="M4.5 3.5v4.2h4.2"/><path d="M4.5 15A8 8 0 0 0 19 16.5"/><path d="M19.5 20.5v-4.2h-4.2"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  unlock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 7.6-1.8"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z"/>',
  person: '<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20.5c.6-4.2 3.6-6.6 7.5-6.6s6.9 2.4 7.5 6.6"/>',
} as const;

export type IconName = keyof typeof PATHS;

// The markup is built only from the constant PATHS above; the class is set afterwards.
export function icon(name: IconName, className = "icon"): SVGSVGElement {
  const template = document.createElement("template");
  template.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name]}</svg>`;
  const svg = template.content.firstElementChild as SVGSVGElement;
  svg.setAttribute("class", className);
  return svg;
}

// The round timer: a tulip tea glass on its saucer, the tea level showing the time left.
export function teaGlass(left: number, urgent: boolean): SVGSVGElement {
  const template = document.createElement("template");
  template.innerHTML =
    // The view starts 12 units above the glass to leave room for the steam.
    '<svg class="tea-glass" viewBox="0 -12 44 72" aria-hidden="true">' +
    '<defs><clipPath id="tea-clip"><path d="M10 6h24c0 8-6 12-6 19s8 10 8 19c0 6-6 9-14 9s-14-3-14-9c0-9 8-12 8-19s-6-11-6-19z"/></clipPath></defs>' +
    '<g class="tea-steam" fill="none" stroke="#fbf6e7" stroke-width="1.7" stroke-linecap="round"><path d="M18.5 3.5c-2.6-2.8 2.4-5 .2-8.6"/><path d="M25.5 3c2.4-3-2.6-5.4-.2-9.6"/></g>' +
    '<ellipse cx="22" cy="55" rx="19" ry="3.6" fill="#f4eee2" stroke="#c9bdae" stroke-width="1.2"/>' +
    '<ellipse cx="22" cy="54.6" rx="14.5" ry="2.3" fill="none" stroke="#d6b66a" stroke-width=".9"/>' +
    '<g clip-path="url(#tea-clip)"><rect class="tea-fill" x="0" width="44" fill="#b04a30"/><rect class="tea-top" x="0" width="44" height="2.2" fill="#d98556"/></g>' +
    '<path d="M10 6h24c0 8-6 12-6 19s8 10 8 19c0 6-6 9-14 9s-14-3-14-9c0-9 8-12 8-19s-6-11-6-19z" fill="rgb(255 255 255 / 0.22)" stroke="#f7f1dc" stroke-width="1.6"/>' +
    '<path d="M13 9c1 5 3 8 3 13" stroke="rgb(255 255 255 / 0.7)" stroke-width="1.4" fill="none" stroke-linecap="round"/>' +
    "</svg>";
  const svg = template.content.firstElementChild as SVGSVGElement;
  setTeaLevel(svg, left, urgent);
  return svg;
}

// Moves the tea in a glass already on screen, so its steam and pulse keep running smoothly.
export function setTeaLevel(svg: SVGSVGElement, left: number, urgent: boolean): void {
  // Tea fills the glass from y=53 (bottom) up to y=8 (just under the rim).
  const top = (53 - 45 * Math.max(0, Math.min(1, left))).toFixed(2);
  const fill = svg.querySelector(".tea-fill")!;
  if (fill.getAttribute("y") === top && svg.classList.contains("urgent") === urgent) return; // nothing to redraw
  fill.setAttribute("y", top);
  fill.setAttribute("height", String(60 - Number(top)));
  svg.querySelector(".tea-top")!.setAttribute("y", top);
  svg.classList.toggle("urgent", urgent);
}

// A small nazar boncuğu, for decoration.
export function nazar(): SVGSVGElement {
  const template = document.createElement("template");
  template.innerHTML =
    '<svg class="nazar" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#1d4f91"/><circle cx="12" cy="12" r="7.4" fill="#f7f3ea"/><circle cx="12" cy="12" r="4.8" fill="#7fb7e0"/><circle cx="12" cy="12" r="2.2" fill="#2b2438"/><circle cx="8.6" cy="8.4" r="1.4" fill="rgb(255 255 255 / 0.55)"/></svg>';
  return template.content.firstElementChild as SVGSVGElement;
}

// A bust silhouette for characters that don't have art yet.
export function silhouette(): SVGSVGElement {
  const template = document.createElement("template");
  template.innerHTML =
    '<svg class="silhouette" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="24" r="12" fill="currentColor"/><path d="M10 64c0-14 9.8-24 22-24s22 10 22 24Z" fill="currentColor"/></svg>';
  return template.content.firstElementChild as SVGSVGElement;
}

// The dowry chest on the chest's lid: a domed lid, a box with two bands and a brass clasp.
export function chestIcon(): SVGSVGElement {
  const template = document.createElement("template");
  template.innerHTML =
    '<svg class="chest-icon" viewBox="0 0 32 28" aria-hidden="true">' +
    '<path d="M3 12c0-6 4.5-9 13-9s13 3 13 9z" fill="#b5713f" stroke="#3a2416" stroke-width="2" stroke-linejoin="round"/>' +
    '<path d="M7 11.5c0-3.6 2.5-5.6 9-5.6s9 2 9 5.6" fill="none" stroke="#e9b85a" stroke-width="1.6"/>' +
    '<rect x="3" y="12" width="26" height="13" rx="2" fill="#93562f" stroke="#3a2416" stroke-width="2"/>' +
    '<path d="M9 12v13M23 12v13" stroke="#e9b85a" stroke-width="2"/>' +
    '<rect x="13" y="10" width="6" height="7" rx="1.5" fill="#f2c95c" stroke="#3a2416" stroke-width="1.6"/>' +
    '<circle cx="16" cy="13.6" r="1.1" fill="#3a2416"/>' +
    "</svg>";
  return template.content.firstElementChild as SVGSVGElement;
}
