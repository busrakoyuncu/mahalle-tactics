import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { test } from "node:test";
import { buildPrompt, loadAsset } from "./config.ts";
import type { FalApi } from "./fal.ts";
import {
  animationNames,
  emissiveToBaseColour,
  faceForward,
  readGlbJson,
  renameAnimations,
  stiffenHead,
  writeGlbJson,
} from "./glb.ts";
import { clipNames, describe, run, stagesFor } from "./run.ts";

const repo = resolve(import.meta.dirname, "..", "..");

function glbFrom(json: Record<string, unknown>, data: Buffer): Buffer {
  const empty = Buffer.alloc(20);
  empty.writeUInt32LE(0x46546c67, 0);
  empty.writeUInt32LE(0x4e4f534a, 16);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(data.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);
  return writeGlbJson(Buffer.concat([empty, binHeader, data]), json);
}

function glbWith(names: string[]): Buffer {
  return glbFrom(
    { asset: { version: "2.0" }, animations: names.map((name) => ({ name, channels: [], samplers: [] })) },
    Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]),
  );
}

async function copyOfRepo(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "mahalle-"));
  await cp(join(repo, "content"), join(root, "content"), { recursive: true });
  return root;
}

function fakeFal() {
  const calls: { endpoint: string; input: Record<string, unknown> }[] = [];
  let presets: string[] = [];
  const fal: FalApi = {
    async run(endpoint, input) {
      calls.push({ endpoint, input });
      if (endpoint.includes("nano-banana"))
        return { requestId: "img", data: { images: [{ url: "https://fal.test/a.png" }] } };
      if (endpoint === "hyper3d/rigging") {
        presets = input.animation_presets as string[];
        return {
          requestId: "rig",
          data: {
            model_mesh: { url: "https://fal.test/rigged.glb" },
            animations: presets.map((action_id) => ({ action_id })),
          },
        };
      }
      return { requestId: "mesh", data: { model_mesh: { url: "https://fal.test/model.glb" } } };
    },
    async upload(path) {
      return `https://fal.test/upload/${basename(path)}`;
    },
    async download(url) {
      if (url.endsWith("rigged.glb")) return glbWith(presets);
      return url.endsWith(".glb") ? glbWith([]) : Buffer.from("png");
    },
  };
  return { fal, calls };
}

test("an asset's own prompt fields come first and win over shared ones", () => {
  const prompt = buildPrompt(
    { subject: "Mom", pose: "hands on hips" },
    { style: "toon", pose: "A-pose" },
    { framing: "full body" },
  );
  assert.deepEqual(Object.keys(prompt), ["subject", "pose", "style", "framing"]);
  assert.equal(prompt.pose, "hands on hips");
});

test("Mom gets the character prompt and her own attack and victory clips", async () => {
  const mom = await loadAsset(repo, "anne");
  assert.equal(mom.kind, "character");
  assert.ok(mom.prompt.subject.includes("Turkish mother"));
  assert.ok(mom.prompt.pose.includes("45 degrees"));
  assert.ok(mom.prompt.proportions.includes("not chibi"));
  assert.equal(mom.rig?.animations.victory, "human_000063");
  assert.equal(mom.rig?.animations.idle, "human_000025");
  assert.equal(mom.faces, 10000);
});

test("a prop is found by its id and uses the prop prompt", async () => {
  const slipper = await loadAsset(repo, "terlik");
  assert.equal(slipper.kind, "prop");
  assert.ok(slipper.prompt.view.includes("single object"));
  assert.equal(slipper.prompt.pose, undefined);
  assert.equal(slipper.faces, 2000);
  assert.throws(() => stagesFor(slipper, "rig"), /only characters are rigged/);
});

