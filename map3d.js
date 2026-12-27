// 3D world map for Road to May. Needs three.js (global THREE, loaded from a CDN) and window.RRmap from app.js.
// One floating island per subject, a pillar per unit (taller = more captured), a boss tower per AP exam.
// If WebGL or three.js isn't available, the page keeps the flat list map.
(function () {
  const wrap = document.getElementById("world"), canvas = document.getElementById("world-c"), tip = document.getElementById("world-tip");
  if (!wrap || !window.THREE) { if (wrap) wrap.hidden = true; return; }
  const T = THREE;
  let renderer;
  try { renderer = new T.WebGLRenderer({canvas, antialias: true, powerPreference: "low-power"}); }
  catch (e) { wrap.hidden = true; return; }
  renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
  const scene = new T.Scene();
  scene.background = new T.Color("#1d1233");
  scene.fog = new T.Fog("#1d1233", 85, 170);
  const camera = new T.PerspectiveCamera(42, 1, 0.5, 400);
  scene.add(new T.HemisphereLight("#d8ccff", "#2a1b44", 0.75));
  const sun = new T.DirectionalLight("#fff4dd", 0.9); sun.position.set(30, 50, 20); scene.add(sun);

  // Sea and stars (built once).
  const sea = new T.Mesh(new T.CircleGeometry(160, 48), new T.MeshStandardMaterial({color: "#24185a", roughness: 0.9, transparent: true, opacity: 0.92}));
  sea.rotation.x = -Math.PI / 2; sea.position.y = -3.2; scene.add(sea);
  const sg = new T.BufferGeometry(), sp = [];
  for (let i = 0; i < 500; i++) { const a = Math.random() * Math.PI * 2, e = Math.random() * 0.45 + 0.05, r = 180; sp.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r); }
  sg.setAttribute("position", new T.Float32BufferAttribute(sp, 3));
  scene.add(new T.Points(sg, new T.PointsMaterial({color: "#ffffff", size: 1.1, fog: false})));

  const world = new T.Group(); scene.add(world);
  const texCache = {}, mats = {};
  const mat = (c, o) => { const k = c + JSON.stringify(o || {}); return mats[k] || (mats[k] = new T.MeshStandardMaterial(Object.assign({color: c, roughness: 0.75, flatShading: true}, o))); };
  function label(text, o = {}) {
    const key = text + "|" + (o.bg || "") + "|" + (o.fg || "") + "|" + (o.size || 44);
    let tex = texCache[key], w, h;
    if (!tex) {
      const size = o.size || 44, c = document.createElement("canvas"), x = c.getContext("2d");
      x.font = `800 ${size}px Inter, system-ui, sans-serif`; w = Math.ceil(x.measureText(text).width) + size; h = Math.ceil(size * 1.6);
      c.width = w; c.height = h; x.font = `800 ${size}px Inter, system-ui, sans-serif`;
      if (o.bg) { x.fillStyle = o.bg; const r = h / 2; x.beginPath(); x.moveTo(r, 0); x.lineTo(w - r, 0); x.arc(w - r, r, r, -Math.PI / 2, Math.PI / 2); x.lineTo(r, h); x.arc(r, r, r, Math.PI / 2, Math.PI * 1.5); x.fill(); }
      x.fillStyle = o.fg || "#fff"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(text, w / 2, h / 2 + 2);
      tex = texCache[key] = new T.CanvasTexture(c); tex.userData = {w, h};
    }
    const s = new T.Sprite(new T.SpriteMaterial({map: tex, depthTest: o.depthTest !== false, transparent: true, sizeAttenuation: !o.screen}));
    if (o.screen) s.scale.set(o.screen * tex.userData.w / tex.userData.h, o.screen, 1);
    else { const sc = o.scale || 1; s.scale.set(tex.userData.w / 60 * sc, tex.userData.h / 60 * sc, 1); }
    s.renderOrder = o.depthTest === false ? 10 : 0;
    return s;
  }
  function rng(seed) { let a = 0; for (let i = 0; i < seed.length; i++) a = (a * 31 + seed.charCodeAt(i)) | 0; return () => { a = (a * 1664525 + 1013904223) | 0; return ((a >>> 0) % 10000) / 10000; }; }
  const tint = (hex, f) => { const c = new T.Color(hex); c.lerp(new T.Color(f > 0 ? "#ffffff" : "#000000"), Math.abs(f)); return "#" + c.getHexString(); };

  let pick = [], islands = [], pulses = [], blobs = [], bobbers = [];
  function clear() {
    world.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.isSprite) o.material.dispose(); });
    world.clear(); pick = []; islands = []; pulses = []; blobs = []; bobbers = [];
  }
  function build(regions) {
    clear();
    const N = regions.length, R = N > 1 ? Math.max(18, N * 3.6) : 0;
    regions.forEach((g, i) => {
      const a = -Math.PI / 2 + (i / N) * Math.PI * 2, isl = new T.Group();
      isl.position.set(Math.cos(a) * R, g.off ? -1.6 : 0, Math.sin(a) * R);
      world.add(isl); islands.push({g: isl, k: g.k, base: isl.position.y, ph: i * 0.9});
      const top = g.off ? "#5f5672" : g.color, r = rng(g.k);
      const land = new T.Mesh(new T.CylinderGeometry(7, 6.4, 1.6, 9), mat(top));
      land.position.y = -0.8; land.userData = {type: "island", k: g.k}; isl.add(land); pick.push(land);
      const rock = new T.Mesh(new T.ConeGeometry(6.3, 6, 9), mat("#5b3d2e"));
      rock.position.y = -4.6; rock.rotation.x = Math.PI; isl.add(rock);
      const grass = new T.Mesh(new T.CylinderGeometry(7.05, 7.05, 0.25, 9), mat(tint(top, 0.25)));
      grass.position.y = 0.02; isl.add(grass);
      // Name label floats over the island's outer edge.
      const when = !g.exam ? "" : g.daysLeft >= 0 ? ` · ${g.daysLeft} d` : " · done";
      const name = label(g.off ? `${g.short} (off)` : (g.boss.won ? "★ " : "") + g.short + when, {bg: "rgba(18,11,29,.82)", fg: g.off ? "#b9a9cf" : "#ffd23f", size: 44, depthTest: false, screen: 0.05});
      name.position.set(0, 9.4, 0); isl.add(name);
      // Zones in an arc around the island.
      const n = g.zones.length;
      g.zones.forEach((z, j) => {
        const za = Math.PI * 0.15 + (j / Math.max(1, n - 1)) * Math.PI * 1.7 + a, rr = 4.6;
        const x = Math.cos(za) * rr, zz = Math.sin(za) * rr, h = z.on ? 0.5 + z.cap * 2.6 : 0.35;
        const col = !z.on ? "#6b6280" : z.cap >= 0.75 ? "#ffd23f" : !z.seen ? "#9a93ad" : tint(g.color, 0.45 - z.cap * 0.4);
        const p = new T.Mesh(new T.CylinderGeometry(0.85, 1, h, 6), mat(col));
        p.position.set(x, h / 2, zz); p.userData = {type: "zone", k: g.k, u: z.u, tip: `${g.short} unit ${z.u}: ${z.name}\n${z.on ? Math.round(z.cap * 100) + "% captured" + (z.att ? ` · ${z.att} under attack` : "") : "Turned off in Settings"}`};
        isl.add(p); pick.push(p);
        const num = label(String(z.u), {bg: "rgba(255,255,255,.9)", fg: "#1a1326", size: 34, scale: 0.75});
        num.position.set(x, h + (z.cap >= 0.75 ? 2.4 : z.seen && z.on ? 2.1 : 0.9), zz); isl.add(num);
        if (z.on && z.cap >= 0.75) {
          const pole = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, 1.8, 5), mat("#e8e1f5")); pole.position.set(x, h + 0.9, zz); isl.add(pole);
          const fg = new T.BufferGeometry(); fg.setAttribute("position", new T.Float32BufferAttribute([0, 0, 0, 0, -0.7, 0, 1, -0.35, 0], 3)); fg.computeVertexNormals();
          const flag = new T.Mesh(fg, mat("#ff5d5d", {side: T.DoubleSide})); flag.position.set(x, h + 1.75, zz); isl.add(flag); bobbers.push({o: flag, ph: j, kind: "flag"});
        } else if (z.on && z.seen) {
          // A little guardian blob still holds the zone.
          const b = new T.Group(), hue = new T.Color(g.color).offsetHSL((r() - 0.5) * 0.15, 0, 0.05);
          const body = new T.Mesh(new T.SphereGeometry(0.62, 10, 8), mat("#" + hue.getHexString())); body.scale.y = 0.85; b.add(body);
          [-0.24, 0.24].forEach(ex => { const e = new T.Mesh(new T.SphereGeometry(0.17, 8, 6), mat("#ffffff")); e.position.set(ex, 0.12, 0.5); b.add(e); const pu = new T.Mesh(new T.SphereGeometry(0.08, 6, 5), mat("#120b1d")); pu.position.set(ex, 0.12, 0.64); b.add(pu); });
          b.position.set(x, h + 0.55, zz); isl.add(b); blobs.push({o: b, base: h + 0.55, ph: j * 1.3});
        }
        if (z.att) {
          const ring = new T.Mesh(new T.TorusGeometry(1.35, 0.12, 6, 18), new T.MeshBasicMaterial({color: "#ff5d5d", transparent: true}));
          ring.rotation.x = Math.PI / 2; ring.position.set(x, 0.15, zz); isl.add(ring); pulses.push({o: ring, ph: j});
          const bang = label("!", {bg: "#ff5d5d", fg: "#fff", size: 40, scale: 0.8}); bang.position.set(x, h + 3.3, zz); isl.add(bang); bobbers.push({o: bang, ph: j, kind: "bang", base: h + 3.3});
        }
      });
      // Exam boss tower in the middle.
      if (g.exam) {
        const tc = g.off ? "#6b6280" : tint(g.color, -0.35);
        const tower = new T.Mesh(new T.CylinderGeometry(1.1, 1.5, 4.6, 8), mat(tc));
        tower.position.y = 2.3; tower.userData = {type: "boss", k: g.k, tip: `${g.name} exam boss\n${g.daysLeft >= 0 ? g.daysLeft + " days until the real exam" : "Exam done"}${g.boss.best ? ` · best hit ${g.boss.best}%` : ""}${g.boss.won ? " · defeated" : ""}`};
        g.off || pick.push(tower); isl.add(tower);
        const roof = new T.Mesh(new T.ConeGeometry(1.7, 2, 8), mat(g.boss.won ? "#ffd23f" : "#3a2856")); roof.position.y = 5.6; roof.userData = tower.userData; isl.add(roof); g.off || pick.push(roof);
        for (let s = 0; s < 6; s++) { const sp2 = new T.Mesh(new T.ConeGeometry(0.22, 0.7, 4), mat("#ffd23f")); const aa = s / 6 * Math.PI * 2; sp2.position.set(Math.cos(aa) * 1.25, 4.85, Math.sin(aa) * 1.25); isl.add(sp2); }

      }
      // Trees fill the gaps.
      for (let t = 0; t < 5; t++) {
        const ta = r() * Math.PI * 2, tr = 2.2 + r() * 0.8 + (t % 2 ? 3.9 : 0), tx = Math.cos(ta) * Math.min(tr, 6.2), tz = Math.sin(ta) * Math.min(tr, 6.2);
        if (g.zones.some((z, j) => { const za = Math.PI * 0.15 + (j / Math.max(1, n - 1)) * Math.PI * 1.7 + a; return Math.hypot(Math.cos(za) * 4.6 - tx, Math.sin(za) * 4.6 - tz) < 1.6; }) || Math.hypot(tx, tz) < 2) continue;
        const trunk = new T.Mesh(new T.CylinderGeometry(0.12, 0.16, 0.6, 5), mat("#6b4a33")); trunk.position.set(tx, 0.3, tz); isl.add(trunk);
        const leaves = new T.Mesh(new T.ConeGeometry(0.6, 1.4, 6), mat(g.off ? "#4c445c" : "#2e8b57")); leaves.position.set(tx, 1.2, tz); isl.add(leaves);
      }
    });
  }

  // ---- camera: drag to orbit, wheel to zoom, click to pick ----
  const HOME = new T.Vector3(0, -2, 0), target = HOME.clone(), goal = {target: HOME.clone(), dist: 70};
  let theta = Math.PI / 2, phi = 0.95, dist = 70, idleAt = 0, down = null, moved = 0, hover = null;
  const now = () => performance.now();
  function place() { camera.position.set(target.x + dist * Math.sin(phi) * Math.cos(theta), target.y + dist * Math.cos(phi), target.z + dist * Math.sin(phi) * Math.sin(theta)); camera.lookAt(target); }
  function resize() { const w = wrap.clientWidth, h = wrap.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  new ResizeObserver(resize).observe(wrap);
  const ray = new T.Raycaster(), mv = new T.Vector2();
  function hit(e) {
    const b = canvas.getBoundingClientRect(); mv.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
    ray.setFromCamera(mv, camera); const h = ray.intersectObjects(pick, false); return h.length ? h[0].object : null;
  }
  canvas.addEventListener("pointerdown", e => { down = {x: e.clientX, y: e.clientY, t: theta, p: phi}; moved = 0; canvas.setPointerCapture(e.pointerId); idleAt = now(); });
  canvas.addEventListener("pointermove", e => {
    if (down) {
      const dx = e.clientX - down.x, dy = e.clientY - down.y; moved = Math.max(moved, Math.hypot(dx, dy));
      theta = down.t + dx * 0.006; phi = Math.min(1.35, Math.max(0.35, down.p - dy * 0.005)); idleAt = now(); tip.hidden = true; return;
    }
    idleAt = now(); const o = hit(e); hover = o && o.userData.tip ? o : null;
    canvas.style.cursor = o && o.userData.type ? "pointer" : "grab";
    if (hover) { const b = wrap.getBoundingClientRect(); tip.textContent = hover.userData.tip; tip.hidden = false; tip.style.left = Math.min(b.width - 230, e.clientX - b.left + 14) + "px"; tip.style.top = (e.clientY - b.top + 14) + "px"; }
    else tip.hidden = true;
  });
  canvas.addEventListener("pointerleave", () => { tip.hidden = true; });
  canvas.addEventListener("pointerup", e => {
    const was = down; down = null; if (!was || moved > 6) return;
    const o = hit(e); if (!o) return; const d = o.userData, M = window.RRmap;
    if (d.type === "zone") M.openZone(d.k, d.u);
    else if (d.type === "boss") M.openBoss(d.k);
    else if (d.type === "island") { const isl = islands.find(i => i.k === d.k); if (isl) { goal.target.set(isl.g.position.x, 0, isl.g.position.z); goal.dist = 24; idleAt = now(); } }
  });
  canvas.addEventListener("wheel", e => { e.preventDefault(); goal.dist = Math.min(110, Math.max(14, goal.dist * (e.deltaY > 0 ? 1.12 : 0.89))); idleAt = now(); }, {passive: false});
  canvas.addEventListener("keydown", e => {
    const k = e.key; if (!/Arrow|\+|-|=/.test(k)) return; e.preventDefault(); idleAt = now();
    if (k === "ArrowLeft") theta -= 0.15; if (k === "ArrowRight") theta += 0.15; if (k === "ArrowUp") phi = Math.max(0.35, phi - 0.08); if (k === "ArrowDown") phi = Math.min(1.35, phi + 0.08);
    if (k === "+" || k === "=") goal.dist = Math.max(14, goal.dist * 0.85); if (k === "-") goal.dist = Math.min(110, goal.dist * 1.15);
  });
  document.getElementById("w-reset").onclick = () => { goal.target.copy(HOME); goal.dist = 70; phi = 0.95; idleAt = 0; };

  // ---- loop: runs only while the map is on screen ----
  let running = false, last = now();
  function frame() {
    if (document.getElementById("map").hidden || wrap.hidden || document.hidden) { running = false; return; }
    const t = now(), dt = Math.min(0.05, (t - last) / 1000); last = t;
    if (!down && t - idleAt > 8000) theta += dt * 0.06;
    target.lerp(goal.target, 1 - Math.pow(0.02, dt)); dist += (goal.dist - dist) * (1 - Math.pow(0.02, dt));
    place();
    const s = t / 1000;
    islands.forEach(i => { i.g.position.y = i.base + Math.sin(s * 0.8 + i.ph) * 0.25; });
    pulses.forEach(p => { const k = 1 + 0.25 * Math.sin(s * 4 + p.ph); p.o.scale.set(k, k, k); p.o.material.opacity = 0.55 + 0.45 * Math.sin(s * 4 + p.ph); });
    blobs.forEach(b => { b.o.position.y = b.base + Math.abs(Math.sin(s * 2.2 + b.ph)) * 0.35; const wp = new T.Vector3(); b.o.getWorldPosition(wp); b.o.rotation.y = Math.atan2(camera.position.x - wp.x, camera.position.z - wp.z); });
    bobbers.forEach(b => { if (b.kind === "flag") b.o.rotation.y = Math.sin(s * 2 + b.ph) * 0.4; else b.o.position.y = b.base + Math.sin(s * 3 + b.ph) * 0.2; });
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  function start() { if (running) return; running = true; last = now(); resize(); requestAnimationFrame(frame); }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) start(); });

  window.RR3D = {
    update(regions) { build(regions); place(); start(); },
    ok: true
  };
  if (window.RRmap && window.RRmap.ready) window.RRmap.ready();
})();
