// The game's sound: short effects, the street around you and the music, through the Web Audio
// API. The files are listed in /assets/sounds/sounds.json (made by `npm run sounds`); a sound
// with no file is simply silent, so the game never waits on sound.
//
// Effects that repeat a lot (punches, throws) never sound like a machine gun: each play picks
// one of a few takes, at a slightly different pitch and loudness, and each sound has a cap on
// how many may play at once and how soon it may start again. Effects are panned left or right
// by where they happen on screen. The street's loops (day, night, rain, wind) fade into each
// other as the day and season turn; the music crossfades between planning and fight, and loops
// by overlapping its own end with its start.

import { asset } from "./assets.ts";

export type Group = "fx" | "ui" | "street" | "music";

interface Spec {
  group: Group;
  volume: number;
  max?: number; // playing at once
  gap?: number; // seconds before it may start again
  pitch?: number; // ± random pitch, as a fraction
}

// fx: the fight and the board · ui: the shop and buttons · street: loops and the street's
// answers · music: the two tunes
const SPECS: Record<string, Spec> = {
  punch: { group: "fx", volume: 0.55, max: 3, gap: 0.05, pitch: 0.08 },
  kick: { group: "fx", volume: 0.55, max: 2, gap: 0.06, pitch: 0.08 },
  swing: { group: "fx", volume: 0.22, max: 2, gap: 0.12, pitch: 0.1 },
  throw: { group: "fx", volume: 0.3, max: 2, gap: 0.08, pitch: 0.1 },
  "hit-small": { group: "fx", volume: 0.45, max: 3, gap: 0.05, pitch: 0.1 },
  "hit-soft": { group: "fx", volume: 0.5, max: 2, gap: 0.06, pitch: 0.08 },
  "ball-bounce": { group: "fx", volume: 0.5, max: 2, gap: 0.08, pitch: 0.06 },
  slipper: { group: "fx", volume: 0.8, max: 2 },
  "simit-roll": { group: "fx", volume: 0.7, max: 1 },
  "ball-kick": { group: "fx", volume: 0.7, max: 2 },
  tea: { group: "fx", volume: 0.65, max: 2 },
  remote: { group: "fx", volume: 0.6, max: 2 },
  tab: { group: "fx", volume: 0.7, max: 1 },
  rumour: { group: "fx", volume: 0.6, max: 1 },
  scissors: { group: "fx", volume: 0.65, max: 1 },
  yarn: { group: "fx", volume: 0.65, max: 1 },
  broom: { group: "fx", volume: 0.65, max: 1 },
  lecture: { group: "fx", volume: 0.65, max: 1 },
  megaphone: { group: "fx", volume: 0.6, max: 1 },
  cast: { group: "fx", volume: 0.35, max: 2, gap: 0.1, pitch: 0.05 },
  heal: { group: "fx", volume: 0.35, max: 2, gap: 0.25, pitch: 0.05 },
  fall: { group: "fx", volume: 0.6, max: 2, gap: 0.1, pitch: 0.06 },
  land: { group: "fx", volume: 0.35, max: 3, gap: 0.05, pitch: 0.1 },
  coin: { group: "fx", volume: 0.4, max: 2, gap: 0.1, pitch: 0.08 },
  bell: { group: "ui", volume: 0.55, max: 1 },
  win: { group: "ui", volume: 0.7, max: 1 },
  lose: { group: "ui", volume: 0.7, max: 1 },
  buy: { group: "ui", volume: 0.55, max: 2, gap: 0.05 },
  sell: { group: "ui", volume: 0.55, max: 2, gap: 0.05 },
  reroll: { group: "ui", volume: 0.5, max: 1, gap: 0.1 },
  pick: { group: "ui", volume: 0.35, max: 1, pitch: 0.08 },
  place: { group: "ui", volume: 0.5, max: 2, pitch: 0.08 },
  "star-up": { group: "ui", volume: 0.65, max: 1 },
  grow: { group: "ui", volume: 0.55, max: 1 },
  click: { group: "ui", volume: 0.35, max: 2, gap: 0.04, pitch: 0.04 },
  tick: { group: "ui", volume: 0.35, max: 1 },
  meow: { group: "street", volume: 0.7, max: 1, gap: 0.5 },
  bark: { group: "street", volume: 0.7, max: 1, gap: 0.5 },
  "street-ball": { group: "street", volume: 0.6, max: 1 },
  fountain: { group: "street", volume: 0.6, max: 1 },
  cloth: { group: "street", volume: 0.5, max: 2, gap: 0.2 },
  "simit-cart": { group: "street", volume: 0.6, max: 1 },
};

