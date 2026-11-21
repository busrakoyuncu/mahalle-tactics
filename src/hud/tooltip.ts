// One small dark label for the whole screen: any element with a data-tip shows its text after
// a short pause, above it (or below it when there's no room), kept inside the window. It
// follows focus too, for the keyboard. Bigger notes (the trait cards, a shop card's ability)
// have their own.

import "./tooltip.css";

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
    const text = target.dataset.tip;
    if (!text || !target.isConnected) return;
    tip.textContent = text;
    tip.hidden = false;
    place(target);
  };
  const hide = () => {
    window.clearTimeout(timer);
    current = null;
    tip.hidden = true;
  };
  const owner = (node: EventTarget | null) => ((node as Element | null)?.closest?.("[data-tip]") as HTMLElement | null) ?? null;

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
