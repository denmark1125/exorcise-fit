# Art sources

All art in this project is original and was AI-generated for this project. No copyrighted music and no third-party art is used. The generation records are kept by the project owner outside the repository, in `美術/AI生成紀錄/`, and are summarised here. Compressed copies of the source images are produced by `scripts/prepare-art.mjs` into `public/art/`.

Image generation tool for every file: Codex CLI built-in `image_generation`. Records 01 to 03 name version 0.164.0; records 06 to 12 name version 0.167.2 and say Claude Code called it. Records 04, 05 and 13 give no version, so it is "not recorded" there.

## Files

| Public file (`public/art/`) | Source file (`美術/`) | What it shows | How it was made | Record |
|---|---|---|---|---|
| `coach.webp` | `coach_cut.png` (from `coach_v1.png`) | The troupe master (Coach): original temple-troupe martial arts master in a horse stance | Codex CLI 0.164.0 `image_generation`, 2026-11-04. Background removed locally with rembg, model `isnet-general-use`, 2026-11-04 | `01_陣頭師傅_prompt.txt` |
| `demon_knee.webp` | `demon_knee_v3_cut.png` (from `demon_knee_v3.png`) | Knee-Pinching Imp alone, full body, arms out with open clothespin hands; no human legs | Codex CLI 0.167.2 `image_generation` (called by Claude Code), 2026-11-21, with `demon_knee_v2.png` as character reference. Background removed locally with rembg, model `isnet-general-use`, 2026-11-21 | `14_綁腿小妖_單獨版_prompt.txt` |
| `demon_sitting.webp` | `demon_sitting_cut.png` (from `demon_sitting_v1.png`) | Sitting Demon: sluggish paper demon grown into an office chair | Codex CLI 0.167.2 `image_generation` (called by Claude Code), 2026-11-19, with `coach_v1.png` and `demon_knee_v2.png` as style references. Background removed locally with rembg, model `isnet-general-use`, 2026-11-19 (owner-supplied) | `06_久坐妖_prompt.txt` |
| `demon_phone.webp` | `demon_phone_cut.png` (from `demon_phone_v1.png`) | Phone-Scroll Demon: hunched long-necked demon staring at a blank glowing slab | Same tool, date and references as `demon_sitting`. Background removed locally with rembg, model `isnet-general-use`, 2026-11-19 (owner-supplied) | `07_滑手機妖_prompt.txt` |
| `demon_nightowl_boss.webp` | `demon_nightowl_boss_cut.png` (from `demon_nightowl_boss_v1.png`) | Night-Owl Boss: final boss, a tall demon king in a starry robe holding a giant tea cup | Same tool, date and references as `demon_sitting`. Background removed locally with rembg, model `isnet-general-use`, 2026-11-19 (owner-supplied) | `08_熬夜魔王_prompt.txt` |
| `demon_shallow.webp` | `demon_shallow_cut.png` (from `demon_shallow_v1.png`) | Shallow Imp: orange paper imp pushing up on a person's hips so they cannot squat low | Same tool, date and references as `demon_sitting`. Background removed locally with rembg, model `isnet-general-use`, 2026-11-19 (owner-supplied) | `09_蹲不夠小妖_prompt.txt` |
| `player_stand.webp`, `player_squat.webp`, `player_sumo.webp` | `player_stand_cut.png`, `player_squat_cut.png`, `player_sumo_cut.png` (from `player_sheet_v1.png`) | The Apprentice (player figure): a young temple-troupe apprentice standing, in a deep squat, and in a sumo stance hold | Codex CLI 0.167.2 `image_generation` (called by Claude Code), 2026-11-24, with `coach_v1.png` as art-style and costume reference. Background removed locally with rembg, model `isnet-general-use`, 2026-11-24, then cut into three files along transparent columns; `scripts/prepare-art.mjs` scales all three by one factor so the feet stay aligned | `15_玩家人偶_小驅鬼師_prompt.txt` |
| `fx_lion_blast.webp`, `fx_hit_spark.webp`, `fx_slash.webp` | `fx_lion_blast.png`, `fx_hit_spark.png`, `fx_slash.png` (from `fx_sheet_v1.png`) | Effects: a golden lion-dance-style energy blast (the special move "Lion Burst"), an impact spark burst with red firecracker-paper confetti, a crescent slash of light | Codex CLI 0.167.2 `image_generation` (called by Claude Code), 2026-11-26, with `coach_v1.png` as art-style reference. Brightness turned into transparency (glow effects) and cut into three files | `16_特效與飛行道具_prompt.txt` |
| `proj_cushion.webp`, `proj_bubble.webp`, `proj_feather.webp` | `proj_cushion.png`, `proj_bubble.png`, `proj_feather.png` (from `projectiles_v1.png`) | Demon projectiles: a spinning office-chair cushion (Sitting Demon), a red notification bubble (Phone-Scroll Demon), a glowing night-owl feather (Night-Owl Boss) | Codex CLI 0.167.2 `image_generation` (called by Claude Code), 2026-11-26. Background removed locally with rembg, model `isnet-general-use`, 2026-11-26, and cut into three files | `16_特效與飛行道具_prompt.txt` |
| `palanquin.webp` | `palanquin_cut.png` (from `palanquin_v1.png`) | Front view of an empty Taiwanese festival sedan chair (palanquin) with a long carrying pole; no deity, no religious symbols, no text | Original image generated on 2026-11-27 with the image-generation tool in OpenAI Codex CLI, from our own prompt, using our own player art only as a style reference. Background removed with rembg (`isnet-general-use`). Prompt kept in the owner's art records | `17_扛轎_prompt.txt` |
| `bg_plaza.webp` | `bg_plaza_v1.png` | Background: temple plaza at night, empty centre | Codex CLI `image_generation` (version not recorded), 2026-11-04, with `home_bg_v1.png` as scene reference | `05_背景層_prompt.txt` |
| `bg_troupe.webp` | `bg_troupe_v1.png` | Background: troupe practice ground at night | Codex CLI 0.167.2 `image_generation` (called by Claude Code), 2026-11-19, with `bg_plaza_v1.png` as reference | `11_陣頭場背景_prompt.txt` |
| `bg_lionstage.webp` | `bg_lionstage_v1.png` | Background: lion dance stage at night | Same tool, date and reference as `bg_troupe` | `12_舞獅台背景_prompt.txt` |
| `bg_fairmap.webp` | `bg_fairmap_v1.png` | Background: temple fair map on an old scroll with three empty station markers | Codex CLI 0.167.2 `image_generation` (called by Claude Code), 2026-11-19, with `bg_plaza_v1.png` as style and lighting reference | `10_廟會地圖_prompt.txt` |
| `stamp_gong.webp` | `stamps_v2.png` (left stamp) | Gong stamp, red ink | Codex CLI `image_generation` (version not recorded), 2026-11-19, called by Claude Code. Cut apart from `stamps_v2.png` and paper removed by `scripts/prepare-art.mjs` | `13_三顆章_prompt.txt` |
| `stamp_drum.webp` | `stamps_v2.png` (middle stamp) | Temple-fair war drum stamp, red ink | Same as `stamp_gong` | `13_三顆章_prompt.txt` |
| `stamp_lion.webp` | `stamps_v2.png` (right stamp) | Lion dance head stamp, red ink | Same as `stamp_gong` | `13_三顆章_prompt.txt` |
| `favicon.ico` (`public/`) | `public/art/stamp_lion.webp` | The lion stamp as the site icon | Made from `stamp_lion.webp`; lines thickened and placed on a red disc by the owner, 2026-11-29 | — |