test("street textures only render an image and publish it as a png", async () => {
  const root = await copyOfRepo();
  const { fal, calls } = fakeFal();
  const cobbles = await loadAsset(root, "kaldirim-tasi");
  assert.equal(cobbles.kind, "texture");
  assert.ok(cobbles.prompt.view.includes("straight from above"));
  assert.ok(cobbles.prompt.background.startsWith("None"));
  assert.throws(() => stagesFor(cobbles, "model"), /only has an image stage/);
  await run({ root, fal, say: () => {} }, cobbles, stagesFor(cobbles, "all"));
  assert.deepEqual(
    calls.map((c) => c.endpoint),
    ["fal-ai/nano-banana-pro"],
  );
  await readFile(join(root, "public", "assets", "textures", "kaldirim-tasi.png"));
});

test("street buildings use the building prompt and publish to public/assets/scenery", async () => {
  const root = await copyOfRepo();
  const { fal, calls } = fakeFal();
  const house = await loadAsset(root, "cumbali-ev");
  assert.equal(house.kind, "scenery");
  assert.ok(house.prompt.view.includes("whole building"));
  assert.equal(house.texture, "hd");
  assert.equal((await describe(root, house, stagesFor(house, "all"))).total, 0.55);
  await run({ root, fal, say: () => {} }, house, stagesFor(house, "all"));
  assert.equal(calls[1].input.texture_quality, "detailed");
  assert.equal(calls[1].input.face_limit, 10000);
  await readFile(join(root, "public", "assets", "scenery", "cumbali-ev.glb"));
  assert.throws(() => stagesFor(house, "rig"), /only characters are rigged/);
});

test("the plan prices a full character and a draft", async () => {
  const root = await copyOfRepo();
  const mom = await loadAsset(root, "anne");
  assert.equal((await describe(root, mom, stagesFor(mom, "all"))).total, 0.65);
  const draft = await loadAsset(root, "anne", { draft: true, mesher: "meshy-7.1" });
  assert.equal((await describe(root, draft, stagesFor(draft, "all"))).total, 1.48);
  await assert.rejects(loadAsset(root, "anne", { mesher: "nope" }), /Unknown mesher/);
  await assert.rejects(loadAsset(root, "dad"), /Known ids: .*anne, terlik \(prop of anne\)/);
});

test("all stages save numbered work files and publish a rigged GLB with named clips", async () => {
  const root = await copyOfRepo();
  const { fal, calls } = fakeFal();
  const ctx = { root, fal, say: () => {}, now: () => new Date("2026-11-21T10:00:00Z") };
  const mom = await loadAsset(root, "anne");

  await run(ctx, mom, stagesFor(mom, "all"));
  await run(ctx, mom, ["image"]);

  const dir = join(root, "art", "characters", "anne");
  assert.deepEqual((await readdir(dir)).sort(), [
    "image-001.png",
    "image-002.png",
    "log.jsonl",
    "model-001.glb",
    "rigged-001.glb",
  ]);
  assert.deepEqual(
    calls.map((c) => c.endpoint),
    ["fal-ai/nano-banana-pro", "tripo3d/h3.1/image-to-3d", "hyper3d/rigging", "fal-ai/nano-banana-pro"],
  );
  assert.equal(calls[1].input.face_limit, 10000);
  assert.equal(calls[1].input.pbr, false);
  assert.equal(calls[2].input.image_url, "https://fal.test/upload/image-001.png");

  const unit = await readFile(join(root, "public", "assets", "units", "anne.glb"));
  assert.deepEqual(animationNames(unit), [
    "idle",
    "move",
    "attack",
    "hit",
    "death",
    "victory",
    "hit2",
    "special",
    "attack2",
  ]);

  const licenses = JSON.parse(await readFile(join(root, "assets-licenses.json"), "utf8"));
  assert.deepEqual(licenses[0].made_with, ["fal-ai/nano-banana-pro", "tripo3d/h3.1/image-to-3d", "hyper3d/rigging"]);
  assert.equal((await readFile(join(dir, "log.jsonl"), "utf8")).trim().split("\n").length, 4);
});

