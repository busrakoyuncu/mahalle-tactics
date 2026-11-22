// The player's choices that last between visits: how hard the rival bots are, whether planning
// has a clock, and whether fights play at double speed. Kept in this browser (a convenience: the
// game works the same without it).

import type { Difficulty } from "./game/match.ts";

export interface Settings {
  difficulty: Difficulty;
  relaxed: boolean; // no planning clock: the fight starts when you press Ready
  fast: boolean; // fights at double speed
}

const KEY = "mahalle-tactics.settings";
const DEFAULTS: Settings = { difficulty: "normal", relaxed: false, fast: false };

function load(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Settings>;
    return {
      difficulty: saved.difficulty === "easy" || saved.difficulty === "hard" ? saved.difficulty : "normal",
      relaxed: saved.relaxed === true,
      fast: saved.fast === true,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

let current = load();
const listeners: (() => void)[] = [];

export const settings = {
  get: (): Settings => current,
  set(change: Partial<Settings>): void {
    current = { ...current, ...change };
    try {
      localStorage.setItem(KEY, JSON.stringify(current));
    } catch {
      // storage blocked: the choice lasts for this visit
    }
    for (const listener of listeners) listener();
  },
  onChange(listener: () => void): void {
    listeners.push(listener);
  },
};
