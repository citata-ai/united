# IMAGES.md — AI-generated images for citata.ai

Status: v2, 2026-10-18 (current: T hero/footer, S stamps, N content images; E and P are old). Owner: Tao. Parent: [`DESIGN.md`](DESIGN.md) → Imagery.

All current site images, one file each: [`art/current/`](art/current/).

This file holds the image style, the prompt blocks and the process. Use it for every cover, hero, OG and social image. Copy the style block word for word, so all images look like one family.

## 1. Reference: every.to, October 2026

We studied the covers on the every.to home page on 2026-10-18 ("Codex's Comeback Up Close", "Context Engineering", "How Codex Happened", "Compound Engineering").

What makes them work:

| Trait | every.to does | Our first images (v1) did |
|---|---|---|
| Texture | One black-and-white photo halftone for all things, also the modern object | Grey statue plus flat cartoon objects in color |
| Scene | Full frame: ground, horizon, sky, buildings | One cut-out on an empty background |
| Edges | No outline; parts meet like a photo montage | White sticker border around each cut-out |
| Color | One flat, bright field (sky or background); the rest is greyscale. Sometimes a duotone: a statue printed in one ink on a field of another color | Many colors on the objects |
| Subject | One old thing and one modern thing in one calm, centered scene (a CRT computer in the Acropolis) | Statue holds a modern prop |
| Mood | Calm, editorial, a little strange | Pop, playful |

## 2. Hero and footer: T · Three-ink stamp engraving (current, since 2026-10-18)

The owner chose this over E: more color, same engraving. Options shown: Botticelli tempera, hand-colored engraving, fresco, three-ink stamp; the stamp won.

- Line engraving in three inks on clean white paper: lapis blue, minium orange-red (roofs, stone, the toga), dark green (trees). No gray, no gradients.
- The sky is clean white paper: no lines, no clouds, no birds. The text sits on it in ink. No guilloche rings on the hero or footer (rings are for stamps only).
- No sea in the hero. No fade at the bottom: the scene ends on paved ground, so no object is cut by the edge.
- On the site the image has `mix-blend-mode: multiply`, so the white paper becomes the page color. Do not put `isolate` on its parent, or the blend stops.
- From 1280 px the text sits in the empty sky over the image; below that, text first and the image after it.
- Footer easter egg: St Joseph, patron of home owners, landlords and realtors, in the "no room at the inn" scene with Mary (see the table).

**Style block T** (use as is, then upscale ×4 with Real-ESRGAN; no recolor):

```text
Style: a vintage postage-stamp line engraving printed in three inks on clean white paper: deep lapis blue, minium orange-red for roofs and stone, dark green for trees and cypresses; crisp engraved lines and cross-hatching, no gray, no gradients. The sky is pure clean white paper: no lines, no hatching, no clouds, no birds, no texture, completely empty. No text, no letters, no numbers, no logos, no watermark, no frame, no border line around the picture.
```

