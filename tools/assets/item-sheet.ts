// The painted item pictures: all fourteen items on one sheet (a 4 × 4 grid, the last two cells
// empty), from one Nano Banana Pro image, so they share one look. tools/assets/item_icons.py
// cuts the sheet into public/assets/items/<id>.webp.
//
//   node --env-file-if-exists=.env tools/assets/item-sheet.ts          the plan, prompt and price
//   node --env-file-if-exists=.env tools/assets/item-sheet.ts --yes    render art/items/sheet-NNN.png

import { appendFile, mkdir, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { realFal } from "./fal.ts";

// In the order the grid is read, row by row: the four basic items, then the ten finished ones
// (the order item_icons.py cuts them in).
export const SHEET = [
  ["tea", "a tulip-shaped Turkish tea glass of red tea on a small saucer"],
  ["slipper", "a coral house slipper"],
  ["quilt", "a folded mauve quilt with diamond stitching"],
  ["cologne", "a small bottle of lemon cologne"],
  ["semaver", "a copper samovar with a small teapot on top"],
  ["kaynana", "a purple slipper flying, with a small star"],
  ["ceyiz", "a carved wooden dowry chest with brass corners"],
  ["kolonya80", "a big teal bottle of cologne with a lemon on it"],
  ["tabla", "a round tray of three sesame simits"],
  ["demlik", "a Turkish double teapot, steaming"],
  ["mendil", "a folded lace handkerchief with an embroidered flower"],
  ["supurge", "a straw broom with a wooden handle"],
  ["kantar", "a brass balance scale with an apple on one pan"],
  ["ihlamur", "a glass mug of linden tea with a linden leaf"],
] as const;

const ENDPOINT = "fal-ai/nano-banana-pro";
const PRICE = 0.15; // 1K and 2K cost the same

export function prompt(): string {
  return [
    "A sheet of 14 game items in a 4 by 4 grid on a plain white background, the last two cells empty.",
    "Each cell holds one chunky hand-painted object, centred with space around it: matte, muted warm pastel colours, soft light from above, seen from a three-quarter angle.",
    "No text, numbers, frames, borders or shadows on the ground.",
    "Row by row: " + SHEET.map(([, what], i) => `${i + 1}. ${what}`).join("; ") + ".",
  ].join("\n");
}

async function main(): Promise<void> {
  const root = resolve(import.meta.dirname, "..", "..");
  const dir = join(root, "art", "items");
  console.log(`items sheet: Nano Banana Pro, 1:1, 2K, $${PRICE.toFixed(2)}\n\nPrompt:\n${prompt()}\n`);
  if (!process.argv.includes("--yes")) {
    console.log("Nothing was spent. Add --yes to run it.");
    return;
  }
  await mkdir(dir, { recursive: true });
  const taken = (await readdir(dir)).filter((f) => /^sheet-\d{3}\.png$/.test(f)).length;
  const name = `sheet-${String(taken + 1).padStart(3, "0")}.png`;
  const fal = realFal((line) => console.log(line));
  const input = { prompt: prompt(), aspect_ratio: "1:1", resolution: "2K", num_images: 1, output_format: "png" };
  const { data, requestId } = await fal.run(ENDPOINT, input);
  const url = data?.images?.[0]?.url;
  if (!url) throw new Error(`${ENDPOINT} returned no image (request ${requestId})`);
  await writeFile(join(dir, name), await fal.download(url));
  await appendFile(
    join(dir, "log.jsonl"),
    JSON.stringify({
      at: new Date().toISOString(),
      stage: "image",
      endpoint: ENDPOINT,
      request_id: requestId,
      price_usd: PRICE,
      to: name,
      input,
    }) + "\n",
  );
  console.log(`  saved art/items/${name}`);
}

main().catch((error: Error) => {
  console.error(`\n${error.message}`);
  process.exitCode = 1;
});
