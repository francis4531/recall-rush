// Road to May. Decks live in decks/*.js, trials in quizzes.js, order puzzles in sequences.js.
// Progress is saved in this browser (localStorage, same key and card ids as Recall Rush v1, so old progress carries over).
// When the page runs as a Claude artifact it also syncs to the player's Claude account.
{
const RR = window.RR;
const GAPS = [0, 1, 2, 4, 8, 16];
const KEY = "recall-rush-v1";
const $ = id => document.getElementById(id);
const SUBS = RR.subjects;
const SUB = Object.fromEntries(SUBS.map(s => [s.k, s]));
const CARDS = [];
SUBS.forEach(s => s.cards.forEach(r => CARDS.push({id: r[0], s: s.k, u: r[1], t: r[2], q: r[3], a: r[4], d: r[5], e: r[6]})));
const BYID = Object.fromEntries(CARDS.map(c => [c.id, c]));
const SEQS = (RR.sequences || []).filter(q => SUB[q.s]);
const pad = n => String(n).padStart(2, "0");
const dstr = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const today = () => dstr(new Date());
const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return dstr(d); };
const daysUntil = s => Math.round((parse(s) - parse(today())) / 86400000);
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const fmtDate = s => parse(s).toLocaleDateString("en-US", {month: "short", day: "numeric"});
const fmtLong = s => parse(s).toLocaleDateString("en-US", {weekday: "short", month: "short", day: "numeric"});
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rngFrom(seed) { let a = hashStr(String(seed)); return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let rnd = Math.random;
const shuffle = (a, r = rnd) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ---------- state ----------
const blank = () => ({c: {}, d: {}, xp: 0, streak: 0, last: "", best: {}, off: {}, h: [], updated: 0, boss: {}, zone: {}, daily: {}, q: {}, rw: [], race: {}});
let st = blank();
try { const raw = localStorage.getItem(KEY); if (raw) st = Object.assign(blank(), JSON.parse(raw)); } catch (e) {}

let db = null, uid = null, userNs = null, players = [], saveChain = Promise.resolve(), saveTimer = null, syncNote = "";
function save() {
  st.updated = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { syncNote = "Couldn't save in this browser."; }
  if (!db || !uid) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const copy = JSON.parse(JSON.stringify(st));
    saveChain = saveChain.then(() => db.doc("progress/" + uid).set({st: copy, updated: copy.updated}))
      .then(() => { syncNote = "Saved to your Claude account."; }).catch(() => { syncNote = "Saved on this device only."; });
  }, 800);
}
async function connect() {
  try {
    const c = self.claude; if (!c || !c.use) return;
    userNs = await c.use("user"); db = await c.use("db");
    if (!db || !userNs) { db = null; return; }
    uid = await userNs.id(); if (!uid) { db = null; return; }
    const snap = await db.doc("progress/" + uid).get();
    if (snap.exists) {
      const r = snap.data();
      if (r && r.st && (r.updated || 0) > (st.updated || 0)) { st = Object.assign(blank(), JSON.parse(JSON.stringify(r.st))); try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} if (!battle) show(view); }
      else if ((st.updated || 0) > ((r && r.updated) || 0)) save();
      syncNote = "Saved to your Claude account.";
    } else if (!(snap.metadata && snap.metadata.fromCache) && st.updated) save();
    if (await userNs.isOwner()) loadPlayers();
  } catch (e) { db = null; }
}
async function loadPlayers() {
  try {
    const qs = await db.collection("progress").get();
    players = qs.docs.map(d => ({id: d.id, data: d.data()})).filter(p => p.data && p.data.st);
    if (!players.some(p => p.id !== uid)) { players = []; return; }
    const ps = await userNs.profiles(players.map(p => p.id)).catch(() => ({}));
    players.forEach(p => { p.name = p.id === uid ? "Me" : ((ps[p.id] && ps[p.id].name) || "Player"); });
    if (view === "records") renderRecords();
  } catch (e) {}
}

// ---------- card helpers ----------
const RANKS = ["Unseen", "Common", "Uncommon", "Rare", "Epic", "Legendary"];
const on = c => !st.off[c.s] && !st.off[c.s + ":" + c.u];
const stat = id => st.c[id];
const rankOf = id => { const s = stat(id); return s ? Math.max(1, s.b) : 0; };
const isDue = id => { const s = stat(id); return s && s.due <= today(); };
const acc = (id, data = st) => { const s = data.c[id]; return s && s.n ? s.ok / s.n : 0; };
const power = () => CARDS.reduce((a, c) => a + rankOf(c.id), 0);
const lvlOf = xp => { let L = 1; while (50 * L * (L + 1) <= xp) L++; return L; };
const lvlStart = L => 50 * (L - 1) * L;
const zoneCards = (k, u) => CARDS.filter(c => c.s === k && c.u === u);
const capture = cs => cs.length ? cs.reduce((a, c) => a + Math.min(4, (stat(c.id) || {b: 0}).b), 0) / (4 * cs.length) : 0;
const zoneOn = (k, u) => !st.off[k] && !st.off[k + ":" + u];
const unitsOf = k => Object.keys(SUB[k].units).map(Number);
const regionDone = k => { const us = unitsOf(k).filter(u => zoneOn(k, u)); return us.length && st.boss[k] && st.boss[k].won && us.every(u => capture(zoneCards(k, u)) >= .75); };
const typeable = c => /^[A-Za-z0-9 ,'\-]+$/.test(c.a) && c.a.length <= 24 && c.a.trim().split(/\s+/).length <= 4;
const norm = s => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\b(the|a|an)\b/g, " ").replace(/\s+/g, " ").trim();
function lev(a, b) { const m = []; for (let i = 0; i <= b.length; i++) m[i] = [i]; for (let j = 0; j <= a.length; j++) m[0][j] = j; for (let i = 1; i <= b.length; i++) for (let j = 1; j <= a.length; j++) m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (b[i - 1] === a[j - 1] ? 0 : 1)); return m[b.length][a.length]; }
const typedOk = (typed, ans) => { const t = norm(typed), a = norm(ans); if (!t) return false; if (t === a) return true; if (/^\d+$/.test(a)) return false; return lev(t, a) <= Math.max(1, Math.floor(a.length * .2)); };

// ---------- creature art ----------
function hexHsl(hex) { const n = parseInt(hex.slice(1), 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0, s = 0; if (mx !== mn) { const d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; } return [h, s * 100, l * 100]; }
function art(seed, color, o = {}) {
  const r = rngFrom(seed), [h, s] = hexHsl(color), hue = (h + (r() - .5) * 50 + 360) % 360;
  const body = `hsl(${hue.toFixed(0)} ${Math.max(45, s).toFixed(0)}% ${o.boss ? 46 : 55}%)`, cx = 60, cy = 70, n = 9;
  const pts = []; for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + i * 2 * Math.PI / n, rad = 34 + r() * 9; pts.push([cx + Math.cos(a) * rad * 1.05, cy + Math.sin(a) * rad * .92]); }
  const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  let d = `M${mid(pts[n - 1], pts[0]).map(v => v.toFixed(1))}`; for (let i = 0; i < n; i++) { const m = mid(pts[i], pts[(i + 1) % n]); d += ` Q${pts[i][0].toFixed(1)},${pts[i][1].toFixed(1)} ${m[0].toFixed(1)},${m[1].toFixed(1)}`; }
  const top = Math.min(...pts.map(p => p[1])), kind = Math.floor(r() * 4); let extra = "";
  if (o.boss) extra = `<path d="M38 ${top + 6} L42 ${top - 16} L51 ${top - 4} L60 ${top - 20} L69 ${top - 4} L78 ${top - 16} L82 ${top + 6} Z" fill="#ffd23f" stroke="#120b1d" stroke-width="3" stroke-linejoin="round"/><circle cx="60" cy="${top - 8}" r="3.5" fill="#ff5d5d"/>`;
  else if (kind === 0) extra = `<path d="M40 ${top + 10} L33 ${top - 12} L50 ${top + 4}Z M80 ${top + 10} L87 ${top - 12} L70 ${top + 4}Z" fill="#fffdf5" stroke="#120b1d" stroke-width="3" stroke-linejoin="round"/>`;
  else if (kind === 1) extra = [44, 60, 76].map((x, i) => `<path d="M${x - 8} ${top + 8} L${x} ${top - 10 - (i === 1 ? 6 : 0)} L${x + 8} ${top + 8}Z" fill="${body}" stroke="#120b1d" stroke-width="3" stroke-linejoin="round"/>`).join("");
  else if (kind === 2) extra = `<path d="M52 ${top + 6} Q46 ${top - 10} 40 ${top - 16} M68 ${top + 6} Q74 ${top - 10} 80 ${top - 16}" stroke="#120b1d" stroke-width="3" fill="none"/><circle cx="40" cy="${top - 16}" r="5" fill="#ffd23f" stroke="#120b1d" stroke-width="3"/><circle cx="80" cy="${top - 16}" r="5" fill="#ffd23f" stroke="#120b1d" stroke-width="3"/>`;
  else extra = `<circle cx="36" cy="${top + 12}" r="11" fill="${body}" stroke="#120b1d" stroke-width="3"/><circle cx="84" cy="${top + 12}" r="11" fill="${body}" stroke="#120b1d" stroke-width="3"/>`;
  const ne = 1 + Math.floor(r() * 3), er = ne === 1 ? 13 : ne === 2 ? 9.5 : 7.5, ey = 64, xs = ne === 1 ? [60] : ne === 2 ? [48, 72] : [42, 60, 78];
  const eyes = xs.map((x, i) => { const y = ne === 3 && i === 1 ? ey - 5 : ey; const pupil = o.mood === "hurt" ? `<path d="M${x - 4} ${y - 4} l8 8 m0 -8 l-8 8" stroke="#120b1d" stroke-width="2.5"/>` : `<circle cx="${x + 1.5}" cy="${y + 1.5}" r="${er * .45}" fill="#120b1d"/><circle cx="${x + 3}" cy="${y - 1}" r="${er * .15}" fill="#fff"/>`; return `<circle cx="${x}" cy="${y}" r="${er}" fill="#fff" stroke="#120b1d" stroke-width="2.5"/>${pupil}`; }).join("");
  const brows = o.mood === "angry" || o.boss ? `<path d="M${xs[0] - er - 2} ${ey - er - 6} L${xs[0] + er * .6} ${ey - er + 1} M${xs[xs.length - 1] + er + 2} ${ey - er - 6} L${xs[xs.length - 1] - er * .6} ${ey - er + 1}" stroke="#120b1d" stroke-width="3.5" stroke-linecap="round"/>` : "";
  const mouth = o.mood === "hurt" ? `<path d="M48 90 Q60 82 72 90" stroke="#120b1d" stroke-width="3" fill="none" stroke-linecap="round"/>` : `<path d="M46 84 Q60 98 74 84 Z" fill="#120b1d"/><path d="M51 85 l3 5 l3 -4.5 M63 85.5 l3 4.5 l3 -5" fill="#fff"/>`;
  const op = o.dim ? ' opacity=".35"' : "";
  return `<svg viewBox="0 0 120 120" role="img" aria-label="${esc(o.label || "creature")}"${op}><ellipse cx="60" cy="110" rx="34" ry="5" fill="rgba(0,0,0,.25)"/>${extra}<ellipse cx="46" cy="104" rx="9" ry="6" fill="${body}" stroke="#120b1d" stroke-width="3"/><ellipse cx="74" cy="104" rx="9" ry="6" fill="${body}" stroke="#120b1d" stroke-width="3"/><path d="${d}Z" fill="${body}" stroke="#120b1d" stroke-width="3.5"/><ellipse cx="60" cy="88" rx="20" ry="13" fill="#fff" opacity=".22"/>${eyes}${brows}${mouth}</svg>`;
}
const PRE = ["Gloom", "Thorn", "Byte", "Rift", "Quill", "Moss", "Cinder", "Static", "Murk", "Grim", "Hex", "Bramble", "Fizz", "Rune", "Frost", "Vex"];
const SUF = ["maw", "wing", "fang", "golem", "wisp", "shade", "claw", "horn", "snout", "drake", "grub", "bloom"];
const guardName = (k, u) => { const r = rngFrom("n" + k + u); return PRE[Math.floor(r() * PRE.length)] + SUF[Math.floor(r() * SUF.length)]; };
const zoneArt = (k, u, o = {}) => art("z" + k + u, SUB[k].color, Object.assign({label: guardName(k, u)}, o));
const bossArt = (k, o = {}) => art("boss" + k, SUB[k].color, Object.assign({boss: true, label: SUB[k].name + " exam boss"}, o));
const ghostSvg = `<svg viewBox="0 0 120 120" role="img" aria-label="Ghost"><path d="M30 104 V58 a30 30 0 0 1 60 0 V104 l-10 -8 -10 8 -10 -8 -10 8 -10 -8 Z" fill="#cbb8ff" stroke="#120b1d" stroke-width="3.5" opacity=".9"/><circle cx="50" cy="60" r="6" fill="#120b1d"/><circle cx="70" cy="60" r="6" fill="#120b1d"/><ellipse cx="60" cy="78" rx="6" ry="8" fill="#120b1d"/></svg>`;
const heart = full => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z" fill="${full ? "#ff5d5d" : "#4b3670"}" stroke="#120b1d" stroke-width="1.5"/></svg>`;

