# Mahalle Tactics: design notes

How the game works in detail, what was measured, and why things are the way they are. The short
version is in the [README](../README.md).

## Play

```bash
npm run dev      # http://localhost:5173
npm test         # the game's rules and the asset pipeline, headless (also run by CI)
```

While the game loads, the **Play** button is a bar that fills with the share done ("Mahalle
hazırlanıyor… 45%"): the models and textures as they arrive (counted through one
`THREE.LoadingManager`, against the number the last visit had, so it doesn't leap ahead), then
the warm-up that prepares the graphics for the last tenth.

**Two players, one screen** (*İki kişi, tek ekran*): type your two names (remembered) and you
play together against two bot mahalles. Each round you plan in turn: a card with your name and
portrait covers the board between your turns ("Takımını kurma sırası sende", with how your last
round went), the clock waiting until you tap it, and each of you has your own board, bench, shop,
chest and money. Then each of you fights in turn, on your own board, and the round is settled
with the last fight (`Match.fights`, `Match.endRoundAll`). The first of you meets each bot in turn
and then the other of you, so every third round you two face each other (one fight, while the
bots fight each other); the second of you meets the bot the first isn't fighting, or a ghost of it
(it takes no damage) when only one is left. Someone knocked out is told so and the other plays
on; the end card names who took the mahalle and the order you all finished in. It saves and
carries on like the one-player game.

A game is saved in the browser as you go (`saveGame` in `src/main.ts`, `Match.save`/`restore`):
when a round's planning starts, after the bots have shopped, and when its fight starts. If you
leave (the menu, a closed tab, a reload), the menu offers **Carry on** (*Devam et*) with the
round, your health and the rivals' level; it picks the game up at that round's planning with
the clock full. A finished game is cleared; a save from a build that has other characters or
items is ignored. **New game vs bots** starts afresh.

Your first game has a coach (`src/hud/coach.ts`): a speech bubble beside one thing at a time,
with a gold ring round it, moving on once you've done it: buy a neighbour, drag them onto the
board, hand them an item from the chest, point at a trait to see who shares it, press Ready!,
and after the first fight a word on pay and stars. **Skip the tips** ends it; finishing or
skipping is remembered, leaving half-way isn't.

The welcome screen sits over a painted poster of the whole cast lined up in a sunset mahalle
street (`public/assets/keyart/login.webp`, from `art/keyart/login/`). It asks for a language
first (English or Türkçe, remembered in the browser),
then offers **Play vs bots**, with two choices under it, remembered in the browser
(`src/settings.ts`): the **rivals** (Easy: the bots never add spots or restock and field their
strongest pieces without building toward a trait, so a new player can win; Normal; Hard: they
add every spot they can afford and restock a little more) and the **clock** (off: planning has no
timer, the fight starts on Ready). Below those, **Two players, one screen** (*İki kişi, tek ekran*: see below);
**Play online** is marked as coming soon, and under
them **The neighbours** (once the models are in) and **Team plan**. On a small screen (under
900 px wide or 560 px tall) a note says the game is made for a computer for now; the menu
scrolls, and the players column steps aside under 820 px. The neighbours shows
everyone by cost and the chosen one in 3D on a hex of paving in front of a soft, blurred street,
standing at ease and turning slowly (drag to turn them), next to their card: traits, stats,
basic attack and special. It has its own small renderer, made when opened and let go when
closed; while the menu covers the screen the game's own drawing pauses. A game is you
against three bot mahalles (Yan Mahalle, Çarşı, Sanayi):

- **Planning (30 s, 45 s the first round):** buy neighbours at the bakkal, drag them from the
  bench (eight upturned bakkal crates, built from rounded slats with the dark inside showing
  through the gaps) onto your half of the board, swap them around, or drag
  one onto the shop to sell it. Three copies of a character become a ★2, three ★2 a ★3: the
  two that go hop over to the one that stays and shrink into it, and it pops up a size in a
  burst of gold stars (the rival's star-ups play the same way). The one that stays is the one
  on the board if any copy is there; a set bought during a fight whose copy is on the board
  waits and comes together on the board when planning starts (only a buy with no bench room
  left merges on the bench at once). A piece is never left on the hand: a release the game
  didn't hear (let go outside the window, focus lost) puts it down on the next mouse move,
  and a fight that starts mid-drag sends it back without picking it up again.
  **Ready!** starts the fight early.
- **Fight:** everyone picks the nearest enemy, walks hex by hex into range and attacks. A
  ranged attack lets go at the throw's release frame. Attacks and hits fill mana; a full bar
  sets off the character's special, shouted in a speech bubble. From 25 seconds it's
  **overtime** (*Uzatma!*): every blow lands 15% harder for each second past it and healing
  halves, with a warm glow breathing in from the screen's edges, so fights end (in the sims, 1–2%
  still run past 35 s, where 5–8% did, and almost none reach the police). A fight still going after 40
  seconds is stopped by the police: red and blue light washes in softly from the screen's edges
  (about once a second each, well clear of flashing that could trouble anyone),
  everyone left standing gets "Gözaltı!" over their head, and it counts as a draw ("Polis
  geldi!").
- **After the fight:** a card says who won, with the health lost and the income as two small
  labels; the round card keeps showing the round just fought until planning starts. Nobody
  jumps home: your characters still standing hop back to their spots and turn to face the far
  side, the fallen fade back in where they stand in the plan, and the rival's team fades out. The
  loser takes 1 + stage + the winners' surviving stars in damage,
  everyone is paid (₺5, interest of ₺1 for every ₺10 kept up to ₺5, ₺1 for a win, a streak
  bonus and Shopkeepers; two wins or losses in a row pay +₺1, three +₺2, four +₺3, five or
  more +₺4), new stock is dealt, and every second round the team grows by one spot, up to 7;
  spots 8 and 9 are only bought (**Add a spot**, *Takıma yer aç*, costs twice the team size
  less 2). Selling returns what a character took, less ₺1 for a ★2 or ★3 above one-cost.

Your half of the board is plain asphalt and the rival's half has a rose wash, and while you
plan, as many empty hexes as you have free team spots are marked with a dashed outline and a
plus, filling your back row from the left.

Specials read at a glance, and they're made of the street's own stuff: low-poly pieces in the
look of the scene (`src/game/polyfx.ts`: dust puffs of a few soft blobs, pebbles, mint leaves,
water drops, flat puddles and splats, coals, small glowing motes in a special's colour), and the
board's own tiles, which jolt and light up. Nothing draws a circle round anyone, and nothing has
a sharp corner. The shapes and paints are made once and shared, and the pieces shrink away
rather than fade, so effects build no shaders and stay solid.

A special starts with dust swirling up round the caster's feet, a few motes in its colour in it
(`castGlyph`). Where a thrown area special will come down (the Auntie's rumour, Grandma's yarn,
the Mussel Seller's lemon, the Corn Seller's coals, the Market Woman's tomatoes), the tiles round
the target tremble and glow in its colour while it flies, following the target (`telegraph`).
When an area special lands, every tile it reaches reacts, rippling out from the middle: a blow
pushes the tiles down with a little bounce, lights them in its colour and kicks dust and pebbles
up off them, rolls a ring of dust out across the paving and bursts motes out of the middle; a
heal (the Water Man's, the Boza Seller's) lights them softly and sends mint leaves up instead
(`areaBurst`, `touchTile`). The Junk Man's loudspeaker lights its cone tile by tile. Some have
their own touch: the Gas Man's slam cracks the ground and throws pebbles; the Caretaker's broom
sweeps dust up all the way round him; the Water Man's splash throws drops and leaves a puddle,
and he stands in one the whole fight, dripping; the Corn Seller's coals lie glowing on their
tiles, which glow orange under them; the Boza Seller's lantern lights the tiles round him warm;
Grandma's yarn ties the enemies it caught together with threads while they're slowed; the
Headman's announcement sends a mote up off every ally now and then while they attack faster;
the Tea Boy's tea sends steam up; the rolling simit jolts every tile it crosses, and the Kid's
ball and Mom's slipper the tile where they hit.

Fights are drawn to feel like hits, comic-book style: each character has two attacks that
alternate, a punch or kick lands at full reach (a throw when the hand lets go), with a small
wind-up and a short step into the strike, and fighters keep turning to face whoever they're
hitting. Everyone stays on their hex: some rigged clips carried the hips across the floor (the
Tea Boy's flying kick went a whole hex, Mom's slipper three quarters of one) and then snapped
back when the clip ended, so at load the hips in attacks, specials, hits and victories are kept
over the spot: any drift a clip ends with is taken out over the clip, and the rest is scaled
down to a small lean (death falls keep theirs). The Auntie and Grandma share an idle that brings
a hand up to the chin; it went into the face (half of Grandma's hand inside her head), so their
arm does 88% and 75% of that gesture, measured so that no finger is inside the head. Nobody stands inside anybody else: fighters who end up closer than a body's width are
nudged apart a little (only how it looks; the hex each holds stays the same). The one hit
doesn't react (with this many blows landing, any flinch reads as shaking); instead a few round
low-poly bits pop out where the blow lands and shrink away, gone in a quarter of a second (white
for ordinary hits, a special's colour for specials), and the number and comic words pop out
("Pat!", "Çat!", "ŞAAP!", "ZIRT!"). Heals send mint leaves up; when a fight ends, whatever is
still in the air (leaves, a thrown slipper, motes) is cleared with it and every tile a special
shifted or lit is put back, never left frozen on the board. Specials have their own touches: the slipper and the ball leave trails, the yarn
unrolls a thread, the remote puts a little old telly full of flickering static over its
target's head while it's stunned, the Headman's announcement rolls out in sound waves, and
big ones nudge the camera. Dad swats with
a rolled newspaper (remote in the other hand), the Grocer carries his tab book. The fallen
drop quickly (the death clip runs at 1.7×; the emptied health bar goes after a quarter of a
second, they hit the ground at half a second and are gone in about a second and a half) with a
puff of dust. On the right, the fight report shows what each of your
characters did: damage dealt, damage taken, healing and shields. Health bars carry a tick every 200 health and
a pale trail that shows the chunk just lost; the mana bar glows when it is full.

While you plan, your table is yours alone. Click a rival in the players column to visit their
board: their team stands on the far half and their bench on the far crates, facing you, as
they will in the fight (yours steps aside, and anything you buy meanwhile waits out of sight),
the traits list shows their traits, and
if you visit your next opponent early in the round you catch them shopping: a sold character
vanishes in a puff, a bought one pops up on a crate, a set of three hops together into a star,
and everyone hops to where they'll stand. When the fight starts, the rival's team drops onto
the far half one after another with a puff of dust, and the fight begins once all have landed.
A piece you pick up dangles a little in its idle pose and leans with your hand; set down, it
lands with a little squash, two or three cartoon dust clouds popping out at its feet and a
faint ring spreading on the ground (the same landing as the rival's team dropping in, and as
a visited rival's team dropping onto their side; coming home, your team hops back). While
it's carried, a soft shadow waits on the hex or crate it would land on and slides from spot to
spot with your hand (over the shop, a sale, it fades). Someone just bought drops onto their
crate the same way. New stock is dealt into the shop card after card, and money from a sale
rises out of the purse (the money pops when it changes). The fight report stops above the shop
and scrolls its rows when there are many.

Everyone carries their thing, as on the title poster, and holds it the way it would be held:
Mom a slipper by the heel and the Grocer his tab book by the spine, both pointing ahead out
of the fist; the Simit Seller a tray of simits resting on top of his cap (its height measured
from the model, so his head never pokes through, and it rides with his head like a balanced
load); the Tea Boy a hanging tea tray, kept level and a hand's width out from his leg; Grandma
a ball of yarn in her palm; Dad a rolled newspaper and the TV remote; the Barber his
scissors; the Auntie an oklava by one handle; the Headman his megaphone, hanging out from his
side; the Doorman his broom and the Uncle his cane, standing to the ground; and the Kid's
football rests at her right foot and rolls along as she moves. The street vendors carry painted
things made like the cast (an image, then a 3D model, $0.45 each; `props` in their
`content/characters/*.json`, `public/assets/props/`), so they don't look made in code next to
them: the Gas Man a household tüp, teal with a cream band, by its carrying ring; the Water Man a
19-litre demijohn by its neck (on the shoulder they looked stuck on); the Junk Man an old cream
and mauve radio by its handle (no longer the Headman's megaphone); the Mussel Seller a teal pail
heaped with stuffed mussels and lemon wedges, by its rim (its handle hangs down its side). Each
hangs upright from the fist, sized to the body (`hanging` in `src/main.ts`; if a model fails to
load, the old code-made one stands in). Their textures are cut to 512 px (`npm run optimize --
--max 512 public/assets/props/tup.glb …`), about 90 KB a model. The Boza Seller a glowing lantern, hanging from the
fist; the Ice Cream Man his long paddle with two scoops and an upside-down cone on its tip; the
Corn Seller a big roast corn cob (rows of kernels, grill marks, the husk peeled back) held up on
its stick, clear of his arm; the Market Woman one fat tomato cupped in her palm. Her head was lowered onto her shoulders as in her picture
(`tools/assets/shorten_bone.py --bone Head --by 0.7`: the neck the model came with was too long). Each sits in the palm (worked
out from the wrist and knuckle joints in one fixed moment of the idle, so every copy holds it
the same way), points where it's aimed in the character's own frame (rigs turn their hands very
differently), and the fingers close round it (a fist, or cupped for a ball) on top of whatever
the clip does. The hand that attacks keeps what it attacks with, or is left free to throw:
the Uncle's cane is in his left hand because his right flicks the checkers, the Doorman's
broom in his left because his right side kicks. Some props keep their idle direction while
following the hand (the clips are boxing-style, and a newspaper rigid in the fist would swing
into Dad's face in the guard), others stay rigid in the hand; which is which was measured. The
slipper, the yarn and the football leave the hand while they fly (a special, a kick) and are
back after, and when someone falls what they hold fades with them.

The dev build has a grip lab (`src/dev/lab.ts`): `await game.lab.clash("anne")` holds every
clip at a dozen moments, bakes the posed skin into triangles and counts how much of each held
prop is inside the body (rays to both sides crossing the skin an odd number of times), leaving
out the hand that grips it. Idle and walking are clean for almost everyone; what's left is
brief, mostly hidden inside a body during a punch.

Numbers are small (specials a little bigger) and don't pile up: basic hits on one target are
added up and shown at most every 0.4 s, a target's starbursts wait 0.3 s between them, and
comic words on basic hits show now and then, never twice within 0.7 s.

Small tooltips explain the HUD's buttons and numbers (your money and interest, the team size,
the clocks, set aside, the planner, the report tabs, the sound): any element with a `data-tip`
shows a dark label after a short pause, above it or below when there's no room
(`src/hud/tooltip.ts`). The trait cards and a shop card's ability note stay open while the
mouse is on them. Gold sits at the edge of the board as çeyrek altın on red
ribbons, the gold pinned on people at weddings: a coin for every ₺10, five at most (₺50, where
interest stops growing). Yours are on the left, the rival's on the right. Click any character,
yours or theirs, for its card: traits (lit when active on that side), health, attack damage,
attack speed, mana (start / full), range, the basic attack and the special (shop cards show
the same stats on hover); during a fight the health and mana on
the card follow the unit.

The season turns every two matches, in order (spring, summer, autumn, winter; counted in the
browser), and what falls piles up as the match goes on: spring showers darken the paving and
fill puddles in the gutters and the dips of the road, autumn leaves gather on the road and pavements, and winter snow settles on the
street, the roofs and the ledges (only a dusting on the board, so it stays readable). The day
turns as the rounds go by: day, dusk, night, dawn. At night the street lamps, the bakkal, the
kahvehane and the büfe light up, windows glow in the houses that are still awake, the cars
show their headlights and tail lights, stars come out, and a warm light stays on the board.

The street answers back. A sleeping cat meows and a dog barks when you click them, the football
gets kicked and rolls off (bouncing off the kerbs, the board and the crates), a piece of
washing sways in its own gust of wind, the çeşme runs, and a simit slides off the side of the
cart, bounces once and lies in the road.

### Sound

Every hit, throw, special, fall, purchase, sale, pick-up and set-down has a sound, the round
starts with a bell, wins and losses have a jingle, the last five planning seconds tick, the cat,
the dog, the ball, the fountain, the washing and the simit cart answer back, and the street
itself is heard: birds and chatter by day, crickets at night, rain in spring, wind in winter,
fading into each other as the day turns. Fights have a calm tune (`FIGHT_MUSIC` in
`src/main.ts`): soft acoustic guitar, a quiet darbuka, upright bass and now and then an
accordion, made again after players found the first one (bağlama and clarinet, fast) grating;
the music starts at 35% for a new player. The menu and planning have only the street. Repeated sounds come in a few takes played at slightly different pitches, with
a cap on how many play at once and how soon one may start again, panned by where they happen on
screen, through a gentle limiter (`src/sound.ts`). The speaker in the bottom-left corner mutes;
hovering it shows sliders for music and effects (kept in the browser). Browsers only let sound
out after the first click.

The sounds were made with ElevenLabs on fal (effects and loops with Sound Effects V3 at $0.002
a second, the tune with ElevenLabs Music at $0.60 a minute; about $1.45 for all 48) from the
prompts in `content/sounds.json`: `npm run sounds -- --list` prints them with prices, `npm run
sounds` makes what's missing, `npm run sounds -- punch kick` remakes those, and `npm run sounds
-- --tidy` re-tidies the downloads in `art/sounds/` for free (silence trimmed by peaks so each
sound keeps its fade-out, a few ms of fade, peaks at -1.5 dB, effects in mono).

The camera works like TFT's: the wheel zooms toward the cursor, right-drag slides along the
street, left-drag on empty ground turns it a little. Its home view is fitted to the screen:
the board, both benches and whoever stands on them fill the band between the round card and
the shop (the view's centre is shifted up into that band), so on a short or wide screen the
bench is never hidden behind the shop. In the console, `game.debug.speed = 0.2`
gives slow motion and `game.debug.orbit = true` lifts the camera limits.

### Threats to the mahalle (boss rounds)

The last round of every stage (1-5, 2-5, …) is a **threat** instead of a rival
(`src/game/threats.ts`); on the round card that round's dot is a coral diamond, and the card
names the threat. Everyone meets it, the bots in their quick estimate; losing costs only 2 + stage
health. Then everyone **picks one of three rewards** (`Match.rewardsFor`, the picker in
`src/hud/turns.ts`, at the start of the next planning, the clock waiting): basic items, a finished
item, money, a character for the bench (one cost above the stage), a team spot (from stage 2), or
health back for someone hurt. Beating it brings the better ones; whoever is lowest on health gets
a little more again (an extra item, more money, a finished item even after a loss), a way back.
The bots pick at once (a spot when they can use one, then a finished item, then what they lack).
A reward still waiting is kept with a saved game. Win and loss streaks run on through it.

| Stage | Threat | How it fights |
|---|---|---|
| 1 | **Simit-Stealing Seagulls** (*Simit Hırsızı Martılar*) | six fast birds that dive at your team |
| 2 | **Stray Dog Pack** (*Sokak Köpekleri*) | four tough, hard-biting strays |
| 3 | **Snatchers** (*Kapkaççılar*) | three who dart at your weakest for 1000 damage |
| 4 | **The Developer's Bulldozer** (*Müteahhidin Kepçesi*) | one huge machine whose scoop hits everyone around it and stuns |
| 5+ | **The Developer** (*Müteahhit*) with his bulldozer | papers that stun a group, 10% stronger every stage |

The seagull and the stray dog are built in code (`src/scene/threat-models.ts`) from rounded,
smooth-shaded shapes (they were boxes, and looked odd next to the cast): the gull white with a
grey back, its wings in two parts with black tips beating a beat apart, a yellow beak with the red
spot and its feet tucked under; the dog a big tan stray with a darker saddle, a cream chest and
muzzle, floppy ears with the yellow ear tag Istanbul's strays wear, and a curled tail. The gull
bobs as it flaps; the dog trots, nods and wags. The snatchers are the Tea
Boy's model in hoodie dark. The developer and his bulldozer are generated like the cast
(`content/characters/muteahhit.json`, with the bulldozer as its prop `kepce`, $1.10 for both):
the developer is rigged with the cast's clips, and his special and second attack are the
Headman's, borrowed for his skeleton for free (below); the bulldozer is a still model.

Their numbers were set with the fight simulator against the boards bots build in simulated
matches, items included: a board of the time beats the gulls about 85–90% of the time, the dogs
about 80%, the snatchers 70–80%, the bulldozer about 60% and the developer about 50%. Their
strength in the bots' quick estimate was set to give the bots the same odds. `node
tools/balance/economy.ts` plays threat rounds with real fights and prints your win rate per stage.

### Items

Items work as in TFT, kept small (`src/game/items.ts`). There are four basic items, each one stat:
**Tea Glass** (attack speed), **Slipper** (attack damage), **Quilt** (health) and **Lemon
Cologne** (special power). Any two on one character combine into one of 10 finished items, which
keeps both stats and adds an effect: the **Samovar** speeds up with every attack, the
**Mother-in-Law's Slipper** stuns every third hit, the **Teapot** heals for some of the damage it
deals, the **80° Cologne** splashes specials onto the target's neighbours, and so on (every one is
listed, with its numbers, in both languages in that file). A character holds at most three. There
were six basic items and 21 finished ones at first; that was too much to keep in your head for a
casual game, so the Evil Eye Bead and the Sunflower Seeds went, with the 11 items made from them.

Everyone starts a game with two random basic items (`START_ITEMS`), so items are part of the game
from the first round; a toast points the player to them.

Items wait in the **chest** (*Sandık*; the Dowry Chest, *Çeyiz Sandığı*, is a finished item), a wooden dowry chest with brass corners just above
the shop's left end: its name and how full it is ("3/10") on the lid, and a slot for each of the
ten items it holds, the empty ones sunk into the wood, so it reads as an inventory. An item that
drops in pops in with a gold shine. Drag one onto a character to give it to them, on the bench or
the board, in a fight too (the fighter's health, damage, attack speed and special power change at
once, `Fighter.setItems`); a basic item dropped on someone who holds one becomes a finished item,
with a toast naming it, and so does one dropped on another basic item in the chest. While a basic
item is held over one it would combine with, there or on a character, the finished item's card
shows beside the hand ("Birleşince olur"). Selling a character puts its items back in the chest,
and a star-up passes the copies' items on to the one that stays. Item tiles in a row under
each health bar (or under the star badge, in planning) show who holds what, and every item has a
tooltip with its stats, its effect and its recipe (a basic item lists all six things it can
become). Bots give their items to their strongest characters, finishing a basic item first.

The icons are painted: all fourteen items on one Nano Banana Pro sheet ($0.15, so they share
one look; `tools/assets/item-sheet.ts` shows the prompt and price and renders it with `--yes`),
cut into `public/assets/items/<id>.webp` by `tools/assets/item_icons.py` (the paper flooded away
from each cell's edges, flecks dropped, each item trimmed and centred). In the game each sits on
a solid tile of its own colour with a dark rim, chosen so the picture stands out on it, so it
reads on the board as well as in the HUD; a finished item's tile also has a gold ring
(`src/hud/item-icons.ts`).

The welcome screen has an **Items** card (`src/hud/items-guide.ts`): how items are won and handed
out, and every recipe in one table, the four basic items along the top and down the side and what
each pair makes where they meet. Pointing at an item shows its stats, effect and recipe beside
it. "How to play" there has a line about the threats and items too.

Anywhere an item shows (the chest, a character's card) its tooltip is a card of its own
(`itemCard`, through `richTip` in `src/hud/tooltip.ts`): its picture, what it adds and does, its
recipe, and for a basic item each thing it makes with the others and what that does. A
character's card shows the three items it holds (empty places dashed), and its health, attack and
speed include what they add.

How strong items are was set with the fight simulator (`Member.items` in `tools/balance/sim.ts`):
in mirror fights of four against four, one character with one finished item takes its team from
about 52% to 73%, two items to about 85%. Each of the 10 finished items alone lands between about
68% and 76% (within the simulator's noise of each other), after passes that took health and
shields down and damage up, and nudged the Simit Tray, the Grocer's Scales and the Teapot. Items drop in the threat rounds
(above); in development, `game.give(4)` in the console fills the chest.

### Balance

The numbers come from simulated fights (`tools/balance/`), run on the game's own fight code
with stand-in characters (no models, nothing drawn; a fight takes a few milliseconds):

- `node tools/balance/sim.ts teams 8000`: random teams of equal gold value (4 to 7 a side, a
  third of them ★2s): each character's share of wins on the teams it's in. With twenty
  characters every one is between 45% and 54%, so each is worth its price (the street vendors
  were tuned in here: the Corn Seller's coals and the Junk Man's loudspeaker up, the Ice Cream
  Man down; then a later pass took the Auntie, the Ice Cream Man, the Water Man and the Junk Man
  down a little and the Grocer, the Caretaker, Dad, the Tea Boy, the Barber and the Boza Seller
  up, after the tanks and the 2-costs had fallen to 40–46%). `early` does the same with 2 or 3 a side,
  as in the first rounds: the Barber is an early-game character (59%) and the Auntie grows
  into the game (43% early, 54% later).
- `duels` and `mirrors`: one on one, and three copies against three, every pair. Ranged
  characters lose one on one to melee, as they should in a team game.
- `traits`: each trait level switched on and off for the same kinds of teams; a first step
  adds about +3 to +16 points of win share, a four-member step about +14 to +33, and the three
  six-member levels the most (Gossips +47, Street Vendors +37, Neighbours +35). Household at
  four (+42) used to beat every six, so it went from 25% to 19% faster; Gossips (18/28/60% more
  damage taken) and Street Vendors (26/32/60 mana) went up, their first steps having done
  almost nothing.
- `node tools/balance/economy.ts 100`: whole matches with four bots on the real shop, pool,
  income and damage. A match lasts about 20 rounds, the first player is out around round 20;
  income is about two thirds base, a seventh streaks, the rest interest, wins and Esnaf.

Bots build like players: each picks a trait to build toward (the one it has the most different
members of, kept until another is clearly ahead), buys its members first, sells others first
when the bench is full, and fields the board that is strongest counting its traits (swapping
pieces in from the bench while that helps) rather than just its strongest pieces. With twenty
characters a player who goes all in reaches six of a trait by round 10 to 15; bots get one to
six on about one board in ten by round 20. A bigger cast thins the shop: about 3 ★2s on a board
at round 10 (4.3 with twelve characters), and ★3s are rare.

Stars follow the usual rule: health ×1.8 at ★2 and ×3.24 at ★3, attack damage and specials
×1.5 and ×2.25 (with both at ×1.8, a ★2 one-cost beat a ★1 three-cost of the same gold by far). A ★2 or ★3 also looks it: a glow round the
edges of the body (silver at ★2, gold at ★3, `Unit.aura`), and the badge on its bar.

The bar over each character's head is laid out after TFT's (`src/game/overlay.ts`): a hexagon
badge with rounded corners on the left, bronze at ★1, silver at ★2 and gold at ★3 (where it
breathes), the stars stamped on it; then a dark frame with the health in segments (one per
100, per 250 for the big threats), green for yours and red for theirs, a white band where it
just went and white for a shield, and a slim blue mana bar under it that brightens when full;
the items in a row of tiles beneath. On the bench and in planning only the badge (from ★2) and
the items show. `tools/viewer/bars.html` shows every state on its own (`?zoom=3` to look
closely).
`python3 tools/balance/tune.py <id> hp=… damage=… value=…` and `tools/balance/trait.py <id>
<values>` change a character or a trait together with the numbers in its card texts.

### The cast

Twenty neighbours, each with two or three of nine traits, so a team can be built several ways:

| Cost | Character | Traits | Basic attack | Special (full mana) |
|---|---|---|---|---|
| 1 | Mom | Household, Sharpshooter | clothes pegs | Flying Slipper: 190 and a 1.5 s stun |
| 1 | Simit Seller | Shopkeeper, Sharpshooter, Street Vendor | small simits | Fresh Simit!: a giant simit rolls through a line of enemies |
| 1 | Kid | Household, Sharpshooter | kicks her football | Window Breaker: the ball bounces between 3 enemies |
| 1 | Tea Boy | Shopkeeper, Kahvehane | sugar cubes | Tea's on Me: heals the two most hurt allies |
| 2 | Dad | Household, Kahvehane, Unbothered | newspaper swat | Remote Control: 160 and a 2 s stun |
| 2 | Grocer | Shopkeeper, Unbothered | a kick off the doorstep | On the Tab: nearby enemies must hit him; a shield and ₺1 |
| 2 | Auntie | Neighbours, Gossip, Sharpshooter | sunflower-seed shells | Did You Hear?: area damage, +30% damage taken |
| 2 | Barber | Shopkeeper, Gossip | scissor snips | Close Shave: leaps to the weakest enemy nearby; a cologne shield after |
| 3 | Grandma | Household, Elder, Gossip | hard candies | Ball of Yarn: area damage, 40% slower |
| 3 | Caretaker | Neighbours, Unbothered | a shoo with his foot | Everybody Out!: stuns every enemy next to him |
| 3 | Uncle | Neighbours, Kahvehane, Elder | tavla checkers | In My Day…: the enemies around his target nod off |
| 4 | Headman | Neighbours, Elder | his rubber stamp | Announcement: the whole team attacks 45% faster |
| 1 | Mussel Seller | Street Vendor, Sharpshooter | stuffed mussels | With Lemon!: a lemon bursts over a group, 30% slower |
| 1 | Water Man | Gossip, Neighbours | a shove | Water's Here!: heals and gives mana to allies within 2; allies next to him always gain mana faster |
| 2 | Corn Seller | Street Vendor, Kahvehane | roast chestnuts | Piping Hot!: hot coals burn seven tiles for 3 s |
| 2 | Market Woman | Shopkeeper, Gossip | a swat | Fresh Ones!: a crate of tomatoes bursts over a group; they hit 25% weaker |
| 3 | Gas Man | Street Vendor, Neighbours | a kick | Gaaas!: slams his cylinder down, stunning everyone next to him |
| 3 | Junk Man | Street Vendor, Gossip | nuts and bolts | Junk Buyer!: a loudspeaker blast down a cone; they lose mana |
| 4 | Boza Seller | Street Vendor, Elder, Neighbours | roasted chickpeas | Boozaa!: a lantern light heals allies within 2 over 4 s, more on night rounds |
| 4 | Ice Cream Man | Street Vendor, Gossip | paddle jabs | Maraş Trick: twirls, hitting, slowing and stealing mana from everyone next to him; the first attack on him misses |

Every card shows two small icons, explained in a tooltip: **melee** (a red fist) or
**ranged** (a green arrow, with the reach in hexes written under it), and a role. **Tank** (Dad, Grocer, Caretaker, Water Man, Gas Man) takes the hits for
the team: in the sims they take by far the most damage. **Skill** (Kid, Tea Boy, Barber,
Grandma, Uncle, Headman, Mussel Seller, Corn Seller, Market Woman, Junk Man, Boza Seller): the
special does the work, half their damage or more, or their healing (the Tea Boy, the Boza
Seller) or help (the Headman's announcement). **Attack** (Mom, Simit Seller, Auntie, Ice Cream
Man): most of their damage comes from basic attacks. `node
tools/balance/sim.ts roles` measures it. Each role has its own colour and shape: tank a blue
shield, attack an orange sword, skill a purple sparkle (`src/hud/roles.ts`). On shop cards and
planner tiles both sit on one small cream paper tag in the top-right corner; on the character
card and in the gallery, labelled paper chips with the icon in its colour.

Every trait has its own colour (`TRAIT_COLOR` in `src/hud/trait-icons.ts`): the family red,
street vendors orange, shopkeepers yellow, sharpshooters green, neighbours teal, the unbothered
blue, elders purple, gossips magenta, Kahvehane coffee brown. It's the same wherever the trait
shows (the traits list, the round badges on shop cards and planner tiles, the character card,
the gallery, the marks in the scene), so characters who share a trait match at a glance.

Traits (counting different characters on the board): **Household** (2/4: the family attacks
faster, twice as fast once anyone on the team falls), **Shopkeepers** (2/4: extra lira after every fight),
**Neighbours** (2/4/6: more health for the whole team), **Kahvehane** (2/4: tea breaks heal),
**Sharpshooters** (2/4: more damage), **Unbothered** (2/3: less damage taken), **Gossips**
(2/4/6: whoever they hit takes more damage for a while), **Elders** (2/4: start with mana) and
**Street Vendors** (*Seyyar*, 2/4/6: when one uses its special, the others gain mana, so with
six of them the specials chain). Neighbours, Gossips and Street Vendors have seven members
each, so a team can be built around reaching six.
All numbers live in `src/game/cast.ts`; English and Turkish text sit side by side there and
in `src/game/i18n.ts`.

### The code

- `src/main.ts`: scene, camera, the bench, piece models, drag and drop, the round loop.
- `src/game/match.ts`: the rules (shared pool, shops and odds, bench, stars, income, bots).
- `src/game/combat.ts`: one fight (targeting, hex moves, attacks, mana, specials, traits).
- `src/game/props.ts`: everything thrown or held, made in code (pegs, simits, tea glasses …).
- `src/game/overlay.ts`: health, shield and mana bars, damage numbers, speech bubbles.
- `src/ui/welcome.ts`: language choice, menu, online queue, end screen.
- `src/scene/atmosphere.ts`: time of day and seasons (light, sky, snow, stars).
- `src/game/coins.ts`, `src/game/infobox.ts`: the gold coins and the character card.
- `src/hud/`: the HUD; `tools/viewer/hud.html` previews it without the 3D scene
  (`?lang=tr`, `?phase=fight`, `?sell=3` …). `src/hud/coach.ts`: the first game's tips.
- `tests/game.test.ts`: the rules headless (items, stars, the chest, saving, fights through the
  balance tools' stand-in units). `.github/workflows/ci.yml` checks types, runs the tests and
  builds on every push to main and every pull request.
- `src/scene/board.ts`, `src/scene/street.ts`, `src/scene/neighbours.ts`, `src/scene/unit.ts`: the board, the
  mahalle around it, the background amcas, and one animated character.

### The HUD

Each piece is taken from the mahalle and drawn as if hand-made (paper grain, torn edges,
painted enamel, brass, wood). Nothing has a ruler-straight edge: plates, signs, tags, cards and
sheets draw their face on a layer bent by an SVG filter (`src/hud/rough.ts`, `rough.css`), a
slow wave for sawn wood and enamel, a fine fray for paper, while their text stays sharp. Text is
set in Grandstander, a rounded, playful face with Turkish letters; signs and names are lettered
in Caveat Brush:

- **Round:** a blue enamel street sign (with a swaying nazar) and a tulip tea glass that drains
  as the planning clock runs out, and the **Ready!** sign, together on one dark plate with a
  brass edge so they read as one piece over the street. On a new round the sign swings over on
  its top edge, like a sign turned by hand. Pause and fight speed are gazoz bottle caps (a
  red one and a gold one) with a crimped edge; the Ready sign is nailed up at both ends.
- **Traits:** a list down the left, halfway down the space above the shop, each on a small
  dark enamel plate with a brass line that slides out a little on hover (a badge pops when its
  trait wakes or goes up a step): a hexagon badge in the trait's own colour (dim until it wakes,
  then with a bronze or gold rim), the count on a blue enamel plate like a door number, the name and its breakpoints with the ones reached lit; traits not yet active follow,
  dimmer, as "1 / 2". Hovering one shows a line per breakpoint with the one you've reached lit,
  its flavour, and the portrait of every character who has it: in colour on your board, faded
  on your bench, grey if you don't have them. It also marks them in the scene: a thin hexagon
  in the trait's colour round the tile of everyone on the board and bench (or the visited
  rival's, or in a fight) who has it, pulsing and square to the tiles (smaller on a crate), and
  the trait's icon bobbing over their heads.
- **Players:** a column on the right: a name tag, health, and a round portrait ringed by the
  health left (the ring eases down when health is lost, with a short shake), with team size and a ✓ or ✕ for the last fight; your row is bigger, in gold,
  and ⚔ marks your next opponent. During planning, click a rival to see their board and bench
  on the far half (a sign says whose; **Back to my board** returns).
- **Shop:** the BAKKAL under its striped awning. Along the top: the team size on a blue
  door plate, the odds of each cost at that size and the win or loss streak on paper tags, the
  purse with a stitched edge, then **Hold** (*Ayır*, keep
  this stock) and **Plan**. On the left, **Add a spot** (*Takıma yer aç*) and **Restock**
  (*Tezgâhı yenile*), painted wooden signs nailed up at the top corners that press down
  (Restock's arrows turn as you press). Five cards, each a picture stuck on a hand-cut card in
  the cost's colour (they tilt a little when hovered), traits on the art, name and price
  on a strip in the cost's colour (₺1 stone, ₺2 green, ₺3 blue, ₺4 gold); hover for the
  special, and a pin for characters in your plan. A character you already have says so on its
  card: a cream "Sende" tag with your copies towards a set (●●○), or, when buying it completes
  a set, a gold "Alırsan ★★" tag and a gold ring that breathes (★★★ when the new ★2 makes a ★3
  too); the card's tooltip spells it out.
  Dragging a piece over the shop turns it into a "sell for ₺N" chalkboard.
- **Cards over the street:** the round banners, the turn card between two players, the
  reward picker and the pause menu are paper taped on with a strip of washi tape (green for a
  win, coral for a loss); the three rewards are slightly crooked postcards.
- **Team planner:** a page of the bakkal's veresiye defteri (the credit notebook): ruled
  paper with a red margin and punched holes, its edge torn. Every character by cost, under a
  little ₺ price tag, as a picture on a hand-cut card; click to add or remove them from the team
  you're aiming for (nine at most, circled in red) and see which traits it would wake, run over
  with a yellow highlighter. Empty places are boxes drawn in pencil; **Clear** is a pink
  eraser, **Done** a red painted sign. Kept in the browser.
- **The start menu** uses the same pieces: a torn paper sheet, paper cards for the choices, a
  red painted sign for the main one.

### The mahalle

The board is a stretch of a narrow mahalle street, after real Istanbul and Anatolian
streets: chunky gray asphalt hex tiles on gray parke paving, between continuous rows of
houses on both sides, with coral-and-cream painted kerbs (rounded stones with a seam between
them), bollards, street lamps, concrete
utility poles and tangled cables. Washing hangs on three lines across the street (behind
the board, so it never hides a unit). At the far end: the büfe with a street dog asleep in
front of it, a plane tree, a marble çeşme set into the stone retaining wall that closes the
street (the paving below its spout still wet), and an old cream car with the ginger cat
asleep on its roof. Multi-storey houses close the street, with a narrow asphalt
alley climbing between two of them. Behind, the hill rises in terraces, each with a small
asphalt lane and a row of houses, up to a small mosque. Near the camera: the bench of bakkal crates, a
simit cart and a ball someone just kicked; the chalk hopscotch (a pebble on square 3) is
across the road in front of the büfe.

Small things move: the washing sways, plane-tree leaves fall and settle, a nazar boncuğu turns at the bakkal
door, cars pass along the terrace lanes, pigeons wander over the street (each on its own never-repeating path, banking into turns and flapping in bursts between glides), and the cats (on
the car, the büfe roof and halfway up the alley) and dogs breathe in their sleep.

People: copies of the amca (`content/characters/amca.json`, rigged with idle, walk, sit,
salute and point) live only in the background (`src/scene/neighbours.ts`), far apart so they never
read as clones: one strolls the left half of the first terrace lane, one the right half of
the second, and one sits on a stool at the far end of the second. Each has its own height
and clothes tint. They stay out of the default view and show up when you zoom or turn.

Eight building types (`cumbali-ev`, `apartman`, `bakkal`, `kahvehane`, `pembe-ev`,
`tugla-apartman`, `sari-apartman`, `mavi-apartman`) are reused for every row. Each copy gets a
type that differs from its two neighbours, a height within the type's range, one of four
slight tints and a mirror flip half the time. Copies share their model's geometry and
textures, background copies cast no shadows, and the far rows fade into a light haze. With a
full board the game draws about 640 calls and 800k triangles a frame and runs at ~90 fps at
2880×1800 on an M-series Mac. On a slower computer it steps its quality down by itself: when
frames stay under ~27 a second for a few seconds, it draws fewer pixels (down to one per
screen pixel) and uses a smaller shadow map; it never steps back up, so it can't flicker.
Effects free their own materials when they end (but never shared ones), and the health bars
measure the canvas once a frame rather than once per bar.

Nothing should stop the game for a moment. While the menu loads, every character, every thrown
thing, every effect and the hidden weather is drawn once out of sight: textures go up to the
graphics card, every kind of material gets its shader built, and one hidden frame with nothing
culled sends every shape and the shadow map up too (the game doesn't draw behind the opaque
menu, so without it the first frame of a game froze for two seconds) (before, the first time a
character, a throw or an effect showed up cost 50 to 120 ms). The street lamps and the board's
night light are never switched off, only dimmed to nothing by day: switching a light on or off
changes how many lights every shader is built for, and rebuilding them all froze the game for
half a second at dusk and dawn. In a playthrough measured with the browser's long-task monitor,
a first fight with all twelve characters and the round after it run without a single frame over
50 ms.

A whole match played by a script in a headless Chrome (two matches back to back, recording
every frame, the shaders, the shapes and the memory each round) found what still caught:

- **Shaders built during play:** a heavy blow's stones and the broom's swoosh made a material
  per cast that nothing else shared, so its shader was built and thrown away every time; a
  character fading (falling, leaving, coming back after a fight) turns see-through, another
  shader; the first autumn leaf to land changed the leaf pile's shader. All are now built while
  the game loads (the warm-up also fades the shelf's characters and builds again), the stones
  share one material, and the leaf pile has its colours from the start. Covered materials (snow,
  rain) share one shader instead of one per thickness.
- **Shapes never freed:** every gull and dog built its own body, which a unit never frees (bodies
  are normally shared): about 150 shapes more each threat round, for good. They're built once
  now and cloned. The other way round, a vendor leaving freed the painted prop's shape every
  other vendor still held, and a throw freed the props' shared paints: shared things carry
  `userData.keep` and are never freed by one user.
- **Characters spawning:** the other side of a fight (a rival's team, up to ten, or a threat) was
  built in the frame the fight started: each copy of a rig with its clips and props. It's now
  built during planning, one character a frame and out of sight, and the fight takes those
  (`prepareNextFight` in `main.ts`; whatever the fight doesn't take, because a piece changed place or
  grew since, is freed). The flinch layers every copy made from its hit clips are made once per
  character and shared. Starting a fight went from 11–21 ms of script to about 3 ms in Chrome,
  more in Safari, where making a character costs several times as much.
- **Painting the HUD:** the hand-cut faces (`rough.css`) are filtered once into a layer of their
  own (`will-change`), so a number changing on top, the tea's steam or a hover no longer runs the
  filter again; the top bar writes only what changed (it runs four times a second); pulsing glows
  move a blurred layer's opacity instead of animating a filter; the loading bar grows by scale.

**Safari** (and every browser on an iPhone or iPad, which all use Safari's engine; `src/browser.ts`)
builds shaders and fills pixels more slowly and draws SVG filters on the processor. Measured in
Safari 27 on an M3 Pro through its WebDriver (`safaridriver`), cold loads and a few rounds each,
the build before these changes against after:

| | before | after |
| --- | --- | --- |
| menu ready (local files) | 1.66 s | 1.45 s |
| frames drawn while loading | 7 | ~40 |
| longest stall while loading | ~420 ms | ~150 ms |
| time the page stood still while loading | 1.4 s | 0.7 s |
| stall when a game starts | ~960 ms | ~400 ms |
| frames over 100 ms in planning / fights | 15–31 / 28–70 | 6–8 / 14 |

What it took there:

- **No bent edges in Safari:** bending ~80 faces cost ~0.4 s every time the HUD was drawn anew
  (a game starting, a new shop). Safari keeps the shapes, paint and shadows with straight edges
  (`html.mh-flat`, `--mh-bend` in `rough.css`). Baking the noise into an image instead of
  generating it didn't help: the bending itself is the cost.
- **Smaller drawing:** the sun's shadow map is 2048 (4096 elsewhere), and a frame draws at most
  5.2 million pixels (8.3 million elsewhere; a big Retina window at twice its size would be 15).
- **Loading in slices:** while loading, the textures go to the graphics card and the hidden
  first frame is drawn in slices of about 25 ms or 120 thousand triangles, with a pause between,
  instead of in one piece (~190 ms and ~280 ms there). When each attack lands is worked out per
  character the first time it's needed, and in the background once the menu is up, instead of
  for all twenty during loading (~120 ms).
- **The rest:** shader error checks, which make the browser wait for each shader, run only while
  developing. The build targets Safari and iOS 16 (three.js's class static blocks stopped
  16.0–16.3 with a syntax error). The HUD has Safari's own scrollbar rules and no long-press
  picture menu on touch screens. The sounds start downloading once the models are in, not
  alongside them.

What's left there is reading the downloaded models (stalls of up to ~250 ms while they come in):
smaller files (meshopt compression) would cut that and the download itself.

Street assets live in `content/street.json` (type `texture`, `building` or `object`) and go
through the same `npm run asset` stages: textures only have an image, which is published to
`public/assets/textures/`; buildings and objects are published to `public/assets/scenery/`.

### Lighter files for players

Everything published is then made lighter with `npm run optimize` (`tools/assets/optimize.py`,
Python with Pillow and numpy). Textures are scaled down and stored as WebP: characters, props
and small scenery at 1024 px, the big buildings at 2048 px (from 4096, which took about 85 MB of
graphics memory each). Animation keyframes that the keys around them already give are dropped
(rotations compared along the slerp three.js plays them with). Tracks that never move a bone
off its rest place (every bone's position but the hips', which the rig keys all the same) go,
tracks with the same keyframe times share one list, the second set of bone influences (which
three.js never reads: it skins with four and normalises them on load) goes, and bone turns,
skin weights and texture coordinates are stored as 16-bit normalised integers (plain glTF;
three.js turns them back into floats). Shapes and bone positions stay exactly as modelled,
since grips, the tray on the Simit Seller's cap and the dev lab measure vertices. Street
textures become `.webp` beside the published `.png`. Running it again changes nothing. The
first passes took the models from 65 MB to 23 MB; the later ones took a character from about
1.45 MB to 0.8 MB, and the whole first load from 40 MB to 25 MB (about 14 MB of models over the
wire once the server compresses them). `borrow_clips.py` reads either kind of clip. The full-size
originals stay in `art/` (the Auntie's and Grandma's retouched models as `retouched-001.glb`).

```bash
npm run optimize -- --max 1024 public/assets/units/anne.glb
npm run optimize -- --max 2048 public/assets/scenery/apartman.glb
npm run optimize -- --max 1024 public/assets/textures/parke.png   # → parke.webp
```

A character rigged without some clip can take it from another one rigged on the same skeleton,
instead of paying for a new rig: `tools/assets/borrow_clips.py` copies each bone's turn from its
rest pose onto the other's rest pose, and the hips' movement (the other bones keep their own
lengths). Hyper3D fits its own clips to each body, so a borrowed clip is close, not exact: look at
it in the review page before using it. Run it before `npm run optimize`.

With `--replace` it swaps a clip the character already has: the Ice Cream Man's second attack
folded his arm (and his long paddle) behind his back, so he has the Water Man's kick instead,
and the Boza Seller calls out with the Headman's announcement pose, which keeps his lantern hand
clear of his coat. `--as` puts a clip in under another name. That is how the attacks were spread
out: ten characters threw with the same side flick and six swung the same haymaker, so everyone
looked alike. Now the throwers use one of three throws (Mom, the Auntie, the Corn Seller and the
Junk Man a forward throw; the Simit Seller, the Mussel Seller and the Headman an underhand toss,
taken from Grandma's special; the Tea Boy, Grandma, the Boza Seller and the Uncle the side
flick), and the fighters a haymaker (Dad, the Ice Cream Man, the Gas Man swinging his tüp), a
kick (the Grocer, the Caretaker), a jab (the Barber's scissors), a slap (the Market Woman) or a
splash from below (the Water Man), each with a different second attack. A strike lands with
whichever limb reaches furthest (either hand or foot), worked out from the clip; where that's
wrong (the kicking clip flails its arms further than the foot reaches), the cast names the limb:
`attackBone` for the Grocer's kick, `attack2Bone` for the kicks Dad, the Gas Man, the Market Woman
and the Ice Cream Man throw in now and then, so they land on the foot with a kick's sound.

To look for more attacks among Hyper3D's stock clips (their names aren't published), `npm run
asset -- <id> rig --model 001 --presets human_000005,human_000006,… --yes` rigs a model with up
to ten of them ($0.20) into `trial-NNN.glb`, clips named by id, leaving the game's model alone.
Two tries found no new attacks: 005 and 034 are falls, 017 a forward roll, 018 a dive, 056–058,
061, 062, 065, 077, 078, 080 and 082 walking, sitting and idle gestures, 006–008, 016, 023 and 033
idle gestures. The attacks found so far: 004 a haymaker, 059 a kicking flail, 064 a side throw,
021 a forward throw, 020 an underhand toss, 035 a low sweep, 076, 084 and 032 kicks, 019 a leap. `game.lab.clash(id)` measures held props against the body through every
clip and `game.lab.shots([[id, clip, seconds, view], …])` draws those moments (dev only).

```bash
python3 tools/assets/borrow_clips.py --source art/characters/muhtar/rigged-002.glb \
  public/assets/units/muteahhit.glb --clips special attack2
python3 tools/assets/borrow_clips.py --replace --source art/characters/sucu/rigged-001.glb \
  public/assets/units/dondurmaci.glb --clips attack2
python3 tools/assets/borrow_clips.py public/assets/units/simitci.glb --replace \
  --source art/characters/babaanne/rigged-002.glb --clips special --as attack
```

Shop cards and portraits come from the character's image with `tools/assets/cards.py <id>…`:
a square from just above the head for the portrait, the upper body cut out for the card (the
background taken away by flooding in from the edges, so a white shirt stays).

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
  (`idle`, `move`, `attack`, `special`, `hit`, `death`, `victory`). Card portraits in
  `public/assets/portraits/` are square crops of each character's image.
  Two models had their texture touched up by hand afterwards (the originals stay in `art/`
  as `rigged-002.glb`): the Auntie's under-jaw, painted much darker than her chin, is lifted
  toward her chin's tone, and Grandma's cardigan is a deep bottle green instead of lilac, so
  she no longer reads like the Auntie in pink (her portrait and card are recoloured to match).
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

## Hosting

The game is a static site: `npm run build` puts everything in `dist/` (about 30 MB, nearly all
models, sounds and pictures). Nothing is fetched from anywhere else: the fonts (Grandstander and
Caveat Brush, OFL) come with it, there are no cookies, no analytics and no accounts, and the
browser only keeps the language, the sound levels, the team plan and the season count.

### On a server

`Dockerfile`, `compose.yaml` and `deploy/Caddyfile` build the game and serve it with Caddy. On
any Linux server with Docker:

```bash
git clone https://github.com/busrakoyuncu/mahalle-tactics.git && cd mahalle-tactics
APP_VERSION=$(git rev-parse --short HEAD) SITE_ADDRESS=game.example.com docker compose up -d --build
```

- With a domain whose DNS points at the server (an A record, and AAAA for IPv6), Caddy gets
  and renews the HTTPS certificate itself; ports 80 and 443 must be open. Without
  `SITE_ADDRESS` it serves plain HTTP on port 80 at the server's address.
- An update is `git pull` and the same `docker compose up -d --build` line. Vite's bundles have
  a hash in their names and are cached for a year; the page is checked on each visit; models,
  sounds and pictures are kept for an hour, then checked again (answered with a quick "not
  modified" when they haven't changed), so a game played again soon doesn't re-check some 150
  files, and a new build reaches everyone within the hour. `APP_VERSION` (the commit) shows small
  in the corner of the menu and on the error card.
- Responses are compressed (zstd or gzip), the models too (24 MB of them travel as 14 MB);
  pictures and sounds are compressed already. They carry a strict Content-Security-Policy (only the
  game's own files; `blob:` and `data:` for the textures three.js unpacks from the models),
  `nosniff`, a referrer policy and a permissions policy. Caddy keeps no access log by default.
- The image only holds the built files: `.dockerignore` keeps out `.env` (the fal.ai key),
  `art/`, `tools/` and `content/`.
- A site run from Germany usually needs an Impressum and a privacy notice, even for a free
  game; neither is part of the game.

### Reviews and playthroughs

Three reviews (the rules and fights, the app shell and 3D, the HUD and menus) and playthroughs
in the built game with the production headers turned up and fixed:

- **Fights:** a character whose nearest enemy was boxed in by others stood idle (in 5% of
  fights, up to 25 s); it now goes for the nearest one it can reach (0.15%, at most 3.5 s). A
  special whose target fell during the wind-up goes off at the nearest enemy, a stun before it
  lets go gives the mana back, the ball's third bounce takes the nearest enemy, and nothing still
  in the air does damage once a fight is decided.
- **Rules:** a draw costs each side the stars the other has left (it used to cost you more);
  the rivals take turns in seat order even when one drops out; a buy with a full bench during a
  fight never leaves two pieces on one crate; two star-ups at once both play; a knockout shared
  with the last rival ranks by health left; a bot that sells to make room always buys.
- **Memory:** characters, props, thrown things and stun stars free what they made for the
  graphics card when they go (graphics memory now stays flat over a whole game, where it grew
  every round); death and leaving fades really fade (the material is made anew when it turns
  see-through); a rival leaving keeps moving until gone.
- **Failing well:** no WebGL, or a download that fails, shows a clear message (with
  **Try again**) instead of a blank page or a menu stuck on "…".
- **HUD:** the closed sound control no longer covers **Restock** on laptop screens; hidden
  menus and HUD can't be reached with the keyboard (no starting a new game by accident); the
  clock's tea glass and the fight report update in place instead of being redrawn four times
  a second (no flicker, no lost clicks, the report keeps its scroll); the rest of the HUD is
  only redrawn when what it shows changes; open trait cards go over the shop; sound starts on
  the first tap on touch screens and pauses in a hidden tab.
- **Smaller things:** bench pieces don't hop after every fight, a resize keeps your zoom and
  pan, quality only steps down below 27 fps (a browser holding pages to 30 isn't a slow
  computer), and the console handle `window.game` exists only in development.

In the game: **pause** (the button by the clock, or Escape when no panel is open) stops the
clock, the fight and the street, with Resume, How to play, Items and Back to the menu (which asks
once more, and keeps the game to carry on with); the **1× / 2×** button by it plays fights at double speed (remembered). When adding a
spot would put a waiting neighbour into the fight, **Add a spot** pulses (and says so once a game:
in tests a player who never adds spots finishes last nearly every game on Normal). A lost round
says why the health went ("1 + stage 2 + 4 stars they had left"). If the game itself breaks, it
stops with a card ("Something broke", the version, Try again) instead of a frozen picture.

Difficulty, measured with whole simulated games (a casual player who buys but never restocks or
adds spots; a spender who restocks; one who also adds spots; one who plays like a bot), wins:

| | casual | spender | spender + spots | bot-like |
|---|---|---|---|---|
| Easy | 16% | 37% | 93% | 20% |
| Normal | 0% | 0% | 25% | 36% |
| Hard | 0% | 0% | 19% | 35% |

A lost fight between two bots now costs what one against you would (1 + the stage + about 3 to
5 stars left); it was a random 1 to 4, so bots lost about a fifth less health than you.

Before the twenty-character version (street vendors, items, threats), again a review and
playthroughs:

- **Played through:** a whole game in the browser, 23 rounds to the champion screen, with the
  gulls, dogs, snatchers and bulldozer, items dropped, combined and held, ★3s, and no errors.
  Every new special was watched as it went off; every held prop was checked against its owner's
  body through every clip (`game.lab.clash`) and drawn (`game.lab.shots`).
- **Probes:** 1,500 random fights (all twenty, random stars and items, every threat): mana always
  between 0 and full, never two on one hex, every fight over by 43 s, nothing left in the scene.
  300 matches of random buys, sells, moves and items: no piece or item lost or doubled.
- **Fixed:** pointing at the board during a threat round threw on every move (a threat isn't in
  the cast, and the trait count looked it up); threat cards no longer ask for a portrait.
  80° Cologne splashed again from every enemy an area special hit, and splashes counted the
  Grocer's Scales and the tomatoes twice. Heals stopped once a fight is decided. A sold
  character's items always come back, even past ten (the chest shows a second row), and a
  threat won with a full chest says so.
- **Size:** a first visit downloads about 26 MB (43 MB before compression), most of it the
  twenty characters; everything is cached after. The offline zip is 25 MB.
