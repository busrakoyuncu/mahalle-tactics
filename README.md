# Mahalle Tactics (working title)

A browser auto battler with everyday neighbourhood characters, built with Three.js, Vite and TypeScript.

## Test scene

```bash
npm run dev      # http://localhost:5173
```

Mom stands on a hex board facing an enemy Mom. Click a tile to walk there. Like TFT's, the
camera stays on a framed slice of the mahalle but can be inspected within limits: the wheel
zooms toward the cursor, left-drag turns it a little, right-drag slides along the street,
and **Reset view** goes back (`game.debug.orbit = true` in the console lifts the limits). **Throw slipper** plays her attack, lets go of the slipper at the fastest point of
the arm swing, flies it in an arc and stuns the enemy for a second. The other buttons play
single clips. `game.debug.speed = 0.2` in the browser console gives slow motion.

- `src/board.ts`: rounded, bevelled hex tiles laid slightly unevenly; their gray asphalt tops
  (grit, the odd repair patch, tar-sealed cracks) are painted in code.
- `src/street.ts`: the mahalle around the board (see below).
- `src/unit.ts`: one character: model copy, animation mixer, walking, cues inside a clip.
- `src/effects.ts`: flying objects and stun stars.
- The slipper loads from `public/assets/props/terlik.glb`; until it exists a coral stand-in is used.

### The mahalle

The board is a stretch of a narrow mahalle street, after real Istanbul and Anatolian
streets: chunky gray asphalt hex tiles on gray parke paving, between continuous rows of
houses on both sides, with coral-and-cream painted kerbs, bollards, street lamps, concrete
utility poles and tangled cables. Washing hangs on three lines across the street (behind
the board, so it never hides a unit). At the far end: the büfe with a street dog asleep in
front of it, a plane tree, a çeşme set into a house wall, and an old cream car with the
ginger cat asleep on its roof. Multi-storey houses close the street, with a narrow asphalt
alley climbing between two of them. Behind, the hill rises in terraces, each with a small
asphalt lane and a row of houses, up to a small mosque. Near the camera: a simit cart, a
chalk hopscotch with a pebble on square 3, and a ball someone just kicked.

Small things move: the washing sways, a basket comes down from a balcony and goes back up
with a simit in it, plane-tree leaves fall and settle, a nazar boncuğu turns at the bakkal
door, cars pass along the terrace lanes, pigeons circle over the street, and the cats (on
the car, the büfe roof and halfway up the alley) and dogs breathe in their sleep.

People: copies of the amca (`content/characters/amca.json`, rigged with idle, walk, sit,
salute and point) live only in the background (`src/neighbours.ts`), far apart so they never
read as clones: one strolls the left half of the first terrace lane, one the right half of
the second, and one sits on a stool at the far end of the second. Each has its own height
and clothes tint. They stay out of the default view and show up when you zoom or turn.

Eight building types (`cumbali-ev`, `apartman`, `bakkal`, `kahvehane`, `pembe-ev`,
`tugla-apartman`, `sari-apartman`, `mavi-apartman`) are reused for every row. Each copy gets a
type that differs from its two neighbours, a height within the type's range, one of four
slight tints and a mirror flip half the time. Copies share their model's geometry and
textures, background copies cast no shadows, and the far rows fade into a light haze. The
scene renders in about 1.2 ms a frame (~500 draw calls, ~500k triangles at 3200×2000).

Street assets live in `content/street.json` (type `texture`, `building` or `object`) and go
through the same `npm run asset` stages: textures only have an image, which is published to
`public/assets/textures/`; buildings and objects are published to `public/assets/scenery/`.

## Character assets

`tools/assets` turns a character file into a rigged, animated GLB through fal.ai:

1. **Image**: Nano Banana Pro draws the character from a JSON prompt ($0.15).
2. **3D model**: Tripo H3.1 turns the image into a textured mesh of about 10k faces ($0.30).
3. **Rig**: Hyper3D Rigging adds a skeleton and bakes in the stock animations ($0.20).

A full character costs about $0.65 and a prop about $0.45 (image plus model, no rig).

### Setup

```bash
nvm use            # Node 24
npm install
cp .env.example .env   # then add your FAL_KEY
```

### Use

```bash
npm run asset -- anne image          # shows the plan, prompt and price; spends nothing
npm run asset -- anne image --yes    # renders art/characters/anne/image-001.png
npm run asset -- anne model --yes    # newest image → model-001.glb (or --image 002)
npm run asset -- anne rig --yes      # newest model → public/assets/units/anne.glb
npm run asset -- terlik all --yes    # a prop: image + model → public/assets/props/terlik.glb
npm run asset -- list
npm run review   # then open the review page below
```

The review page shows models from four angles and plays every animation clip:
http://localhost:4173/tools/viewer/review.html?m=public/assets/units/anne.glb (add more
`&m=…` to compare). Models are turned to face +Z and given a lit base-colour texture on
download, because the rigger and the game expect both.

`--draft` uses Nano Banana 2 for a cheaper image ($0.08). `--mesher hyper3d-lowpoly` builds a
true low-poly mesh instead of simplifying a dense one ($0.20–0.40), and `--mesher meshy-7.1`
uses Meshy ($1.20, forces an A-pose).

### Where things live

- `content/style.json`: the shared look, model settings and default animations.
- `content/characters/<id>.json`: what is specific to one character, including its props
  and any animation it does differently. Its fields override the shared ones.
- `art/`: every image and model attempt, numbered, with `log.jsonl` (request ids, inputs, prices).
- `public/assets/`: the GLBs the game loads. Animation clips are renamed to their role
  (`idle`, `move`, `attack`, `hit`, `death`, `victory`).
- `assets-licenses.json`: every published asset and the models that made it. Add bought or
  CC0 assets here too.

### Why the prompts look the way they do

- **The look:** stylised low-poly with hand-painted textures and a muted pastel palette
  (chunky bevelled shapes, soft painted gradients, matte, no black). Not chibi: heads are
  about a fifth of the body height. The palette lives in `content/style.json`.
- **No outlines in the image.** Image-to-3D bakes drawn lines into the texture, where they
  end up smeared around the sides of the model.
- **Soft, even light.** Gentle painted shading in creases is part of the look, but a strong
  light direction would stay baked in when the unit turns. In the game the shading stays
  soft too: no hard toon bands.
- **Arms out, hands empty.** Clear limbs rig cleanly. Props are separate models: thrown
  ones fly on their own, held ones are attached to the hand bone in the game.
- **Animation ids** come from `POST https://fal.run/hyper3d/rigging/animations` (free).
