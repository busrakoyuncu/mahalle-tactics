// Hex maths for the board: pointy-top hexes in offset rows where odd rows sit half a hex to
// the right (as in board.ts). Row 0 is the far side; the player's half is rows 3–5.

export interface Hex {
  col: number;
  row: number;
}

export const COLS = 7;
export const ROWS = 6;
export const PLAYER_ROWS = [3, 4, 5];

export const key = (h: Hex) => `${h.col},${h.row}`;
export const inside = (h: Hex) => h.col >= 0 && h.col < COLS && h.row >= 0 && h.row < ROWS;

function cube(h: Hex): [number, number, number] {
  const x = h.col - (h.row - (h.row & 1)) / 2;
  const z = h.row;
  return [x, -x - z, z];
}

export function distance(a: Hex, b: Hex): number {
  const [ax, ay, az] = cube(a);
  const [bx, by, bz] = cube(b);
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by), Math.abs(az - bz));
}

export function neighbours(h: Hex): Hex[] {
  const odd = h.row & 1;
  const steps = odd
    ? [
        [1, 0],
        [-1, 0],
        [0, -1],
        [1, -1],
        [0, 1],
        [1, 1],
      ]
    : [
        [1, 0],
        [-1, 0],
        [-1, -1],
        [0, -1],
        [-1, 1],
        [0, 1],
      ];
  return steps.map(([dc, dr]) => ({ col: h.col + dc, row: h.row + dr })).filter(inside);
}

export function all(): Hex[] {
  const out: Hex[] = [];
  for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) out.push({ col, row });
  return out;
}

// A bot's or rival's placement on its own half, seen from across the board.
export const mirror = (h: Hex): Hex => ({ col: COLS - 1 - h.col, row: ROWS - 1 - h.row });