// ---------- grading ----------
function touchDay() {
  const d = today();
  if (st.last !== d) { st.streak = st.last === addDays(d, -1) ? st.streak + 1 : 1; st.last = d; }
  return st.d[d] = st.d[d] || {n: 0, ok: 0, xp: 0};
}
function grade(id, ok, ms, soft) {
  const d = today(), day = touchDay();
  const s = st.c[id] = st.c[id] || {b: 0, due: d, n: 0, ok: 0, ms: 0, w: false};
  ms = Math.min(ms, 60000); s.n++; s.ms += ms; day.n++;
  if (ok) { s.ok++; day.ok++; }
  if (soft) return 0;
  const before = s.b;
  if (ok) { s.b = Math.min(5, s.b + 1); s.w = false; s.due = addDays(d, GAPS[s.b]); }
  else { s.b = 1; s.w = true; s.due = d; }
  return s.b - before;
}
function gainXp(n) { const before = lvlOf(st.xp); st.xp += n; touchDay().xp += n; const after = lvlOf(st.xp); if (after > before) toast(`Level ${after}! Your cards hit harder.`); }

// ---------- battle setup ----------
function pickFor(pool, n) {
  const due = pool.filter(c => isDue(c.id)).sort((a, b) => stat(a.id).b - stat(b.id).b);
  const fresh = pool.filter(c => !stat(c.id)).sort((a, b) => a.u - b.u);
  const rest = pool.filter(c => stat(c.id) && !isDue(c.id)).sort((a, b) => acc(a.id) - acc(b.id) || stat(a.id).b - stat(b.id).b);
  const out = [], add = l => l.forEach(c => { if (out.length < n && !out.includes(c)) out.push(c); });
  add(due); add(fresh.slice(0, 5)); add(rest); if (out.length < 5) add(fresh);
  return out;
}
function fmtFor(c, r) {
  const s = stat(c.id), b = s ? s.b : 0, x = r();
  if (typeable(c) && b >= 1 && x < .4) return "type";
  if (x > .78) return "tf";
  return "mc";
}
// Turn a list of cards into battle steps: new cards are shown first (learn), then quizzed a few steps later.
function makeSteps(cards, o = {}) {
  const r = o.r || rnd, steps = [], later = [];
  cards.forEach(c => {
    if (!stat(c.id) && !o.noLearn) { steps.push({f: "learn", c}); later.push({f: "mc", c, at: steps.length + 2, recall: true}); }
    else steps.push({f: fmtFor(c, r), c});
    for (let i = later.length - 1; i >= 0; i--) if (steps.length >= later[i].at) { steps.push(later[i]); later.splice(i, 1); }
  });
  later.forEach(x => steps.push(x));
  if (o.match !== false) {
    const known = cards.filter(c => stat(c.id) && c.a.length <= 42);
    const bySub = {}; known.forEach(c => (bySub[c.s] = bySub[c.s] || []).push(c));
    const grp = Object.values(bySub).find(l => l.length >= 4);
    if (grp && steps.length >= 6) steps.splice(Math.min(steps.length, 5), 0, {f: "match", cs: shuffle(grp, r).slice(0, 4)});
  }
  if (o.seqs && o.seqs.length) steps.splice(Math.min(steps.length, 3 + Math.floor(r() * 4)), 0, {f: "order", q: o.seqs[Math.floor(r() * o.seqs.length)]});
  return steps;
}
const BASE = 12;
// Foe HP is about 75% of what a perfect, fast run would deal, so a couple of misses still win.
function hpFor(steps) { let i = 0; return Math.max(30, Math.round(.75 * steps.reduce((a, s) => s.f === "learn" ? a : a + (s.f === "match" ? (BASE + 6) * 2 : s.f === "order" ? BASE * 2 : BASE + 6 + Math.min(8, 2 * i++)), 0))); }

function startZone(k, u) {
  const cards = pickFor(zoneCards(k, u), 9), seqs = SEQS.filter(q => q.s === k && q.u === u);
  const steps = makeSteps(cards, {seqs});
  begin({kind: "zone", k, u, title: guardName(k, u), sub: `${SUB[k].short} unit ${u}: ${SUB[k].units[u]}`, art: o => zoneArt(k, u, o), steps, hearts: 3});
}
function startBoss(k) {
  const pool = CARDS.filter(c => c.s === k && on(c)), all = pool.length ? pool : CARDS.filter(c => c.s === k);
  const seen = all.filter(c => stat(c.id)).sort((a, b) => acc(a.id) - acc(b.id));
  const pick = []; seen.slice(0, 10).forEach(c => pick.push(c));
  shuffle(all.filter(c => !pick.includes(c))).forEach(c => { if (pick.length < 20) pick.push(c); });
  const steps = makeSteps(shuffle(pick), {noLearn: true, seqs: SEQS.filter(q => q.s === k)});
  begin({kind: "boss", k, title: `${SUB[k].name} exam`, sub: `Real exam ${SUB[k].examNote}. Attacks with your weakest topics.`, art: o => bossArt(k, o), steps, hearts: 5});
}
function startRaid() {
  const due = CARDS.filter(c => on(c) && isDue(c.id)).sort((a, b) => stat(a.id).b - stat(b.id).b).slice(0, 16);
  if (!due.length) return;
  const by = {}; due.forEach(c => (by[c.s] = by[c.s] || []).push(c)); const lists = shuffle(Object.values(by)), mix = [];
  while (lists.some(l => l.length)) lists.forEach(l => { if (l.length) mix.push(l.shift()); });
  begin({kind: "raid", title: "Raiders", sub: `${due.length} cards are slipping. Win them back before they fade.`, art: o => art("raid", "#8a6bd1", Object.assign({label: "Raiders", mood: "angry"}, o)), steps: makeSteps(mix), hearts: 4});
}
function startDaily() {
  const d = today(), r = rngFrom("daily" + d), pool = CARDS.filter(on), use = pool.length ? pool : CARDS;
  const seen = use.filter(c => stat(c.id)), due = shuffle(use.filter(c => isDue(c.id)), r);
  const pick = due.slice(0, 3); shuffle(seen.length >= 8 ? seen : use, r).forEach(c => { if (pick.length < 9 && !pick.includes(c)) pick.push(c); });
  const fm = ["mc", "type", "tf", "mc", "tf", "type", "mc"], steps = [];
  pick.slice(0, 7).forEach((c, i) => { let f = fm[i]; if (f === "type" && !(typeable(c) && stat(c.id))) f = "mc"; steps.push({f, c}); });
  const rest = pick.slice(7).concat(shuffle(use, r).filter(c => !pick.includes(c)).slice(0, 4)).filter(c => c.a.length <= 42);
  const bySub = {}; rest.concat(seen).forEach(c => (bySub[c.s] = bySub[c.s] || []).includes(c) || bySub[c.s].push(c));
  const grp = Object.values(bySub).find(l => l.length >= 4); if (grp) steps.splice(4, 0, {f: "match", cs: shuffle(grp, r).slice(0, 4)});
  const sq = SEQS.filter(q => !st.off[q.s]); if (sq.length) steps.splice(2, 0, {f: "order", q: sq[Math.floor(r() * sq.length)]});
  begin({kind: "daily", title: "The Daily Sphinx", sub: "One puzzle a day. Same puzzle all day.", art: o => art("sphinx" + d, "#e0a400", Object.assign({label: "Daily Sphinx"}, o)), steps, hearts: 3});
}
function startRace(k) {
  let pool = CARDS.filter(c => c.s === k && on(c)); if (!pool.length) pool = CARDS.filter(c => c.s === k);
  const steps = []; for (let i = 0; i < 6; i++) shuffle(pool).forEach(c => steps.push({f: "tf", c}));
  const best = (st.race[k] || {}).best || 0;
  begin({kind: "race", k, title: `Ghost of your best: ${best}`, sub: `${SUB[k].name} · 60 seconds`, art: () => ghostSvg, steps, hearts: 0, secs: 60, ghost: best});
}
function startTrial(id) {
  const t = RR.tests.find(x => x.id === id); if (!t) return;
  let cs = t.cards ? t.cards.map(i => BYID[i]).filter(Boolean) : [];
  (t.pick || []).forEach(p => { if (SUB[p.s]) cs = cs.concat(shuffle(CARDS.filter(c => c.s === p.s && p.u.includes(c.u))).slice(0, p.n)); });
  if (!cs.length) return;
  begin({kind: "trial", id, title: t.title, sub: "No hints. Results at the end.", art: () => art("trial" + id, "#5b6b8c", {label: "Trial"}), steps: shuffle(cs).map(c => ({f: "mc", c})), hearts: 0, secs: (t.minutes || 0) * 60});
}