| Image | Scene (add block T) |
|---|---|
| `hero-v9` (current) | hero-v8 with finer engraving (tiles, stone joints, reliefs, fluting) and a painted temple: frieze and pediment in cobalt, coral and sun yellow, a meander band (option C of 3). |
| `hero-v8` (old) | hero-v7 plus pop accents, sky still white (owner pick, option A of 4): pink and sun-yellow striped awnings, mint and cobalt doors and shutters, pots of pink flowers, coral and cyan pennants on the crane rope. |
| `hero-v7` (old) | Edit of the chosen option-4 picture: crane and scaffolding over tiled houses and an arcade (left), a large temple with cypresses (right), a small temple with a glowing door, the man in the orange toga with the key walking toward us in the exact center. Sky made clean, sea and boats replaced by a paved plaza to the bottom edge, no fade. White margins cropped so the scene runs edge to edge. |
| `footer-v8` (current) | footer-v7 made vivid (owner, 2026-10-18): saturated colors, striped pink-yellow awning, mint shutters, pink flowers; radiant gold halos with engraved rays; a strong golden glow with rays from the cave. Sky stays white. |
| `footer-v7` (old) | Easter egg made open (owner, 2026-10-18): "no room at the inn". Evening street in Bethlehem: an innkeeper with a lantern turns travelers away; Joseph with a staff leads a donkey with Mary; both have thin engraved halos; they head to a lit cave stable with a manger and an ox. Message for landlords and realtors: Joseph knows the stress of searching, refusals and finding a place. Upper 55 % empty sky. |
| `monday-report-v3` | Style N (below). Market square: a herald in an orange toga on a rostrum holds up a scroll with a rising cobalt bar chart; bronze bell; yellow awnings; lion fountain. Coral sky `#FF6B5B`. |
| `guide-*-v2` (5 covers) | Style N, same scenes as the old style-P covers; skies coral (leads, checklist), yellow (owners-ai), cyan (agencies), lilac (track). |
| `guide-appfolio-buildium-v1` | Style N, made new with `guide-agencies-v2` as style reference (not an edit). A Roman market: two rival stalls (cobalt-mint and pink-coral awnings), each with a CRT computer and coins; a landlord in an orange toga at center with a brass scale, many model houses on one pan (price per unit), one coin purse on the other (flat monthly price). Yellow sky. |
| `property-management-v2` | Style N. A Roman insula with colorful shutters, one lit window with a laptop; landlord in orange toga with a key. Yellow sky. |
| `section8-v2` | Style N. A red-brick Chicago two-flat with a column; a family waves from the porch; landlord in orange toga offers a key. Cyan sky. |
| `fridman-case-v3` | Style N. Brownstone two-flats in pink, coral and lilac; a man in an orange toga with a phone and a map pin. Sun-yellow sky `#F2C230`. |
| `guide-appfolio-alts-v1` | Style N, library draft `appfolio-alternatives`, style reference `guide-agencies-v2`. A Roman crossroads: four roads lead to four small temples (pink, mint, lilac, cobalt), each with a CRT computer; a landlord in an orange toga at center reads a brass compass. Cyan sky. |
| `guide-best-software-v1` | Style N, library draft `best-property-management-software-50-200-doors`, style reference `guide-agencies-v2`. A landlord in an orange toga carries a CRT computer up a road on a hill with a growing row of colorful tiled houses; a brass measuring rod by the path. Coral sky. |
| `guide-ca-eviction-v1` | Style N, library draft `california-eviction-process`, style reference `guide-agencies-v2`. A landlord in an orange toga climbs courthouse steps with a sealed scroll; a big brass hourglass on a mint column; a pink stucco house with palm trees. Lilac sky. |
| `guide-ca-deposit-v1` | Style N, library draft `california-security-deposit-law`, style reference `guide-agencies-v2`. At the door of a pink stucco house with palm trees, a landlord in an orange toga hands a coin purse back to a leaving tenant; an open strongbox and a brass clock beside them. Yellow sky. |
| `guide-s8-refuse-v1` | Style N, library draft `can-a-landlord-refuse-section-8`, style reference `guide-agencies-v2`. At the porch of a red-brick two-flat, a landlord in an orange toga welcomes a family; the father holds a scroll with a red wax seal; a brass scale of justice in front. Coral sky. |
| `guide-ai-directories-v1` | Style N, library draft `directories-ai-cites-property-management`, style reference `guide-agencies-v2`. A Roman library open to the sky with colorful scroll shelves; a landlord in an orange toga pulls one scroll; a marble oracle bust and a CRT computer on a reading desk. Cyan sky. |
| `guide-ai-overviews-v1` | Style N, library draft `google-ai-overviews-property-management`, style reference `guide-agencies-v2`. A Roman lighthouse with a CRT computer at its top sends one beam onto one colorful house in a row; a landlord in an orange toga stands at its door with a key. Yellow sky. |
| `guide-s8-become-v1` | Style N, library draft `how-to-become-a-section-8-landlord`, style reference `guide-agencies-v2`. A landlord in an orange toga climbs the steps of a red-brick two-flat with a column porch; a family waits at the open door; a key and a coin purse on the stair post. Lilac sky. |
| `guide-chatgpt-named-v1` | Style N, library draft `how-to-get-recommended-by-chatgpt-property-management`, style reference `guide-agencies-v2`. An oracle scene: a CRT computer on a tripod altar sends mint smoke to a landlord in an orange toga at the door of his small office; a citizen waits by a column. Coral sky. |
| `guide-switch-software-v1` | Style N, library draft `how-to-switch-property-management-software`, style reference `guide-agencies-v2`. A landlord in an orange toga carries a crate of scrolls over a small stone bridge from an old cracked temple with an old computer to a new mint and cobalt temple. Cyan sky. |
| `guide-expertise-v1` | Style N, library draft `expertise-com-property-management`, style reference `guide-agencies-v2`. Three marble judges on a stone bench under a portico hand a laurel wreath to a landlord in an orange toga; a CRT computer on a pedestal. Yellow sky. |
| `guide-ny-eviction-v1` | Style N, library draft `new-york-eviction-process`, style reference `guide-agencies-v2`. A street of colorful brownstones leads to a columned courthouse; a landlord in an orange toga climbs its steps with a sealed scroll; a brass gavel on a stone block. Lilac sky. |
| `guide-ny-deposit-v1` | Style N, library draft `new-york-security-deposit-law`, style reference `guide-agencies-v2`. On a brownstone stoop with a fire escape and water tower, a landlord in an orange toga pours coins from a purse into a leaving tenant's hand; an open strongbox. Coral sky. |
| `guide-nspire-v1` | Style N, library draft `nspire-v-inspection-checklist-landlords`, style reference `guide-agencies-v2`. A cut-away stone house shows its rooms; an inspector in cream with a magnifying glass checks a smoke alarm; a landlord in an orange toga holds a lantern. Cyan sky. |
| `guide-owner-report-v1` | Style N, library draft `owner-monthly-report-template`, style reference `guide-agencies-v2`. Under a stone arcade, a manager in an orange toga at a desk hands a scroll with a cobalt bar chart to a homeowner; a CRT computer, a letterbox and a model house on the desk. Yellow sky. |
| `guide-cost-per-door-v1` | Style N, library draft `property-management-software-cost-per-door`, style reference `guide-agencies-v2`. A long arcade of colorful front doors, each with a coin stack on its step; a landlord in an orange toga counts on a brass abacus; a CRT computer on a stone bench. Lilac sky. |
| `guide-publish-fees-v1` | Style N, library draft `publish-fees-for-ai-search`, style reference `guide-agencies-v2`. A landlord in an orange toga at an open market stall shows coin stacks next to model houses to a homeowner; a CRT computer on an oracle tripod sends up smoke. Coral sky. |
| `guide-rent-letter-v1` | Style N, library draft `rent-increase-letter-template`, style reference `guide-agencies-v2`. A landlord in an orange toga hands a letter with a red wax seal to a tenant at a mint house; coin stacks rise like steps on the doorstep; a brass sundial. Cyan sky. |
| `guide-four-software-v1` | Style N, library draft `rentvine-vs-appfolio-vs-buildium-vs-doorloop`, style reference `guide-agencies-v2`. Four chariots in cobalt, pink, mint and lilac wait at the start line of a Roman circus, each with a CRT computer; a landlord in an orange toga on the judge's podium holds a laurel. Yellow sky. |
| `guide-s8-first-hap-v1` | Style N, library draft `section-8-first-hap-payment-how-long`, style reference `guide-agencies-v2`. A landlord in an orange toga waits by a brass letterbox at the gate of a red-brick house; a courier on a cream horse rides up with a coin purse; a brass hourglass on the gate post. Lilac sky. |
| `guide-s8-hap-contract-v1` | Style N, library draft `section-8-hap-contract-explained`, style reference `guide-agencies-v2`. Under a portico a landlord in an orange toga, a tenant in mint and an official in cobalt with a seal stamp sign one long scroll; a red-brick house behind. Coral sky. |
| `guide-s8-abatement-v1` | Style N, library draft `section-8-hap-abatement-explained`, style reference `guide-agencies-v2`. An aqueduct carries gold coins to a red-brick house; an official in cobalt closes a brass sluice gate; a landlord in an orange toga with a hammer and toolbox by a broken window. Yellow sky. |
| `guide-s8-failed-inspection-v1` | Style N, library draft `section-8-inspection-failed-what-next`, style reference `guide-agencies-v2`. A landlord in an orange toga on a ladder fixes a broken shutter on a coral house; an inspector with a magnifying glass and a tablet waits; a toolbox and an hourglass. Cyan sky. |
| `guide-s8-incentives-v1` | Style N, library draft `section-8-landlord-incentives-signing-bonus`, style reference `guide-agencies-v2`. At the gate of a red-brick house an official in cobalt hands a coin purse and a laurel wreath to a landlord in an orange toga; a family with bags waits. Lilac sky. |
| `guide-s8-payment-standard-v1` | Style N, library draft `section-8-payment-standard-explained`, style reference `guide-agencies-v2`. A busy Roman market: a brass scale weighs a model house against gold coins; an official in cobalt measures with a brass rod; a landlord in an orange toga points. Coral sky. |
| `guide-s8-rent-increase-v1` | Style N, library draft `section-8-rent-increase-process`, style reference `guide-agencies-v2`. A landlord in an orange toga hands a sealed scroll across a stone counter to an official in cobalt; coin stacks rise like stairs on the counter; a red-brick house behind. Yellow sky. |
| `guide-soi-laws-v1` | Style N, library draft `source-of-income-discrimination-laws-by-state`, style reference `guide-agencies-v2`. A hillside of many small walled towns, some gates open and some closed; a landlord in an orange toga with a sealed scroll and a key; a family looks at the towns. Cyan sky. |
| `guide-tx-eviction-v1` | Style N, library draft `texas-eviction-process`, style reference `guide-agencies-v2`. A ranch house with windmills and cactus below a domed courthouse; a landlord in an orange toga walks the dusty road with a sealed scroll; a brass hourglass on a fence post. Lilac sky. |
| `guide-tx-deposit-v1` | Style N, library draft `texas-security-deposit-law`, style reference `guide-agencies-v2`. On the porch of a mint ranch house with a windmill and cactus, a landlord in an orange toga hands a coin purse back to a tenant with a bag; an open strongbox. Coral sky. |
| `guide-trust-account-v1` | Style N, library draft `what-is-a-property-management-trust-account`, style reference `guide-agencies-v2`. A round brass vault door stands open on neat shelves of separate coin chests, each with a model house on top; a manager in an orange toga guards it with a big key. Cyan sky. |
| `guide-noi-v1` | Style N, library draft `what-is-net-operating-income-rental`, style reference `guide-checklist-v2`. A fountain shaped like a house: gold coins pour in at the roof, some flow out of spouts into buckets with tools, the rest fill the basin; a landlord in an orange toga with an abacus. Lilac sky. |
| `guide-chatgpt-data-v1` | Style N, library draft `where-chatgpt-gets-local-business-data`, style reference `guide-leads-v2`. Messengers on foot and on horses carry scrolls from colorful houses to a central temple with a CRT computer on its altar; a manager in an orange toga hands one a scroll. Coral sky. |
| `guide-owners-leave-v1` | Style N, library draft `why-owners-leave-property-managers`, style reference `guide-leads-v2`. A manager in an orange toga stands at his door with a silent rotary phone while a homeowner in lilac walks away down the street carrying a model house. Yellow sky. |
| `guide-screening-criteria-v1` | Style N, library draft `written-tenant-screening-criteria`, style reference `guide-appfolio-buildium-v1`. In a market under striped awnings, a landlord in an orange toga holds up a scroll of rules shown as symbols; applicants wait; a brass scale with a coin and a house. Cyan sky. |
| `guide-1031-v1` | Style N, library draft `1031-exchange-basics-rental-owners`, style reference `guide-leads-v2`. On a Roman bridge, an owner in cobalt holds a pink cottage model and a landlord in an orange toga holds a cobalt apartment model; they swap. Coral sky. |
| `guide-city-page-v1` | Style N, library draft `city-page-template-property-management`, style reference `guide-leads-v2`. A landlord in an orange toga leans over a big colorful town map on a table with a quill; a brass pin marks one district; a CRT computer on a side table. Cyan sky. |
| `guide-accidental-landlord-v1` | Style N, library draft `accidental-landlord-guide`, style reference `guide-appfolio-buildium-v1`. A surprised young man in an orange toga at the blue door of a pink cottage holds a glowing brass key; scrolls and a toolbox at his feet. Yellow sky. |
| `guide-door-churn-v1` | Style N, library draft `door-growth-ceiling-churn`, style reference `guide-appfolio-buildium-v1`. A man in an orange toga pours model houses into a big stone amphora while houses leak out of a crack at its base; a colorful town behind. Coral sky. |
| `guide-pm-marketing-agencies-v1` | Style N, library `property-management-marketing-agencies` (B032), style reference `guide-agencies-v2`. A Roman market: rows of striped stalls, merchants blow bronze trumpets and hold up scrolls; a landlord in an orange toga with a brass key at center, a rotary phone on a marble plinth. Yellow sky. |
| `guide-questions-marketing-agency-v1` | Style N, library `questions-to-ask-property-management-marketing-agency`, style reference `guide-checklist-v2`. A landlord in an orange toga at a marble table holds a closed scroll with a red wax seal and asks a merchant in a blue tunic a question; rotary phone and brass key on the table. Lilac sky. |
| `research-ai-readiness-v1` | Style N, research page `ai-readiness-property-managers-2026`, style reference `guide-agencies-v2`. A manager in an orange toga walks a row of tiled houses with a brass lantern and a clipboard; a brass mechanical owl sits over one door on a pinned parchment; two CRT computers on green carts. Lilac sky. |
| `research-agentic-browsing-v1` | Style N, research page `agentic-browsing-property-manager-websites-2026`, style reference `guide-agencies-v2`. A bronze Roman automaton with a lantern taps a cream CRT computer on a stone plinth with a rod; a manager in an orange toga holds a brass key; small tiled houses behind. Cyan sky. |
| `research-homepage-text-v1` | Style N, research page `homepage-text-property-manager-websites-2026`, style reference `guide-agencies-v2`, made with agy (omp 403). Two equal blank marble tablets, a level brass balance scale between them; a manager in an orange toga points at a small seal on one tablet; a cream rotary phone on a broken column; small tiled houses. Sun yellow sky. |
| `hero-v6`, `footer-v6` (old) | Vignette hero with a faded bottom; hill-town footer with Joseph as a carpenter. |

