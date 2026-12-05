// npm run asset -- <id> <stage> [options]
// Without --yes it only prints the plan, the prompt and the price.

import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { listIds, loadAsset } from "./config.ts";
import { realFal } from "./fal.ts";
import { describe, promptText, run, stagesFor } from "./run.ts";

const USAGE = `Usage: npm run asset -- <id> <stage> [options]

  stage             image | model | rig | all   (props and scenery: image | model | all;
                    textures: image)
  --yes             spend money; without it you only see the plan, prompt and price
  --draft           cheaper draft image with Nano Banana 2 ($0.08)
  --image 002       make the 3D model from this image (default: newest)
  --model 002       rig this model (default: newest)
  --mesher <name>   tripo-h3.1 (default, $0.30), hyper3d-lowpoly (true low poly, $0.20–0.40)
                    or meshy-7.1 ($1.20)
  --presets a,b,…   rig with these stock clips (up to 10) to see what they are: saved as
                    trial-NNN.glb, clips named by id; the game's model is left alone

  npm run asset -- list     show every character and prop id`;

const usd = (n: number) => `$${n.toFixed(2)}`;

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      yes: { type: "boolean" },
      draft: { type: "boolean" },
      image: { type: "string" },
      model: { type: "string" },
      mesher: { type: "string" },
      presets: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  const root = resolve(import.meta.dirname, "..", "..");
  const [id, stage] = positionals;

  if (id === "list") {
    console.log((await listIds(root)).join("\n"));
    return;
  }
  if (values.help || !id || !stage) {
    console.log(USAGE);
    return;
  }

  const asset = await loadAsset(root, id, { draft: values.draft, mesher: values.mesher });
  const stages = stagesFor(asset, stage);
  const presets = values.presets
    ?.split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (presets && presets.length > 10) throw new Error("At most 10 stock clips per rig");
  const opts = { image: values.image, model: values.model, presets };
  const { steps, total } = await describe(root, asset, stages, opts);

  console.log(`${asset.id} (${asset.kind})`);
  for (const step of steps) console.log(`  ${step.stage.padEnd(5)} ${usd(step.price).padStart(6)}  ${step.what}`);
  if (stages.includes("image")) console.log(`\nPrompt:\n${promptText(asset)}`);
  console.log(`\nTotal ${usd(total)}.`);

  if (!values.yes) {
    console.log("Nothing was spent. Add --yes to run it.");
    return;
  }
  const say = (line: string) => console.log(line);
  await run({ root, fal: realFal(say), say }, asset, stages, opts);
}

main().catch((error: Error) => {
  console.error(`\n${error.message}`);
  process.exitCode = 1;
});
