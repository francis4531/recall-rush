# Road to May

An RPG study game for a 2026-27 high school course load: AP Calculus AB, AP Biology, Physics (H), AP Microeconomics, AP US Government, AP Cybersecurity and AP Literature. 383 cards and 16 order puzzles.

- **Cash Run (home screen, Gimkit-style):** answer to earn cash, spend it in a shop on four 10-level upgrades (money per question, streak bonus, multiplier, insurance) and power-ups (mini bonus, mega bonus, shield, discounter). Modes: Beat the clock (7 min), Race to $1M, Blitz (3 min). Missed questions come back within three turns. Your rival is your best run on the same set; a ghost line shows if you're ahead or behind. Correct answers earn coins for avatars and themes in the Locker.
- **Map:** a 3D world (three.js) with one floating island per subject. Pillars grow as units are captured, guardian blobs sit on unfinished zones, red rings mark zones under attack, and each AP exam is a tower with its countdown. Drag to turn, scroll to zoom, click to fight. "Show as list" gives the flat version, which also loads automatically if 3D isn't available. Each subject is a region, each unit a zone held by a guardian, and each AP exam a boss with a live countdown to the real date.
- **Battles:** answers are attacks. Fast recall crits, combos stack, misses cost a heart. Formats rotate: recall then pick, type it from memory, true or false, match the pairs, put it in order. New cards are shown first, then recalled a few steps later.
- **Binder:** every card is collectible and ranks up Common, Uncommon, Rare, Epic, Legendary as it is recalled on schedule. A miss drops it back to Common.
- **Territory:** when cards come due (spaced repetition), their zones come under attack and the map asks you to defend.
- **Daily Sphinx:** one mixed puzzle per day for the streak.
- **Ghost races:** 60 seconds of true or false against your own personal best. No leaderboards, only your past self.
- **Trials:** timed practice tests from `quizzes.js`, results at the end.
- **Rewards:** a parent sets real rewards for levels, streaks, Legendary cards or conquering a region.

## Deploy on Netlify

1. Unzip this folder.
2. Go to https://app.netlify.com/drop and drag the whole `recall-rush` folder onto the page.
3. Netlify gives you a URL. Open it on the student's phone or laptop and add it to the home screen.

To update later: in your Netlify site, open **Deploys** and drag the updated folder onto the deploy area. Progress is not affected by deploys.

No build step, no server, no accounts. `netlify.toml` tells browsers to always fetch fresh files, so new cards appear right after a deploy.

## Where progress is saved

Progress is saved in the browser on each device (localStorage). It is not sent anywhere.

- To move progress to another device, or to check it from yours: **Settings, Download backup**, then **Restore from file** on the other device.
- Clearing the browser's site data erases progress, so download a backup now and then.

## Files

| File | What it holds |
| --- | --- |
| `index.html` | Page layout and styles |
| `app.js` | Game logic, spaced repetition, reports, backup |
| `decks/*.js` | One file of cards per subject |
| `quizzes.js` | Trials (practice tests) and when each one opens |
| `map3d.js` | The 3D world map |
| `sequences.js` | "Put it in order" puzzles |

## Adding cards

Each card in `decks/<subject>.js` is one line:

```
["c59", 5, "Logs", "Question text", "Correct answer", ["Wrong 1", "Wrong 2", "Wrong 3"], "Why the answer is right"]
```

- The first value is a permanent id. Use a new one; never reuse or renumber an id, since progress is saved against it.
- The second value is the unit number, from the `units` list at the top of that file.
- Add a new unit by adding it to `units`.

## Adding a monthly quiz or test

Open `quizzes.js` and copy an entry. Give it a new `id`, a `title`, the date it `opens` (YYYY-MM-DD) and `minutes`. Either list exact card ids in `cards`, or draw random cards with `pick`:

```
{ id: "t-2027-02", title: "February check-in", opens: "2027-02-01", minutes: 20,
  pick: [ {s: "calc", u: [5], n: 8}, {s: "gov", u: [1, 2], n: 10} ] }
```

Subject keys: `calc`, `bio`, `phys`, `econ`, `gov`, `cyber`, `lit`.

## Adding an order puzzle

Open `sequences.js` and add `{id, s, u, title, steps: [...]}` with the steps in the correct order and a new id.

## How the learning works

- Recall first: choices stay hidden for 2 seconds, and typed answers deal 1.5x damage, so the answer comes from memory.
- Spaced repetition: right answers push a card out 1, 2, 4, 8, then 16 days; a miss brings it back today. Due cards are the raids.
- Interleaving: raids, the Daily Sphinx and bosses mix topics; bosses draw from your weakest topics.
- Progress from Recall Rush v1 carries over (same storage key and card ids).

## Sources and assumptions

- AP exam dates: College Board 2027 AP Exam Schedule. Biology May 3; Government and Microeconomics May 4; Cybersecurity, Literature and Physics 1 May 5; Calculus AB May 10.
- AP Government cards follow the College Board course framework, including the four foundational documents added for 2026-27. Replace or re-tag them when the school syllabus arrives.
- AP Literature follows Ms. Coker's 2025-26 syllabus.
- AP Cybersecurity assumes Units 1 to 3 in fall and Units 4 to 5 in spring.
- Microeconomics only; add a macro deck if the student takes AP Macroeconomics (May 7, 2027).