test("a prop's model goes straight to public/assets/props", async () => {
  const root = await copyOfRepo();
  const { fal, calls } = fakeFal();
  const slipper = await loadAsset(root, "terlik");
  await run({ root, fal, say: () => {} }, slipper, stagesFor(slipper, "all"));
  assert.equal(calls[1].input.face_limit, 2000);
  await readFile(join(root, "public", "assets", "props", "terlik.glb"));
});

test("model and rig stages pick a chosen earlier file or fail clearly", async () => {
  const root = await copyOfRepo();
  const { fal, calls } = fakeFal();
  const mom = await loadAsset(root, "anne");
  const ctx = { root, fal, say: () => {} };
  await assert.rejects(run(ctx, mom, ["model"]), /No image yet/);
  await run(ctx, mom, ["image"]);
  await run(ctx, mom, ["image"]);
  await run(ctx, mom, ["model"], { image: "1" });
  assert.equal(calls.at(-1)?.input.image_url, "https://fal.test/upload/image-001.png");
  await assert.rejects(run(ctx, mom, ["model"], { image: "7" }), /image-007.png doesn't exist/);

  const lowPoly = await loadAsset(root, "anne", { mesher: "hyper3d-lowpoly" });
  await run(ctx, lowPoly, ["model"]);
  assert.deepEqual(calls.at(-1)?.input.image_urls, ["https://fal.test/upload/image-002.png"]);
  assert.equal(calls.at(-1)?.input.face_count, 10000);
});

test("clips are matched to roles by id, or by order when ids differ", () => {
  const roles = { idle: "human_000025", attack: "human_000064", victory: "human_000064" };
  const presets = ["human_000025", "human_000064"];
  assert.deepEqual(
    [...clipNames(roles, presets, { animations: [{ action_id: "human_000064" }, { action_id: "human_000025" }] })],
    [
      ["human_000064", "attack"],
      ["human_000025", "idle"],
    ],
  );
  assert.deepEqual(
    [...clipNames(roles, presets, { animations: [{ action_id: "Happy Idle" }, { action_id: "Throw" }] })],
    [
      ["Happy Idle", "idle"],
      ["Throw", "attack"],
    ],
  );
  const glb = renameAnimations(glbWith(["Happy Idle", "Other"]), new Map([["Happy Idle", "idle"]]));
  assert.deepEqual(animationNames(glb), ["idle", "Other"]);
});

test("a model facing +X is turned to face +Z, positions and normals alike", () => {
  // Two vertices, then two normals, as float32 xyz.
  const data = Buffer.from(new Float32Array([1, 0, 0, 0, 2, 3, 1, 0, 0, 0, 0, -1]).buffer);
  const glb = glbFrom(
    {
      asset: { version: "2.0" },
      meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 } }] }],
      bufferViews: [
        { buffer: 0, byteOffset: 0, byteLength: 24 },
        { buffer: 0, byteOffset: 24, byteLength: 24 },
      ],
      accessors: [
        { bufferView: 0, count: 2, componentType: 5126, type: "VEC3", min: [0, 0, 0], max: [1, 2, 3] },
        { bufferView: 1, count: 2, componentType: 5126, type: "VEC3" },
      ],
    },
    data,
  );
  const turned = faceForward(glb, "+x");
  const binStart = 20 + turned.readUInt32LE(12) + 8;
  const floats = [
    ...new Float32Array(turned.buffer.slice(turned.byteOffset + binStart, turned.byteOffset + binStart + 48)),
  ];
  assert.deepEqual(
    floats.map((v) => v + 0),
    [0, 0, 1, -3, 2, 0, 0, 0, 1, 1, 0, 0],
  );
  const accessor = (readGlbJson(turned).accessors as { min: number[]; max: number[] }[])[0];
  assert.deepEqual(
    [accessor.min, accessor.max],
    [
      [-3, 0, 0],
      [0, 2, 1],
    ],
  );
  assert.equal(turned.length, glb.length);
});

