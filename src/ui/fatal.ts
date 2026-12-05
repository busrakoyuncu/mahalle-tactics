// When the game can't run at all (no WebGL, or the download failed): a plain card over the
// page saying what happened and, where it helps, a button to try again. Styled inline, so it
// shows even if nothing else did.

export function fatal(title: string, text: string, retry = false, retryLabel = "↻"): void {
  document.querySelector(".fatal")?.remove();
  const box = document.createElement("div");
  box.className = "fatal";
  box.setAttribute("role", "alert");
  box.style.cssText =
    "position:fixed;inset:0;z-index:1000;display:grid;place-items:center;padding:24px;background:rgb(58 46 54 / 0.72);font:15px/1.45 Grandstander,system-ui,sans-serif;color:#2f2a35";
  const card = document.createElement("div");
  card.style.cssText =
    "max-width:440px;padding:22px 24px;border-radius:14px;background:#fffaf0;box-shadow:0 12px 32px rgb(0 0 0 / 0.3)";
  const heading = document.createElement("h2");
  heading.style.cssText = "margin:0 0 8px;font-size:20px";
  heading.textContent = title;
  const body = document.createElement("p");
  body.style.cssText = "margin:0";
  body.textContent = text;
  card.append(heading, body);
  if (retry) {
    const button = document.createElement("button");
    button.style.cssText =
      "margin-top:16px;padding:8px 16px;border:0;border-radius:999px;background:#2a5d9f;color:#fffaf0;font:inherit;font-weight:700;cursor:pointer";
    button.textContent = retryLabel;
    button.addEventListener("click", () => location.reload());
    card.append(button);
  }
  box.append(card);
  document.body.append(box);
}
