// Makes the game's sounds from content/sounds.json with fal (ElevenLabs Sound Effects V3 for
// effects and loops, ElevenLabs Music for the tunes), then tidies each file with ffmpeg and
// writes public/assets/sounds/ plus sounds.json, the list the game reads.
//
//   npm run sounds -- --list          every sound, its prompt and what it costs; nothing is made
//   npm run sounds                    makes the sounds that don't exist yet
//   npm run sounds -- punch kick      makes (or remakes) just these
//   npm run sounds -- --tidy          tidies every downloaded file again (free, no fal calls)
//
// Tidying: effects lose the silence at both ends (judged by peaks, keeping each sound's own
// fade-out), get a few milliseconds of fade so they never click, are raised to the same peak
// and saved as mono MP3; loops and music stay stereo and are evened out in loudness.

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fal } from "@fal-ai/client";

interface Entry {
  id: string;
  kind: "sfx" | "loop" | "music";
  seconds: number;
  takes: number;
  prompt: string;
}

const ROOT = join(import.meta.dirname, "..", "..");
const OUT = join(ROOT, "public", "assets", "sounds");
const RAW = join(ROOT, "art", "sounds"); // the untouched downloads, next to the other work files
const SFX_ENDPOINT = "fal-ai/elevenlabs/sound-effects/v3";
const MUSIC_ENDPOINT = "fal-ai/elevenlabs/music";
// list prices, checked 2026-11-21: $0.002 a second of sound; music $0.60 a minute, rounded up
const price = (e: Entry) => (e.kind === "music" ? Math.ceil(e.seconds / 60) * 0.6 : e.seconds * 0.002) * e.takes;
const files = (e: Entry) =>
  Array.from({ length: e.takes }, (_, i) => (e.takes > 1 ? `${e.id}-${i + 1}.mp3` : `${e.id}.mp3`));

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const { sounds } = JSON.parse(await readFile(join(ROOT, "content", "sounds.json"), "utf8")) as { sounds: Entry[] };
  if (args.includes("--list")) return list(sounds);
  if (args.includes("--tidy")) {
    for (const s of sounds)
      for (const name of files(s)) if (existsSync(join(RAW, name))) tidy(s, join(RAW, name), join(OUT, name));
    return writeManifest(sounds);
  }

  const asked = args.filter((a) => !a.startsWith("--"));
  const unknown = asked.filter((id) => !sounds.some((s) => s.id === id));
  if (unknown.length) throw new Error(`Not in content/sounds.json: ${unknown.join(", ")}`);
  const todo = asked.length
    ? sounds.filter((s) => asked.includes(s.id))
    : sounds.filter((s) => files(s).some((f) => !existsSync(join(OUT, f))));
  await mkdir(OUT, { recursive: true });
  await mkdir(RAW, { recursive: true });
  if (todo.length) {
    if (!process.env.FAL_KEY) throw new Error("FAL_KEY isn't set. Copy .env.example to .env and add your fal.ai key.");
    fal.config({ credentials: process.env.FAL_KEY });
    const total = todo.reduce((sum, s) => sum + price(s), 0);
    console.log(`Making ${todo.length} sounds, about $${total.toFixed(2)}.`);
    // a few at a time: quicker, without hammering the queue
    const queue = [...todo];
    const failed: string[] = [];
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        for (let s = queue.shift(); s; s = queue.shift()) {
          try {
            await make(s);
          } catch (error) {
            // one refusal doesn't stop the rest; say why, and run again to retry what's missing
            const body = (error as { body?: unknown }).body;
            console.error(
              `  ${s.id}: failed: ${error instanceof Error ? error.message : error}${body ? ` ${JSON.stringify(body)}` : ""}`,
            );
            failed.push(s.id);
          }
        }
      }),
    );
    if (failed.length) console.error(`Not made: ${failed.join(", ")}`);
  } else console.log("Every sound is already made.");
  await writeManifest(sounds);
}