// The street's loops and their loudness at full.
const LOOPS: Record<string, number> = { "street-day": 0.5, "street-night": 0.5, rain: 0.45, wind: 0.35 };
const MUSIC_CROSSFADE = 2.5; // seconds where a tune's end overlaps its next start

interface Settings {
  muted: boolean;
  music: number; // 0..1
  effects: number; // 0..1, for fx, ui and street
}
const KEY = "mahalle-tactics.sound";

function loadSettings(): Settings {
  const fallback: Settings = { muted: false, music: 0.35, effects: 0.8 }; // the music sits under the street and the hits
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (saved && typeof saved === "object") return { ...fallback, ...saved };
  } catch {
    // storage blocked: the defaults, for this visit
  }
  return fallback;
}

class SoundBoard {
  readonly settings = loadSettings();
  private ctx?: AudioContext;
  private master?: GainNode;
  private readonly groups = new Map<Group, GainNode>();
  private files: Record<string, string[]> = {};
  private readonly buffers = new Map<string, AudioBuffer[]>();
  private readonly voices = new Map<string, number>();
  private readonly started = new Map<string, number>();
  private readonly loops = new Map<string, { gain: GainNode; source: AudioBufferSourceNode }>();
  private loopLevels: Record<string, number> = {};
  private tune?: { id: string; gain: GainNode; timer: number; sources: AudioBufferSourceNode[] };
  private wantedTune?: string;
  private pan?: (at: unknown) => number;
  private readonly listeners = new Set<() => void>();

  // Fetches the list and decodes every file in the background. Safe to call before the
  // player has clicked: the browser only lets sound out after a click, see unlock().
  async load(): Promise<void> {
    try {
      const response = await fetch(asset("sounds/sounds.json"));
      if (!response.ok) return; // no sounds made yet: a silent game
      this.files = await response.json();
    } catch {
      return;
    }
    const ctx = this.context();
    if (!ctx) return;
    await Promise.all(
      Object.entries(this.files).map(async ([id, names]) => {
        const decoded = await Promise.all(
          names.map(async (name) => {
            try {
              const data = await (await fetch(asset(`sounds/${name}`))).arrayBuffer();
              return await ctx.decodeAudioData(data);
            } catch {
              return undefined;
            }
          }),
        );
        const ok = decoded.filter((b): b is AudioBuffer => !!b);
        if (ok.length) this.buffers.set(id, ok);
      }),
    );
    this.applyLoops();
    if (this.wantedTune) this.music(this.wantedTune);
  }

  // Browsers keep sound off until the page is clicked or a key is pressed.
  // A hidden tab goes quiet (the game stops with it) and picks up again when it's back.
  private away = false;
  setAway(away: boolean): void {
    this.away = away;
    const ctx = this.ctx;
    if (!ctx) return;
    if (away) void ctx.suspend();
    else if (ctx.state === "suspended") this.unlock();
  }

  unlock(): void {
    const ctx = this.context();
    if (!ctx || ctx.state === "running" || this.away) return;
    void ctx.resume().then(() => {
      this.applyLoops();
      if (this.wantedTune && !this.tune) this.music(this.wantedTune);
    });
  }

  // How far left or right a point is on screen, -1..1 (set by the game, which has the camera).
  setPanner(pan: (at: unknown) => number): void {
    this.pan = pan;
  }