## 2b-N. Content images: N · Neo-Renaissance pop (since 2026-10-18)

For images inside the page (not hero or footer). The owner: "white sky does not make sense for those; make them like every.to, pop modern colors, combine the two styles: neo-Renaissance". Same engraved line work as style T, but:

- The sky is one flat, saturated pop color with no gradient: coral `#FF6B5B`, sun yellow `#F2C230` or sky cyan `#2FA7E0`. Use a different sky color on neighboring images.
- Buildings, people and objects in a fresh pop palette: pink, coral, lilac, mint, cobalt blue, cream. The hero man's orange toga stays.
- Made as an edit of a style-T image: "edit it into a neo-Renaissance pop print, like the covers on every.to: keep the scene and line work; fill the sky with one flat pop color; boldly recolor in a modern pop palette; keep the toga orange".

## 2a. Old: E · Two-tone engraving (hero-v5, footer-v5)

The owner chose this style for the hero and the footer after the halftone versions looked low-quality when upscaled. References: a two-tone engraved footer (ink sky, cream land) and an engraved postage stamp.

- Crisp line engraving, two colors only: minium ink `#C1410B` on parchment `#F5EFE3`. No gray, no halftone dots.
- Compose the art AROUND the text (owner, 2026-10-18): tall things on the left and right edges up to the top, the skyline low in the middle, an empty ink-color sky where the text goes. From 1280 px wide the image fills the block and the text sits in that empty sky; below 1280 px the text comes first and the whole image follows. Text never sits on the art, and the art is never cut.