// ---------- battle engine ----------
let battle = null, step = null, shownAt = 0, locked = false, ctimers = [], ticker = null;
const later = (fn, ms) => ctimers.push(setTimeout(fn, ms));
const clearCard = () => { ctimers.forEach(clearTimeout); ctimers = []; };
function begin(b) {
  clearCard(); clearInterval(ticker);
  b.max = b.kind === "race" || b.kind === "trial" ? 0 : hpFor(b.steps); b.hp = b.max; b.i = 0; b.n = 0; b.ok = 0; b.ms = 0; b.combo = 0; b.bestCombo = 0; b.up = []; b.miss = []; b.dealt = 0; b.xp = 0; b.retry = [];
  b.maxHearts = b.hearts; b.started = Date.now(); b.end = b.secs ? Date.now() + b.secs * 1000 : 0; b.score = 0; b.answers = [];
  battle = b; show("battle");
  $("b-art").innerHTML = b.art({}); $("b-name").textContent = b.title;
  document.querySelector("#battle .arena").style.setProperty("--stage", b.k ? SUB[b.k].color : b.kind === "daily" ? "#8a5a00" : "#3a2856");
  $("b-quit").textContent = b.kind === "trial" ? "Hand in early" : b.kind === "race" ? "Stop" : "Retreat";
  if (b.end) ticker = setInterval(tick, 250);
  arena(); next();
}
function arena() {
  const b = battle;
  if (b.kind === "race") {
    const el = b.end ? Math.min(60, (Date.now() - b.started) / 1000) : 60, gh = Math.round(b.ghost * el / 60);
    $("b-hp").style.width = Math.min(100, 100 * b.score / Math.max(b.ghost, b.score, 1)) + "%"; $("b-hp").style.background = "var(--ok)";
    $("b-info").textContent = `You ${b.score} · Ghost ${gh} · ${Math.max(0, Math.ceil((b.end - Date.now()) / 1000))} s left`;
  } else if (b.kind === "trial") {
    $("b-hp").style.width = (100 * b.i / b.steps.length) + "%"; $("b-hp").style.background = "#7d93ff";
    const left = b.end ? Math.max(0, Math.round((b.end - Date.now()) / 1000)) : 0;
    $("b-info").textContent = `Question ${Math.min(b.i + 1, b.steps.length)} of ${b.steps.length}` + (b.end ? ` · ${Math.floor(left / 60)}:${pad(left % 60)} left` : "");
  } else {
    $("b-hp").style.width = (100 * b.hp / b.max) + "%"; $("b-hp").style.background = "var(--bad)";
    $("b-info").textContent = (b.hp <= 0 ? "Down! Finish the recall to claim it" : `${b.sub} · HP ${b.hp}/${b.max}`) + (b.combo >= 2 ? ` · Combo ×${b.combo}` : "");
  }
  $("b-hearts").innerHTML = b.maxHearts ? Array.from({length: b.maxHearts}, (_, i) => heart(i < b.hearts)).join("") : "";
}
function tick() {
  if (!battle || !battle.end) return;
  arena();
  if (Date.now() >= battle.end) finish();
}
function float(txt, color) {
  const el = $("b-dmg"); el.hidden = false; el.textContent = txt; el.style.color = color || "var(--gold)"; el.style.left = "36px"; el.style.top = "40px";
  el.classList.remove("rise"); void el.offsetWidth; el.classList.add("rise");
}
const FMT = {learn: "NEW CARD", mc: "RECALL, THEN PICK", tf: "TRUE OR FALSE", type: "TYPE IT FROM MEMORY", match: "MATCH THE PAIRS", order: "PUT IT IN ORDER"};
function next() {
  clearCard(); locked = false;
  const b = battle; if (!b) return;
  if (b.end && Date.now() >= b.end) return finish();
  if (b.maxHearts && b.hearts <= 0) return finish();
  if (b.max && b.hp <= 0 && !b.steps.slice(b.i).some(s => s.recall)) return finish();
  if (b.i >= b.steps.length) { if (b.kind === "race") b.steps = b.steps.concat(b.steps); else return finish(); }
  step = b.steps[b.i]; shownAt = Date.now();
  $("b-fb").hidden = true; $("b-next").hidden = true;
  const sub = step.c ? SUB[step.c.s] : step.q ? SUB[step.q.s] : step.cs ? SUB[step.cs[0].s] : null;
  $("b-fmt").textContent = b.kind === "trial" ? "" : FMT[step.f] + (sub ? " · " + sub.short : "");
  $("b-topic").textContent = step.c ? step.c.t : step.q ? step.q.title : "";
  const g = $("b-stage");
  if (step.f === "learn") {
    g.innerHTML = `<p class="q">${esc(step.c.q)}</p><div class="claim" style="background:#e9fbef"><b>${esc(step.c.a)}</b></div><p style="margin:0">${esc(step.c.e)}</p><p class="muted" style="margin:10px 0 0;font-size:14px">Read it once. It comes back in a moment, and you'll have to recall it.</p>`;
    $("b-next").hidden = false; $("b-next").textContent = "Got it"; $("b-next").focus({preventScroll: true});
  } else if (step.f === "mc") {
    step.opts = shuffle([step.c.a].concat(step.c.d));
    const think = b.kind !== "trial";
    g.innerHTML = `<p class="q">${esc(step.c.q)}</p>` + (think ? `<div class="think" id="think"><b>Say the answer in your head first.</b><div class="tbar"><span id="tbar"></span></div><button class="ghost" id="reveal" style="color:var(--ink)">Show choices (space)</button></div>` : "") + `<div class="opts" id="opts" ${think ? "hidden" : ""}>${step.opts.map((o, i) => `<button class="opt" data-i="${i}"><kbd>${i + 1}</kbd><span>${esc(o)}</span></button>`).join("")}</div>`;
    if (think) { const bar = $("tbar"); requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.transition = "width 2.2s linear"; bar.style.width = "100%"; })); later(reveal, 2200); $("reveal").onclick = reveal; }
    $("opts").onclick = e => { const x = e.target.closest("button"); if (x) pickMc(x); };
  } else if (step.f === "tf") {
    step.truth = rnd() < .5; step.shown = step.truth ? step.c.a : step.c.d[Math.floor(rnd() * 3)];
    g.innerHTML = `<p class="q" style="margin-bottom:10px">${esc(step.c.q)}</p><div class="claim">${esc(step.shown)}</div><div class="tf" id="opts"><button class="opt" data-v="1"><kbd>1</kbd>True</button><button class="opt" data-v="0"><kbd>2</kbd>False</button></div>`;
    $("opts").onclick = e => { const x = e.target.closest("button"); if (x) pickTf(x); };
  } else if (step.f === "type") {
    g.innerHTML = `<p class="q">${esc(step.c.q)}</p><form class="typein" id="tform"><input type="text" id="tin" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Your answer" placeholder="Type the answer"><button class="go">Strike</button></form><p class="btnrow" style="margin:10px 0 0"><button class="ghost" id="tchoices" style="color:var(--ink)">Show choices (half damage)</button><button class="ghost" id="tdunno" style="color:var(--ink)">I don't know</button></p>`;
    $("tin").focus({preventScroll: true});
    $("tform").onsubmit = e => { e.preventDefault(); if ($("tin").value.trim()) pickType($("tin").value); };
    $("tchoices").onclick = () => { step.f = "mc"; step.half = true; step.opts = shuffle([step.c.a].concat(step.c.d)); g.innerHTML = `<p class="q">${esc(step.c.q)}</p><div class="opts" id="opts">${step.opts.map((o, i) => `<button class="opt" data-i="${i}"><kbd>${i + 1}</kbd><span>${esc(o)}</span></button>`).join("")}</div>`; $("opts").onclick = e => { const x = e.target.closest("button"); if (x) pickMc(x); }; };
    $("tdunno").onclick = () => resolve(false, 0, `The answer: <b>${esc(step.c.a)}</b>. ${esc(step.c.e)}`);
  } else if (step.f === "match") {
    step.left = shuffle(step.cs); step.right = shuffle(step.cs); step.sel = null; step.done = 0; step.bad = new Set();
    g.innerHTML = `<p class="q" style="font-size:19px">Tap a question, then its answer.</p><div class="match"><div class="opts" id="ml" style="grid-template-columns:1fr">${step.left.map(c => `<button class="opt" data-id="${c.id}">${esc(c.q)}</button>`).join("")}</div><div class="opts" id="mr" style="grid-template-columns:1fr">${step.right.map(c => `<button class="opt" data-id="${c.id}">${esc(c.a)}</button>`).join("")}</div></div>`;
    $("ml").onclick = e => { const x = e.target.closest("button"); if (!x || x.disabled) return; $("ml").querySelectorAll(".sel").forEach(y => y.classList.remove("sel")); x.classList.add("sel"); step.sel = x.dataset.id; };
    $("mr").onclick = e => { const x = e.target.closest("button"); if (x && !x.disabled) pickMatch(x); };
  } else if (step.f === "order") {
    step.pool = shuffle(step.q.steps.map((t, i) => ({t, i}))); step.at = 0; step.err = 0;
    g.innerHTML = `<p class="q" style="font-size:21px">${esc(step.q.title)}: tap the steps in order.</p><div class="picked" id="opk"></div><div class="ord" id="opool">${step.pool.map(p => `<button class="opt" data-i="${p.i}">${esc(p.t)}</button>`).join("")}</div>`;
    $("opool").onclick = e => { const x = e.target.closest("button"); if (x && !x.disabled) pickOrder(x); };
  }
  arena();
}
function reveal() { const t = $("think"); if (!t || t.hidden) return; t.hidden = true; $("opts").hidden = false; shownAt = Date.now() - 2200; const f = $("opts").querySelector("button"); if (f) f.focus({preventScroll: true}); }
function pickMc(btn) {
  if (locked) return;
  const v = step.opts[+btn.dataset.i], ok = v === step.c.a, b = battle;
  $("opts").querySelectorAll("button").forEach(x => { x.disabled = true; });
  if (b.kind === "trial") { locked = true; btn.classList.add("sel"); b.answers.push({id: step.c.id, ok, pick: v}); grade(step.c.id, ok, Date.now() - shownAt); b.n++; if (ok) b.ok++; b.ms += Date.now() - shownAt; b.i++; save(); later(next, 250); return; }
  $("opts").querySelectorAll("button").forEach(x => { if (step.opts[+x.dataset.i] === step.c.a) x.classList.add("right"); else if (x === btn) x.classList.add("wrong"); });
  resolve(ok, Date.now() - shownAt, ok ? esc(step.c.e) : `The answer: <b>${esc(step.c.a)}</b>. ${esc(step.c.e)}`);
}
function pickTf(btn) {
  if (locked) return;
  const said = btn.dataset.v === "1", ok = said === step.truth;
  $("opts").querySelectorAll("button").forEach(x => { x.disabled = true; if ((x.dataset.v === "1") === step.truth) x.classList.add("right"); else if (x === btn) x.classList.add("wrong"); });
  resolve(ok, Date.now() - shownAt, step.truth ? esc(step.c.e) : `False. The answer is <b>${esc(step.c.a)}</b>. ${esc(step.c.e)}`);
}
function pickType(txt) {
  if (locked) return;
  const ok = typedOk(txt, step.c.a);
  $("tin").disabled = true;
  resolve(ok, Date.now() - shownAt, ok ? `<b>${esc(step.c.a)}</b>. ${esc(step.c.e)}` : `You typed "${esc(txt)}". The answer: <b>${esc(step.c.a)}</b>. ${esc(step.c.e)}`, {typed: true});
}
function pickMatch(btn) {
  if (!step.sel) { btn.classList.add("shake"); later(() => btn.classList.remove("shake"), 400); return; }
  const lid = step.sel, ok = btn.dataset.id === lid, lb = $("ml").querySelector(`[data-id="${lid}"]`);
  if (ok) {
    lb.classList.remove("sel"); lb.classList.add("right"); btn.classList.add("right"); lb.disabled = btn.disabled = true; step.sel = null; step.done++;
    if (!step.bad.has(lid)) hit(BYID[lid], true, Date.now() - shownAt, {quiet: true, scale: .5}); else hit(BYID[lid], false, Date.now() - shownAt, {quiet: true, noHeart: true});
    if (step.done === step.cs.length) { arena(); locked = true; later(() => { battle.i++; next(); }, 700); }
  } else {
    step.bad.add(lid); btn.classList.add("wrong", "shake"); later(() => btn.classList.remove("wrong", "shake"), 500);
    battle.combo = 0; float("Miss", "var(--bad)"); arena();
  }
}
function pickOrder(btn) {
  if (locked) return;
  const i = +btn.dataset.i;
  if (i === step.at) {
    btn.disabled = true; btn.classList.add("done"); step.at++;
    $("opk").insertAdjacentHTML("beforeend", `<div>${step.at}. ${esc(step.q.steps[i])}</div>`);
    if (step.at === step.q.steps.length) {
      const ok = step.err <= 1, rec = st.q[step.q.id] = st.q[step.q.id] || {n: 0, ok: 0}; rec.n++; if (ok) rec.ok++;
      resolve(ok, Date.now() - shownAt, step.err ? `Done with ${step.err} slip${step.err > 1 ? "s" : ""}.` : "Flawless.", {order: true, scale: step.err ? 1 : 2});
    }
  } else {
    step.err++; btn.classList.add("shake"); later(() => btn.classList.remove("shake"), 400); battle.combo = 0;
    if (step.err >= 3) {
      const rec = st.q[step.q.id] = st.q[step.q.id] || {n: 0, ok: 0}; rec.n++;
      $("opk").innerHTML = step.q.steps.map((t, j) => `<div style="background:${j < step.at ? "var(--ok)" : "#7d5fb5"}">${j + 1}. ${esc(t)}</div>`).join(""); $("opool").hidden = true;
      resolve(false, Date.now() - shownAt, "Three slips. Here's the right order. It will come back.", {order: true});
    }
  }
}
// Apply one card's result: damage or heart loss, grading, XP.
function hit(c, ok, ms, o = {}) {
  const b = battle, soft = b.kind === "race";
  if (c) { const up = grade(c.id, ok, ms, soft); if (up > 0 && !b.up.includes(c.id)) b.up.push(c.id); if (!ok && !b.miss.includes(c.id)) b.miss.push(c.id); }
  b.n++; b.ms += Math.min(ms, 60000);
  if (ok) {
    b.ok++; b.combo++; b.bestCombo = Math.max(b.bestCombo, b.combo);
    if (b.kind === "race") { b.score++; gainXp(2); b.xp += 2; return; }
    const crit = o.typed || ms < 6500, dmg = Math.round((BASE + (crit ? 6 : 0) + Math.min(8, 2 * (b.combo - 1))) * (o.typed ? 1.5 : 1) * (o.scale || 1) * (o.half ? .5 : 1));
    b.hp = Math.max(0, b.hp - dmg); b.dealt += dmg; gainXp(Math.round(dmg / 2)); b.xp += Math.round(dmg / 2);
    float((crit && !o.half ? "Crit " : "") + "−" + dmg);
    const a = $("b-art"); a.classList.remove("shake"); void a.offsetWidth; a.classList.add("shake");
  } else {
    b.combo = 0;
    if (b.kind === "race") { float("Miss", "var(--bad)"); return; }
    if (!o.noHeart && b.maxHearts) { b.hearts--; float("Ouch", "var(--bad)"); const cd = document.querySelector("#battle .card"); cd.classList.remove("shake"); void cd.offsetWidth; cd.classList.add("shake"); }
    if (c && b.kind !== "daily" && !b.retry.includes(c.id) && b.kind !== "trial") { b.retry.push(c.id); b.steps.splice(Math.min(b.steps.length, b.i + 4), 0, {f: "mc", c}); }
  }
}
function resolve(ok, ms, html, o = {}) {
  if (locked) return; locked = true;
  const b = battle;
  if (o.order) {
    b.n++; b.ms += Math.min(ms, 60000);
    if (ok) { b.ok++; b.combo++; b.bestCombo = Math.max(b.bestCombo, b.combo); const dmg = Math.round(BASE * (o.scale || 1)); b.hp = Math.max(0, b.hp - dmg); b.dealt += dmg; gainXp(dmg); b.xp += dmg; float("−" + dmg); }
    else { b.combo = 0; if (b.maxHearts) b.hearts--; }
  } else hit(step.c, ok, ms, Object.assign({half: step.half}, o));
  b.i++; save(); arena();
  if (b.kind === "race") { later(next, ok ? 250 : 900); flashRace(ok); return; }
  $("b-fb").innerHTML = (ok ? `<b style="color:#0b6e3c">Hit!</b> ` : `<b style="color:#b42323">Blocked.</b> `) + html;
  $("b-fb").hidden = false;
  if (ok && !o.order) later(next, 1500);
  else { $("b-next").hidden = false; $("b-next").textContent = "Continue"; $("b-next").focus({preventScroll: true}); }
}
function flashRace(ok) { const c = document.querySelector("#battle .card"); c.style.boxShadow = `0 6px 0 var(--line), 0 0 0 4px ${ok ? "var(--ok)" : "var(--bad)"}`; later(() => { c.style.boxShadow = ""; }, 220); }

