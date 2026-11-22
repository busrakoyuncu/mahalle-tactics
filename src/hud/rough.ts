// Hand-made edges for the HUD. Nothing in a mahalle is cut with a ruler: signs are sawn and
// painted by hand, paper is torn or cut with scissors, enamel plates are a little dented. So the
// HUD's plates, signs, tags and sheets draw their face on a ::after layer (see rough.css), bent
// by one of these SVG filters, while their text stays crisp on top.
//
//   mh-edge:  a painted plank or an enamel plate: a slow wave along the edge
//   mh-paper: paper cut or torn by hand: the wave plus a fine fray
//   mh-sheet: a big sheet (the planner, the pause menu): a longer wave, a little fray
//
// Pieces of the same size next to each other would bend the same way, so the small ones come
// in three seeds (-a, -b, -c).

import "./rough.css";

const filter = (id: string, freq: number, octaves: number, scale: number, seed: number, margin: [number, number]) =>
  `<filter id="${id}" x="-${margin[0]}%" y="-${margin[1]}%" width="${100 + 2 * margin[0]}%" height="${100 + 2 * margin[1]}%" color-interpolation-filters="sRGB">` +
  `<feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="${octaves}" seed="${seed}" result="n"/>` +
  `<feDisplacementMap in="SourceGraphic" in2="n" scale="${scale}" xChannelSelector="R" yChannelSelector="G"/>` +
  `</filter>`;

const SMALL: [number, number] = [12, 30];

export function installRoughEdges(): void {
  if (typeof document === "undefined" || document.getElementById("mh-rough")) return;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.id = "mh-rough";
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("width", "0");
  svg.setAttribute("height", "0");
  svg.style.position = "absolute";
  svg.innerHTML =
    filter("mh-edge-a", 0.03, 2, 5, 3, SMALL) +
    filter("mh-edge-b", 0.03, 2, 5, 11, SMALL) +
    filter("mh-edge-c", 0.03, 2, 5, 23, SMALL) +
    filter("mh-paper-a", 0.05, 4, 6, 5, SMALL) +
    filter("mh-paper-b", 0.05, 4, 6, 17, SMALL) +
    filter("mh-paper-c", 0.05, 4, 6, 29, SMALL) +
    filter("mh-sheet", 0.014, 5, 10, 7, [3, 3]);
  document.body.prepend(svg);
}

installRoughEdges();