**Style block E** (generate in black and white; the script recolors it):

```text
Style: fine line engraving illustration like a banknote or a vintage postage stamp engraving, crisp black ink lines, cross-hatching and stipple on clean white paper, high detail, sharp and clean, only pure black and pure white, no gray wash, no color. The upper 50 percent of the image is a perfectly flat, solid, pure black sky with no stars, no clouds, no texture and no gradient; the skyline meets the black sky with a clean edge. No text, no letters, no numbers, no logos, no watermark, no frame, no border.
```

**Process:** `ESRGAN_DIR=… brand/engrave.sh <in.png> <name-vN> <crop_top_fraction>` upscales ×4 (Real-ESRGAN), crops part of the sky, maps black → minium and white → parchment exactly, and writes WebP 640–3840 + OG. Reject images with a frame or border.

| Image | Scene |
|---|---|
| `hero-v5` | U-shape: temple in scaffolding with a treadwheel crane (left), finished columns and cypresses (right), a town being built along the bottom, a man with a key on the road. Frame cropped 3 %. |
| `footer-v5` | V-shape: olive tree (left), hill with a temple (right), harbor town low in the middle. Frame cropped 3–4 %. |
| `hero-v4` (old) | An ancient Greek city being built: a temple in scaffolding, a treadwheel crane, stone houses, cypress trees; a stone road leads a man in a toga with a big key to the temple. Crop 0.22. |
| `footer-v4` (old) | An ancient Greco-Roman harbor town across calm water: tiled roofs, an aqueduct, a temple on the hill, square-sail boats, an olive tree at the left. Crop 0.32. |

