# Product: Exorcise Fit (working title)

## One-liner
The Sitting Demon grows while you sit. Two minutes of temple-fair moves drive it back.
Ring Fit counts your reps. We check your form.

## What it is
A mobile-first browser workout game inspired by Taiwanese temple festivals (temple-fair troupes, lion dance, palanquins, lanterns).
Open a web page, allow the camera, and train. No app install, no hardware.

## The hook: the Sitting Demon and 2-minute "exercise snacks"
Evidence base: short bouts of activity spread through the day ("exercise snacks") improve fitness in inactive adults (2026 meta-analysis, British Journal of Sports Medicine); office workers prefer them to long workouts.
- **Sitting Demon (boss)**: during the user's own work hours (user sets them, e.g. 9:00–18:00), it grows the longer it has been since the user's last session with us. Outside work hours and on days off it does not grow.
- **Temple Fair Map (the snack, played like levels)**: the theme is a temple fair (not a procession). The entry screen is the Temple Fair Map with 3 stops climbing from bottom to top, one demon per stop; the last stop is the boss.
  - Stop 1, **Temple Plaza** — **Sitting Demon**: palanquin squats only, about 1 minute, doubles as the tutorial.
  - Stop 2, **Troupe Ground** — **Phone-Scroll Demon**: palanquin squats + Song Jiang horse stance punches, about 1.5 minutes.
  - Stop 3, **Lion Dance Stage** — **Night-Owl Boss**: three moves (squats → punches → lion dance lateral steps; if lion steps are disabled: squats → punches → squats), about 2 minutes. This is the original "2-minute exorcism".
  - If punch detection proves unreliable, punches are replaced everywhere by a sumo squat hold (hips and knees only).
  - Clearing a stop unlocks the next one immediately (no waiting for the next day), so a judge can clear the whole map in one sitting. A stop is cleared only when every segment counted at least one move. The map doubles as the stamp book: each stop's first clear adds its stamp (gong, drum, lion head); clearing all three shows a map-cleared screen. Progress lives only in the browser (localStorage). Stops can be replayed.
  - Stops are described by configuration data (place, demon, background, move order, seconds per segment); all stops share one session flow.
  - The growing Sitting Demon still shows on the map; every finished stop pushes it back.
  - "Stop" is the word for a point on this map. "Station" stays reserved for the 15-minute weekend sessions.
  - Art: finished AI-generated art lives outside the repository in `../美術/`, with generation records in `../美術/AI生成紀錄/`. Used files are copied and compressed into `public/art/`; the records are summarised in `docs/art-sources.md`, which the submission write-up cites.
  - Spec: `.kiro/specs/exorcism-snack/`.
- **"I just moved" button**: if the user walked or climbed stairs on their own, one tap shrinks the demon. We never accuse the user of sitting when we cannot know.
- Honest wording: the web app cannot read Apple Health or sensors. The demon shows "time since you last moved with us", never "your measured sitting time".
- Reminders: optional web push (iPhone requires adding to Home Screen), only inside work hours, few per day, off by default.
- The 15-minute full station stays as a longer "weekend session". The one-time demon scan (which imps cling to your squat) is an optional extra, not the main hook.
- Future (native app): read Apple Health / Apple Watch stand data so the demon reflects real sitting time.

## Core experience
The core is a single-player daily workout: open the page, follow the coach for about 15 minutes, get honest form feedback. Everything else builds on that.

- **Coach**: an original temple-troupe master character who gives verbal cues, demonstrates, and gives one clear judgment after every set
  (e.g. "12 reps, 3 with knees caving in — widen your stance next set"). A coach, not a dashboard.
- **Form quality is the game mechanic**: a bad rep (knees caving in, not deep enough) summons a small demon that clings to the player.
  Correcting the form "converts" the demon, and it joins the player's troupe behind them. The longer you train, the bigger your troupe.
- **Synchronized palanquin (add-on, built after the single-player game works)**: several players on different devices carry one shared palanquin.
  It only moves forward when everyone squats and stands up together. Out of sync → the palanquin tilts and demons attack.
- **Icons, not characters**: "Thousand-Mile Eye" icon lights up when the camera sees you; "Wind-Following Ear" icon lights up when the microphone hears the group shout. They never speak or act.

## Moves (beginner first)
| Temple scene | Exercise | Camera checks |
|---|---|---|
| Troupe warm-up march | March in place (warm-up) | knee height, rhythm |
| Carrying the palanquin | Bodyweight squat | knees caving in, depth |
| Holding the palanquin | Sumo squat hold | hold time, knees caving in |
| Song Jiang troupe | Horse stance + diagonal punches | stance stays low, arm extends |
| Lion dance steps | Low lateral steps | stays low while moving |
| Lion dance "plucking the green" | Reach-up on toes (beginner) / squat jump (opt-in) | full squat before extension, soft landing |
| Cool-down | Standing stretches | timer only |

Session structure is always warm-up → main sets → cool-down. Each session is one "station" on a temple-fair map (e.g. temple plaza → troupe ground → lion dance stage → night market); difficulty increases gradually across stations. The theme is the temple fair as a whole, not a specific religious procession or deity.

## Non-negotiable principles
1. **Privacy**: camera frames never leave the device. No upload, no recording. Multiplayer sends only small events (phase, timestamp, score).
   Microphone: detect loudness only, never speech recognition (browser speech recognition sends audio to a server).
2. **Respect for religion and culture**: Mazu (the goddess) never appears as a character. No "good brothers" / Ghost Month spirits — all demons are original.
   No real ritual objects used as game mechanics (no divination blocks). No real temple names or logos. Describe it as "inspired by Taiwanese temple festival culture".
3. **Safety**: only ask for depth the user can control. Jumping moves are opt-in. Wording is "form reminders", never "correction" or medical claims.
4. **A companion, never a jailer**: the product supports and records the user's healthy habits; it never forces them. No locking the phone or the app until a session is done, no guilt messages, no punishment for stopping early or skipping days, no streak-loss penalties, no pushy notifications. The user can stop at any moment, and whatever they did is saved and acknowledged. Tone of every message: encouraging, like a friend.
   Inside a Stop the Apprentice has 5 HP and can be knocked out ("K.O.!") by uncountered projectiles or by standing still; the card then offers "Try again" or "Back to map", with no blame words ("weak", "failed"). The Stop is simply not cleared yet; nothing already earned is taken away.
5. **Plain language**: coach cues describe the outcome ("push the floor apart with your feet"), not anatomy ("activate your glute medius").

## Target users
Primary: adults who want a fun home workout with real form feedback; families in different cities training together.
Future: an older-adult version (gentler moves, chair sit-to-stand tracking).

## Competition context
Kiroween 2026 hackathon, Costume Contest category. Submission deadline: December 4, 2026, 2:00 pm Pacific Time.