Not used in `public/art/`: `demon_knee_v1.png` (rejected, record 02), `demon_knee_v2.png` / `demon_knee_v2_cut.png` (record 03; replaced on 2026-11-21 by v3, record 14, because the v2 imp is attached to a person's trouser legs and shoes, which looked like cut-off feet on the game screen; v2 stays the character reference), `home_bg_v1.png` (record 04, not in the 13 files) and `stamps_v1.png` (rejected, record 13).

## Prompts

Prompts are copied verbatim from the records. The notes in each section are translated from the Chinese records.

### 01 Coach (`coach_v1.png`)

Tool: Codex CLI 0.164.0 `image_generation`, 2026-11-04. Result: 1199×1312, generated 2026-11-04 12:58. Note: the first `codex exec` run hung because stdin was left open; it worked when rerun with `</dev/null` (about 3 minutes). Decision: not stated explicitly; the file is used.

```
Generate one image and save it as ./coach_v1.png in the current directory.
A polished, high-quality game character illustration, portrait orientation, full body.
Character: an ORIGINAL Taiwanese temple-troupe martial arts master, about 60 years old, energetic and sturdy, strict expression with a hint of a smile.
Outfit: red headband, black kung-fu style short jacket, red cloth sash at the waist, holding a small triangular command flag (the flag has NO text, NO real temple names or logos).
Pose: low horse stance, one hand pointing forward as if coaching students.
Style: high-end fantasy game key art, detailed lighting and fabric texture, warm lantern light from the side, subtle East Asian ink-brush touches. Original design, not imitating any existing game or franchise.
Background: plain dark background so it can be cut out later.
Do not depict any deity, real temple name, text, or logo.
```

### 03 Knee-Pinching Imp v2 (`demon_knee_v2.png`)

Tool: Codex CLI 0.164.0 `image_generation`, 2026-11-04, with `coach_v1.png` attached as style reference. Result: 1199×1312, generated 2026-11-04 about 15:1x. Decision: the owner said it was fine and cute; adopted as the baseline style for the small demons. Version v1 (record 02) was rejected because its green round body, single big eye and small horns resembled an existing animated film character; v2 was made to avoid that.

```
Generate one image and save it as ./demon_knee_v2.png in the current directory.
Use the attached image ONLY as a style reference (same painterly realism, warm side lantern light, plain dark background, same texture detail). Do not copy the man.
Subject: an ORIGINAL small mischievous imp for a fitness game, the "Knee-Pinching Imp". It must NOT resemble any existing cartoon character: it has TWO small narrow sly eyes (never one eye), no horns.
Design: a lanky, wiry little creature about knee-height, inspired by Taiwanese temple-festival motifs: its body looks like it is made of folded dark-indigo paper with faded gold paper-cut patterns, long noodle-thin arms ending in clothespin-like pincer hands, a pointed long nose, two long tasseled ears like lantern tassels, a sly smug grin with small teeth.
Action: it is clinging between a pair of legs in black kung-fu trousers (show only the lower body, cropped at the thighs), its pincer hands squeezing both knees inward.
Mood: naughty and funny, NOT scary, NOT a ghost, NOT a spirit of the dead, no blood, no horror.
Style: high-end fantasy game key art. Original design, not imitating any existing game, film or franchise.
Composition: portrait orientation, plain dark background so it can be cut out later. No text, no logo.
```

### 05 Plaza background (`bg_plaza_v1.png`)

Tool: Codex CLI `image_generation`, 2026-11-04, with `home_bg_v1.png` attached as scene reference. Result file and adopted decision: not recorded in the record (the file is used).

```
Generate one image in portrait orientation (1024x1536) and save it as ./bg_plaza_v1.png in the current directory.
A BACKGROUND LAYER for a mobile game screen, based on the scene in the attached image, but:
- NO people, NO characters, NO signboards, NO plaques, NO buttons, NO frames, NO paper strips, NO text of any kind.
- Only the environment: a Taiwanese temple plaza at night (original, not a real temple), curved roof ridges with colorful cut-porcelain floral decorations, red pillars, a bronze incense burner with thin smoke, potted flowers, stone paving, and a string of red silk lanterns with gold caps arcing across the top edge.
- Painted in a stylized hand-painted game-art look (slightly simplified shapes, soft brush texture), less photographic than the reference, so characters placed on top stand out.
- Lower contrast and slightly darker overall, gentle depth-of-field blur on the far building, the centre of the plaza open and empty for a character to stand on, the bottom 30% dark and calm for UI.
No deity figures, no real temple names, no logos, no text.
```

### 06 Sitting Demon (`demon_sitting_v1.png`)

Tool: Codex CLI 0.167.2 `image_generation`, 2026-11-19, called by Claude Code; references `coach_v1.png` and `demon_knee_v2.png`. Result: 1024×1536. Decision: adopted on 2026-11-19. An old-poster retro style was also tried; the owner chose the original version as the best looking. The same note applies to records 07 to 12.

```
Generate one image in portrait orientation (1024x1536) and save it as ./demon_sitting_v1.png in the current directory.
Use the attached images ONLY as style reference: same painterly realism, warm red-lantern side light, soft rim light, rich texture detail, subtle East Asian ink-brush touches. The imp's folded indigo-paper body with faded gold paper-cut patterns defines how all creatures in this game look. Do not copy the man. Rules: ORIGINAL design, not imitating any existing game, film or franchise; NO text, letters, numbers or logos; no deities; no real temple names; NOT a ghost or spirit of the dead; naughty and funny, never scary, no blood, no horror. High-end fantasy game key art.
Subject: the Sitting Demon, an ORIGINAL chubby, sluggish demon that has grown into an old office chair: a soft slumped body made of folded paper in dusty mustard and gold with paper-cut patterns, the chair's rolling base as its legs, two heavy-lidded sleepy eyes, a lazy smug smile, a cushion-like belly, a tangle of cables trailing behind like a tail, arms crossed comfortably. It looks like it never wants to stand up.
Composition: full body, centered, plain dark background so it can be cut out later.
```

### 07 Phone-Scroll Demon (`demon_phone_v1.png`)

Tool, date and references as in 06. Result: 1024×1536. Decision: adopted 2026-11-19.

```
Generate one image in portrait orientation (1024x1536) and save it as ./demon_phone_v1.png in the current directory.
Use the attached images ONLY as style reference: same painterly realism, warm red-lantern side light, soft rim light, rich texture detail, subtle East Asian ink-brush touches. The imp's folded indigo-paper body with faded gold paper-cut patterns defines how all creatures in this game look. Do not copy the man. Rules: ORIGINAL design, not imitating any existing game, film or franchise; NO text, letters, numbers or logos; no deities; no real temple names; NOT a ghost or spirit of the dead; naughty and funny, never scary, no blood, no horror. High-end fantasy game key art.
Subject: the Phone-Scroll Demon, an ORIGINAL thin hunched demon with a very long neck bent forward like a question mark, folded paper body in teal and indigo with gold paper-cut patterns, two narrow eyes lit by a cold blue glow, long fingers stuck to a glowing blank rectangular slab (no screen content, no brand, no logo). Badly slouched posture, looks hypnotized and silly.
Composition: full body, centered, plain dark background so it can be cut out later.
```

### 08 Night-Owl Boss (`demon_nightowl_boss_v1.png`)

Tool, date and references as in 06. Result: 1024×1536. Decision: adopted 2026-11-19.

```
Generate one image in portrait orientation (1024x1536) and save it as ./demon_nightowl_boss_v1.png in the current directory.
Use the attached images ONLY as style reference: same painterly realism, warm red-lantern side light, soft rim light, rich texture detail, subtle East Asian ink-brush touches. The imp's folded indigo-paper body with faded gold paper-cut patterns defines how all creatures in this game look. Do not copy the man. Rules: ORIGINAL design, not imitating any existing game, film or franchise; NO text, letters, numbers or logos; no deities; no real temple names; NOT a ghost or spirit of the dead; naughty and funny, never scary, no blood, no horror. High-end fantasy game key art.
Subject: the Night-Owl Boss, the final boss, bigger and more imposing but still funny: an ORIGINAL tall demon king in a long robe patterned like a starry night sky (deep purple and black, gold paper-cut stars), dark baggy circles under two wide tired cartoonish eyes, messy hair, a crown made of tangled lantern strings and small brass alarm bells, holding a giant steaming tea cup like a scepter. Grand theatrical pose like a temple-fair opera villain.
Composition: full body, centered, plain dark background so it can be cut out later.
```

### 09 Shallow Imp (`demon_shallow_v1.png`)

Tool, date and references as in 06. Result: 1024×1536. Decision: adopted 2026-11-19.

```
Generate one image in portrait orientation (1024x1536) and save it as ./demon_shallow_v1.png in the current directory.
Use the attached images ONLY as style reference: same painterly realism, warm red-lantern side light, soft rim light, rich texture detail, subtle East Asian ink-brush touches. The imp's folded indigo-paper body with faded gold paper-cut patterns defines how all creatures in this game look. Do not copy the man. Rules: ORIGINAL design, not imitating any existing game, film or franchise; NO text, letters, numbers or logos; no deities; no real temple names; NOT a ghost or spirit of the dead; naughty and funny, never scary, no blood, no horror. High-end fantasy game key art.
Subject: the Shallow Imp, same creature family and same knee-height size as the attached imp, but with a bright orange folded-paper body. It crouches under a pair of legs in black kung-fu trousers (show only the lower body, cropped at the waist) and pushes UP on the person's hips with both hands so they cannot squat low. Puffed cheeks, two small round stubborn eyes, a cheeky grin. Must not resemble any existing cartoon character.
Composition: plain dark background so it can be cut out later.
```

### 10 Temple Fair Map (`bg_fairmap_v1.png`)

Tool: Codex CLI 0.167.2 `image_generation`, 2026-11-19, called by Claude Code; reference `bg_plaza_v1.png`. Result: 1024×1536. Decision: adopted 2026-11-19.

```
Generate one image in portrait orientation (1024x1536) and save it as ./bg_fairmap_v1.png in the current directory.
Use the attached image ONLY as style and lighting reference.
A full-screen background for a mobile game: the Temple Fair Map, an illustrated map painted on an old warm-toned scroll, seen from above at a slight angle. A winding lantern-lit path climbs from the bottom to the top through a Taiwanese temple fair at night (original, not a real temple). Along the path are THREE empty round station markers with gold rims and empty centers: bottom = temple plaza, middle = troupe practice ground, top = lion dance stage. Small stalls, red lanterns and incense haze along the way. No people, no deities, no text, no letters, no numbers, no logos. Keep the bottom 25% calm and dark for buttons.
```

### 11 Troupe practice ground (`bg_troupe_v1.png`)

Tool: Codex CLI 0.167.2 `image_generation`, 2026-11-19, called by Claude Code; reference `bg_plaza_v1.png`. Result: 1024×1536. Decision: adopted 2026-11-19.

```
Generate one image in portrait orientation (1024x1536) and save it as ./bg_troupe_v1.png in the current directory.
A BACKGROUND LAYER for a mobile game screen, matching the attached background exactly in style, brush texture, lighting and darkness.
Scene: a troupe practice ground at a Taiwanese temple fair at night (original): a packed-earth yard, wooden weapon racks with plain wooden staffs, red silk lanterns with gold caps overhead, drums at the side. NO people, NO characters, NO frames, NO text of any kind, no deities, no logos. Centre open and empty for a character to stand on, bottom 30% dark and calm for UI.
```

### 12 Lion dance stage (`bg_lionstage_v1.png`)

Tool: Codex CLI 0.167.2 `image_generation`, 2026-11-19, called by Claude Code; reference `bg_plaza_v1.png`. Result: 1024×1536. Decision: adopted 2026-11-19.

```
Generate one image in portrait orientation (1024x1536) and save it as ./bg_lionstage_v1.png in the current directory.
A BACKGROUND LAYER for a mobile game screen, matching the attached background exactly in style, brush texture, lighting and darkness.
Scene: a lion dance stage at a Taiwanese temple fair at night (original): a low wooden stage with red drapes, tall wooden poles at the back, festive red lanterns, gentle smoke and confetti in the air. NO people, NO lion costumes, NO characters, NO frames, NO text of any kind, no deities, no logos. Centre open and empty for a character to stand on, bottom 30% dark and calm for UI.
```

### 13 Three stamps (`stamps_v2.png`)

Tool: Codex CLI `image_generation` (version not recorded), 2026-11-19, called by Claude Code. Version 1 (`stamps_v1.png`) was rejected: the middle crossed staffs looked like a red cross mark (an error sign). Version 2 was generated with `stamps_v1.png` attached as a reference and adopted on 2026-11-19 (gong, drum, lion). Result: 1536×1024. Only the v2 prompt is reproduced.

```
Generate one image in landscape orientation (1536x1024) and save it as ./stamps_v2.png in the current directory.
Three round stamp marks side by side on plain warm aged paper, like red-ink temple-fair souvenir stamps with slightly uneven ink texture, evenly spaced with space between them so they can be cut apart. Each stamp is a simple icon with NO text, NO characters, NO letters: left = a gong, middle = a large round temple-fair war drum on a wooden stand, seen from the front (NOT crossed sticks, NOT an X shape), right = a lion dance head. The same red ink colour for all three. Original designs, no logos.
Match the attached stamps exactly in ink colour, ink texture, line weight and paper; keep the gong and lion head stamps the same.
```

### 14 Knee-Pinching Imp alone (`demon_knee_v3.png`)
Tool: Codex CLI 0.167.2 `image_generation`, 2026-11-21, called by Claude Code, with `demon_knee_v2.png` attached as the character reference. Reason: the v2 imp is joined to a person's trouser legs and shoes, which looked like cut-off feet on the game screen; the owner pointed this out when reviewing the UI mockup on 2026-11-21. Result: 1199×1312. Background removed with the rembg Python API, `new_session('isnet-general-use')`, giving `demon_knee_v3_cut.png` (bounding box 62,126 to 1136,1188, no edge touched). Decision: adopted on 2026-11-21 (the owner said it was perfect).
```
Generate one image and save it as ./demon_knee_v3.png in the current directory. Use the attached image as the character reference: draw the SAME Knee-Pinching Imp (same folded dark-indigo paper body with faded gold paper-cut patterns, two narrow sly eyes, pointed long nose, two long tasseled ears with red tassels, sly grin with small teeth, noodle-thin arms ending in wooden clothespin pincer hands, thin legs). Same painterly realism and warm side lantern light. CHANGE: show the imp ALONE, full body, nothing cropped, with NO human legs, no trousers, no shoes. Pose: standing on its thin legs, both arms stretched out sideways with the clothespin hands open, as if about to pinch two knees together. Leave generous empty margin on all sides so no part touches the edge. Plain flat dark background (#1a1a1a) so it can be cut out. Portrait orientation. No text, no logo.
```
### 15 The Apprentice, player figure (`player_sheet_v1.png`)
Tool: Codex CLI 0.167.2 `image_generation`, 2026-11-24, called by Claude Code, with `coach_v1.png` attached as the art-style and costume reference. Reason: after a hands-on test on 2026-11-24 the owner said it did not feel like a game; he wanted a game character on screen instead of the real camera image, as in console fitness games. Result: 1536×1024. Background removed with rembg `new_session('isnet-general-use')` and cut along transparent columns into `player_stand_cut.png` (374×902), `player_squat_cut.png` (420×598) and `player_sumo_cut.png` (607×667); in the source the feet of all three are at y ≈ 943–948, same scale, so they can be bottom-aligned. Decision: adopted on 2026-11-24 (the owner agreed with the mockup direction and chose 2D art that follows the squat depth continuously; 3D is left for after the contest).
```
Generate one image and save it as ./player_sheet_v1.png in the current directory. Use the attached image ONLY as the art-style and costume reference (same painterly realism, warm side lantern light, black kung-fu jacket with frog buttons, red sash, red headband, baggy black trousers, cloth shoes). Draw a NEW character: a young apprentice (about 20 years old, friendly determined face, short black hair, red headband), gender-neutral look, NOT the old man, no flag. Show the SAME apprentice THREE times side by side in one wide landscape image, full body, identical costume and proportions, each facing the viewer: (1) LEFT: standing upright, relaxed, fists at hips; (2) MIDDLE: deep bodyweight squat, thighs near parallel, knees pushed outward over toes, arms stretched forward for balance; (3) RIGHT: sumo stance hold, feet very wide, toes out, knees out, hips low, hands on thighs. All three standing on the same baseline, same scale, generous empty space between and around them so nothing overlaps or touches the edge. Plain flat dark background (#1a1a1a) so it can be cut out. No text, no logo, no talismans, no religious symbols.
```
### 16 Effects and projectiles (`fx_sheet_v1.png`, `projectiles_v1.png`)
Tool: Codex CLI 0.167.2 `image_generation`, 2026-11-26, called by Claude Code; the effects sheet had `coach_v1.png` attached as the art-style reference. Reason: the owner asked on 2026-11-26 for the screen to feel as exciting as a fighting game (move effects, livelier enemies), with a special move and demon attacks. Processing: the effects had their brightness turned into transparency (glow sprites) and were cut into `fx_lion_blast.png`, `fx_hit_spark.png`, `fx_slash.png`; the projectiles had their background removed with rembg `isnet-general-use` and were cut into `proj_cushion.png`, `proj_bubble.png`, `proj_feather.png`. Decision: pending in the record (preview `preview_fx.jpg`); the owner asked for the files to be used on 2026-11-26.
```
Generate one image and save it as ./fx_sheet_v1.png in the current directory. Use the attached image ONLY as the painterly art-style and warm lantern lighting reference. Draw THREE separate game visual-effect sprites side by side in one wide landscape image, each isolated with generous empty space around it, nothing touching the edges or each other, on a plain flat pure black background (#000000) so they can be cut out: (1) LEFT: a glowing golden-orange lion-dance-style lion head made of swirling energy and flame (a martial-arts energy blast flying to the right, with a fiery comet trail behind it), festive Taiwanese lion dance look, NOT a real temple deity; (2) MIDDLE: an impact hit spark burst: a bright white-gold starburst core with sharp radiating spikes, gold sparks and small red firecracker-paper confetti pieces flying outward; (3) RIGHT: a curved crescent sword-slash arc of white-gold light with a soft glow. Painterly but bold, high contrast, game-ready. No text, no logo, no talismans, no religious symbols.
```
```
Generate one image and save it as ./projectiles_v1.png in the current directory. Painterly realism with warm lantern light, consistent with a Taiwanese temple-fair fantasy game. Draw THREE separate small thrown projectiles side by side in one wide landscape image, each isolated with generous empty space around it, nothing touching edges or each other, on a plain flat pure black background (#000000) so they can be cut out: (1) LEFT: a plump dark-purple office chair cushion with faded gold paper-cut pattern, slightly squashed, spinning, with a small motion trail; (2) MIDDLE: a glowing red round notification bubble with a white dot-dot-dot inside, a little evil grin, with a pink glow trail; (3) RIGHT: a dark-indigo night-owl feather glowing with sleepy blue moonlight and tiny star sparkles. No text characters, no logo, no religious symbols.
```
## Culture check

Rules every image had to follow, and which the prompts above state:

- Original characters only. No existing game, film or franchise is imitated (the first Knee-Pinching Imp was rejected for this reason).
- No deities.
- No real temples. Every temple scene is invented.
- No logos, no text, no letters, no numbers in any image.
- Creatures are funny, never scary: not ghosts or spirits of the dead, no blood, no horror.

Owner visual check: PENDING (date to be filled in by the owner)