function finish() {
  clearCard(); clearInterval(ticker); ticker = null;
  const b = battle; if (!b) return; battle = null;
  const d = today(), won = b.max ? b.hp <= 0 : false, pct = b.n ? Math.round(100 * b.ok / b.n) : 0;
  let title = "", line = "", mood = won ? "hurt" : "angry", kpis = [], again = true;
  if (b.kind === "zone") {
    const z = st.zone[b.k + ":" + b.u] = st.zone[b.k + ":" + b.u] || {wins: 0, best: 0}; if (won) { z.wins++; gainXp(40); b.xp += 40; } z.best = Math.max(z.best, Math.round(100 * b.dealt / b.max));
    title = won ? `${b.title} is down!` : b.hearts <= 0 ? `${b.title} holds the zone` : `${b.title} slipped away`;
    line = won ? `Zone capture is now ${Math.round(100 * capture(zoneCards(b.k, b.u)))}%. Come back when cards come due to defend it.` : "Every card you answered still leveled up or got queued for review. Go again while it's fresh.";
  } else if (b.kind === "boss") {
    const x = st.boss[b.k] = st.boss[b.k] || {best: 0, tries: 0}; x.tries++; x.best = Math.max(x.best, Math.min(100, Math.round(100 * b.dealt / b.max)));
    if (won && !x.won) { x.won = d; gainXp(150); b.xp += 150; }
    title = won ? `You beat the ${SUB[b.k].short} boss` : `The ${SUB[b.k].short} boss survived`;
    line = won ? `The real one is ${fmtLong(SUB[b.k].exam)}. Beat it again closer to the date to stay sharp.` : `You took off ${Math.min(100, Math.round(100 * b.dealt / b.max))}% of its HP (best ${x.best}%). Its attacks came from your weakest topics; capture those zones and come back.`;
  } else if (b.kind === "raid") {
    title = won ? "Raid repelled" : "Raiders got away"; line = won ? "Your territory is safe for now. Cards you won back are scheduled further out." : "The cards you missed are still due. Try again later today.";
    if (won) { gainXp(30); b.xp += 30; }
  } else if (b.kind === "daily") {
    st.daily[d] = {ok: b.ok, n: b.n, won}; if (won) { gainXp(40); b.xp += 40; }
    title = won ? "Sphinx solved" : "The Sphinx wins today"; line = `Streak: ${st.streak} day${st.streak === 1 ? "" : "s"}. A new puzzle unlocks tomorrow.`; again = false;
  } else if (b.kind === "race") {
    const r = st.race[b.k] = st.race[b.k] || {best: 0, runs: []}, prev = r.best;
    r.runs.unshift({d, s: b.score}); r.runs = r.runs.slice(0, 20); if (b.score > r.best) r.best = b.score;
    st.h.unshift({d, t: `Ghost race: ${SUB[b.k].short}`, ok: b.score, n: b.n, ms: Math.round(b.ms / Math.max(1, b.n))}); st.h = st.h.slice(0, 300);
    title = b.score > prev ? (prev ? "You beat your ghost" : "First ghost set") : b.score === prev ? "Dead heat with your ghost" : "Your ghost wins this one";
    const secs = Math.min(60, Math.round((Date.now() - b.started) / 1000)); line = `${b.score} correct in ${secs} seconds${secs < 60 ? " (stopped early)" : ""}, ${pct}% accuracy. Personal best: ${r.best}.`; mood = b.score > prev ? "hurt" : "angry";
  } else if (b.kind === "trial") {
    const total = b.steps.length; st.h.unshift({d, t: b.title, ok: b.ok, n: total, ms: Math.round(b.ms / Math.max(1, b.n))}); st.h = st.h.slice(0, 300);
    title = `${b.ok} of ${total}`; line = `${Math.round(100 * b.ok / total)}% on ${b.title}${b.n < total ? ` (${total - b.n} left blank)` : ""}.`;
    b.miss = b.answers.filter(a => !a.ok).map(a => a.id); again = false; gainXp(b.ok * 5); b.xp += b.ok * 5;
  }
  if (b.kind !== "race" && b.kind !== "trial" && b.n) { st.h.unshift({d, t: b.kind === "zone" ? `${b.title} (${SUB[b.k].short} ${b.u})` : b.title, ok: b.ok, n: b.n, ms: Math.round(b.ms / b.n), won}); st.h = st.h.slice(0, 300); }
  save(); checkRewards();
  show("result");
  $("r-art").innerHTML = b.art({mood}); $("r-title").textContent = title; $("r-line").textContent = line;
  kpis = b.kind === "race" ? [["Score", b.score], ["Best", st.race[b.k].best], ["Accuracy", pct + "%"], ["XP", "+" + b.xp]] : [["Correct", `${b.ok}/${b.n}`], ["Best combo", b.bestCombo], ["Avg time", b.n ? (b.ms / b.n / 1000).toFixed(1) + " s" : "-"], ["XP", "+" + b.xp]];
  $("r-kpis").innerHTML = kpis.map(([k, v]) => `<div class="kpi"><span class="muted">${k}</span><b>${v}</b></div>`).join("");
  $("r-loothead").hidden = !b.up.length; $("r-loot").innerHTML = b.up.map(id => mini(BYID[id], true)).join("");
  const miss = b.miss.filter(id => BYID[id]);
  $("r-miss").innerHTML = miss.length ? `<h3 style="font-size:20px;margin:20px 0 8px">Review these</h3><div class="scroll"><table class="stack"><thead><tr><th>Question</th><th>Answer</th></tr></thead><tbody>${miss.map(id => `<tr><td>${esc(BYID[id].q)}</td><td><b>${esc(BYID[id].a)}</b></td></tr>`).join("")}</tbody></table></div>` : "";
  $("r-again").hidden = !again;
  $("r-again").onclick = () => b.kind === "zone" ? startZone(b.k, b.u) : b.kind === "boss" ? startBoss(b.k) : b.kind === "raid" ? (dueCount() ? startRaid() : show("map")) : b.kind === "race" ? startRace(b.k) : show("map");
  $("r-map").textContent = b.kind === "race" ? "Back to races" : b.kind === "trial" ? "Back to trials" : "Back to map";
  $("r-map").onclick = () => show(b.kind === "race" ? "ghosts" : b.kind === "trial" ? "trials" : "map");
}
function mini(c, back) {
  const r = rankOf(c.id), cls = "r" + r;
  if (!r) return `<div class="mini r0"><span class="rk" style="background:#3d2b57;color:#b9a9cf">Unseen</span><p>${esc(SUB[c.s].short)} · ${esc(c.t)}</p><p style="font-size:24px;text-align:center">?</p></div>`;
  return `<div class="mini ${cls}"><span class="rk">${RANKS[r]}</span><p class="muted" style="font-size:12px">${esc(SUB[c.s].short)} · ${esc(c.t)}</p><p>${esc(c.q)}</p>${back ? `<p class="back">${esc(c.a)}</p>` : ""}</div>`;
}
const dueCount = () => CARDS.filter(c => on(c) && isDue(c.id)).length;

// ---------- rewards ----------
const rwMet = w => w.kind === "level" ? lvlOf(st.xp) >= w.n : w.kind === "streak" ? st.streak >= w.n : w.kind === "legend" ? CARDS.filter(c => rankOf(c.id) === 5).length >= w.n : w.kind === "region" ? !!regionDone(w.region) : w.kind === "cash" ? Object.values(cashSt().best).some(b => b.cash >= w.n) : false;
const rwLabel = w => w.kind === "level" ? `Reach level ${w.n}` : w.kind === "streak" ? `${w.n}-day streak` : w.kind === "legend" ? `${w.n} Legendary cards` : w.kind === "cash" ? `Earn ${money(w.n)} in one Cash Run` : `Conquer ${SUB[w.region] ? SUB[w.region].name : "region"}`;
const rwProg = w => w.kind === "level" ? `level ${lvlOf(st.xp)} now` : w.kind === "streak" ? `${st.streak} days now` : w.kind === "legend" ? `${CARDS.filter(c => rankOf(c.id) === 5).length} now` : w.kind === "cash" ? `best run ${money(Math.max(0, ...Object.values(cashSt().best).map(b => b.cash || 0)))}` : "beat the boss and capture every zone";
function checkRewards() { let any = false; st.rw.forEach(w => { if (!w.got && rwMet(w)) { w.got = today(); any = true; toast(`Reward earned: ${w.text}`, 6000); } }); if (any) save(); }
let toastT = 0;
function toast(msg, ms = 3500) { const t = $("toast"); t.innerHTML = `<div class="card" style="padding:12px 18px;font-weight:800">${esc(msg)}</div>`; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, ms); }

