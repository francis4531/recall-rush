# Recall Rush

A recall practice game for a 2026-27 high school course load: AP Calculus AB, AP Biology, Physics (H), AP Microeconomics, AP US Government, AP Cybersecurity and AP Literature. 383 cards, unit quizzes, timed practice tests, exam countdowns and a progress report.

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
| `quizzes.js` | Practice tests and when each one opens |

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

## How the learning works

- Recall first: questions show for 3 seconds before the choices, so the answer comes from memory.
- Spaced repetition: right answers push a card out 1, 2, 4, 8, then 16 days; a miss brings it back tomorrow.
- Interleaving: today's mix shuffles subjects together; new cards come in unit order.
- Speed: sprints and the speed bonus reward fast, correct recall.

## Sources and assumptions

- AP exam dates: College Board 2027 AP Exam Schedule. Biology May 3; Government and Microeconomics May 4; Cybersecurity, Literature and Physics 1 May 5; Calculus AB May 10.
- AP Government cards follow the College Board course framework, including the four foundational documents added for 2026-27. Replace or re-tag them when the school syllabus arrives.
- AP Literature follows Ms. Coker's 2025-26 syllabus.
- AP Cybersecurity assumes Units 1 to 3 in fall and Units 4 to 5 in spring.
- Microeconomics only; add a macro deck if the student takes AP Macroeconomics (May 7, 2027).