test("vertices above the head joint end up moving with the head alone", () => {
  // Joints: 0 Neck, 1 Head (at y 0.5, so its inverse bind matrix translates by -0.5), 2 Hand.
  const ibm = [...Array(3)].flatMap((_, j) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, j === 1 ? -0.5 : 0, 0, 1]);
  const positions = [0, 0.4, 0, 0, 0.51, 0, 0, 0.7, 0, 0, 0.7, 0]; // neck, just above head joint, face, raised hand
  const joints = [0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 2, 0, 0, 0];
  const weights = [0.6, 0.4, 0, 0, 0.6, 0.4, 0, 0, 0.3, 0.7, 0, 0, 1, 0, 0, 0];
  const data = Buffer.concat([
    Buffer.from(new Float32Array(ibm).buffer),
    Buffer.from(new Float32Array(positions).buffer),
    Buffer.from(new Uint8Array(joints).buffer),
    Buffer.from(new Float32Array(weights).buffer),
  ]);
  const glb = glbFrom(
    {
      asset: { version: "2.0" },
      nodes: [{ name: "Neck" }, { name: "Head" }, { name: "RightHand" }, { mesh: 0, skin: 0 }],
      skins: [{ joints: [0, 1, 2], inverseBindMatrices: 0 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 1, JOINTS_0: 2, WEIGHTS_0: 3 } }] }],
      bufferViews: [
        { buffer: 0, byteOffset: 0, byteLength: 192 },
        { buffer: 0, byteOffset: 192, byteLength: 48 },
        { buffer: 0, byteOffset: 240, byteLength: 16 },
        { buffer: 0, byteOffset: 256, byteLength: 64 },
      ],
      accessors: [
        { bufferView: 0, count: 3, componentType: 5126, type: "MAT4" },
        { bufferView: 1, count: 4, componentType: 5126, type: "VEC3", min: [0, 0, 0], max: [0, 1, 0] },
        { bufferView: 2, count: 4, componentType: 5121, type: "VEC4" },
        { bufferView: 3, count: 4, componentType: 5126, type: "VEC4" },
      ],
    },
    data,
  );
  const { glb: fixed, changed } = stiffenHead(glb, 0.03);
  assert.equal(changed, 2);
  const start = 20 + fixed.readUInt32LE(12) + 8;
  const w = [...new Float32Array(fixed.buffer.slice(fixed.byteOffset + start + 256, fixed.byteOffset + start + 320))];
  const j = [...fixed.subarray(start + 240, start + 256)];
  assert.deepEqual(
    w.slice(0, 4).map((v) => +v.toFixed(3)),
    [0.6, 0.4, 0, 0],
  ); // neck: below the head joint, untouched
  // A third of the way up the blend band: head 0.4 → 0.6, neck 0.6 → 0.4.
  assert.deepEqual([j[4], j[5], +w[4].toFixed(3), +w[5].toFixed(3)], [1, 0, 0.6, 0.4]);
  assert.deepEqual([j[8], +w[8].toFixed(3)], [1, 1]); // face: head only
  assert.deepEqual([j[12], w[12]], [2, 1]); // a raised hand is left alone
});

test("an emissive-only texture moves to base colour, and a normal material is left alone", () => {
  const unlit = writeGlbJson(glbWith([]), {
    asset: { version: "2.0" },
    materials: [
      {
        pbrMetallicRoughness: { baseColorFactor: [0, 0, 0, 1] },
        emissiveFactor: [1, 1, 1],
        emissiveTexture: { index: 0 },
      },
      { pbrMetallicRoughness: { baseColorTexture: { index: 1 } } },
    ],
  });
  const { glb, changed } = emissiveToBaseColour(unlit);
  assert.equal(changed, 1);
  assert.deepEqual(readGlbJson(glb).materials, [
    { pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], baseColorTexture: { index: 0 } } },
    { pbrMetallicRoughness: { baseColorTexture: { index: 1 } } },
  ]);
  assert.equal(emissiveToBaseColour(glb).changed, 0);
});
