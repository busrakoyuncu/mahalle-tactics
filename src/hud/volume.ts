// The sound control in the bottom-left corner, on the menu and in the game: a round brass
// button that mutes and unmutes, and on hover or focus a small card with a slider each for the
// music and the effects. The settings are kept in this browser (see sound.ts).

import { lang, t } from "../game/i18n.ts";
import { sound } from "../sound.ts";
import "./volume.css";

const NS = "http://www.w3.org/2000/svg";
// a speaker, with sound waves or a cross; markup only from these constants
const SPEAKER = "M4 9h4l5-4v14l-5-4H4z";
const WAVES = "M16 9.5a3.5 3.5 0 0 1 0 5M18.5 7a7 7 0 0 1 0 10";
const CROSS = "M16.5 9.5l5 5M21.5 9.5l-5 5";

function speaker(muted: boolean): SVGSVGElement {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("vol-icon");
  for (const [d, fill] of [
    [SPEAKER, true],
    [muted ? CROSS : WAVES, false],
  ] as const) {
    const path = document.createElementNS(NS, "path");
    path.setAttribute("d", d);
    path.setAttribute("fill", fill ? "currentColor" : "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "2");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.append(path);
  }
  return svg;
}

export class VolumeControl {
  private readonly root = document.createElement("div");
  private readonly button = document.createElement("button");
  private readonly sliders: Record<"music" | "effects", { input: HTMLInputElement; label: HTMLSpanElement }>;

  constructor(parent: HTMLElement) {
    this.root.className = "volume";
    this.button.className = "vol-button";
    this.button.addEventListener("click", () => {
      sound.unlock();
      sound.setMuted(!sound.settings.muted);
      if (!sound.settings.muted) sound.play("click");
    });
    const card = document.createElement("div");
    card.className = "vol-card";
    const make = (which: "music" | "effects") => {
      const row = document.createElement("label");
      row.className = "vol-row";
      const label = document.createElement("span");
      const input = document.createElement("input");
      input.type = "range";
      input.min = "0";
      input.max = "100";
      input.addEventListener("input", () => sound.setVolume(which, Number(input.value) / 100));
      if (which === "effects") input.addEventListener("change", () => sound.play("click"));
      row.append(label, input);
      card.append(row);
      return { input, label };
    };
    this.sliders = { music: make("music"), effects: make("effects") };
    this.root.append(card, this.button);
    parent.append(this.root);
    sound.onChange(() => this.render());
    lang.onChange(() => this.render());
    this.render();
  }

  // shown on the menu and in a game; hidden behind the end card
  hide(hidden: boolean): void {
    this.root.hidden = hidden;
  }

  private render(): void {
    const { muted, music, effects } = sound.settings;
    this.button.replaceChildren(speaker(muted));
    this.button.setAttribute("aria-label", muted ? t("soundOn") : t("soundOff"));
    this.button.dataset.tip = muted ? t("soundOn") : t("soundOff");
    this.button.setAttribute("aria-pressed", String(muted));
    this.root.classList.toggle("muted", muted);
    for (const [which, value] of [
      ["music", music],
      ["effects", effects],
    ] as const) {
      const { input, label } = this.sliders[which];
      label.textContent = t(which);
      input.value = String(Math.round(value * 100));
      input.setAttribute("aria-label", t(which));
    }
  }
}
