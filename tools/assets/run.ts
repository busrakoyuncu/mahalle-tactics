// The three paid stages: image -> 3D model -> rigged model with animations.
// Work files are numbered under art/ so earlier attempts are kept; finished GLBs are
// copied to public/assets/ where the game loads them.

import { appendFile, copyFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import type { Asset } from "./config.ts";
import type { FalApi } from "./fal.ts";
import { animationNames, emissiveToBaseColour, faceForward, renameAnimations, stiffenHead } from "./glb.ts";
import { type FalOutput, IMAGE_MODELS, MESHERS, RIGGER } from "./models.ts";

export type Stage = "image" | "model" | "rig";

export interface Options {
  image?: string; // which image to turn into a model (default: newest)
  model?: string; // which model to rig (default: newest)
  // a trial rig with these stock clips instead of the character's own, to see what they are:
  // each clip is named after its id ("human_000005"), the result is saved as trial-NNN.glb in
  // the character's folder and the game's model is left as it is
  presets?: string[];
}

export interface Ctx {
  root: string;
  fal: FalApi;
  say: (line: string) => void;
  now?: () => Date;
}

export interface Step {
  stage: Stage;
  what: string;
  price: number;
}

interface LogEntry {
  at: string;
  stage: Stage;
  endpoint: string;
  request_id: string;
  price_usd: number;
  from: string | null;
  to: string;
  input: Record<string, unknown>;
}

export function stagesFor(asset: Asset, stage: string): Stage[] {
  if (asset.kind === "texture") {
    if (stage === "all" || stage === "image") return ["image"];
    throw new Error(`"${asset.id}" is a texture: it only has an image stage.`);
  }
  if (stage === "all") return asset.kind === "character" ? ["image", "model", "rig"] : ["image", "model"];
  if (stage === "image" || stage === "model") return [stage];
  if (stage === "rig") {
    if (asset.kind !== "character") throw new Error(`"${asset.id}" is a ${asset.kind}: only characters are rigged.`);
    return ["rig"];
  }
  throw new Error(`Unknown stage "${stage}". Use image, model, rig or all.`);
}

const FOLDERS = {
  character: { art: "characters", public: "units", ext: "glb" },
  prop: { art: "props", public: "props", ext: "glb" },
  scenery: { art: "scenery", public: "scenery", ext: "glb" },
  texture: { art: "textures", public: "textures", ext: "png" },
} as const;

export function workDir(root: string, asset: Asset): string {
  return join(root, "art", FOLDERS[asset.kind].art, asset.id);
}

export function publicFile(root: string, asset: Asset): string {
  const folder = FOLDERS[asset.kind];
  return join(root, "public", "assets", folder.public, `${asset.id}.${folder.ext}`);
}

export function promptText(asset: Asset): string {
  return JSON.stringify(asset.prompt, null, 2);
}

// ---- numbered work files -------------------------------------------------------------

const pad = (n: number) => String(n).padStart(3, "0");

async function numbered(dir: string, prefix: string, ext: string): Promise<string[]> {
  const pattern = new RegExp(`^${prefix}-(\\d{3})\\.${ext}$`);
  try {
    return (await readdir(dir)).filter((f) => pattern.test(f)).sort();
  } catch {
    return [];
  }
}

async function nextName(dir: string, prefix: string, ext: string): Promise<string> {
  const last = (await numbered(dir, prefix, ext)).at(-1);
  return `${prefix}-${pad(last ? Number(last.slice(prefix.length + 1, prefix.length + 4)) + 1 : 1)}.${ext}`;
}

async function pick(dir: string, prefix: string, ext: string, choice?: string): Promise<string | undefined> {
  const files = await numbered(dir, prefix, ext);
  if (!choice) return files.at(-1);
  const name = choice.endsWith(`.${ext}`) ? choice : `${prefix}-${pad(Number(choice))}.${ext}`;
  if (!files.includes(name)) throw new Error(`${relative(process.cwd(), join(dir, name))} doesn't exist`);
  return name;
}

async function pickOrFail(dir: string, prefix: string, ext: string, stage: string, choice?: string) {
  const name = await pick(dir, prefix, ext, choice);
  if (!name) throw new Error(`No ${prefix} yet in ${dir}: run the ${stage} stage first.`);
  return name;
}

// ---- plan (free) ----------------------------------------------------------------------

export async function describe(root: string, asset: Asset, stages: Stage[], opts: Options = {}) {
  const dir = workDir(root, asset);
  const rel = (path: string) => relative(root, path);
  const steps: Step[] = [];
  for (const stage of stages) {
    if (stage === "image") {
      const model = IMAGE_MODELS[asset.image.model];
      const to = rel(join(dir, await nextName(dir, "image", "png")));
      steps.push({
        stage,
        what: `${model.label}, ${asset.image.aspect_ratio}, ${asset.image.resolution} → ${to}${asset.kind === "texture" ? ` → ${rel(publicFile(root, asset))}` : ""}`,
        price: model.price(asset.image.resolution),
      });
    }
    if (stage === "model") {
      const mesher = MESHERS[asset.mesher];
      const source = stages.includes("image")
        ? "the new image"
        : ((await pick(dir, "image", "png", opts.image)) ?? "(no image yet)");
      const settings = { kind: asset.kind, texture: asset.texture, faces: asset.faces };
      const to =
        asset.kind !== "character" ? rel(publicFile(root, asset)) : rel(join(dir, await nextName(dir, "model", "glb")));
      steps.push({
        stage,
        what: `${mesher.label}, ~${asset.faces} faces, ${asset.texture} texture, from ${source} → ${to}`,
        price: mesher.price(settings),
      });
    }
    if (stage === "rig" && asset.rig) {
      const source = stages.includes("model")
        ? "the new model"
        : ((await pick(dir, "model", "glb", opts.model)) ?? "(no model yet)");
      steps.push({
        stage,
        what: opts.presets
          ? `${RIGGER.label}, ${asset.rig.bone_template} skeleton, trial clips ${opts.presets.join(", ")}, from ${source} → a trial-NNN.glb (the game's model stays)`
          : `${RIGGER.label}, ${asset.rig.bone_template} skeleton, clips ${Object.keys(asset.rig.animations).join(", ")}, from ${source} → ${rel(publicFile(root, asset))}`,
        price: RIGGER.price,
      });
    }
  }
  const total = Math.round(steps.reduce((sum, s) => sum + s.price, 0) * 100) / 100;
  return { steps, total };
}

// ---- run (paid) -----------------------------------------------------------------------

export async function run(ctx: Ctx, asset: Asset, stages: Stage[], opts: Options = {}): Promise<void> {
  const dir = workDir(ctx.root, asset);
  await mkdir(dir, { recursive: true });
  let image: string | undefined;
  let model: string | undefined;
  for (const stage of stages) {
    if (stage === "image") image = await makeImage(ctx, asset);
    if (stage === "model") {
      model = await makeModel(ctx, asset, image ?? (await pickOrFail(dir, "image", "png", "image", opts.image)));
    }
    if (stage === "rig") {
      await makeRig(ctx, asset, model ?? (await pickOrFail(dir, "model", "glb", "model", opts.model)), opts.presets);
    }
  }
}

async function makeImage(ctx: Ctx, asset: Asset): Promise<string> {
  const dir = workDir(ctx.root, asset);
  const model = IMAGE_MODELS[asset.image.model];
  const input = {
    prompt: promptText(asset),
    aspect_ratio: asset.image.aspect_ratio,
    resolution: asset.image.resolution,
    num_images: 1,
    output_format: "png",
  };
  ctx.say(`Image: ${model.label}`);
  const { data, requestId } = await ctx.fal.run(model.endpoint, input);
  const url = data?.images?.[0]?.url;
  if (!url) throw new Error(`${model.endpoint} returned no image (request ${requestId})`);

  const name = await nextName(dir, "image", "png");
  await writeFile(join(dir, name), await ctx.fal.download(url));
  await log(ctx, asset, {
    stage: "image",
    endpoint: model.endpoint,
    request_id: requestId,
    price_usd: model.price(asset.image.resolution),
    from: null,
    to: name,
    input,
  });
  ctx.say(`  saved ${relative(ctx.root, join(dir, name))}`);
  if (asset.kind === "texture") await publish(ctx, asset, name);
  return name;
}

async function makeModel(ctx: Ctx, asset: Asset, image: string): Promise<string> {
  const dir = workDir(ctx.root, asset);
  const mesher = MESHERS[asset.mesher];
  const settings = { kind: asset.kind, texture: asset.texture, faces: asset.faces };
  ctx.say(`3D model: ${mesher.label} from ${image}`);
  const input = mesher.input(await ctx.fal.upload(join(dir, image)), settings);
  const { data, requestId } = await ctx.fal.run(mesher.endpoint, input);
  const url = mesher.glbUrl(data);
  if (!url) throw new Error(`${mesher.endpoint} returned no GLB (request ${requestId})`);

  const name = await nextName(dir, "model", "glb");
  let { glb, changed } = emissiveToBaseColour(await ctx.fal.download(url));
  if (changed) ctx.say("  moved the texture from emissive to base colour so the model takes light");
  if (mesher.facing) {
    glb = faceForward(glb, mesher.facing);
    ctx.say(`  turned the model from facing ${mesher.facing} to +Z`);
  }
  await writeFile(join(dir, name), glb);
  await log(ctx, asset, {
    stage: "model",
    endpoint: mesher.endpoint,
    request_id: requestId,
    price_usd: mesher.price(settings),
    from: image,
    to: name,
    input,
  });
  ctx.say(`  saved ${relative(ctx.root, join(dir, name))}`);
  if (asset.kind !== "character") await publish(ctx, asset, name);
  return name;
}

async function makeRig(ctx: Ctx, asset: Asset, model: string, trial?: string[]): Promise<void> {
  const own = asset.rig;
  if (!own) throw new Error(`"${asset.id}" has no rig settings`);
  const rig = trial ? { ...own, animations: Object.fromEntries(trial.map((id) => [id, id])) } : own;
  const dir = workDir(ctx.root, asset);

  // Stock animation ids must be distinct; several roles may share one clip.
  const presets = [...new Set(Object.values(rig.animations))];
  if (presets.length > RIGGER.maxAnimations) {
    throw new Error(`At most ${RIGGER.maxAnimations} different animations per rig, got ${presets.length}`);
  }
  const image = (await sourceOf(dir, model)) ?? (await pick(dir, "image", "png"));

  ctx.say(`Rig: ${RIGGER.label} on ${model}`);
  const input = {
    model_url: await ctx.fal.upload(join(dir, model)),
    ...(image ? { image_url: await ctx.fal.upload(join(dir, image)) } : {}),
    bone_template: rig.bone_template,
    animation_presets: presets,
    in_place: rig.in_place,
    geometry_file_format: "glb",
  };
  const { data, requestId } = await ctx.fal.run(RIGGER.endpoint, input);
  const url: string | undefined = data?.model_mesh?.url;
  if (!url) throw new Error(`${RIGGER.endpoint} returned no GLB (request ${requestId})`);

  // Name the clips after their role (idle, attack ...) so the game can find them.
  const names = clipNames(rig.animations, presets, data);
  const stiff = stiffenHead(await ctx.fal.download(url));
  if (stiff.changed) ctx.say(`  ${stiff.changed} face and head vertices now move with the head alone`);
  const glb = renameAnimations(stiff.glb, names);
  const name = await nextName(dir, trial ? "trial" : "rigged", "glb");
  await writeFile(join(dir, name), glb);
  await log(ctx, asset, {
    stage: "rig",
    endpoint: RIGGER.endpoint,
    request_id: requestId,
    price_usd: RIGGER.price,
    from: model,
    to: name,
    input,
  });
  ctx.say(`  saved ${relative(ctx.root, join(dir, name))}, clips: ${animationNames(glb).join(", ")}`);
  if (!trial) await publish(ctx, asset, name);
}

// Maps each clip name in the returned GLB to its role. The rigger reports one clip per
// requested preset; we match by id and fall back to request order.
export function clipNames(roles: Record<string, string>, presets: string[], output: FalOutput): Map<string, string> {
  const clips: { action_id?: string }[] = output?.animations ?? [];
  const names = new Map<string, string>();
  clips.forEach((clip, i) => {
    if (!clip.action_id) return;
    const preset = presets.includes(clip.action_id)
      ? clip.action_id
      : clips.length === presets.length
        ? presets[i]
        : undefined;
    const role = Object.keys(roles).find((r) => roles[r] === preset);
    if (role) names.set(clip.action_id, role);
  });
  return names;
}

// ---- bookkeeping ----------------------------------------------------------------------

async function log(ctx: Ctx, asset: Asset, entry: Omit<LogEntry, "at">): Promise<void> {
  const at = (ctx.now?.() ?? new Date()).toISOString();
  await appendFile(join(workDir(ctx.root, asset), "log.jsonl"), `${JSON.stringify({ at, ...entry })}\n`);
}

async function readLog(dir: string): Promise<LogEntry[]> {
  try {
    const text = await readFile(join(dir, "log.jsonl"), "utf8");
    return text
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as LogEntry);
  } catch {
    return [];
  }
}

