// Recall Rush app. Decks live in decks/*.js, practice tests in quizzes.js.
// Progress is saved in this browser (localStorage). When the page runs as a Claude artifact,
// it also syncs to the player's Claude account.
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
const pad = n => String(n).padStart(2, "0");
const dstr = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const today = () => dstr(new Date());
const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return dstr(d); };
const daysUntil = s => Math.round((parse(s) - parse(today())) / 86400000);
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const fmtDate = s => parse(s).toLocaleDateString("en-US", {month: "short", day: "numeric"});

// ---------- state ----------
const blank = () => ({c: {}, d: {}, xp: 0, streak: 0, last: "", best: {}, off: {}, h: [], updated: 0});
let st = blank();
try { const raw = localStorage.getItem(KEY); if (raw) st = Object.assign(blank(), JSON.parse(raw)); } catch (e) {}

let db = null, uid = null, userNs = null, players = [];
let saveChain = Promise.resolve(), saveTimer = null;
function save() {
  st.updated = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { $("sync").textContent = "Couldn't save in this browser"; }
  if (!db || !uid) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const copy = JSON.parse(JSON.stringify(st));
    saveChain = saveChain.then(() => db.doc("progress/" + uid).set({st: copy, updated: copy.updated}))
      .then(() => { $("sync").textContent = "Saved to your Claude account"; })
      .catch(() => { $("sync").textContent = "Saved on this device only"; });
  }, 800);
}
async function connect() {
  try {
    const c = self.claude;
    if (!c || !c.use) return;
    userNs = await c.use("user");
    db = await c.use("db");
    if (!db || !userNs) { db = null; return; }
    uid = await userNs.id();
    if (!uid) { db = null; return; }
    const snap = await db.doc("progress/" + uid).get();
    if (snap.exists) {
      const r = snap.data();
      if (r && r.st && (r.updated || 0) > (st.updated || 0)) {
        st = Object.assign(blank(), JSON.parse(JSON.stringify(r.st)));
        try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {}
        render();
      } else if ((st.updated || 0) > ((r && r.updated) || 0)) save();
      $("sync").textContent = "Saved to your Claude account";
    } else if (!(snap.metadata && snap.metadata.fromCache) && st.updated) save();
    if (await userNs.isOwner()) loadPlayers();
  } catch (e) { db = null; }
}

// ---------- card selection ----------
const on = c => !st.off[c.s] && !st.off[c.s + ":" + c.u];
const stat = id => st.c[id];
const isDue = id => { const s = stat(id); return s && s.due <= today(); };
const acc = id => { const s = stat(id); return s && s.n ? s.ok / s.n : 0; };
function interleave(ids) {
  const by = {}; ids.forEach(id => (by[BYID[id].s] = by[BYID[id].s] || []).push(id));
  const lists = shuffle(Object.values(by)); const out = [];
  while (lists.some(l => l.length)) lists.forEach(l => { if (l.length) out.push(l.shift()); });
  return out;
}
function buildMix() {
  const pool = CARDS.filter(on);
  const due = pool.filter(c => isDue(c.id)).sort((a, b) => stat(a.id).b - stat(b.id).b).map(c => c.id).slice(0, 14);
  const fresh = interleave(pool.filter(c => !stat(c.id)).sort((a, b) => a.u - b.u || (Math.random() - .5)).map(c => c.id));
  let pick = due.concat(fresh.slice(0, 20 - due.length));
  if (pick.length < 20) pick = pick.concat(pool.filter(c => !pick.includes(c.id) && stat(c.id)).sort((a, b) => acc(a.id) - acc(b.id)).map(c => c.id).slice(0, 20 - pick.length));
  return interleave(pick);
}
const missedIds = () => CARDS.filter(c => on(c) && stat(c.id) && stat(c.id).w).map(c => c.id);
function testCards(t) {
  if (t.cards) return t.cards.filter(id => BYID[id]);
  let out = [];
  (t.pick || []).forEach(p => { if (SUB[p.s]) out = out.concat(shuffle(CARDS.filter(c => c.s === p.s && p.u.includes(c.u)).map(c => c.id)).slice(0, p.n)); });
  return shuffle(out);
}