## 2b. Steps: S · Engraved postage stamp (since 2026-10-18)

The owner asked for postage-stamp elements in the same engraving technique, with other scenes and colors. Used for the 01 Track / 02 Fix / 03 Report strip under the hero (`landing/src/components/Stamps.astro`).

- Same engraving as style E, but each stamp has its own ink on paper `#FBF7EE`: bright cobalt `#1F57FF` (Track), bright red-orange `#FF4A26` (Fix), bright green `#009E6E` (Report) — v2, brighter on owner request; v1 used lapis `#1E3A7B`, minium `#C1410B`, green `#2F6B5C`.
- Portrait 3:4. The subject stands in the lower right and is cut by the bottom edge; the upper left is empty for the title. A few birds in the sky.
- The title, number and vertical side text are HTML. The perforation is a CSS mask. A round postmark (SVG, "MON 09:00") sits on the last stamp.
- On phones the stamps are a swipe row.

**Style block S** (generate in black and white; recolor with ffmpeg `lutrgb`, black → ink, white → paper):

```text
Style: fine line engraving illustration like a vintage postage stamp or banknote engraving, crisp black ink lines, cross-hatching and stipple on clean white paper, high detail, sharp and clean, only pure black and pure white, no gray wash, no color. Composition like a postage stamp: portrait 3:4, the subject stands in the lower right two thirds and is cut by the bottom edge; the upper left third is empty plain white paper for a title. A few small birds fly across the white sky as solid black silhouettes. No text, no letters, no numbers, no logos, no watermark, no frame, no border, no perforation.
```