async function sourceOf(dir: string, file: string): Promise<string | undefined> {
  return (await readLog(dir)).findLast((e) => e.to === file)?.from ?? undefined;
}

// Copies a finished GLB into public/ and notes in assets-licenses.json what made it.
async function publish(ctx: Ctx, asset: Asset, file: string): Promise<void> {
  const dir = workDir(ctx.root, asset);
  const target = publicFile(ctx.root, asset);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(join(dir, file), target);

  const entries = await readLog(dir);
  const madeWith: string[] = [];
  for (let current: string | null = file; current;) {
    const entry = entries.findLast((e) => e.to === current);
    if (!entry) break;
    madeWith.unshift(entry.endpoint);
    current = entry.from;
  }

  const listPath = join(ctx.root, "assets-licenses.json");
  let list: { file: string }[] = [];
  try {
    list = JSON.parse(await readFile(listPath, "utf8"));
  } catch {
    // first entry
  }
  const record = {
    file: relative(ctx.root, target),
    source: `generated on fal.ai from ${relative(ctx.root, join(dir, file))}`,
    made_with: madeWith,
    license: "fal.ai lists these models for commercial use",
    updated: (ctx.now?.() ?? new Date()).toISOString().slice(0, 10),
  };
  list = [...list.filter((e) => e.file !== record.file), record].sort((a, b) => a.file.localeCompare(b.file));
  await writeFile(listPath, `${JSON.stringify(list, null, 2)}\n`);
  ctx.say(`  published ${record.file}`);
}