// ---------- Cash Run (Gimkit-style: earn, upgrade, repeat) ----------
const money = n => "$" + Math.round(n).toLocaleString("en-US");
const UPS = {
  mpq: {name: "Money per question", vals: [4, 20, 200, 400, 2000, 8000, 20000, 40000, 1000000, 4000000], cost: [0, 10, 100, 1000, 10000, 75000, 300000, 1000000, 10000000, 100000000], fmt: v => money(v)},
  streak: {name: "Streak bonus", vals: [4, 12, 40, 200, 1000, 4800, 26000, 140000, 700000, 4000000], cost: [0, 20, 200, 2000, 20000, 200000, 2000000, 20000000, 200000000, 2000000000], fmt: v => money(v) + " per streak step"},
  mult: {name: "Multiplier", vals: [1, 1.5, 2, 3, 5, 8, 12, 18, 30, 100], cost: [0, 50, 300, 2000, 12000, 85000, 700000, 6500000, 65000000, 1000000000], fmt: v => "×" + v},
  ins: {name: "Insurance", vals: [0, 10, 25, 40, 50, 70, 80, 90, 95, 99], cost: [0, 10, 250, 1000, 25000, 100000, 1000000, 5000000, 25000000, 500000000], fmt: v => v + "% of losses covered"}
};
const PWS = {
  mini: {name: "Mini bonus", desc: "Next correct answer pays 2×.", pct: .02, min: 15},
  mega: {name: "Mega bonus", desc: "Next correct answer pays 5×.", pct: .05, min: 55},
  shield: {name: "Shield", desc: "Your next miss costs nothing and keeps your streak.", pct: .04, min: 25},
  disc: {name: "Discounter", desc: "Upgrades are 25% off for 30 seconds.", pct: .06, min: 60}
};
const THEMES = [["night", "Night", "#3a2856", 0], ["ocean", "Ocean", "#0b4f6c", 40], ["forest", "Forest", "#1f5130", 40], ["lava", "Lava", "#7a1f1f", 80], ["gold", "Vault", "#6b5200", 120], ["neon", "Neon", "#5b1f8f", 160]];
const AVS = [["a0", "#2fbf71", 0], ["a1", "#ff7a45", 30], ["a2", "#7d93ff", 30], ["a3", "#ff5da2", 60], ["a4", "#ffd23f", 60], ["a5", "#22b8cf", 90], ["a6", "#b06bff", 120], ["a7", "#ff5d5d", 200]];
const MODES = {clock: {secs: 420, label: "Beat the clock"}, goal: {goal: 1000000, label: "Race to $1M"}, blitz: {secs: 180, label: "Blitz"}};
const cashSt = () => { st.cash = Object.assign({best: {}, coins: 0, owned: {}, theme: "night", avatar: "a0", runs: []}, st.cash || {}); return st.cash; };
let cs = {s: null, units: [], mode: "clock"}, run = null, crTimer = null;
const setKey = () => `${cs.mode}|${cs.s}|${cs.units.slice().sort().join(",")}`;
function setCards() {
  let pool = CARDS.filter(c => c.s === cs.s && cs.units.includes(c.u));
  if (pool.length > 30) pool = pickFor(pool, 30);
  return pool;
}
function renderCash() {
  const C = cashSt();
  $("cs-setup").hidden = !!run; $("cs-run").hidden = !run; $("cs-end").hidden = true;
  if (run) return;
  const subs = SUBS.filter(s => !st.off[s.k]);
  if (!cs.s || !SUB[cs.s] || st.off[cs.s]) { cs.s = (subs[0] || SUBS[0]).k; cs.units = []; }
  if (!cs.units.length) cs.units = unitsOf(cs.s).filter(u => zoneOn(cs.s, u) && CARDS.some(c => c.s === cs.s && c.u === u && stat(c.id))).slice(-2);
  if (!cs.units.length) cs.units = unitsOf(cs.s).filter(u => zoneOn(cs.s, u)).slice(0, 2);
  if (!cs.units.length) cs.units = [1];
  $("cs-subs").innerHTML = subs.map(s => `<button class="chip" data-s="${s.k}" aria-pressed="${cs.s === s.k}">${esc(s.short)}</button>`).join("");
  $("cs-units").innerHTML = unitsOf(cs.s).map(u => `<button class="chip" data-u="${u}" aria-pressed="${cs.units.includes(u)}" style="font-size:14px;padding:4px 10px;min-height:36px">${u}. ${esc(SUB[cs.s].units[u])}</button>`).join("");
  const n = CARDS.filter(c => c.s === cs.s && cs.units.includes(c.u)).length;
  $("cs-setinfo").textContent = `${n} questions in this set${n > 30 ? ", 30 per run (due and weak ones first)" : ""}. Questions repeat, and the ones you miss come back sooner.`;
  $("cs-modes").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.m === cs.mode));
  const best = C.best[setKey()];
  $("cs-best").textContent = best ? (cs.mode === "goal" ? `Your best: ${fmtSecs(best.time)} to $1M (${fmtDate(best.d)}).` : `Your best: ${money(best.cash)} (${fmtDate(best.d)}).`) : "No run on this set yet. Your first one sets the record to beat.";
  $("cs-coins").textContent = C.coins.toLocaleString();
  $("cs-avs").innerHTML = AVS.map(([id, col, price]) => { const own = !price || C.owned[id]; return `<button class="item" data-av="${id}" aria-pressed="${C.avatar === id}">${art("av" + id, col, {label: "Avatar"})}<span>${C.avatar === id ? "Wearing" : own ? "Wear" : price + " coins"}</span></button>`; }).join("");
  $("cs-themes").innerHTML = THEMES.map(([id, name, col, price]) => { const own = !price || C.owned[id]; return `<button class="item" data-th="${id}" aria-pressed="${C.theme === id}"><span class="sw" style="background:${col}"></span><span>${name}</span><span class="muted" style="font-weight:600">${C.theme === id ? "On" : own ? "Use" : price + " coins"}</span></button>`; }).join("");
}
const fmtSecs = s => Math.floor(s / 60) + ":" + pad(Math.round(s % 60));
function lockerBuy(kind, id) {
  const C = cashSt(), list = kind === "av" ? AVS : THEMES, it = list.find(x => x[0] === id); if (!it) return;
  const price = it[kind === "av" ? 2 : 3];
  if (price && !C.owned[id]) {
    if (C.coins < price) { $("cs-lockmsg").textContent = `That costs ${price} coins. You have ${C.coins}.`; return; }
    C.coins -= price; C.owned[id] = true; $("cs-lockmsg").textContent = "Unlocked.";
  }
  if (kind === "av") C.avatar = id; else C.theme = id;
  save(); renderCash();
}
function startCash() {
  const cards = setCards(); if (!cards.length) return;
  const C = cashSt(), M = MODES[cs.mode], best = C.best[setKey()];
  run = {key: setKey(), mode: cs.mode, M, cards, cash: 0, lv: {mpq: 0, streak: 0, mult: 0, ins: 0}, streak: 0, bestStreak: 0, n: 0, ok: 0, ms: 0, seen: {}, miss: [], queue: [], pw: {}, disc: 0,
    start: Date.now(), paused: 0, snaps: [0], ghost: best || null, coins: 0, prevBest: best ? (cs.mode === "goal" ? best.time : best.cash) : 0, last: null};
  const th = THEMES.find(t => t[0] === C.theme) || THEMES[0], av = AVS.find(a => a[0] === C.avatar) || AVS[0];
  $("cs-run").style.setProperty("--theme", th[2]); $("cr-av").innerHTML = art("av" + av[0], av[1], {label: "Your avatar"});
  $("nav").hidden = true; renderCash(); clearInterval(crTimer); crTimer = setInterval(crTick, 250);
  crQuestion();
}
const elapsed = () => (Date.now() - run.start) / 1000;
function crTick() {
  if (!run) return;
  const t = elapsed();
  while (run.snaps.length <= Math.floor(t / 15)) run.snaps.push(run.cash);
  if (run.M.secs && t >= run.M.secs) return endCash();
  if (run.disc && Date.now() > run.disc) { run.disc = 0; if (!$("cr-shop").hidden) renderShop(); }
  crHud();
}
function crHud() {
  const t = elapsed(), M = run.M;
  $("cr-cash").textContent = money(run.cash);
  $("cr-streak").textContent = `Streak ${run.streak}`;
  if (M.secs) { const left = Math.max(0, M.secs - t); $("cr-clock").textContent = fmtSecs(left) + " left"; $("cr-bar").style.width = (100 * Math.min(1, t / M.secs)) + "%"; }
  else { $("cr-clock").textContent = fmtSecs(t); $("cr-bar").style.width = (100 * Math.min(1, Math.log10(run.cash + 1) / 6)) + "%"; }
  const g = run.ghost;
  if (g && g.snaps && M.secs) { const gi = Math.min(g.snaps.length - 1, Math.floor(t / 15)), gv = g.snaps[gi] || 0, diff = run.cash - gv; $("cr-ghost").textContent = diff >= 0 ? `${money(diff)} ahead of your best` : `${money(-diff)} behind your best`; }
  else if (g && M.goal) $("cr-ghost").textContent = `Best: ${fmtSecs(g.time)}`;
  else $("cr-ghost").textContent = "First run";
  const pw = []; if (run.pw.mini) pw.push("2× next"); if (run.pw.mega) pw.push("5× next"); if (run.pw.shield) pw.push("Shield up"); if (run.disc) pw.push("25% off upgrades"); if (run.lv.ins) pw.push(`Insured ${UPS.ins.vals[run.lv.ins]}%`);
  $("cr-pw").innerHTML = pw.map(x => `<span>${x}</span>`).join("");
}
function nextCard() {
  const r = run;
  for (let i = 0; i < r.queue.length; i++) if (r.queue[i].at <= r.n) return BYID[r.queue.splice(i, 1)[0].id];
  const unseen = r.cards.filter(c => !r.seen[c.id]); if (unseen.length) return unseen[Math.floor(rnd() * unseen.length)];
  const w = r.cards.filter(c => !r.last || c.id !== r.last).map(c => ({c, w: 1 / (1 + (r.seen[c.id].ok || 0))}));
  let x = rnd() * w.reduce((a, b) => a + b.w, 0); for (const o of w) { x -= o.w; if (x <= 0) return o.c; } return w[0].c;
}
function crQuestion() {
  const c = nextCard(); run.cur = c; run.last = c.id; run.shown = Date.now(); run.locked = false;
  run.opts = shuffle([c.a].concat(c.d));
  $("cr-q").hidden = false; $("cr-res").hidden = true; $("cr-shop").hidden = true;
  $("cr-topic").textContent = `${SUB[c.s].short} · ${c.t}`; $("cr-text").textContent = c.q;
  $("cr-opts").innerHTML = run.opts.map((o, i) => `<button class="opt" data-i="${i}"><kbd>${i + 1}</kbd><span>${esc(o)}</span></button>`).join("");
  crHud();
}
const perCorrect = () => { const L = run.lv; return (UPS.mpq.vals[L.mpq] + UPS.streak.vals[L.streak] * Math.max(0, run.streak - 1)) * UPS.mult.vals[L.mult]; };
function crAnswer(i) {
  const r = run; if (!r || r.locked) return; r.locked = true;
  const c = r.cur, ok = r.opts[i] === c.a, ms = Date.now() - r.shown, first = !r.seen[c.id];
  r.seen[c.id] = r.seen[c.id] || {n: 0, ok: 0}; r.seen[c.id].n++; r.n++; r.ms += Math.min(ms, 60000);
  grade(c.id, ok, ms, !first);
  $("cr-opts").querySelectorAll("button").forEach(b => { b.disabled = true; if (r.opts[+b.dataset.i] === c.a) b.classList.add("right"); else if (+b.dataset.i === i) b.classList.add("wrong"); });
  let msg;
  if (ok) {
    r.ok++; r.seen[c.id].ok++; r.streak++; r.bestStreak = Math.max(r.bestStreak, r.streak); r.coins++;
    let gain = perCorrect(), tag = "";
    if (r.pw.mega) { gain *= 5; r.pw.mega = false; tag = " (Mega 5×)"; } else if (r.pw.mini) { gain *= 2; r.pw.mini = false; tag = " (Mini 2×)"; }
    r.cash += gain; gainXp(2);
    msg = `<div class="res-ok">+${money(gain)}</div><b>Correct${tag}.</b> Streak ${r.streak}.`;
  } else {
    if (!r.miss.includes(c.id)) r.miss.push(c.id);
    r.queue.push({id: c.id, at: r.n + 3});
    if (r.pw.shield) { r.pw.shield = false; msg = `<div class="res-bad">Shielded</div><b>Wrong, but your shield took the hit.</b> The answer: ${esc(c.a)}.`; }
    else {
      const loss = Math.min(r.cash, Math.round(UPS.mpq.vals[r.lv.mpq] * UPS.mult.vals[r.lv.mult] * (1 - UPS.ins.vals[r.lv.ins] / 100)));
      r.cash -= loss; r.streak = 0;
      msg = `<div class="res-bad">−${money(loss)}</div><b>Not quite.</b> The answer: <b>${esc(c.a)}</b>.`;
    }
  }
  save();
  if (r.M.goal && r.cash >= r.M.goal) { crHud(); return endCash(); }
  $("cr-msg").innerHTML = msg; $("cr-why").textContent = c.e; $("cr-res").hidden = false; crHud();
  $("cr-next").focus({preventScroll: true});
}
let shopTab = "up";
function upCost(k) { const L = run.lv[k], base = UPS[k].cost[L + 1]; return base === undefined ? null : Math.round(base * (run.disc ? .75 : 1)); }
const pwCost = k => Math.max(PWS[k].min, Math.round(run.cash * PWS[k].pct));
function openShop() { if (!run) return; $("cr-q").hidden = true; $("cr-res").hidden = true; $("cr-shop").hidden = false; renderShop(); $("cr-back").focus({preventScroll: true}); }
function renderShop() {
  document.querySelectorAll("#cr-shop .tabs button").forEach(b => b.setAttribute("aria-pressed", b.dataset.tab === shopTab));
  if (shopTab === "up") {
    $("cr-shoplist").innerHTML = Object.entries(UPS).map(([k, u]) => { const L = run.lv[k], cost = upCost(k); return `<div class="up"><div><b>${u.name}</b> · now ${u.fmt(u.vals[L])}${cost !== null ? `<br><span class="muted" style="font-size:14px">Next: ${u.fmt(u.vals[L + 1])}</span>` : ""}<div class="pips">${u.vals.map((_, i) => `<i class="${i <= L ? "on" : ""}"></i>`).join("")}</div></div>${cost === null ? `<b>Maxed</b>` : `<button class="buy" data-up="${k}" ${run.cash < cost ? "disabled" : ""}>Buy<small>${money(cost)}</small></button>`}</div>`; }).join("")
      + `<p class="muted" style="margin:10px 0 0;font-size:14px">Each correct answer pays ${money(perCorrect())} right now (${money(UPS.mpq.vals[run.lv.mpq])} + streak bonus, × multiplier). A miss costs ${money(Math.round(UPS.mpq.vals[run.lv.mpq] * UPS.mult.vals[run.lv.mult] * (1 - UPS.ins.vals[run.lv.ins] / 100)))}.</p>`;
  } else {
    $("cr-shoplist").innerHTML = Object.entries(PWS).map(([k, p]) => { const cost = pwCost(k), active = k === "disc" ? run.disc : run.pw[k]; return `<div class="up"><div><b>${p.name}</b><br><span class="muted" style="font-size:14px">${p.desc}</span></div>${active ? "<b>Active</b>" : `<button class="buy" data-pw="${k}" ${run.cash < cost ? "disabled" : ""}>Buy<small>${money(cost)}</small></button>`}</div>`; }).join("");
  }
  crHud();
}
function buy(kind, k) {
  if (kind === "up") { const cost = upCost(k); if (cost === null || run.cash < cost) return; run.cash -= cost; run.lv[k]++; }
  else { const cost = pwCost(k); if (run.cash < cost) return; run.cash -= cost; if (k === "disc") run.disc = Date.now() + 30000; else run.pw[k] = true; }
  renderShop();
}
function endCash(quit) {
  clearInterval(crTimer); crTimer = null;
  const r = run; if (!r) return; run = null; $("nav").hidden = false;
  const C = cashSt(), secs = Math.round((Date.now() - r.start) / 1000), d = today();
  const reached = r.M.goal ? r.cash >= r.M.goal : true, full = r.M.secs ? secs >= r.M.secs - 1 : reached;
  let record = false;
  if (!quit && full && r.n) {
    const prev = C.best[r.key];
    if (r.M.goal) { if (!prev || secs < prev.time) { C.best[r.key] = {time: secs, cash: r.cash, d}; record = true; } }
    else if (!prev || r.cash > prev.cash) { while (r.snaps.length <= Math.floor(secs / 15)) r.snaps.push(r.cash); C.best[r.key] = {cash: r.cash, snaps: r.snaps, d}; record = true; }
  }
  const bonus = record && r.prevBest ? 25 : 0; C.coins += r.coins + bonus;
  C.runs.unshift({d, key: r.key, cash: r.cash, secs, ok: r.ok, n: r.n}); C.runs = C.runs.slice(0, 50);
  st.h.unshift({d, t: `Cash Run: ${MODES[r.mode].label}, ${SUB[r.cards[0].s].short} unit ${[...new Set(r.cards.map(c => c.u))].sort().join(", ")}`, ok: r.ok, n: r.n, ms: Math.round(r.ms / Math.max(1, r.n))}); st.h = st.h.slice(0, 300);
  save(); checkRewards();
  $("cs-setup").hidden = true; $("cs-run").hidden = true; $("cs-end").hidden = false; top_();
  $("ce-title").textContent = record ? (r.prevBest ? "New record!" : "Record set") : quit || !full ? "Run ended early" : `${money(r.cash)}`;
  $("ce-line").textContent = r.M.goal ? (reached ? `You hit $1M in ${fmtSecs(secs)}.${r.prevBest && !record ? ` Your best is ${fmtSecs(r.prevBest)}.` : ""}` : `You reached ${money(r.cash)} in ${fmtSecs(secs)}. Early exits don't count as records.`)
    : full ? `${money(r.cash)} in ${fmtSecs(r.M.secs)}.${r.prevBest && !record ? ` Your best is ${money(r.prevBest)}, so ${money(r.prevBest - r.cash)} to go.` : ""}` : "Early exits don't count as records. Your answers still count toward your cards.";
  $("ce-kpis").innerHTML = [["Correct", `${r.ok}/${r.n}`], ["Accuracy", r.n ? Math.round(100 * r.ok / r.n) + "%" : "-"], ["Best streak", r.bestStreak], ["Coins", "+" + (r.coins + bonus)]].map(([k, v]) => `<div class="kpi"><span class="muted">${k}</span><b>${v}</b></div>`).join("");
  const g = r.ghost && r.ghost.snaps;
  $("ce-chart").innerHTML = r.M.secs && r.snaps.length > 2 ? cashChart(r.snaps, g) : "";
  $("ce-miss").innerHTML = r.miss.length ? `<h3 style="font-size:20px;margin:18px 0 8px">Missed this run</h3><div class="scroll"><table class="stack"><thead><tr><th>Question</th><th>Answer</th></tr></thead><tbody>${r.miss.map(id => `<tr><td>${esc(BYID[id].q)}</td><td><b>${esc(BYID[id].a)}</b></td></tr>`).join("")}</tbody></table></div>` : "";
  $("ce-again").onclick = () => { $("cs-end").hidden = true; startCash(); };
}
function cashChart(a, g) {
  const W = 600, H = 160, n = Math.max(a.length, g ? g.length : 0), max = Math.max(1, ...a, ...(g || [])), x = i => 40 + i * (W - 50) / Math.max(1, n - 1), y = v => H - 22 - (v / max) * (H - 36);
  const line = (arr, col, dash) => `<polyline fill="none" stroke="${col}" stroke-width="3" ${dash ? 'stroke-dasharray="6 5"' : ""} points="${arr.map((v, i) => x(i).toFixed(1) + "," + y(v).toFixed(1)).join(" ")}"/>`;
  return `<h3 style="font-size:20px;margin:6px 0 4px">Cash over time</h3><svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto" role="img" aria-label="Cash over time, this run versus your best"><line x1="40" x2="${W - 10}" y1="${H - 22}" y2="${H - 22}" stroke="#d9ceb0"/><text x="36" y="${y(max) + 4}" text-anchor="end" font-size="12" fill="#6b5c80">${money(max)}</text><text x="36" y="${H - 18}" text-anchor="end" font-size="12" fill="#6b5c80">$0</text>${g ? line(g, "#9b87c9", true) : ""}${line(a, "#0b8a4a")}<text x="${W - 10}" y="${H - 4}" text-anchor="end" font-size="12" fill="#6b5c80">minutes →</text></svg><p class="muted" style="margin:0;font-size:14px">Green: this run.${g ? " Dashed: your best." : ""}</p>`;
}
$("cs-subs").onclick = e => { const b = e.target.closest("button[data-s]"); if (!b) return; cs.s = b.dataset.s; cs.units = []; renderCash(); };
$("cs-units").onclick = e => { const b = e.target.closest("button[data-u]"); if (!b) return; const u = +b.dataset.u; if (cs.units.includes(u)) { if (cs.units.length > 1) cs.units = cs.units.filter(x => x !== u); } else cs.units.push(u); renderCash(); };
$("cs-modes").onclick = e => { const b = e.target.closest("button[data-m]"); if (b) { cs.mode = b.dataset.m; renderCash(); } };
$("cs-start").onclick = startCash;
$("cs-avs").onclick = e => { const b = e.target.closest("button[data-av]"); if (b) lockerBuy("av", b.dataset.av); };
$("cs-themes").onclick = e => { const b = e.target.closest("button[data-th]"); if (b) lockerBuy("th", b.dataset.th); };
$("cr-opts").onclick = e => { const b = e.target.closest("button"); if (b && !b.disabled) crAnswer(+b.dataset.i); };
$("cr-next").onclick = () => { if (run) crQuestion(); };
$("cr-shop2").onclick = openShop; $("cr-shopbtn").onclick = openShop;
$("cr-back").onclick = () => { if (!run) return; if (run.locked) crQuestion(); else { $("cr-shop").hidden = true; $("cr-q").hidden = false; } };
$("cr-shoplist").onclick = e => { const b = e.target.closest("button"); if (!b || b.disabled) return; if (b.dataset.up) buy("up", b.dataset.up); else if (b.dataset.pw) buy("pw", b.dataset.pw); };
document.querySelector("#cr-shop .tabs").onclick = e => { const b = e.target.closest("button[data-tab]"); if (b) { shopTab = b.dataset.tab; renderShop(); } };
$("cr-end").onclick = () => endCash(true);
$("ce-setup").onclick = () => renderCash();
addEventListener("keydown", e => {
  if (view !== "cash" || !run) return;
  if (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
  if (!$("cr-q").hidden && /^[1-4]$/.test(e.key) && !run.locked) crAnswer(+e.key - 1);
  else if (e.key === "Enter") { e.preventDefault(); if (!$("cr-res").hidden) crQuestion(); else if (!$("cr-shop").hidden) $("cr-back").click(); }
  else if (e.key.toLowerCase() === "s" && (!$("cr-res").hidden || !$("cr-q").hidden)) openShop();
});

// ---------- views ----------
const VIEWS = ["cash", "map", "zone", "battle", "result", "binder", "ghosts", "daily", "trials", "records", "settings"];
let view = "cash", zoneSel = null;
function show(v) {
  if (battle && v !== "battle") { clearCard(); clearInterval(ticker); battle = null; }
  if (run && v !== "cash") endCash(true);
  view = v; VIEWS.forEach(x => { $(x).hidden = x !== v; });
  const navv = v === "zone" ? "map" : v;
  $("nav").querySelectorAll("button").forEach(b => { if (b.dataset.v === navv) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
  $("nav").hidden = v === "battle" || (v === "cash" && !!run);
  top_();
  ({cash: renderCash, map: renderMap, binder: renderBinder, ghosts: renderGhosts, daily: renderDaily, trials: renderTrials, records: renderRecords, settings: renderSettings, zone: renderZone})[v]?.();
  scrollTo(0, 0);
}
function top_() {
  $("streak").textContent = st.streak && (st.last === today() || st.last === addDays(today(), -1)) ? st.streak : 0;
  $("power").textContent = power().toLocaleString();
  const L = lvlOf(st.xp); $("lvl").textContent = L; $("xpbar").style.width = (100 * (st.xp - lvlStart(L)) / (lvlStart(L + 1) - lvlStart(L))).toFixed(0) + "%";
}
const regionsSorted = () => SUBS.slice().sort((a, b) => (st.off[a.k] ? 1 : 0) - (st.off[b.k] ? 1 : 0) || (a.exam || "9").localeCompare(b.exam || "9"));
function nextZone() {
  for (const s of regionsSorted()) { if (st.off[s.k]) continue; for (const u of unitsOf(s.k)) if (zoneOn(s.k, u) && capture(zoneCards(s.k, u)) < .75) return [s.k, u]; }
  return null;
}
function renderMap() {
  const due = dueCount(), z = nextZone(), d = today();
  if (due) {
    const zones = new Set(CARDS.filter(c => on(c) && isDue(c.id)).map(c => c.s + c.u));
    $("t-title").textContent = "Your territory is under attack"; $("t-line").textContent = `${due} card${due > 1 ? "s are" : " is"} slipping across ${zones.size} zone${zones.size > 1 ? "s" : ""}. Win ${due > 1 ? "them" : "it"} back before ${due > 1 ? "they fade" : "it fades"}.`;
    $("t-go").textContent = "Defend"; $("t-go").onclick = startRaid;
  } else if (z) {
    $("t-title").textContent = `Next conquest: ${guardName(z[0], z[1])}`; $("t-line").textContent = `Guardian of ${SUB[z[0]].name} unit ${z[1]}, ${SUB[z[0]].units[z[1]]}. New cards are shown to you before you have to recall them.`;
    $("t-go").textContent = "Attack"; $("t-go").onclick = () => startZone(z[0], z[1]);
  } else { $("t-title").textContent = "Every zone captured"; $("t-line").textContent = "Fight the exam bosses or race your ghosts to stay sharp."; $("t-go").textContent = "Race a ghost"; $("t-go").onclick = () => show("ghosts"); }
  const nr = st.rw.find(w => !w.got);
  $("t-sub").innerHTML = (st.daily[d] ? "Daily Sphinx done today." : `<a href="#" id="t-daily" style="color:var(--gold);font-weight:700">Daily Sphinx is waiting.</a>`) + (nr ? ` Next reward: ${esc(nr.text)} (${esc(rwLabel(nr))}, ${esc(rwProg(nr))}).` : "");
  const td = $("t-daily"); if (td) td.onclick = e => { e.preventDefault(); startDaily(); };
  const nb = SUBS.filter(s => s.exam && !st.off[s.k] && daysUntil(s.exam) >= 0).sort((a, b) => a.exam.localeCompare(b.exam))[0];
  $("boss-next").innerHTML = nb ? `${bossArt(nb.k)}<b>${daysUntil(nb.exam)} days</b><span>until the ${esc(nb.short)} boss is real</span><span class="muted" style="font-size:14px">${esc(nb.examNote)}</span>` : "";
  $("regions").innerHTML = regionsSorted().map(s => {
    const off = st.off[s.k], us = unitsOf(s.k), dl = s.exam ? daysUntil(s.exam) : null, bx = st.boss[s.k] || {};
    const nodes = us.map(u => {
      const cs = zoneCards(s.k, u), cap = capture(cs), seen = cs.some(c => stat(c.id)), att = cs.filter(c => on(c) && isDue(c.id)).length, zon = zoneOn(s.k, u);
      const style = seen && zon ? `background:conic-gradient(#ffd23f ${(cap * 100).toFixed(0)}%, #fff 0)` : "";
      return `<button class="node" data-k="${s.k}" data-u="${u}" aria-label="${esc(s.short)} unit ${u}, ${esc(s.units[u])}: ${zon ? Math.round(cap * 100) + "% captured" + (att ? `, ${att} under attack` : "") : "off"}"><span class="orb ${!zon ? "off" : !seen ? "dark" : ""}" style="${style}">${cap >= .75 ? "★" : seen || !zon ? u : "?"}${att ? '<span class="ring pulse"></span>' : ""}</span><small>${esc(s.units[u])}</small></button>`;
    }).join('<span class="link" aria-hidden="true"></span>');
    const boss = `<span class="link" aria-hidden="true"></span><button class="node boss" data-boss="${s.k}" aria-label="${esc(s.short)} exam boss"><span class="orb">${bx.won ? "★" : "!"}</span><small>Exam boss${bx.best ? ` · best ${bx.best}%` : ""}</small></button>`;
    return `<section class="region" style="background:${s.color}${off ? ";opacity:.45" : ""}"><header><h3>${esc(s.name)}</h3><span>${off ? "Off in Settings" : regionDone(s.k) ? "Conquered" : dl === null ? "" : dl < 0 ? "Exam done" : `Boss in ${dl} days · ${esc(s.examNote)}`}</span></header><div class="path">${nodes}${s.exam ? boss : ""}</div></section>`;
  }).join("");
  syncWorld();
}
// Data for the 3D map (map3d.js).
let listMode = false;
try { listMode = localStorage.getItem("rr-list-map") === "1"; } catch (e) {}
function mapData() {
  return regionsSorted().map(s => ({k: s.k, name: s.name, short: s.short, color: s.color, off: !!st.off[s.k], exam: s.exam, daysLeft: s.exam ? daysUntil(s.exam) : null, boss: st.boss[s.k] || {},
    zones: unitsOf(s.k).map(u => { const cs = zoneCards(s.k, u); return {u, name: s.units[u], cap: capture(cs), seen: cs.some(c => stat(c.id)), att: cs.filter(c => on(c) && isDue(c.id)).length, on: zoneOn(s.k, u)}; })}));
}
function syncWorld() {
  const has = !!(window.RR3D && window.RR3D.ok);
  $("world").hidden = !has || listMode; $("regions").hidden = has && !listMode;
  $("w-list").textContent = listMode ? "Show 3D" : "Show as list";
  if (has && !listMode) window.RR3D.update(mapData());
  if (has && listMode && !$("w-show3d")) { const b = document.createElement("button"); b.id = "w-show3d"; b.textContent = "Show 3D map"; b.className = "ghost"; b.style.justifySelf = "start"; b.onclick = () => $("w-list").click(); $("regions").prepend(b); }
}
window.RRmap = {
  openZone: (k, u) => { zoneSel = {k, u}; show("zone"); },
  openBoss: k => { zoneSel = {k, boss: true}; show("zone"); },
  ready: () => { if (view === "map") syncWorld(); }
};
$("w-list").onclick = () => { listMode = !listMode; try { localStorage.setItem("rr-list-map", listMode ? "1" : "0"); } catch (e) {} syncWorld(); };
function renderZone() {
  const z = zoneSel; if (!z) return show("map");
  const s = SUB[z.k];
  if (z.boss) {
    const bx = st.boss[z.k] || {}, cs = CARDS.filter(c => c.s === z.k && on(c)), dl = daysUntil(s.exam);
    $("z-art").innerHTML = bossArt(z.k, {mood: "angry"}); $("z-region").textContent = s.name; $("z-name").textContent = "Exam boss"; $("z-unit").textContent = `Real exam: ${s.examNote}${dl >= 0 ? ` · ${dl} days away` : ""}`;
    $("z-stats").innerHTML = [["Readiness", Math.round(100 * capture(cs)) + "%"], ["Best hit", (bx.best || 0) + "%"], ["Attempts", bx.tries || 0], ["Status", bx.won ? "Defeated" : "Undefeated"]].map(([k, v]) => `<div><span class="muted">${k}</span><b>${v}</b></div>`).join("");
    $("z-fight").textContent = "Challenge the boss"; $("z-fight").onclick = () => startBoss(z.k);
    $("z-cards").hidden = true; $("z-list").hidden = true; return;
  }
  const cs = zoneCards(z.k, z.u), zon = zoneOn(z.k, z.u), att = cs.filter(c => isDue(c.id)).length, zr = st.zone[z.k + ":" + z.u] || {};
  $("z-art").innerHTML = zoneArt(z.k, z.u, {dim: !zon}); $("z-region").textContent = s.name; $("z-name").textContent = guardName(z.k, z.u); $("z-unit").textContent = `Guardian of unit ${z.u}: ${s.units[z.u]}`;
  $("z-stats").innerHTML = [["Captured", Math.round(100 * capture(cs)) + "%"], ["Cards", `${cs.filter(c => stat(c.id)).length}/${cs.length}`], ["Under attack", att], ["Wins", zr.wins || 0]].map(([k, v]) => `<div><span class="muted">${k}</span><b>${v}</b></div>`).join("");
  $("z-fight").textContent = zon ? "Battle" : "Battle anyway"; $("z-fight").onclick = () => startZone(z.k, z.u);
  $("z-cards").hidden = false; $("z-list").hidden = true; $("z-list").innerHTML = `<div class="bgrid">${cs.map(c => mini(c, true)).join("")}</div>`;
}
let bdS = "all", bdR = -1;
function renderBinder() {
  const got = CARDS.filter(c => stat(c.id)).length, leg = CARDS.filter(c => rankOf(c.id) === 5).length;
  $("bd-line").textContent = `${got} of ${CARDS.length} cards collected · ${leg} Legendary. Cards rank up each time you recall them on schedule, and drop back to Common when you miss.`;
  $("bd-filter").innerHTML = [["all", "All subjects"]].concat(SUBS.map(s => [s.k, s.short])).map(([k, n]) => `<button class="chip" data-s="${k}" aria-pressed="${bdS === k}">${esc(n)}</button>`).join("");
  $("bd-rank").innerHTML = [[-1, "Any rank"]].concat(RANKS.map((r, i) => [i, r])).map(([i, n]) => `<button class="chip" data-r="${i}" aria-pressed="${bdR === i}">${n} ${i >= 0 ? `(${CARDS.filter(c => (bdS === "all" || c.s === bdS) && rankOf(c.id) === i).length})` : ""}</button>`).join("");
  const list = CARDS.filter(c => (bdS === "all" || c.s === bdS) && (bdR < 0 || rankOf(c.id) === bdR)).sort((a, b) => rankOf(b.id) - rankOf(a.id));
  $("bd-grid").innerHTML = list.map(c => mini(c, true)).join("") || `<p class="muted">No cards here yet.</p>`;
}
function renderGhosts() {
  $("races").innerHTML = SUBS.filter(s => !st.off[s.k]).map(s => {
    const r = st.race[s.k] || {best: 0, runs: []}, last = r.runs.slice(0, 5).map(x => x.s);
    return `<div class="card"><div style="display:flex;gap:12px;align-items:center"><div style="width:64px;flex:none">${ghostSvg}</div><div><h3 style="font-size:20px">${esc(s.name)}</h3><div class="muted">${r.best ? `Best ${r.best} · last ${last.join(", ")}` : "No ghost yet. Your first run sets it."}</div></div></div><div class="lane" aria-hidden="true"><span class="me" style="width:${r.best ? Math.min(100, 100 * (last[0] || 0) / r.best) : 0}%;background:${s.color}"></span></div><button class="go" data-k="${s.k}">Race</button></div>`;
  }).join("");
}
function renderDaily() {
  const d = today(), done = st.daily[d];
  $("d-go").textContent = done ? "Play again (doesn't change today's result)" : "Play today's puzzle";
  const days = []; for (let i = 27; i >= 0; i--) days.push(addDays(d, -i));
  $("d-cal").innerHTML = days.map(x => { const dy = st.daily[x], played = st.d[x] && st.d[x].n; return `<div title="${x}" style="aspect-ratio:1;border-radius:10px;border:2px solid var(--line);display:grid;place-items:center;font-weight:800;font-size:13px;background:${dy && dy.won ? "var(--gold)" : dy ? "#ffe9a8" : played ? "#d7ccec" : "#fff"}">${Number(x.slice(8))}</div>`; }).join("");
}
function renderTrials() {
  const d = today(), open = RR.tests.filter(t => !t.opens || t.opens <= d), soon = RR.tests.filter(t => t.opens && t.opens > d);
  $("tr-list").innerHTML = open.map(t => { const last = st.h.find(h => h.t === t.title); return `<div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:12px 0;border-top:2px solid #eee3c4"><div style="flex:1 1 260px"><b>${esc(t.title)}</b><br><span class="muted">${esc(t.note || "")} ${t.minutes ? t.minutes + " min." : ""}${last ? ` Last: ${last.ok}/${last.n}.` : ""}</span></div><button class="go" data-t="${esc(t.id)}">Start trial</button></div>`; }).join("")
    + soon.map(t => `<div style="padding:12px 0;border-top:2px solid #eee3c4"><b>${esc(t.title)}</b><br><span class="muted">Opens ${fmtDate(t.opens)}.</span></div>`).join("") || "<p class='muted'>No trials yet.</p>";
}
let recWho = null;
function renderRecords() {
  const p = players.find(x => x.id === recWho), data = p && p.id !== uid ? Object.assign(blank(), p.data.st) : st;
  const seen = CARDS.filter(c => data.c[c.id]), n = seen.reduce((a, c) => a + data.c[c.id].n, 0), ok = seen.reduce((a, c) => a + data.c[c.id].ok, 0);
  const pick = players.length ? `<label style="display:block;margin-top:12px">Player: <select id="rc-who">${players.map(x => `<option value="${x.id}" ${x.id === (recWho || uid) ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>` : "";
  $("rc-sum").innerHTML = (n ? `Level ${lvlOf(data.xp || 0)} · ${seen.length} of ${CARDS.length} cards collected · ${Math.round(100 * ok / n)}% accuracy over ${n} answers · ${Object.values(data.boss || {}).filter(b => b.won).length} exam bosses beaten.` : "No battles yet.") + pick;
  const w = $("rc-who"); if (w) w.onchange = () => { recWho = w.value; renderRecords(); };
  $("rc-subj").innerHTML = SUBS.map(s => { const cs = CARDS.filter(c => c.s === s.k), sn = cs.filter(c => data.c[c.id]), a = sn.reduce((x, c) => x + data.c[c.id].n, 0), o = sn.reduce((x, c) => x + data.c[c.id].ok, 0), ms = sn.reduce((x, c) => x + data.c[c.id].ms, 0); return `<tr><td>${esc(s.name)}</td><td>${sn.length}/${cs.length}</td><td>${sn.filter(c => data.c[c.id].b >= 4).length}</td><td>${a ? Math.round(100 * o / a) + "%" : "-"}</td><td>${a ? (ms / a / 1000).toFixed(1) + " s" : "-"}</td></tr>`; }).join("");
  const topics = {}; seen.forEach(c => { const k = c.s + "|" + c.t, t = topics[k] = topics[k] || {s: c.s, t: c.t, n: 0, ok: 0}; t.n += data.c[c.id].n; t.ok += data.c[c.id].ok; });
  $("rc-weak").innerHTML = Object.values(topics).filter(t => t.n >= 2).sort((a, b) => a.ok / a.n - b.ok / b.n).slice(0, 10).map(t => `<tr><td>${esc(t.t)}</td><td>${esc(SUB[t.s].short)}</td><td>${Math.round(100 * t.ok / t.n)}%</td><td>${t.n}</td></tr>`).join("") || `<tr><td colspan="4">Not enough answers yet.</td></tr>`;
  $("rc-hist").innerHTML = (data.h || []).slice(0, 40).map(h => `<tr><td>${esc(fmtDate(h.d))}</td><td>${esc(h.t)}</td><td>${h.t.startsWith("Ghost race") ? `${h.ok} correct` : `${h.ok}/${h.n}${h.won === true ? " · won" : h.won === false ? " · lost" : ""}`}</td></tr>`).join("") || `<tr><td colspan="3">Nothing yet.</td></tr>`;
}
function renderSettings() {
  $("rw-region").innerHTML = SUBS.map(s => `<option value="${s.k}">${esc(s.name)}</option>`).join("");
  $("rw-list").innerHTML = st.rw.length ? st.rw.map((w, i) => `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:8px 0;border-top:2px solid #eee3c4"><span style="flex:1 1 240px"><b>${esc(w.text)}</b><br><span class="muted">${esc(rwLabel(w))} · ${w.got ? "earned " + fmtDate(w.got) : esc(rwProg(w))}</span></span><button class="ghost" data-del="${i}" style="min-height:36px;padding:4px 12px">Remove</button></div>`).join("") : `<p class="muted" style="margin:0">No rewards yet.</p>`;
  $("subsets").innerHTML = SUBS.map(s => `<div style="margin-bottom:14px"><div style="display:flex;gap:10px;align-items:center;margin-bottom:6px"><button class="chip" data-off="${s.k}" aria-pressed="${!st.off[s.k]}">${esc(s.name)}</button><span class="muted" style="font-size:14px">${s.cards.length} cards</span></div><div class="chips">${Object.entries(s.units).map(([n, name]) => `<button class="chip" data-off="${s.k}:${n}" aria-pressed="${!st.off[s.k + ":" + n]}" style="font-size:14px;padding:4px 10px;min-height:36px">${n}. ${esc(name)}</button>`).join("")}</div></div>`).join("") + (syncNote ? `<p class="muted">${esc(syncNote)}</p>` : "");
}

// ---------- backup ----------
const backupText = () => JSON.stringify({app: "recall-rush", v: 2, exported: new Date().toISOString(), st});
function checkBackup(txt) {
  const note = $("im-note"); note.hidden = false;
  try {
    const o = JSON.parse(txt), s = o.st || o; if (!s || typeof s.c !== "object") throw 0;
    const p = Object.assign(blank(), s);
    note.innerHTML = `Backup found: ${Object.keys(p.c).length} cards, level ${lvlOf(p.xp || 0)}. <button class="go" id="im-yes">Replace my progress with this backup</button>`;
    $("im-yes").onclick = () => { st = p; save(); note.textContent = "Restored."; top_(); };
  } catch (e) { note.textContent = "That doesn't look like a Road to May backup."; }
}

// ---------- events ----------
$("nav").onclick = e => { const b = e.target.closest("button"); if (b) show(b.dataset.v); };
$("regions").onclick = e => { const n = e.target.closest(".node"); if (!n) return; zoneSel = n.dataset.boss ? {k: n.dataset.boss, boss: true} : {k: n.dataset.k, u: +n.dataset.u}; show("zone"); };
$("z-back").onclick = () => show("map");
$("z-cards").onclick = () => { $("z-list").hidden = !$("z-list").hidden; };
$("b-next").onclick = () => { if (!battle || !step) return; if (step.f === "learn") battle.i++; next(); };
$("b-quit").onclick = () => { if (battle && battle.n) finish(); else show(battle && battle.kind === "race" ? "ghosts" : battle && battle.kind === "trial" ? "trials" : "map"); };
$("bd-filter").onclick = e => { const b = e.target.closest("button"); if (b) { bdS = b.dataset.s; renderBinder(); } };
$("bd-rank").onclick = e => { const b = e.target.closest("button"); if (b) { bdR = +b.dataset.r; renderBinder(); } };
$("races").onclick = e => { const b = e.target.closest("button[data-k]"); if (b) startRace(b.dataset.k); };
$("d-go").onclick = startDaily;
$("tr-list").onclick = e => { const b = e.target.closest("button[data-t]"); if (b) startTrial(b.dataset.t); };
$("rw-kind").onchange = () => { const r = $("rw-kind").value === "region"; $("rw-region").hidden = !r; $("rw-n").hidden = r; };
$("rw-add").onclick = () => { const text = $("rw-text").value.trim(); if (!text) { $("rw-text").focus(); return; } st.rw.push({kind: $("rw-kind").value, n: Math.max(1, +$("rw-n").value || 1), region: $("rw-region").value, text}); $("rw-text").value = ""; save(); checkRewards(); renderSettings(); };
$("rw-list").onclick = e => { const b = e.target.closest("button[data-del]"); if (b) { st.rw.splice(+b.dataset.del, 1); save(); renderSettings(); } };
$("subsets").onclick = e => { const b = e.target.closest("button[data-off]"); if (!b) return; const k = b.dataset.off; if (st.off[k]) delete st.off[k]; else st.off[k] = true; save(); renderSettings(); };
$("ex-file").onclick = () => { try { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([backupText()], {type: "application/json"})); a.download = `road-to-may-backup-${today()}.json`; document.body.appendChild(a); a.click(); a.remove(); } catch (e) {} };
$("ex-copy").onclick = async () => { try { await navigator.clipboard.writeText(backupText()); $("ex-copy").textContent = "Copied"; } catch (e) { $("im-text").value = backupText(); $("ex-copy").textContent = "Select the text below and copy it"; } };
$("im-file").onchange = e => { const f = e.target.files[0]; if (!f) return; f.text().then(checkBackup); e.target.value = ""; };
$("im-check").onclick = () => checkBackup($("im-text").value);
$("reset").onclick = () => { $("reset-note").hidden = false; };
$("reset-no").onclick = () => { $("reset-note").hidden = true; };
$("reset-yes").onclick = () => { st = blank(); save(); $("reset-note").hidden = true; show("map"); };
addEventListener("keydown", e => {
  if (view !== "battle" || !battle || !step) return;
  if (document.activeElement && document.activeElement.tagName === "INPUT") return;
  const opts = $("opts");
  if (/^[1-4]$/.test(e.key) && opts && !opts.hidden) { const b = opts.querySelectorAll("button")[+e.key - 1]; if (b && !b.disabled) b.click(); }
  else if (e.key === " " && $("think") && !$("think").hidden) { e.preventDefault(); reveal(); }
  else if (e.key === "Enter" && !$("b-next").hidden && document.activeElement !== $("b-next")) $("b-next").click();
});

const hot = self.claude && self.claude.hot;
function boot() { show("cash"); connect(); }
if (hot && hot.ready) hot.ready(boot); else boot();
}
