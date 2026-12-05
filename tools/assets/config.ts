// Reads content/style.json and content/characters/*.json and turns one character or
// prop into everything the pipeline needs: the image prompt and the model settings.

import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { type AssetKind, IMAGE_MODELS, MESHERS, type Texture } from "./models.ts";

export type PromptFields = Record<string, string>;

export interface ImageSettings {
  model: string;
  aspect_ratio: string;
  resolution: string;
}

export interface RigSettings {
  bone_template: string;
  in_place: boolean;
  animations: Record<string, string>; // role in the game -> stock animation id
}

export interface Style {
  image: ImageSettings;
  prompt: {
    look: PromptFields;
    character: PromptFields;
    prop: PromptFields;
    building?: PromptFields;
    texture?: PromptFields;
  };
  model_3d: { mesher: string; texture: Texture; character_faces: number; prop_faces: number };
  rig: RigSettings;
}

export interface PropDef {
  id: string;
  use?: "projectile" | "held";
  image_prompt: PromptFields;
}

export interface CharacterDef {
  id: string;
  name: string;
  synergy: string[];
  image_prompt: PromptFields;
  props?: PropDef[];
  image?: Partial<ImageSettings>;
  model_3d?: Partial<Style["model_3d"]>;
  rig?: Partial<RigSettings>;
  gameplay?: unknown;
}

// One entry of content/street.json: the street around the board.
export interface StreetItem {
  id: string;
  type: "texture" | "building" | "object";
  image_prompt: PromptFields;
  faces?: number;
  texture?: Texture;
}

export interface Asset {
  kind: AssetKind;
  id: string;
  prompt: PromptFields;
  image: ImageSettings;
  mesher: string;
  texture: Texture;
  faces: number;
  rig?: RigSettings; // characters only
}

export interface Overrides {
  draft?: boolean; // cheaper draft image
  mesher?: string;
}

async function readJson<T>(path: string): Promise<T> {
  try {
    return JSON.parse(await readFile(path, "utf8")) as T;
  } catch (error) {
    throw new Error(`Can't read ${path}: ${(error as Error).message}`, { cause: error });
  }
}

export async function loadStreet(root: string): Promise<StreetItem[]> {
  try {
    return (JSON.parse(await readFile(join(root, "content", "street.json"), "utf8")) as { items: StreetItem[] }).items;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw new Error(`Can't read content/street.json: ${(error as Error).message}`, { cause: error });
  }
}

export async function loadCharacters(root: string): Promise<CharacterDef[]> {
  const dir = join(root, "content", "characters");
  const files = (await readdir(dir)).filter((f) => f.endsWith(".json")).sort();
  return Promise.all(files.map((f) => readJson<CharacterDef>(join(dir, f))));
}

// The asset's own fields come first, then the shared ones it doesn't override.
export function buildPrompt(own: PromptFields, ...shared: PromptFields[]): PromptFields {
  const rest = Object.assign({}, ...shared) as PromptFields;
  for (const key of Object.keys(own)) delete rest[key];
  return { ...own, ...rest };
}

export async function loadAsset(root: string, id: string, overrides: Overrides = {}): Promise<Asset> {
  const style = await readJson<Style>(join(root, "content", "style.json"));
  const characters = await loadCharacters(root);

  const character = characters.find((c) => c.id === id);
  const owner = characters.find((c) => c.props?.some((p) => p.id === id));
  const prop = owner?.props?.find((p) => p.id === id);
  const street = (await loadStreet(root)).find((s) => s.id === id);
  if (!character && !prop && !street) {
    throw new Error(`No character or prop "${id}". Known ids: ${(await listIds(root)).join(", ")}`);
  }

  const image: ImageSettings = { ...style.image, ...character?.image };
  if (overrides.draft) Object.assign(image, { model: "nano-banana-2", resolution: "1K" });
  const model3d = { ...style.model_3d, ...character?.model_3d };
  const mesher = overrides.mesher ?? model3d.mesher;

  if (!IMAGE_MODELS[image.model]) throw new Error(`Unknown image model "${image.model}"`);
  if (!MESHERS[mesher]) {
    throw new Error(`Unknown mesher "${mesher}". Choose one of: ${Object.keys(MESHERS).join(", ")}`);
  }

  if (character) {
    return {
      kind: "character",
      id,
      prompt: buildPrompt(character.image_prompt, style.prompt.look, style.prompt.character),
      image,
      mesher,
      texture: model3d.texture,
      faces: model3d.character_faces,
      rig: {
        ...style.rig,
        ...character.rig,
        animations: { ...style.rig.animations, ...character.rig?.animations },
      },
    };
  }
  if (street) {
    const block = { texture: style.prompt.texture, building: style.prompt.building, object: style.prompt.prop }[
      street.type
    ];
    if (!block) throw new Error(`content/style.json has no prompt block for "${street.type}"`);
    return {
      kind: street.type === "texture" ? "texture" : "scenery",
      id,
      prompt: buildPrompt(street.image_prompt, style.prompt.look, block),
      image,
      mesher,
      texture: street.texture ?? model3d.texture,
      faces: street.faces ?? (street.type === "building" ? model3d.character_faces : model3d.prop_faces),
    };
  }
  return {
    kind: "prop",
    id,
    prompt: buildPrompt(prop!.image_prompt, style.prompt.look, style.prompt.prop),
    image,
    mesher,
    texture: model3d.texture,
    faces: model3d.prop_faces,
  };
}

export async function listIds(root: string): Promise<string[]> {
  const characters = await loadCharacters(root);
  const street = await loadStreet(root);
  return [
    ...characters.flatMap((c) => [c.id, ...(c.props ?? []).map((p) => `${p.id} (prop of ${c.id})`)]),
    ...street.map((s) => `${s.id} (street ${s.type})`),
  ];
}