// ---------- sessions ----------
let sess = null, cur = null, shownAt = 0, locked = false, timers = [], ctimers = [];
const clearCard = () => { ctimers.forEach(clearTimeout); ctimers = []; };
const clearTimers = () => { clearCard(); timers.forEach(clearInterval); timers = []; };
const LABEL = {mix: "Today's mix", fix: "Fix my mistakes"};
function start(mode, opt = {}) {
  let q = [], title = LABEL[mode] || "", secs = 0;
  if (mode === "mix") q = buildMix();
  else if (mode === "fix") q = shuffle(missedIds()).slice(0, 20);
  else if (mode === "sprint") { q = shuffle(CARDS.filter(c => c.s === opt.s && on(c)).map(c => c.id)); if (!q.length) q = shuffle(CARDS.filter(c => c.s === opt.s).map(c => c.id)); title = "Sprint: " + SUB[opt.s].short; secs = 60; }
  else if (mode === "unit") { q = shuffle(CARDS.filter(c => c.s === opt.s && c.u === opt.u).map(c => c.id)).slice(0, 10); title = `${SUB[opt.s].short} unit ${opt.u}: ${SUB[opt.s].units[opt.u]}`; }
  else if (mode === "test") { const t = RR.tests.find(x => x.id === opt.id); q = testCards(t); title = t.title; secs = (t.minutes || 0) * 60; }
  if (!q.length) return;
  sess = {mode, opt, title, q, i: 0, ok: 0, n: 0, xp: 0, combo: 0, best: 0, ms: 0, up: 0, missed: [], again: [], end: secs ? Date.now() + secs * 1000 : 0, total: q.length};
  show("play"); $("h-mode").textContent = title;
  if (sess.end) timers.push(setInterval(tick, 500));
  nextCard();
}
function tick() {
  if (!sess || !sess.end) return;
  const left = Math.max(0, Math.round((sess.end - Date.now()) / 1000));
  $("h-clock").textContent = Math.floor(left / 60) + ":" + pad(left % 60);
  if (sess.mode === "sprint") hud();
  if (left <= 0 && sess.mode === "test") finish();
}
function nextCard() {
  clearCard();
  if (sess.end && Date.now() >= sess.end) return finish();
  if (sess.i >= sess.q.length) { if (sess.mode === "sprint") sess.q = sess.q.concat(shuffle(sess.q)); else return finish(); }
  cur = BYID[sess.q[sess.i]]; locked = false;
  const sub = $("c-sub"); sub.textContent = SUB[cur.s].short; sub.style.background = SUB[cur.s].color;
  $("c-topic").textContent = cur.t;
  $("c-q").textContent = cur.q;
  $("fb").hidden = true; $("next").hidden = true;
  $("opts").innerHTML = shuffle([cur.a].concat(cur.d)).map((o, i) => `<button class="opt" data-v="${esc(o)}"><kbd>${i + 1}</kbd><span>${esc(o)}</span></button>`).join("");
  shownAt = Date.now(); hud();
  const recall = sess.mode === "mix" || sess.mode === "fix" || sess.mode === "unit";
  $("think").hidden = !recall; $("opts").hidden = recall;
  if (recall) {
    const bar = $("think-bar"); bar.style.transition = "none"; bar.style.width = "0";
    requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.transition = "width 3s linear"; bar.style.width = "100%"; }));
    ctimers.push(setTimeout(reveal, 3000));
  }
}
function reveal() { if ($("think").hidden) return; $("think").hidden = true; $("opts").hidden = false; const b = $("opts").querySelector("button"); if (b) b.focus({preventScroll: true}); }
function hud() {
  $("h-combo").textContent = sess.combo; $("h-xp").textContent = sess.xp;
  const p = sess.mode === "sprint" ? 1 - Math.max(0, sess.end - Date.now()) / 60000 : sess.i / sess.q.length;
  $("h-prog").style.width = (Math.min(1, p) * 100).toFixed(1) + "%";
  if (!sess.end) $("h-clock").textContent = `${Math.min(sess.i + 1, sess.q.length)} of ${sess.q.length}`;
}
function answer(btn) {
  if (locked || !cur) return; locked = true;
  clearCard();
  const right = btn.dataset.v === cur.a, t = Date.now() - shownAt, d = today(), test = sess.mode === "test";
  if (st.last !== d) { st.streak = st.last === addDays(d, -1) ? st.streak + 1 : 1; st.last = d; }
  const day = st.d[d] = st.d[d] || {n: 0, ok: 0, xp: 0};
  const s = st.c[cur.id] = st.c[cur.id] || {b: 0, due: d, n: 0, ok: 0, ms: 0, w: false};
  const ms = Math.min(t, 60000);
  s.n++; s.ms += ms; day.n++; sess.n++; sess.ms += ms;
  let gain = 0;
  if (right) {
    s.ok++; day.ok++; sess.ok++; sess.combo++; sess.best = Math.max(sess.best, sess.combo);
    const before = s.b; s.b = Math.min(5, s.b + 1); if (s.b > before) sess.up++; s.w = false; s.due = addDays(d, GAPS[s.b]);
    const think = $("think").hidden && sess.mode !== "sprint" && !test ? 3 : 0;
    const speed = Math.max(0, Math.min(10, Math.round(10 * (1 - (t / 1000 - think - 2) / 10))));
    gain = Math.round((10 + speed) * (sess.combo >= 10 ? 2 : sess.combo >= 5 ? 1.5 : 1));
  } else {
    s.b = 1; s.w = true; s.due = d; sess.combo = 0; sess.missed.push(cur.id);
    if ((sess.mode === "mix" || sess.mode === "fix") && !sess.again.includes(cur.id)) { sess.again.push(cur.id); sess.q.splice(Math.min(sess.q.length, sess.i + 4), 0, cur.id); }
  }
  sess.xp += gain; st.xp += gain; day.xp += gain; sess.i++;
  const btns = $("opts").querySelectorAll("button");
  btns.forEach(b => { b.disabled = true; });
  if (test) { btn.classList.add("pick"); hud(); save(); renderTop(); ctimers.push(setTimeout(nextCard, 350)); return; }
  btns.forEach(b => { if (b.dataset.v === cur.a) b.classList.add("right"); else if (b === btn) b.classList.add("wrong"); });
  $("fb").innerHTML = (right ? `<b style="color:var(--ok)">Right!</b> +${gain} XP · ${(t / 1000).toFixed(1)} s. ` : `<b style="color:var(--bad)">Not quite.</b> Answer: ${esc(cur.a)}. `) + esc(cur.e);
  $("fb").hidden = false;
  const hc = $("h-combo"); hc.classList.remove("pop"); void hc.offsetWidth; if (right && sess.combo >= 5) hc.classList.add("pop");
  hud(); save(); renderTop();
  if (sess.mode === "sprint") { ctimers.push(setTimeout(nextCard, right ? 700 : 2200)); }
  else { $("next").hidden = false; $("next").focus({preventScroll: true}); }
}
function finish() {
  clearTimers(); $("h-clock").textContent = "";
  const s = sess; if (!s) return;
  const pct = s.n ? Math.round(100 * s.ok / s.n) : 0;
  if (s.mode === "sprint") st.best["sprint_" + s.opt.s] = Math.max(st.best["sprint_" + s.opt.s] || 0, s.xp);
  if ((s.mode === "unit" || s.mode === "test") && s.n) { st.h.unshift({d: today(), t: s.title, ok: s.ok, n: s.mode === "test" ? s.total : s.n, ms: Math.round(s.ms / s.n)}); st.h = st.h.slice(0, 300); }
  save();
  $("d-title").textContent = s.mode === "sprint" ? `Sprint over: ${s.xp} points` : s.mode === "test" ? `${s.title}: ${s.ok}/${s.total}` : pct >= 90 ? "Excellent round" : pct >= 75 ? "Solid round" : "Good practice, keep going";
  const k = [["Correct", `${s.ok}/${s.mode === "test" ? s.total : s.n}`], ["Accuracy", pct + "%"], ["Avg time", s.n ? (s.ms / s.n / 1000).toFixed(1) + " s" : "-"], ["Best combo", s.best], ["XP earned", s.xp]];
  k.push(s.mode === "sprint" ? ["Best sprint", st.best["sprint_" + s.opt.s] || 0] : ["Cards moved up", s.up]);
  if (s.mode === "test" && s.n < s.total) k.push(["Unanswered", s.total - s.n]);
  $("d-kpis").innerHTML = k.map(([l, v]) => `<div class="kpi"><span>${l}</span><b>${esc(v)}</b></div>`).join("");
  const miss = [...new Set(s.missed)].map(id => BYID[id]);
  $("d-misshead").hidden = !miss.length;
  $("d-miss").innerHTML = miss.map(c => `<div class="miss"><div><b>${esc(c.q)}</b></div><div>${esc(c.a)}</div><small class="muted">${esc(c.e)}</small></div>`).join("") || "<p>No misses. Those cards will come back after a longer gap.</p>";
  $("d-again").onclick = () => start(s.mode, s.opt);
  sess = null; cur = null; show("done");
}

