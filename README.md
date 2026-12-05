# Mahalle Tactics

**▶ Play it live: https://busrakoyuncu.github.io/mahalle-tactics/**

An auto battler in an Istanbul neighbourhood: hire the simit seller, the tea boy and grandma, line them up on a hex board and let them settle it.

![A fight on the hex board: specials go off and damage numbers pop](docs/demo.gif)

It runs entirely in the browser, in 3D, in English and Turkish. You play against three bot neighbourhoods (*mahalle* is Turkish for neighbourhood), or two people can share one screen. There is no server, no account and nothing to install.

| The menu | Planning at the bakkal | A threat round at night |
| --- | --- | --- |
| ![The menu over a painted poster of the cast](docs/menu.jpg) | ![The board, the bench of crates and the shop](docs/planning.jpg) | ![Seagulls attack the team under the street lamps](docs/seagulls.jpg) |

## How to play

You start with 100 health and a little money. Every round has two parts.

1. **Planning.** Buy neighbours at the bakkal (the corner shop at the bottom of the screen) and drag them onto your half of the board. Three copies of the same neighbour become a ★2, and three ★2 a ★3. Neighbours who share a trait make each other stronger; the list on the left shows your traits.
2. **Fight.** They fight on their own. Attacks fill their mana, and a full bar sets off their special. The loser of the fight loses health.

After each fight everyone is paid, and saved money earns interest. Every fifth round a threat comes to the street (seagulls, stray dogs, a bulldozer). Beat it for better rewards: items, money, a neighbour or a team spot. Two basic items on one neighbour make a stronger item. The last mahalle standing wins.

Your first game has a coach that points at one thing at a time.

### Controls

| What you do | What happens |
| --- | --- |
| Click a shop card | Buy that neighbour |
| Drag a neighbour | Put them on the board, swap two, or bring them back to the crates |
| Drag a neighbour onto the shop | Sell them |
| Drag an item from the chest | Give it to a neighbour, or join it with another item |
| Click a neighbour | Open their card: traits, stats, attack and special |
| Click a rival on the right | Visit their board while you plan |
| **Ready!** | Start the fight early |
| **Restock** / **Add a spot** | New shop cards for ₺2 / one more neighbour on the board |
| **Hold** / **Plan** | Keep this shop for next round / mark the team you are aiming for |
| `Esc`, or the pause button | Pause |
| **1× / 2×** | Play fights at double speed |
| Mouse wheel, left-drag, right-drag | Zoom, turn the view a little, slide along the street |

On the menu you can choose the rivals (Easy, Normal, Hard), turn the planning clock off, and switch language. A game is saved in the browser as you go, so **Carry on** picks it up later.

The game is made for a computer screen. It opens on a phone (turn it sideways), but some panels do not fit yet.

## Tech stack

