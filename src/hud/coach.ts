// The first game's coach: a speech bubble that points at one thing at a time (the shop, the
// bench, the chest, the traits, the Ready sign) and says what to do with it, moving on by itself
// once you've done it. A step can wait for its moment (`when`), or ask to be read and closed
// ("Got it"). "Skip the tips" ends it for good. A soft ring pulses round what it points at.

import { type StringId, t } from "../game/i18n.ts";
import "./coach.css";
import "./rough.ts";

export interface CoachStep {
  text: StringId | (() => StringId); // a function when it depends on a setting chosen later
  // where it points: an element's box, or a point on the screen (a spot on the 3D board)
  anchor(): DOMRect | { x: number; y: number } | null;
  side: "above" | "below" | "right";
  when?(): boolean; // shown only once this holds (the next round's planning, say)
  done?(): boolean; // moves on once this holds; without it the step has a "Got it" button
}

const el = (tag: string, cls: string, text?: string) => {
  const node = document.createElement(tag);
  node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
};

export class Coach {
  private readonly bubble = el("div", "coach");
  private readonly ring = el("div", "coach-ring");
  private readonly text = el("p", "coach-text");
  private readonly count = el("span", "coach-count");
  private readonly gotIt = el("button", "coach-ok");
  private readonly skip = el("button", "coach-skip");
  private index = 0;
  private running = false;
  private frame = 0;

  private readonly steps: CoachStep[];
  private readonly onEnd: (skipped: boolean) => void;

  constructor(steps: CoachStep[], onEnd: (skipped: boolean) => void) {
    this.steps = steps;
    this.onEnd = onEnd;
    this.skip.addEventListener("click", () => this.stop(true));
    this.gotIt.addEventListener("click", () => this.next());
    const foot = el("div", "coach-foot");
    foot.append(this.count, this.skip, this.gotIt);
    this.bubble.append(this.text, foot);
    this.bubble.setAttribute("role", "status");
    this.bubble.setAttribute("aria-live", "polite");
  }

  get active(): boolean {
    return this.running;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.index = 0;
    document.body.append(this.ring, this.bubble);
    this.show();
    const loop = () => {
      if (!this.running) return;
      this.tick();
      this.frame = requestAnimationFrame(loop);
    };
    this.frame = requestAnimationFrame(loop);
  }

  // `finished`: whether it counts as done (skipped or seen through), so it doesn't come back;
  // leaving the game half-way through it doesn't.
  stop(skipped = false, finished = true): void {
    if (!this.running) return;
    this.running = false;
    cancelAnimationFrame(this.frame);
    this.bubble.remove();
    this.ring.remove();
    if (finished) this.onEnd(skipped);
  }

  private next(): void {
    this.index++;
    if (this.index >= this.steps.length) return this.stop(false);
    this.show();
  }

  private show(): void {
    const step = this.steps[this.index];
    this.text.textContent = t(typeof step.text === "function" ? step.text() : step.text);
    this.count.textContent = `${this.index + 1}/${this.steps.length}`;
    this.skip.textContent = t("coachSkip");
    this.gotIt.textContent = t("coachOk");
    this.gotIt.hidden = !!step.done;
    this.bubble.classList.remove("pop");
    void this.bubble.offsetWidth;
    this.bubble.classList.add("pop");
  }

  // Every frame: moves on when the step is done, hides while it waits for its moment, and
  // keeps the bubble beside what it points at (which may move: the board turns, the HUD changes).
  private tick(): void {
    const step = this.steps[this.index];
    if (step.done?.()) return this.next();
    const waiting = step.when && !step.when();
    const target = waiting ? null : step.anchor();
    this.bubble.hidden = this.ring.hidden = !target;
    if (!target) return;
    const box: { x: number; y: number; width: number; height: number } =
      target instanceof DOMRect ? target : { x: target.x - 28, y: target.y - 28, width: 56, height: 56 };
    this.ring.style.transform = `translate(${box.x - 6}px, ${box.y - 6}px)`;
    this.ring.style.width = `${box.width + 12}px`;
    this.ring.style.height = `${box.height + 12}px`;
    const b = this.bubble.getBoundingClientRect();
    const gap = 16;
    let x: number;
    let y: number;
    if (step.side === "right") {
      x = box.x + box.width + gap;
      y = box.y + box.height / 2 - b.height / 2;
    } else {
      x = box.x + box.width / 2 - b.width / 2;
      y = step.side === "above" ? box.y - b.height - gap : box.y + box.height + gap;
    }
    x = Math.min(innerWidth - b.width - 8, Math.max(8, x));
    y = Math.min(innerHeight - b.height - 8, Math.max(8, y));
    this.bubble.dataset.side = step.side;
    this.bubble.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
}