| Image | Scene | Ink |
|---|---|---|
| `stamp-track-v1` | An ancient lighthouse (Pharos) on a rocky harbor point, fire on top, two square-sail boats, stone houses on the quay. Left 9 % cropped (hard edge). | Lapis |
| `stamp-fix-v1` | A Roman stone arch under repair: scaffolding, a ladder, a mallet and chisel on a cut block, a cypress. | Minium |
| `stamp-report-v1` | A small round temple (tholos) with a bronze bell under the dome, on a hill with olive trees and a stone road. | Green |

## 2c. Figure: the citation engine

The animated figure (`landing/scripts/mechanism/build.mjs`) keeps its own flat isometric look (v5). An engraving theme on a yellow plate was tried on 2026-10-18 and rolled back by the owner.

## 3. Old: P · Press collage (guide covers until 2026-10-18; now style N)

Old. New covers use style N (section 2b-N). Styles A, B and C in `DESIGN.md` stay for special cases (A for older images, B for small figures, C for diagrams).

**Style block P** (copy exactly):

```text
Style: black-and-white high-contrast photographic halftone collage like a 1960s newspaper print or stipple engraving, deep blacks and fine dot grain; every element, including the modern object, printed in the same grayscale halftone texture; full-bleed cinematic scene with a low horizon, no white cut-out borders, no cartoon or vector shapes; the sky is one flat saturated [FIELD] color field with a few white halftone clouds; calm, editorial, magazine cover feel.
```

**Field colors** (pick one per image; vary across a page):

