// Standalone HUD preview: draws the HUD from the sample state, with simple click rules, so it
// can be looked at without the 3D scene. Query options set up a state to check:
//   ?lang=tr  ?phase=fight  ?time=4  ?gold=1  ?sold=0,2  ?locked  ?notraits  ?sell=3  ?tick
// (?lang goes through the game's own language setting, so the game remembers it too.)

import { lang } from "../../src/game/i18n.ts";
import { CAST, initialState } from "../../src/hud/data.ts";
import { Hud } from "../../src/hud/hud.ts";

const params = new URLSearchParams(location.search);
const wanted = params.get("lang");
if (wanted === "en" || wanted === "tr") lang.set(wanted);

const state = initialState();
if (params.get("phase") === "fight") Object.assign(state, { phase: "Fight", timeTotal: 20, timeLeft: 20 });
if (params.has("time")) state.timeLeft = Number(params.get("time"));
if (params.has("gold")) state.gold = Number(params.get("gold"));
if (params.has("locked")) state.locked = true;
if (params.has("notraits")) state.traitCounts = {};
if (params.has("sell")) state.selling = Number(params.get("sell"));
for (const slot of (params.get("sold") ?? "").split(",").filter(Boolean)) {
  const card = state.shop[Number(slot)];
  if (card) card.def = null;
}

const randomCard = () => ({
  def: CAST[Math.floor(Math.random() * CAST.length)],
  owned: 0,
  have: 0,
  best: 0,
  makes: 0 as const,
});

const hud = new Hud(document.querySelector<HTMLElement>("#hud")!, {
  buy(slot) {
    const def = state.shop[slot]?.def;
    if (!def || state.gold < def.cost) return;
    state.gold -= def.cost;
    state.shop[slot].def = null;
    hud.render(state);
  },
  reroll() {
    if (state.gold < state.rerollCost) return;
    state.gold -= state.rerollCost;
    state.shop = state.shop.map(randomCard);
    hud.render(state);
  },
  toggleLock() {
    state.locked = !state.locked;
    hud.render(state);
  },
  grow() {
    if (state.growCost === null || state.gold < state.growCost) return;
    state.gold -= state.growCost;
    state.teamCap += 1;
    hud.render(state);
  },
  ready() {
    hud.showBanner("Fight!", [{ text: "Yan Mahalle" }], "info");
  },
});
hud.render(state);

if (params.has("tick")) {
  setInterval(() => {
    state.timeLeft = state.timeLeft > 1 ? state.timeLeft - 1 : state.timeTotal;
    hud.renderTop(state);
  }, 1000);
}
