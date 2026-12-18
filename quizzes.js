// Practice tests shown under "Tests". Add a new test by copying an entry and giving it a new id.
// Each test either lists exact card ids (cards: ["c01","b24",...]) or draws random cards (pick: [...]).
//   pick: [{s: subject key, u: [unit numbers], n: how many}]
//   minutes: time limit (0 = untimed). opens: first day it shows (YYYY-MM-DD).
// Results are saved to the player's history and shown in Progress.
RR.tests = [
  {
    id: "t-2026-12", title: "Winter break check-in", opens: "2026-12-18", minutes: 25,
    note: "Mixed review of every Semester 1 unit.",
    pick: [
      {s: "calc", u: [1, 2, 3, 4], n: 6}, {s: "bio", u: [5], n: 6}, {s: "phys", u: [1, 2, 3, 4], n: 5},
      {s: "econ", u: [1, 2, 3, 4, 5, 6], n: 5}, {s: "cyber", u: [1, 2, 3], n: 5}, {s: "lit", u: [1, 2, 5], n: 3}
    ]
  },
  {
    id: "t-2027-ap-gov-u1", title: "AP Gov Unit 1 starter", opens: "2027-01-05", minutes: 12,
    note: "Foundations of American democracy, including the four documents added for 2026-27.",
    pick: [{s: "gov", u: [1], n: 15}]
  },
  {
    id: "t-2027-ap-week1", title: "AP week 1 dress rehearsal", opens: "2027-04-12", minutes: 45,
    note: "Every subject with a first-week AP exam, all units.",
    pick: [
      {s: "bio", u: [1, 2, 3, 4, 5, 6, 7, 8], n: 10}, {s: "gov", u: [1, 2, 3, 4, 5], n: 8}, {s: "econ", u: [1, 2, 3, 4, 5, 6, 7], n: 8},
      {s: "cyber", u: [1, 2, 3, 4, 5], n: 8}, {s: "lit", u: [1, 2, 3, 4, 5], n: 6}
    ]
  }
];