// ---------- views ----------
const VIEWS = ["home", "exams", "report", "settings", "play", "done"];
function show(v) {
  VIEWS.forEach(x => $(x).hidden = x !== v);
  $("nav").querySelectorAll("button").forEach(b => b.setAttribute("aria-current", b.dataset.v === v ? "page" : "false"));
  $("nav").hidden = v === "play";
  scrollTo(0, 0);
  if (v === "home") renderHome(); else if (v === "exams") renderExams(); else if (v === "report") renderReport(st, ""); else if (v === "settings") renderSettings();
}
const level = xp => Math.floor(Math.sqrt(xp / 60)) + 1;
function renderTop() { $("streak").textContent = st.last === today() || st.last === addDays(today(), -1) ? st.streak : 0; $("xp").textContent = st.xp.toLocaleString(); $("lvl").textContent = level(st.xp); }
function mastery(data, s) { const list = CARDS.filter(c => (!s || c.s === s) && (s || on(c))); return list.length ? list.filter(c => data.c[c.id] && data.c[c.id].b >= 4).length / list.length : 0; }
function upcoming() { return SUBS.filter(s => s.exam && !st.off[s.k] && daysUntil(s.exam) >= 0).sort((a, b) => a.exam.localeCompare(b.exam)); }
function renderHome() {
  renderTop();
  const pool = CARDS.filter(on);
  $("due-n").textContent = pool.filter(c => isDue(c.id)).length; $("new-n").textContent = pool.filter(c => !stat(c.id)).length; $("today-n").textContent = (st.d[today()] || {n: 0}).n;
  const m = mastery(st); $("mast").textContent = Math.round(m * 100) + "%";
  $("ring").setAttribute("stroke-dasharray", (m * 314.2).toFixed(1) + " 400"); $("ring").style.opacity = m > 0 ? 1 : 0;
  const nx = upcoming()[0]; $("next-exam").textContent = nx ? `Next AP exam: ${nx.short}, ${fmtDate(nx.exam)} (${daysUntil(nx.exam)} days)` : "";
  const miss = missedIds().length;
  $("fix-line").textContent = miss ? `${miss} card${miss > 1 ? "s" : ""} you missed most recently.` : "Nothing to fix right now. Missed cards show up here.";
  $("play-fix").disabled = !miss;
  $("sprint-chips").innerHTML = SUBS.filter(s => !st.off[s.k]).map(s => `<button class="chip" data-s="${s.k}"><i style="background:${s.color}"></i>${esc(s.short)}${st.best["sprint_" + s.k] ? " · best " + st.best["sprint_" + s.k] : ""}</button>`).join("");
  const keep = $("uq-s").value;
  $("uq-s").innerHTML = SUBS.map(s => `<option value="${s.k}">${esc(s.short)}</option>`).join("");
  if (keep) $("uq-s").value = keep;
  fillUnits();
  const open = RR.tests.filter(t => !t.opens || t.opens <= today());
  const soon = RR.tests.filter(t => t.opens && t.opens > today());
  $("tests").innerHTML = open.map(t => { const last = st.h.find(h => h.t === t.title); return `<div class="test"><div><b>${esc(t.title)}</b><br><span class="muted">${esc(t.note || "")} ${t.minutes ? t.minutes + " min." : ""}${last ? ` Last score: ${last.ok}/${last.n}.` : ""}</span></div><button class="go" data-t="${esc(t.id)}">Take test</button></div>`; }).join("")
    + soon.map(t => `<div class="test"><div><b>${esc(t.title)}</b><br><span class="muted">Opens ${fmtDate(t.opens)}.</span></div></div>`).join("") || "<p class='muted'>No tests yet.</p>";
}
function fillUnits() { const s = SUB[$("uq-s").value]; if (!s) return; $("uq-u").innerHTML = Object.entries(s.units).map(([n, name]) => `<option value="${n}">Unit ${n}: ${esc(name)}</option>`).join(""); }
function renderExams() {
  const list = SUBS.slice().sort((a, b) => (a.exam || "9").localeCompare(b.exam || "9"));
  $("exam-list").innerHTML = list.map(s => {
    const d = s.exam ? daysUntil(s.exam) : null, m = Math.round(mastery(st, s.k) * 100);
    return `<div class="exam"><span class="tag" style="background:${s.color}">${esc(s.short)}</span><h3 style="font-size:20px;margin:10px 0 4px">${esc(s.name)}</h3><div class="muted">${esc(s.examNote)}</div>
      <div style="margin:12px 0"><span class="days">${d === null ? "-" : d < 0 ? "Done" : d}</span> ${d === null ? "" : d < 0 ? "" : "days to go"}</div>
      <div class="row" style="grid-template-columns:6em minmax(0,1fr) 3em"><span>Readiness</span><div class="bar"><span style="width:${m}%;background:${s.color}"></span></div><span>${m}%</span></div></div>`;
  }).join("");
}
function renderReport(data, who) {
  $("r-title").textContent = who ? `Progress report: ${who}` : "Progress report";
  const seen = CARDS.filter(c => data.c[c.id]);
  const n = seen.reduce((a, c) => a + data.c[c.id].n, 0), ok = seen.reduce((a, c) => a + data.c[c.id].ok, 0);
  $("r-sum").textContent = n ? `${seen.length} of ${CARDS.length} cards seen · ${Math.round(100 * ok / n)}% accuracy over ${n} answers · ${data.xp.toLocaleString()} XP · ${(data.h || []).length} quizzes and tests taken.` : "No answers yet. Play a round to start the report.";
  $("r-subj").innerHTML = SUBS.map(s => {
    const cs = CARDS.filter(c => c.s === s.k), sn = cs.filter(c => data.c[c.id]);
    const a = sn.reduce((x, c) => x + data.c[c.id].n, 0), o = sn.reduce((x, c) => x + data.c[c.id].ok, 0), ms = sn.reduce((x, c) => x + data.c[c.id].ms, 0);
    return `<tr><td>${esc(s.name)}</td><td>${sn.length}/${cs.length}</td><td>${Math.round(100 * mastery(data, s.k))}%</td><td>${a ? Math.round(100 * o / a) + "%" : "-"}</td><td>${a ? (ms / a / 1000).toFixed(1) + " s" : "-"}</td></tr>`;
  }).join("");
  const topics = {};
  seen.forEach(c => { const k = c.s + "|" + c.t, t = topics[k] = topics[k] || {s: c.s, t: c.t, n: 0, ok: 0}; t.n += data.c[c.id].n; t.ok += data.c[c.id].ok; });
  const weak = Object.values(topics).filter(t => t.n >= 2).sort((a, b) => a.ok / a.n - b.ok / b.n).slice(0, 10);
  $("r-weak").innerHTML = weak.map(t => `<tr><td>${esc(t.t)}</td><td>${esc(SUB[t.s].short)}</td><td>${Math.round(100 * t.ok / t.n)}%</td><td>${t.n}</td></tr>`).join("") || `<tr><td colspan="4">Not enough answers yet.</td></tr>`;
  $("r-hist").innerHTML = (data.h || []).slice(0, 30).map(h => `<tr><td>${esc(fmtDate(h.d))}</td><td>${esc(h.t)}</td><td>${h.ok}/${h.n} (${Math.round(100 * h.ok / Math.max(1, h.n))}%)</td><td>${(h.ms / 1000).toFixed(1)} s</td></tr>`).join("") || `<tr><td colspan="4">No quizzes or tests yet.</td></tr>`;
  const days = []; for (let i = 13; i >= 0; i--) days.push(addDays(today(), -i));
  const max = Math.max(1, ...days.map(d => (data.d[d] || {n: 0}).n));
  $("r-days").innerHTML = days.map(d => { const v = (data.d[d] || {n: 0}).n; return `<div title="${d}: ${v}"><small>${v || ""}</small><span style="height:${(v / max * 80).toFixed(0)}%"></span>${Number(d.slice(8))}</div>`; }).join("");
}
async function loadPlayers() {
  try {
    const qs = await db.collection("progress").get();
    players = qs.docs.map(d => ({id: d.id, data: d.data()})).filter(p => p.data && p.data.st);
    if (!players.some(p => p.id !== uid)) return;
    const ps = await userNs.profiles(players.map(p => p.id)).catch(() => ({}));
    const sel = $("who"); sel.textContent = "";
    players.forEach(p => { const o = document.createElement("option"); o.value = p.id; o.textContent = p.id === uid ? "Me" : ((ps[p.id] && ps[p.id].name) || "Player"); sel.appendChild(o); });
    sel.value = players.some(p => p.id === uid) ? uid : players[0].id;
    $("who-row").hidden = false;
  } catch (e) {}
}
function renderSettings() {
  $("subsets").innerHTML = SUBS.map(s => `<div class="subset"><h4><button class="chip" data-off="${s.k}" aria-pressed="${!st.off[s.k]}"><i style="background:${s.color}"></i>${esc(s.name)}</button><span class="muted" style="font-size:14px;font-weight:400">${s.cards.length} cards</span></h4><div class="chips">${Object.entries(s.units).map(([n, name]) => `<button class="chip unit" data-off="${s.k}:${n}" aria-pressed="${!st.off[s.k + ":" + n]}">${n}. ${esc(name)}</button>`).join("")}</div></div>`).join("");
}

