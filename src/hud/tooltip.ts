// One small dark label for the whole screen: any element with a data-tip shows its text after
// a short pause, above it (or below it when there's no room), kept inside the window. It
// follows focus too, for the keyboard. An element with data-tip-rich="kind:value" shows a card
// built for it instead (registered with richTip: an item and everything it makes). Bigger notes
// (the trait cards, a shop card's ability) have their own.

import "./tooltip.css";
import "./rough.ts";

const builders = new Map<string, (value: string) => HTMLElement>();
export function richTip(kind: string, build: (value: string) => HTMLElement): void {
  builders.set(kind, build);
}

export function installTooltips(): void {
  const tip = document.createElement("div");
  tip.className = "hint";
  tip.setAttribute("role", "tooltip");
  tip.hidden = true;
  document.body.append(tip);
  let current: HTMLElement | null = null;
  let timer = 0;

  const place = (target: HTMLElement) => {
    const r = target.getBoundingClientRect();
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const above = r.top - h - 8;
    const top = above >= 6 ? above : r.bottom + 8;
    const left = Math.min(window.innerWidth - w - 6, Math.max(6, r.left + r.width / 2 - w / 2));
    tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  };
  const show = (target: HTMLElement) => {
    if (!target.isConnected) return;
    const [kind, value] = (target.dataset.tipRich ?? "").split(":");
    const build = builders.get(kind);
    if (build) {
      tip.replaceChildren(build(value));
      tip.classList.add("rich");
    } else {
      const text = target.dataset.tip;
      if (!text) return;
      tip.textContent = text;
      tip.classList.remove("rich");
    }
    tip.hidden = false;
    place(target);
  };
  const hide = () => {
    window.clearTimeout(timer);
    current = null;
    tip.hidden = true;
  };
  const owner = (node: EventTarget | null) =>
    ((node as Element | null)?.closest?.("[data-tip], [data-tip-rich]") as HTMLElement | null) ?? null;

  document.addEventListener("pointerover", (event) => {
    const target = owner(event.target);
    if (target === current) return;
    hide();
    if (!target) return;
    current = target;
    timer = window.setTimeout(() => show(target), 320);
  });
  document.addEventListener("pointerout", (event) => {
    if (current && !current.contains(event.relatedTarget as Node | null)) hide();
  });
  document.addEventListener("focusin", (event) => {
    const target = owner(event.target);
    if (target && (event.target as Element).matches(":focus-visible")) {
      current = target;
      show(target);
    }
  });
  document.addEventListener("focusout", hide);
  document.addEventListener("pointerdown", hide, true);
  window.addEventListener("blur", hide);
}
