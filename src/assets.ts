// Where the game's files are served from: "/" on a domain of its own, "/mahalle-tactics/" on
// GitHub Pages (vite.config.ts sets it). Outside Vite, as in the tests, there is no base.
const base: string = import.meta.env?.BASE_URL ?? "/";

/** The address of a file under public/assets, e.g. asset("units/amca.glb"). */
export const asset = (path: string): string => `${base}assets/${path}`;
