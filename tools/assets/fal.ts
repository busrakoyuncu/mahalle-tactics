// The only place that talks to fal.ai, so tests can swap in a fake.

import { readFile } from "node:fs/promises";
import { basename, extname } from "node:path";
import { fal } from "@fal-ai/client";
import type { FalOutput } from "./models.ts";

export interface FalApi {
  run(endpoint: string, input: Record<string, unknown>): Promise<{ data: FalOutput; requestId: string }>;
  upload(path: string): Promise<string>;
  download(url: string): Promise<Buffer>;
}

const CONTENT_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".glb": "model/gltf-binary",
};

export function realFal(say: (line: string) => void): FalApi {
  if (!process.env.FAL_KEY) {
    throw new Error("FAL_KEY isn't set. Copy .env.example to .env and add your fal.ai key.");
  }
  fal.config({ credentials: process.env.FAL_KEY });

  return {
    async run(endpoint, input) {
      const started = Date.now();
      let last = "";
      const result = await fal.subscribe(endpoint, {
        input,
        onQueueUpdate(update) {
          const status =
            update.status === "IN_QUEUE" ? "waiting in queue" : update.status === "IN_PROGRESS" ? "working" : "";
          if (status && status !== last) say(`  ${endpoint}: ${status}…`);
          last = status;
        },
      });
      say(`  ${endpoint}: done in ${Math.round((Date.now() - started) / 1000)}s`);
      return { data: result.data, requestId: result.requestId };
    },

    async upload(path) {
      const type = CONTENT_TYPES[extname(path).toLowerCase()] ?? "application/octet-stream";
      return fal.storage.upload(new File([await readFile(path)], basename(path), { type }));
    },

    async download(url) {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Download failed (${response.status}): ${url}`);
      return Buffer.from(await response.arrayBuffer());
    },
  };
}