  play(id: string, opts: { at?: unknown; volume?: number } = {}): void {
    const ctx = this.ctx;
    const spec = SPECS[id];
    const takes = this.buffers.get(id);
    if (!ctx || ctx.state !== "running" || !spec || !takes || this.settings.muted) return;
    const now = ctx.currentTime;
    if ((this.voices.get(id) ?? 0) >= (spec.max ?? 4)) return;
    if (now - (this.started.get(id) ?? -1) < (spec.gap ?? 0)) return;
    this.started.set(id, now);
    this.voices.set(id, (this.voices.get(id) ?? 0) + 1);

    const source = ctx.createBufferSource();
    source.buffer = takes[Math.floor(Math.random() * takes.length)];
    const wobble = spec.pitch ?? 0.03;
    source.playbackRate.value = 1 + (Math.random() * 2 - 1) * wobble;
    const gain = ctx.createGain();
    gain.gain.value = spec.volume * (opts.volume ?? 1) * (0.9 + Math.random() * 0.1);
    let out: AudioNode = gain;
    if (opts.at !== undefined && this.pan) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, this.pan(opts.at))) * 0.6;
      gain.connect(panner);
      out = panner;
    }
    out.connect(this.groups.get(spec.group)!);
    source.connect(gain);
    source.onended = () => this.voices.set(id, Math.max(0, (this.voices.get(id) ?? 1) - 1));
    source.start();
  }

  // The street's loops at these loudnesses (0..1 each); missing ones fade out. Fades take a
  // couple of seconds, so the day turning and the rain starting are heard gradually.
  street(levels: Record<string, number>): void {
    this.loopLevels = levels;
    this.applyLoops();
  }

  // The tune to play (undefined for none): the old one fades out as the new one fades in.
  music(id: string | undefined): void {
    this.wantedTune = id;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return; // started by unlock()
    if (this.tune?.id === id) return;
    if (this.tune) {
      const old = this.tune;
      clearTimeout(old.timer);
      old.gain.gain.cancelScheduledValues(ctx.currentTime);
      old.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.5);
      setTimeout(() => {
        for (const s of old.sources) s.stop();
        old.gain.disconnect();
      }, 3000);
      this.tune = undefined;
    }
    const buffer = id ? this.buffers.get(id)?.[0] : undefined;
    if (!id || !buffer) return;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(1, ctx.currentTime, 0.6);
    gain.connect(this.groups.get("music")!);
    const tune = { id, gain, timer: 0, sources: [] as AudioBufferSourceNode[] };
    this.tune = tune;
    // each pass starts while the last is fading out, so the loop has no seam
    const pass = (when: number) => {
      if (this.tune !== tune) return;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const fade = ctx.createGain();
      const length = buffer.duration;
      const overlap = Math.min(MUSIC_CROSSFADE, length / 4);
      fade.gain.setValueAtTime(0, when);
      fade.gain.linearRampToValueAtTime(1, when + overlap);
      fade.gain.setValueAtTime(1, when + length - overlap);
      fade.gain.linearRampToValueAtTime(0, when + length);
      source.connect(fade).connect(gain);
      source.start(when);
      source.onended = () => (tune.sources = tune.sources.filter((s) => s !== source));
      tune.sources.push(source);
      const next = when + length - overlap;
      tune.timer = window.setTimeout(() => pass(next), Math.max(0, (next - ctx.currentTime - 1) * 1000));
    };
    pass(ctx.currentTime + 0.05);
  }

  setMuted(muted: boolean): void {
    this.settings.muted = muted;
    this.changed();
  }

  setVolume(which: "music" | "effects", value: number): void {
    this.settings[which] = Math.max(0, Math.min(1, value));
    if (value > 0 && this.settings.muted) this.settings.muted = false;
    this.changed();
  }

  onChange(listener: () => void): void {
    this.listeners.add(listener);
  }

  private changed(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.settings));
    } catch {
      // storage blocked: the setting lasts for this visit
    }
    this.applyVolumes();
    for (const listener of this.listeners) listener();
  }

  private context(): AudioContext | undefined {
    if (this.ctx) return this.ctx;
    const Ctor =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return undefined;
    const ctx = new Ctor();
    this.ctx = ctx;
    this.master = ctx.createGain();
    // a gentle limiter, so a pile of hits at once never clips
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 8;
    limiter.ratio.value = 6;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.2;
    this.master.connect(limiter).connect(ctx.destination);
    for (const group of ["fx", "ui", "street", "music"] as Group[]) {
      const gain = ctx.createGain();
      gain.connect(this.master);
      this.groups.set(group, gain);
    }
    this.applyVolumes();
    return ctx;
  }

  private applyVolumes(): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const s = this.settings;
    this.master.gain.setTargetAtTime(s.muted ? 0 : 1, ctx.currentTime, 0.05);
    for (const group of ["fx", "ui", "street"] as Group[])
      this.groups.get(group)!.gain.setTargetAtTime(s.effects, ctx.currentTime, 0.05);
    this.groups.get("music")!.gain.setTargetAtTime(s.music * 0.6, ctx.currentTime, 0.05);
  }

  private applyLoops(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return; // started by unlock()
    for (const [id, full] of Object.entries(LOOPS)) {
      const level = (this.loopLevels[id] ?? 0) * full;
      let loop = this.loops.get(id);
      if (!loop && level > 0.001) {
        const buffer = this.buffers.get(id)?.[0];
        if (!buffer) continue;
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        source.connect(gain).connect(this.groups.get("street")!);
        source.start(ctx.currentTime, Math.random() * buffer.duration);
        loop = { gain, source };
        this.loops.set(id, loop);
      }
      loop?.gain.gain.setTargetAtTime(level, ctx.currentTime, 0.8);
    }
  }
}

export const sound = new SoundBoard();
