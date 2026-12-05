// Which browser engine the game runs in, where it matters for speed.
//
// Safari, and every browser on an iPhone or iPad (they all use Safari's engine, WebKit), builds
// shaders and fills pixels more slowly than Chrome and draws SVG filters on the processor rather
// than the graphics card. Measured on an M3 Pro in Safari 27: the HUD's hand-cut edges cost ~0.4 s
// each time the HUD was drawn anew (a game starting, a new shop after a fight).

const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
const appleTouch =
  /iPhone|iPad|iPod/.test(ua) ||
  (/Macintosh/.test(ua) && typeof navigator !== "undefined" && navigator.maxTouchPoints > 1);

export const webkit = appleTouch || (/AppleWebKit/.test(ua) && !/Chrome|Chromium|Edg\/|OPR\//.test(ua));