// ---------- backup ----------
const backupText = () => JSON.stringify({app: "recall-rush", v: 1, exported: new Date().toISOString(), st});
let pending = null;
function checkBackup(txt) {
  const note = $("im-note"); note.hidden = false;
  try {
    const o = JSON.parse(txt); const s = o.st || o;
    if (!s || typeof s.c !== "object") throw 0;
    pending = Object.assign(blank(), s);
    const n = Object.keys(pending.c).length;
    note.innerHTML = `Backup found: ${n} cards practiced, ${(pending.xp || 0).toLocaleString()} XP, ${(pending.h || []).length} quizzes and tests. <button class="go" id="im-yes">Replace my progress with this backup</button>`;
    $("im-yes").onclick = () => { st = pending; pending = null; save(); note.textContent = "Restored."; render(); };
  } catch (e) { pending = null; note.textContent = "That doesn't look like a Recall Rush backup."; }
}

// ---------- events ----------
$("nav").onclick = e => { const b = e.target.closest("button"); if (b) show(b.dataset.v); };
$("play-mix").onclick = () => start("mix");
$("play-fix").onclick = () => start("fix");
$("sprint-chips").onclick = e => { const b = e.target.closest("button"); if (b) start("sprint", {s: b.dataset.s}); };
$("uq-s").onchange = fillUnits;
$("uq-go").onclick = () => start("unit", {s: $("uq-s").value, u: Number($("uq-u").value)});
$("tests").onclick = e => { const b = e.target.closest("button[data-t]"); if (b) start("test", {id: b.dataset.t}); };
$("opts").onclick = e => { const b = e.target.closest("button"); if (b) answer(b); };
$("reveal").onclick = reveal;
$("next").onclick = nextCard;
$("quit").onclick = () => { if (sess && sess.n) finish(); else { clearTimers(); sess = null; show("home"); } };
$("d-home").onclick = () => show("home");
$("who").onchange = () => { const p = players.find(x => x.id === $("who").value); if (p) renderReport(Object.assign(blank(), p.data.st), p.id === uid ? "" : $("who").selectedOptions[0].textContent); };
$("subsets").onclick = e => { const b = e.target.closest("button[data-off]"); if (!b) return; const k = b.dataset.off; if (st.off[k]) delete st.off[k]; else st.off[k] = true; save(); renderSettings(); };
$("ex-file").onclick = () => { try { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([backupText()], {type: "application/json"})); a.download = `recall-rush-backup-${today()}.json`; document.body.appendChild(a); a.click(); a.remove(); } catch (e) {} };
$("ex-copy").onclick = async () => { try { await navigator.clipboard.writeText(backupText()); $("ex-copy").textContent = "Copied"; } catch (e) { $("im-text").value = backupText(); $("ex-copy").textContent = "Select the text below and copy it"; } };
$("im-file").onchange = e => { const f = e.target.files[0]; if (!f) return; f.text().then(checkBackup); e.target.value = ""; };
$("im-check").onclick = () => checkBackup($("im-text").value);
$("reset").onclick = () => { $("reset-note").hidden = false; };
$("reset-no").onclick = () => { $("reset-note").hidden = true; };
$("reset-yes").onclick = () => { st = blank(); save(); $("reset-note").hidden = true; render(); };
addEventListener("keydown", e => {
  if ($("play").hidden || !cur) return;
  if (/^[1-4]$/.test(e.key) && !$("opts").hidden) { const b = $("opts").querySelectorAll("button")[+e.key - 1]; if (b && !b.disabled) answer(b); }
  else if (e.key === " " && !$("think").hidden) { e.preventDefault(); reveal(); }
  else if (e.key === "Enter" && !$("next").hidden && document.activeElement !== $("next")) nextCard();
});
function render() { const v = VIEWS.find(x => !$(x).hidden) || "home"; if (v === "play" || v === "done") renderTop(); else show(v); }

// Keep a round in progress if the page is reloaded by an update (Claude artifact only).
const hot = self.claude && self.claude.hot;
if (hot && hot.snapshot) hot.snapshot(() => sess ? {sess: JSON.parse(JSON.stringify(sess))} : {});
function boot(d) {
  show("home");
  if (d && d.sess && d.sess.q && d.sess.q.length) { sess = d.sess; if (sess.end) { sess.end = Date.now() + 60000; timers.push(setInterval(tick, 500)); } show("play"); $("h-mode").textContent = sess.title; nextCard(); }
  connect();
}
if (hot && hot.ready) hot.ready(boot); else boot((hot && hot.data) || {});
}