function list(sounds: Entry[]): void {
  let total = 0;
  for (const s of sounds) {
    const cost = price(s);
    total += cost;
    const takes = s.takes > 1 ? ` ×${s.takes}` : "";
    console.log(
      `${s.id.padEnd(13)} ${s.kind.padEnd(5)} ${String(s.seconds).padStart(4)}s${takes.padEnd(3)} $${cost.toFixed(3)}  ${s.prompt}`,
    );
  }
  console.log(`\n${sounds.length} sounds, about $${total.toFixed(2)} in all.`);
}

async function make(s: Entry): Promise<void> {
  for (const [i, name] of files(s).entries()) {
    const input =
      s.kind === "music"
        ? {
            prompt: s.prompt,
            music_length_ms: Math.round(s.seconds * 1000),
            force_instrumental: true,
            output_format: "mp3_44100_128",
          }
        : {
            text: s.prompt,
            duration_seconds: s.seconds,
            loop: s.kind === "loop",
            prompt_influence: 0.45,
            output_format: "mp3_44100_128",
          };
    const started = Date.now();
    const result = await fal.subscribe(s.kind === "music" ? MUSIC_ENDPOINT : SFX_ENDPOINT, { input });
    const url = (result.data as { audio?: { url?: string } }).audio?.url;
    if (!url) throw new Error(`${s.id}: no audio in the answer`);
    const raw = join(RAW, name);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${s.id}: download failed (${response.status})`);
    await writeFile(raw, Buffer.from(await response.arrayBuffer()));
    tidy(s, raw, join(OUT, name));
    console.log(
      `  ${name}${s.takes > 1 ? ` (${i + 1}/${s.takes})` : ""}: done in ${Math.round((Date.now() - started) / 1000)}s`,
    );
  }
}

function tidy(s: Entry, from: string, to: string): void {
  if (s.kind === "sfx") {
    // the silence at both ends goes, judged by peaks so a quiet fade-out stays; then 3 ms of
    // fade in and 25 ms out, and the loudest moment raised to -1.5 dB (MP3 rounding stays clear of 0)
    const trim =
      "silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.01:detection=peak," +
      "areverse,silenceremove=start_periods=1:start_threshold=-58dB:start_silence=0.03:detection=peak,areverse";
    const fades = "afade=t=in:d=0.003,areverse,afade=t=in:d=0.025,areverse";
    const peak = Number(
      /max_volume: (-?[\d.]+) dB/.exec(probe(["-i", from, "-af", `${trim},volumedetect`, "-f", "null", "-"]))?.[1] ??
        -1,
    );
    run([
      "-i",
      from,
      "-af",
      `${trim},${fades},volume=${(-1.5 - peak).toFixed(2)}dB`,
      "-ac",
      "1",
      "-ar",
      "44100",
      "-b:a",
      "96k",
      to,
    ]);
  } else if (s.kind === "loop") {
    run(["-i", from, "-af", "loudnorm=I=-24:TP=-2:LRA=11", "-ar", "44100", "-b:a", "128k", to]); // seamless as made: no trims or fades
  } else {
    run(["-i", from, "-af", "loudnorm=I=-18:TP=-1.5:LRA=11", "-ar", "44100", "-b:a", "128k", to]);
  }
}

// ffmpeg's report (it writes it to stderr), for measuring
function probe(args: string[]): string {
  const result = spawnSync("ffmpeg", ["-hide_banner", ...args], { encoding: "utf8" });
  return `${result.stdout}${result.stderr}`;
}

function run(args: string[]): void {
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: "inherit" });
}

// The list the game reads: each sound's files that exist.
async function writeManifest(sounds: Entry[]): Promise<void> {
  const present = new Set(await readdir(OUT));
  const manifest: Record<string, string[]> = {};
  for (const s of sounds) {
    const have = files(s).filter((f) => present.has(f));
    if (have.length) manifest[s.id] = have;
  }
  await writeFile(join(OUT, "sounds.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  await rm(join(OUT, ".DS_Store"), { force: true });
  console.log(`public/assets/sounds/sounds.json lists ${Object.keys(manifest).length} sounds.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