| Field | Hex | Use |
|---|---|---|
| Minium orange | `#C1410B` | Default. Hero and most covers. |
| Sun yellow | `#F2C230` | Guides about money, leads, pricing |
| Sky cyan | `#2FA7E0` | Guides about tools and measurement. Not for the hero (owner's rule, 2026-10-18: no blue on the hero). |
| Parchment | `#F5EFE3` | Quiet covers; the halftone carries the image |

**Duotone variant P2** (for a strong single subject, like a bust): `the subject printed as a single-ink halftone in lapis blue #1E3A7B on a flat minium orange #C1410B field, rough risograph misregistration` — replace the last two clauses of block P.

**Style block F · Footer engraving** (wide panoramas at the bottom of a page, like an old print):

```text
Style: fine 18th-century copperplate engraving and etching, printed in one ink, deep ink #1C1712, on warm parchment paper #F5EFE3; cross-hatching, stipple and line work, paper grain visible; a few small accents in minium orange #C1410B on some roofs, one boat and the leaves of a tree; calm, detailed, an art print.
```

After you generate it: crop the empty top and the plate edges, lift the paper to white (`ffmpeg … colorlevels`), and show it with `mix-blend-mode: multiply` so the paper becomes the page color.

**Hero layout.** The hero image is full-bleed. Ask for "the upper half and the center are open sky for a headline" and put the small focal point (a lit doorway, a statue) low in the middle. The text sits in the sky in parchment color.

## 4. Prompt template

```text
[SCENE: one old thing + one modern thing + a property-management detail], [COMPOSITION: centered, low horizon, where the eye goes].
[STYLE BLOCK P with the FIELD color filled in]
Aspect ratio 16:9. No text, no letters, no numbers, no logos, no watermark, no frame.
```

Subject rules for our niche:

- One classical figure or building: a Roman statue, a bust, a temple, columns, an aqueduct.
- One modern object, old enough to be warm: a CRT computer, a rotary phone, a letterbox, a brass key, a desk lamp, a paper map.
- One property-management detail: a row of houses on the horizon, a two-flat, a porch, a door with a number plate (no digits shown).
- People only as statues. No photo-real faces.
- No screens with UI, no brand logos, no text. Put words in HTML, never in the image.

## 5. Process

For a page cover, follow section 7. This section is the general process.

1. Write the prompt from the template. One concept per image.
2. Generate with omp (rotates the logged-in Antigravity accounts; see `DESIGN.md` → Tools):

   ```sh
   printf 'generate_image:\n  enabled: true\n' > /tmp/omp-img.yml
   mkdir -p /tmp/img-<slug> && omp -p --no-session --config /tmp/omp-img.yml --auto-approve \
     --max-time 8m --model gemini-3-flash \
     "Use the generate_image tool once to create: <prompt>. Save the image into /tmp/img-<slug> as <slug>.png. Reply only with the path."
   ```

   Up to 3 in parallel work. One image takes about 1–2 minutes.
3. Look at the image. Reject it for: letters or fake text, extra fingers, a cartoon object, a white sticker edge, more than one color field. Generate again with the fix in the prompt.
4. Convert to WebP at 640, 720, 960 and 1280 px wide, and a 1200×630 JPG for OG. Put them in `landing/public/img/` and `landing/public/og/`.
5. Put a version in the file name (`hero-v3-1280.webp`). The site caches images for 30 days, so a new image under an old name stays hidden from repeat visitors.
6. Add an entry to `landing/public/img/prompts.toml`: file, prompt, model, date.
7. No visible "made with AI" label on the site (owner decision, 2026-10-18). Do not remove SynthID or C2PA marks.

## 6. Approved prompts

| Image | Prompt (scene part; add block P) | Field |
|---|---|---|
| Style test, 2026-10-18 | A vintage cathode-ray desktop computer stands in the middle of a ruined Greek temple; a marble statue of a Roman landlord stands beside it holding a big old key; a small row of suburban houses on the horizon. | Minium |
| Guide: owner leads drop | A marble statue of a Roman landlord sits alone on the wide steps of a ruined temple, holding a silent old rotary telephone in his lap; an empty brass letterbox stands on a broken column beside him; a long row of suburban houses lies far away on the low horizon. | Minium |
| Guide: owners choose with AI | An oracle scene: a vintage cathode-ray computer sits on a stone tripod altar between temple columns, thin smoke rising from it like the Oracle of Delphi; a marble statue of a homeowner stands before it holding a small model of a two-flat house in both hands. | Sun yellow |
| Guide: agencies compared | Five marble busts of different Roman men stand in a row on stone pedestals of different heights, like candidates in a contest, on a temple terrace; a large antique brass balance scale stands in front of them; a few suburban rooftops on the low horizon. | Sky cyan |
| Guide: track AI traffic | A marble statue of an ancient astronomer on a temple terrace looks through a big brass telescope at a flock of paper airplanes flying in toward the temple door from the horizon; a vintage mechanical tally counter rests on the stone balustrade. | Minium |
| Guide: AI search checklist | A temple under construction with wooden scaffolding; a marble statue of an architect stands in front holding an unrolled blueprint scroll and a brass plumb line; a vintage cathode-ray computer sits on a stonemason's workbench beside him; small houses on the low horizon. | Sun yellow |

Small brass accents (letterbox, plumb line, scale) come through in color. We keep them: they are small and warm. If an image shows more color than that, generate again.

## 7. Cover for every new page (rule since 2026-10-19)

Exception (Tao, 2026-12-02): library articles in `landing/src/content/library/` may publish without covers. The scheduled publisher uses `--no-cover`. Other guide pages still need covers.

Owner rule (Tao, 2026-10-19): every new guide gets a cover picture. New research pages get one too. Section 8 metro sub-pages and calculators do not need one. `landing/guide-covers.test.ts` fails `mise run check` when a guide in `landing/src/pages/guides/*.md` has no cover or misses a file.

Style: always **N** (section 2b-N). Not T, E, S or P.

1. **Pick the sky.** One flat color: coral `#FF6B5B`, sun yellow `#F2C230`, sky cyan `#2FA7E0` or lilac. Do not repeat the sky of the guide before it on `/guides` (see `landing/src/data/guide-covers.ts`). Money and prices: yellow is a good default.
2. **Write the scene.** One idea of the page, shown as a Roman scene. The man in the orange toga is the landlord or manager. Add one modern thing (a CRT computer, a rotary phone, a key, a letterbox) and one property detail (small tiled houses, a two-flat). No text, no logos, no brand names, no screens with UI.
3. **Generate 2 variants** with an existing N cover as the style reference (for example `brand/art/current/guide-agencies-v2.webp`, converted to PNG):

   ```sh
   mkdir -p /tmp/img-<slug> && cd /tmp/img-<slug>
   ffmpeg -loglevel error -y -i <repo>/brand/art/current/guide-agencies-v2.webp ref.png
   printf 'generate_image:\n  enabled: true\n' > /tmp/omp-img.yml
   P="Use the image /tmp/img-<slug>/ref.png as the style reference: same neo-Renaissance pop engraving (crisp engraved line work and cross-hatching like a vintage postage stamp, one flat saturated sky color with no gradient, buildings and objects recolored in a fresh pop palette of pink, coral, lilac, mint, cobalt blue and cream). New scene: <SCENE>. The sky is one flat <COLOR> field, no clouds. Aspect ratio 16:9. No text, no letters, no numbers, no logos, no watermark, no frame, no border."
   for n in a b; do
     omp -p --no-session --config /tmp/omp-img.yml --auto-approve --max-time 8m --model gemini-3-flash \
       "Use the generate_image tool once to create this image. $P Save the image into /tmp/img-<slug> as <slug>-$n.png. Reply only with the path." &
   done; wait
   ```

   One image takes 1–2 minutes. If omp fails, use `agy` (Antigravity CLI, `image-generator` subagent) with the same prompt.
4. **Look at both.** Reject: letters or fake text, extra fingers, more than one sky color, a frame, a cut-off main figure. Keep the one with the clearest single idea in the center.
5. **Export** from the repo root: `brand/cover.sh /tmp/img-<slug>/<slug>-b.png guide-<short>-v1`. It upscales ×4 (Real-ESRGAN, downloads itself to `/tmp/esrgan` when missing), writes `landing/public/img/<name>-{640,720,960,1280,1920,2560}.webp`, `landing/public/og/<name>.jpg` (1200×630) and `brand/art/current/<name>.webp`.
6. **Wire it.** Add the slug to `landing/src/data/guide-covers.ts` with `img` and `alt` (one sentence, starts "A pop engraving under a <color> sky: ..."). The Guide layout then shows the cover on top, in the `/guides` card and as the OG image.
7. **Log it.** Add a row to section 2 table (scene, sky), a row to `brand/art/current/README.md`, and an `[[image]]` entry to `landing/public/img/prompts.toml` (file, prompt, model, date).
8. **Library covers.** `tools/library/covers.sh` makes covers for library drafts by script (one variant, logged only in `landing/public/img/prompts.toml`). The night check reviews them (step 4 rules) and deletes bad ones; the script then makes them again.
9. **Check.** `mise run check` (cover test), `cd landing && bun run build`, then look at the page on stage.

**Update an image.** Never overwrite a published file: the site caches images for 30 days. Make `-v2` with steps 3–7, point `guide-covers.ts` to it, delete the old master in `brand/art/current/` and change its README row. Keep the old WebP files in `landing/public/img/` (old shares and caches may still use them).