- **Game:** TypeScript, [Three.js](https://threejs.org/), Vite. No UI framework: the HUD is plain DOM and CSS.
- **Sound:** the Web Audio API.
- **Tests:** Node's built-in test runner on the TypeScript sources (Node 24).
- **Tools:** ESLint, Prettier, GitHub Actions, GitHub Pages; Docker and Caddy for a server of your own.
- **Art pipeline:** Node scripts that turn a prompt file into an image, a 3D model and a rig through fal.ai, and Python (Pillow, numpy) that makes the files lighter.

## Technical highlights

### The game loop

One loop draws every frame (`renderer.setAnimationLoop` in `src/main.ts`). Each frame it measures the real time that passed, caps it at a quarter of a second, and then advances the fight in steps of at most 1/30 s. So a slow computer, a hiccup or the 2× button all give the same fight, only in more steps. Pause sets the game's time to zero while the picture is still drawn.

The rules are kept apart from the picture. `src/game/match.ts` holds a whole match (the shared pool, shops and odds, income, stars, items, the bots) and `src/game/combat.ts` one fight (targets, moves on the hex grid, attacks, mana, specials, traits). Both run without a browser, with stand-in units instead of models. That is what the tests use, and it is how the balance was done: `tools/balance` plays thousands of fights and whole matches in a few seconds.

If anything throws inside a frame, the loop stops and a card says so with the build's version, instead of a frozen picture.

### Performance

- **No shader is built during play.** The first time a character, a season or an effect showed up used to cost 50 to 120 ms. Now everything the game can show is compiled while the menu loads (`renderer.compileAsync`). Lights are dimmed to nothing, never switched off, because changing the number of lights makes three.js build every shader again.
- **The next fight is prepared early.** The other team is built during planning, one character a frame and out of sight. Starting a fight went from 11–21 ms of script to about 3 ms.
- **Shared shapes and paints.** Effects, props and repeated bodies share geometry and materials, and whatever leaves the scene frees what it made. Graphics memory stays flat over a whole game.
- **Quality steps down by itself.** If the frame rate stays under 27 for a few seconds, the game draws fewer pixels and a smaller shadow map. A frame never draws more than 8.3 million pixels (5.2 million in Safari).
- **The HUD only writes what changed.** The top bar updates four times a second in place, and the hand-cut paper edges are filtered once into their own layer.
- **Safari got its own pass.** Measured in Safari on an M3 Pro, the stall when a game starts fell from about 960 ms to about 400 ms, and frames over 100 ms in a fight from 28–70 to 14.

A frame in the middle of a match is about 700 to 900 draw calls and 1.2 to 1.5 million triangles, shadow pass included.

### Asset loading

A first visit downloads about 150 files and 26 MB: twenty rigged characters, the street's buildings, textures and sounds. After that everything comes from the browser's cache.

- One `THREE.LoadingManager` counts the files, and the **Play** button is a bar that fills with it. The count from the last visit is remembered, so the bar does not jump ahead.
- Models are GLB files with WebP textures. `tools/assets/optimize.py` scales textures down, drops animation keyframes that the keys around them already give, and stores bone turns, skin weights and texture coordinates as 16-bit integers. The models went from 65 MB to 23 MB, and one character from about 1.45 MB to 0.8 MB.
- While loading, textures go to the graphics card in slices of about 25 ms with a pause between, so the page keeps drawing. Sounds start downloading only after the models are in.
- Every asset address goes through one small helper (`src/assets.ts`) that reads Vite's base path. The same code runs at the root of a domain, under `/mahalle-tactics/` on GitHub Pages, and from the offline zip.
- If WebGL is missing or a download fails, the page shows a clear message with **Try again**.

### What was hard, and how I solved it

- **Stalls of half a second at dusk.** The street lamps switching on changed the light count, and every shader was built again. Now all lights stay on and are dimmed to nothing by day, and a warm-up builds everything else the game can show before the first round.
- **Animations that walk away.** Some rigged clips carried the hips across the floor: the Tea Boy's flying kick travelled a whole hex and then snapped back. At load, the drift in each clip is taken out and the rest is scaled down to a small lean, so everyone stays on their own hex.
- **Things in hands.** Each rig turns its hands differently, so a slipper or a tea tray pointed anywhere. The grip is now worked out from the wrist and knuckle joints at one fixed moment of the idle clip, and a small lab in the dev build counts how much of each held prop ends up inside the body in every clip.
- **Twenty characters that are all worth buying.** With twenty characters and nine traits, balance by feel is not enough. The simulations give each character's share of wins on random teams of equal cost; after tuning, every one is between 45% and 54%.
- **Fights that dragged on.** In the simulations 5 to 8% of fights ran past 35 seconds. Now, from 25 seconds every blow lands harder and healing halves, so only 1 to 2% do, and at 40 seconds the police arrive and it is a draw.
- **Making the bots fair.** A lost fight between two bots cost a random 1 to 4 health, about a fifth less than a fight against you. Now every lost fight costs the same, and the three difficulty levels were set by playing whole simulated matches with four kinds of player.

More detail, with every measurement, is in [docs/design-notes.md](docs/design-notes.md).

## Run locally

You need Node 24 (`nvm use` picks it from `.nvmrc`) and the npm that comes with it.

```bash
npm ci
```

```bash
npm run dev
```

Then open http://localhost:5173.

| Command | What it does |
| --- | --- |
| `npm test` | The game's rules and the asset tools, without a browser |
| `npm run typecheck` | The TypeScript check |
| `npm run lint` | ESLint |
| `npm run format` | Prettier |
| `npm run build` | The game as static files in `dist/` |
| `npm run build:pages` | The same, for the GitHub Pages address |
| `npm run package` | A zip that plays offline, with launchers for Mac and Windows |
| `docker compose up -d --build` | The game on a server of your own, behind Caddy |

Playing needs no keys. Only the art pipeline (`npm run asset`, `npm run sounds`) calls fal.ai: for that, copy `.env.example` to `.env` and put your `FAL_KEY` in it.

## Project structure

```
src/
  main.ts          the scene, the camera, drag and drop, the round loop
  assets.ts        where the game's files are served from
  sound.ts         sound effects, street loops and music
  settings.ts      choices remembered in the browser
  game/            the rules: match, combat, the cast, items, threats, hex grid, both languages
  scene/           the 3D street, the board, one animated character, weather and seasons, effects
  hud/             the HUD: shop, traits, players, chest, planner, coach, tooltips
  ui/              the menu, the gallery of neighbours, the error card
  dev/             the grip lab (development only)
public/assets/     models, textures, portraits, cards, item pictures, sounds
content/           what each character and street object is, as JSON
art/               every image and model attempt, numbered, with a log
tools/
  assets/          the art pipeline and the optimiser
  balance/         fight and economy simulations
  sounds/          the sound pipeline
  viewer/          pages to review models and preview the HUD
tests/             the rules, headless
deploy/            Caddy config and the offline launchers
docs/              design notes, the GIF and screenshots
.github/workflows/ checks on every push, and the deploy to GitHub Pages
```

## What I would improve next

- **A phone layout.** The HUD is built for a wide screen. A phone needs its own shop, bench and traits panels.
- **Online play.** The menu already has a place for it. The rules run without a browser, so a small server could run the same match code.
- **A smaller download.** Meshopt compression for the models would cut both the download and the short stalls while they are read.
- **Fewer draw calls.** The street's still scenery could be merged into a few meshes.
- **A smaller `main.ts`.** It is about 3,400 lines. Drag and drop and the round flow should be modules of their own.
- **Tests for what you see.** The rules are tested; the HUD and the scene are only checked by types and by playing.

## License

The code is under the [MIT license](LICENSE).

The art and sounds were generated for this game; [assets-licenses.json](assets-licenses.json) lists every published file, how it was made and its terms. The fonts (Grandstander and Caveat Brush) are under the SIL Open Font License.
