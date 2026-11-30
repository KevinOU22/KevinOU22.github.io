(() => {
  "use strict";

  const root = document.documentElement;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fine = matchMedia("(pointer: fine)").matches;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } }
  };
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const now = () => performance.now();
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  const docRect = (el) => {
    const r = el.getBoundingClientRect();
    return { l: r.left + scrollX, t: r.top + scrollY, r: r.right + scrollX, b: r.bottom + scrollY, w: r.width, h: r.height };
  };

  /* ── small interactive bits ─────────────────────── */

  // placard flip
  $$(".placard").forEach((b) => b.addEventListener("click", () => {
    b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
  }));

  // Eco Wrap booklet
  const booklet = $(".booklet");
  if (booklet) {
    const img = $(".booklet__page", booklet), num = $("[data-page]", booklet);
    const prev = $('[data-dir="-1"]', booklet), next = $('[data-dir="1"]', booklet);
    const TOTAL = 22; let page = 1;
    const src = (n) => `assets/plan/p${String(n).padStart(2, "0")}.jpg`;
    const go = (d) => {
      const n = clamp(page + d, 1, TOTAL);
      if (n === page) return;
      page = n;
      img.classList.add("is-turning");
      setTimeout(() => {
        img.src = src(page); img.alt = `Eco Wrap business plan, page ${page} of ${TOTAL}`;
        img.onload = () => img.classList.remove("is-turning");
      }, reduce ? 0 : 160);
      num.textContent = page; prev.disabled = page === 1; next.disabled = page === TOTAL;
      if (page < TOTAL) { const pre = new Image(); pre.src = src(page + 1); }
    };
    prev.disabled = true;
    prev.addEventListener("click", () => go(-1));
    next.addEventListener("click", () => go(1));
    $(".booklet__stage", booklet).addEventListener("click", (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      go(e.clientX - r.left < r.width / 3 ? -1 : 1);
    });
    booklet.addEventListener("keydown", (e) => { if (e.key === "ArrowRight") go(1); if (e.key === "ArrowLeft") go(-1); });
  }

  // percussion (Web Audio)
  let ac = null;
  const actx = () => {
    if (!ac) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; ac = new A(); }
    if (ac.state === "suspended") ac.resume();
    return ac;
  };
  const noiseBuf = (a, secs) => {
    const b = a.createBuffer(1, a.sampleRate * secs, a.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  };
  const sounds = {
    snare(a) {
      const t = a.currentTime;
      const n = a.createBufferSource(); n.buffer = noiseBuf(a, .25);
      const hp = a.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 1400;
      const g = a.createGain(); g.gain.setValueAtTime(.7, t); g.gain.exponentialRampToValueAtTime(.001, t + .2);
      n.connect(hp).connect(g).connect(a.destination); n.start(t); n.stop(t + .25);
      const o = a.createOscillator(); o.type = "triangle"; o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(140, t + .08);
      const og = a.createGain(); og.gain.setValueAtTime(.5, t); og.gain.exponentialRampToValueAtTime(.001, t + .1);
      o.connect(og).connect(a.destination); o.start(t); o.stop(t + .12);
    },
    timpani(a) {
      const t = a.currentTime;
      const o = a.createOscillator(); o.type = "sine"; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(92, t + 1.2);
      const g = a.createGain(); g.gain.setValueAtTime(.001, t); g.gain.exponentialRampToValueAtTime(.9, t + .01); g.gain.exponentialRampToValueAtTime(.001, t + 1.6);
      o.connect(g).connect(a.destination); o.start(t); o.stop(t + 1.7);
      const n = a.createBufferSource(); n.buffer = noiseBuf(a, .08);
      const lp = a.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 600;
      const ng = a.createGain(); ng.gain.setValueAtTime(.4, t); ng.gain.exponentialRampToValueAtTime(.001, t + .07);
      n.connect(lp).connect(ng).connect(a.destination); n.start(t);
    },
    triangle(a) {
      const t = a.currentTime;
      [2637, 3951, 5274].forEach((f, i) => {
        const o = a.createOscillator(); o.type = "sine"; o.frequency.value = f;
        const g = a.createGain(); g.gain.setValueAtTime(.18 / (i + 1), t); g.gain.exponentialRampToValueAtTime(.0005, t + 2.2);
        o.connect(g).connect(a.destination); o.start(t); o.stop(t + 2.3);
      });
    }
  };
  function hit(name) {
    const a = actx(); if (!a || !sounds[name]) return;
    sounds[name](a);
    const pad = $(`.pad[data-sound="${name}"]`);
    if (pad) { pad.classList.remove("is-hit"); void pad.offsetWidth; pad.classList.add("is-hit"); setTimeout(() => pad.classList.remove("is-hit"), 140); }
  }
  $$(".pad").forEach((p) => {
    p.addEventListener("pointerdown", (e) => { e.preventDefault(); hit(p.dataset.sound); });
    p.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); hit(p.dataset.sound); } });
  });
  const keyMap = { s: "snare", t: "timpani", a: "triangle" };
  addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest("input, textarea")) return;
    const s = keyMap[e.key.toLowerCase()];
    const m = $("#music").getBoundingClientRect();
    if (s && m.top < innerHeight && m.bottom > 0) hit(s);
  });

  // drag the prints around
  if (fine) {
    $$("[data-userdrag]").forEach((el) => {
      let sx = 0, sy = 0, bx = 0, by = 0, id = null;
      el.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        if (root.classList.contains("build") && !el.classList.contains("is-built")) return;
        id = e.pointerId; el.setPointerCapture(id);
        sx = e.clientX; sy = e.clientY;
        bx = parseFloat(el.style.getPropertyValue("--ux")) || 0;
        by = parseFloat(el.style.getPropertyValue("--uy")) || 0;
        el.classList.add("is-grabbed");
      });
      el.addEventListener("pointermove", (e) => {
        if (e.pointerId !== id) return;
        el.style.setProperty("--ux", bx + e.clientX - sx + "px");
        el.style.setProperty("--uy", by + e.clientY - sy + "px");
      });
      const drop = (e) => { if (e.pointerId !== id) return; id = null; el.classList.remove("is-grabbed"); };
      el.addEventListener("pointerup", drop);
      el.addEventListener("pointercancel", drop);
    });
  }

  // nav: highlight the section in view
  const navLinks = $$("[data-nav]");
  const navBox = $(".bar__nav");
  const spy = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      const id = e.target.dataset.sec;
      navLinks.forEach((a) => {
        const on = a.dataset.nav === id;
        a.classList.toggle("is-here", on);
        if (on) {
          a.setAttribute("aria-current", "true");
          if (navBox.scrollWidth > navBox.clientWidth) navBox.scrollTo({ left: a.offsetLeft - navBox.clientWidth / 2 + a.offsetWidth / 2, behavior: reduce ? "auto" : "smooth" });
        } else a.removeAttribute("aria-current");
      });
    });
  }, { rootMargin: "-45% 0px -50% 0px" });
  $$("[data-sec]").forEach((s) => spy.observe(s));

  const yr = $("[data-year]");
  if (yr) yr.textContent = new Date().getFullYear();

  /* ── the crew ───────────────────────────────────── */

  const crewBtn = $("[data-crew-toggle]");
  const layer = $(".crew");
  if (reduce) { crewBtn.hidden = true; layer.remove(); $("[data-rebuild]").hidden = true; return; }

  // every tag is one real activity, written like a file or a handle
  const ROLES = ["music/snare.wav", "mun/delegate", "deca/eco-wrap.pdf", "scouts/troop-485", "photo/behold.jpg",
    "code/vibe-theater.swift", "lang/zh-mandarin", "canvas/founder.md", "music/timpani.wav", "mun/co-president",
    "court/bailiff", "code/pulse-island.ts", "music/guitar.mid", "school/class-of-2028", "music/bass.mid",
    "court/witness", "deca/solviva.plan", "scouts/patrol-leader", "photo/scholastic.jpg", "code/ap-csa.java",
    "music/drums.mid", "deca/roleplay.md", "school/ap-calc-ab", "music/triangle.wav", "scouts/librarian",
    "tri-city/recruiter", "school/ap-physics-1", "scouts/order-of-the-arrow", "school/apush", "tour/japan-2026"];
  const N = innerWidth < 760 ? 8 : 14;
  const colorAt = (i) => `hsl(${Math.round((i * 137.508 + 8) % 360)} 92% 67%)`;

  // header avatars
  const faces = $(".bar__faces");
  for (let i = 0; i < 4; i++) { const f = document.createElement("i"); f.style.background = colorAt(i); f.textContent = "K"; faces.appendChild(f); }
  $("[data-crew-count]").textContent = N;

  // ── prepare every buildable piece
  const tasks = $$("[data-build]").map((el) => ({ el, kind: el.dataset.build, sec: el.closest("[data-sec]"), state: "pending", cur: null, abort: false, parent: null }));
  const taskOf = new Map(tasks.map((t) => [t.el, t]));
  tasks.forEach((t) => { const p = t.el.parentElement && t.el.parentElement.closest("[data-build]"); t.parent = p ? taskOf.get(p) : null; });

  // split typed text into units the crew can reveal
  tasks.filter((t) => t.kind === "type").forEach((t) => {
    const el = t.el, chars = el.hasAttribute("data-chars");
    if (chars && !el.hasAttribute("aria-label")) el.setAttribute("aria-label", el.textContent.trim());
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach((n) => {
      if (!n.nodeValue.trim()) return;
      const frag = document.createDocumentFragment();
      const parts = chars ? Array.from(n.nodeValue) : n.nodeValue.match(/\s*\S+\s*/g) || [];
      parts.forEach((p) => { const s = document.createElement("span"); s.className = "w"; s.textContent = p; if (chars) s.setAttribute("aria-hidden", "true"); frag.appendChild(s); });
      n.parentNode.replaceChild(frag, n);
    });
    t.units = $$(".w", el);
    el.classList.add("is-split");
  });

  const small = innerWidth < 760;
  function stage(t) {
    if (t.kind !== "drag") return;
    const s = Math.random() < .5 ? -1 : 1;
    t.el.style.setProperty("--bx", (s * rand(small ? 18 : 60, small ? 40 : 170)).toFixed(0) + "px");
    t.el.style.setProperty("--by", (rand(-1, 1) * (small ? 30 : 80)).toFixed(0) + "px");
    t.el.style.setProperty("--br", (s * rand(3, 9)).toFixed(1) + "deg");
    t.el.classList.add("is-staged");
  }

  function finish(t) {
    if (t.state === "done") return;
    t.state = "done";
    const el = t.el;
    if (t.units) t.units.forEach((u) => u.classList.add("on"));
    el.classList.remove("is-held", "is-sizing", "is-staged");
    el.style.removeProperty("clip-path");
    ["--bx", "--by", "--br"].forEach((p) => el.style.removeProperty(p));
    el.classList.add("is-built");
    if (t.junk) { t.junk.forEach((j) => j.remove()); t.junk = null; }
  }
  function reset(t) {
    t.state = "pending"; t.abort = false; t.cur = null; t.gen = (t.gen || 0) + 1;
    t.el.classList.remove("is-built");
    if (t.units) t.units.forEach((u) => u.classList.remove("on"));
    stage(t);
  }

  // ── a cursor
  const ARROW = '<svg class="cur__arrow" viewBox="0 0 22 24"><path d="M2.5 2.5v16.6l4.3-4.1 3 6.6 3.1-1.4-3-6.5 6-.2Z" fill="var(--c)" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  const BEAM = '<svg class="cur__beam" viewBox="0 0 12 22"><path d="M2.5 1.5h7M6 1.5v19M2.5 20.5h7" fill="none" stroke="#0b0c10" stroke-width="4" stroke-linecap="round"/><path d="M2.5 1.5h7M6 1.5v19M2.5 20.5h7" fill="none" stroke="var(--c)" stroke-width="2" stroke-linecap="round"/></svg>';

  class Cur {
    constructor(i) {
      this.color = colorAt(i);
      this.el = document.createElement("div");
      this.el.className = "cur";
      this.el.style.setProperty("--c", this.color);
      this.el.innerHTML = ARROW + BEAM + `<span class="cur__tag">${ROLES[i % ROLES.length]}</span>`;
      layer.appendChild(this.el);
      // start just outside the viewport
      const side = i % 4, vw = innerWidth, vh = innerHeight;
      this.x = side === 0 ? -16 : side === 1 ? vw + 8 : rand(0, vw);
      this.y = scrollY + (side === 2 ? 40 : side === 3 ? vh + 8 : rand(60, vh));
      this.vx = 0; this.vy = 0; this.gx = this.x; this.gy = this.y;
      this.k = rand(150, 260); this.z = rand(.7, .86); this.speed = rand(.8, 1.25);
      this.tw = null; this.follow = null; this.onFrame = null;
      this.busy = false; this.nextWander = now() + rand(0, 400);
      this.side = i % 2 ? 1 : -1;
    }
    go(to, opt = {}) {
      this.cancel();
      const end = to(), fx = this.gx, fy = this.gy;
      const dx = end[0] - fx, dy = end[1] - fy, dist = Math.hypot(dx, dy);
      const bend = rand(-.22, .22);
      const cx = fx + dx / 2 - dy * bend, cy = fy + dy / 2 + dx * bend;
      const dur = clamp(320 + dist * .7, 380, 1500) * (opt.mul || 1) / this.speed;
      return new Promise((resolve) => { this.tw = { fx, fy, cx, cy, to, t0: now(), dur, resolve, dy: 0 }; });
    }
    cancel() { if (this.tw) { const r = this.tw.resolve; this.tw = null; r(); } }
    typing(on) { this.el.classList.toggle("is-typing", on); }
    down(on) { this.el.classList.toggle("is-down", on); }
    update(dt, t) {
      if (this.path) {
        // a swoop along a cubic curve, in screen coordinates so it rides along with scrolling
        const P = this.path, q = clamp((t - P.t0) / P.dur, 0, 1), e = P.ease(q), u = 1 - e;
        const [A, B, C, D] = P.pts;
        const x = u * u * u * A[0] + 3 * u * u * e * B[0] + 3 * u * e * e * C[0] + e * e * e * D[0] + scrollX;
        const y = u * u * u * A[1] + 3 * u * u * e * B[1] + 3 * u * e * e * C[1] + e * e * e * D[1] + scrollY;
        this.vx = (x - this.x) / dt; this.vy = (y - this.y) / dt;
        this.x = this.gx = x; this.y = this.gy = y;
        this.clipX = slit.x + scrollX;
        if (q >= 1) { this.path = null; this.vx = this.vy = 0; if (P.done) P.done(); }
      } else {
      if (this.follow) { const p = this.follow(); this.gx = p[0]; this.gy = p[1]; }
      else if (this.tw) {
        const w = this.tw, p = clamp((t - w.t0) / w.dur, 0, 1);
        const e = p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
        const end = w.to(), u = 1 - e;
        this.gx = u * u * w.fx + 2 * u * e * w.cx + e * e * end[0];
        this.gy = u * u * w.fy + 2 * u * e * w.cy + e * e * (end[1] + w.dy);
        if (p >= 1 && Math.hypot(this.x - this.gx, this.y - this.gy) < 2.5) { this.tw = null; w.resolve(); }
      }
      const c = 2 * this.z * Math.sqrt(this.k);
      this.vx += (this.k * (this.gx - this.x) - c * this.vx) * dt;
      this.vy += (this.k * (this.gy - this.y) - c * this.vy) * dt;
      const sp = Math.hypot(this.vx, this.vy), MAX = 3200;
      if (sp > MAX) { this.vx *= MAX / sp; this.vy *= MAX / sp; }
      this.x += this.vx * dt; this.y += this.vy * dt;
      }
      this.el.style.transform = `translate3d(${this.x.toFixed(1)}px, ${this.y.toFixed(1)}px, 0)`;
      // passing through the slit: hide whatever part is left of the line
      if (this.clipX != null) {
        const cut = this.clipX - this.x;
        if (!this.inSlit && cut < -30) { this.clipX = null; this.el.style.clipPath = ""; }
        else this.el.style.clipPath = `inset(-60px -800px -60px ${cut.toFixed(1)}px)`;
      }
      if (this.onFrame) this.onFrame();
    }
  }

  // helpers drawn in the crew layer
  function mk(cls, color) { const d = document.createElement("div"); d.className = cls; d.style.setProperty("--c", color); layer.appendChild(d); return d; }
  function box(el, x0, y0, x1, y1) {
    const l = Math.min(x0, x1), t = Math.min(y0, y1);
    el.style.transform = `translate(${l}px, ${t}px)`;
    el.style.width = Math.abs(x1 - x0) + "px"; el.style.height = Math.abs(y1 - y0) + "px";
  }
  function ping(c) { const p = mk("ping", c.color); p.style.transform = `translate(${c.x}px, ${c.y}px)`; setTimeout(() => p.remove(), 600); }
  function fade(el) { el.classList.add("is-gone"); setTimeout(() => el.remove(), 400); }

  // ── what each kind of build looks like
  const KIND = {
    async type(t, c) {
      const u = t.units; if (!u || !u.length) return;
      const spot = (s, endSide) => {
        const rs = s.getClientRects(), r = endSide ? rs[rs.length - 1] : rs[0];
        if (!r) return [c.x, c.y];
        return [(endSide ? r.right : r.left) + scrollX, r.top + scrollY, r.height];
      };
      const first = spot(u[0], false);
      await c.go(() => { const p = spot(u[0], false); return [p[0] + 2, p[1] + p[2] / 2]; });
      if (t.abort) return;
      c.typing(true);
      const caret = mk("caret", c.color); (t.junk = t.junk || []).push(caret);
      const chars = t.el.hasAttribute("data-chars");
      const dur = chars ? clamp(u.length * 120, 500, 1500) : clamp(u.length * 90, 800, 3600);
      const t0 = now(); let i = 0, last = first;
      c.follow = () => [last[0] + 5, last[1] + last[2] / 2];
      while (i < u.length) {
        await frame();
        if (t.abort) return;
        const want = Math.min(u.length, Math.floor(((now() - t0) / dur) * u.length) + 1);
        for (; i < want; i++) u[i].classList.add("on");
        last = spot(u[i - 1], true);
        caret.style.transform = `translate(${last[0] + 1}px, ${last[1]}px)`;
        caret.style.height = last[2] + "px";
      }
      await wait(160);
      c.follow = null; c.gx = c.x; c.gy = c.y;
      c.typing(false);
    },
    async frame(t, c) {
      const r = docRect(t.el); if (!r.w) return;
      await c.go(() => [r.l, r.t]);
      if (t.abort) return;
      c.down(true);
      const sel = mk("sel", c.color); (t.junk = t.junk || []).push(sel);
      const dim = document.createElement("span"); dim.className = "sel__dim"; sel.appendChild(dim);
      c.onFrame = () => { box(sel, r.l, r.t, c.x, c.y); dim.textContent = `${Math.round(Math.abs(c.x - r.l))} × ${Math.round(Math.abs(c.y - r.t))}`; };
      await c.go(() => { const q = docRect(t.el); return [q.r, q.b]; }, { mul: 1.6 });
      c.onFrame = null;
      if (t.abort) return;
      c.down(false);
      t.el.classList.add("is-built");
      t.junk.splice(t.junk.indexOf(sel), 1); fade(sel);
    },
    async drag(t, c) {
      const el = t.el, r = docRect(el); if (!r.w) return;
      const ox = r.w * rand(.3, .7), oy = Math.min(r.h * .4, rand(18, 44));
      await c.go(() => { const q = docRect(el); return [q.l + ox, q.t + oy]; });
      if (t.abort) return;
      c.down(true); ping(c);
      el.classList.add("is-held");
      const bx = parseFloat(el.style.getPropertyValue("--bx")) || 0;
      const by = parseFloat(el.style.getPropertyValue("--by")) || 0;
      const br = parseFloat(el.style.getPropertyValue("--br")) || 0;
      const sx = c.x, sy = c.y, tx = sx - bx, ty = sy - by, total = Math.hypot(bx, by) || 1;
      await wait(110);
      if (t.abort) return;
      c.onFrame = () => {
        const dx = c.x - sx, dy = c.y - sy;
        el.style.setProperty("--bx", (bx + dx).toFixed(1) + "px");
        el.style.setProperty("--by", (by + dy).toFixed(1) + "px");
        const left = Math.hypot(tx - c.x, ty - c.y) / total;
        el.style.setProperty("--br", (br * clamp(left, 0, 1)).toFixed(2) + "deg");
      };
      await c.go(() => [tx, ty], { mul: 1.7 });
      c.onFrame = null;
      if (t.abort) return;
      c.down(false);
    },
    async pop(t, c) {
      const r = docRect(t.el); if (!r.w) return;
      const px = r.l + r.w * rand(.35, .65), py = r.t + r.h * rand(.35, .65);
      await c.go(() => [px, py]);
      if (t.abort) return;
      c.down(true); ping(c); await wait(90); c.down(false);
    },
    async img(t, c) {
      const el = t.el, r = docRect(el); if (!r.w) return;
      await c.go(() => [r.l + 1, r.t + 1]);
      if (t.abort) return;
      c.down(true);
      el.classList.add("is-sizing");
      const sel = mk("sel", c.color); (t.junk = t.junk || []).push(sel);
      const im = $("img", el);
      const dim = document.createElement("span"); dim.className = "sel__dim";
      dim.textContent = im ? `${im.getAttribute("width")} × ${im.getAttribute("height")}` : "";
      sel.appendChild(dim);
      c.onFrame = () => {
        const w = clamp(c.x - r.l, 0, r.w), h = clamp(c.y - r.t, 0, r.h);
        el.style.clipPath = `inset(0 ${(r.w - w).toFixed(1)}px ${(r.h - h).toFixed(1)}px 0 round 16px)`;
        box(sel, r.l, r.t, c.x, c.y);
      };
      await c.go(() => [r.r, r.b], { mul: 1.8 });
      c.onFrame = null;
      if (t.abort) return;
      c.down(false);
      t.junk.splice(t.junk.indexOf(sel), 1); fade(sel);
    }
  };

  // ── crew state
  let crewOn = root.classList.contains("build");
  let crew = [];
  let huddled = false, lastScroll = now(), lastActive = now();
  let mouse = null; // viewport coords of the visitor's pointer
  const secs = $$("[data-sec]").map((el) => ({ el, started: false, tasks: tasks.filter((t) => t.sec === el) }));

  function finishSection(s) {
    s.tasks.forEach((t) => {
      if (t.state === "done") return;
      t.abort = true;
      if (t.cur) { t.cur.onFrame = null; t.cur.follow = null; t.cur.cancel(); }
      finish(t);
    });
  }
  function finishAll() { secs.forEach(finishSection); }

  async function run(t, c) {
    t.state = "run"; t.cur = c; c.busy = true;
    const gen = t.gen;
    c.el.classList.remove("is-idle");
    await wait(rand(150, 500));
    try { if (!t.abort && KIND[t.kind]) await KIND[t.kind](t, c); } catch (e) { /* keep going */ }
    c.onFrame = null; c.follow = null; c.typing(false); c.down(false);
    if (t.gen !== gen) { c.busy = false; return; } // the page was reset while this ran
    finish(t);
    t.cur = null; c.busy = false;
    c.nextWander = now() + rand(120, 520);
    lastActive = now();
  }

  const visible = (r) => r.bottom > 0 && r.top < innerHeight;
  function available() {
    const out = [];
    tasks.forEach((t) => { if (t.state === "pending" && t.inView && (!t.parent || t.parent.state === "done")) out.push(t); });
    return out;
  }

  // Each piece only gets built once it's actually on screen (top 72% of the window).
  // Pieces you've already scrolled past finish instantly; pieces below wait for you.
  let scanN = 0;
  function scanTasks() {
    tasks.forEach((t) => {
      if (t.state === "done") return;
      const r = t.el.getBoundingClientRect();
      t.inView = r.top < innerHeight * (small ? .9 : .72) && r.bottom > 70;
      if (r.bottom < 0 || (t.state === "run" && r.top > innerHeight)) {
        t.abort = true;
        if (t.cur) { t.cur.onFrame = null; t.cur.follow = null; t.cur.cancel(); }
        finish(t);
      }
    });
  }

  const MAX_BUSY = small ? 3 : 5; // only a few build at once; the rest wait at the edges
  function dispatch() {
    const list = available();
    if (!list.length) return false;
    if (huddled) unhuddle();
    let started = 0;
    for (const t of list) {
      if (started >= 1 || crew.filter((m) => m.busy && !m.held).length >= MAX_BUSY) break;
      const r = docRect(t.el), cx = r.l + r.w / 2, cy = r.t + r.h / 2;
      let best = null, bd = Infinity;
      crew.forEach((c) => { if (c.busy) return; const d = Math.hypot(c.x - cx, c.y - cy); if (d < bd) { bd = d; best = c; } });
      if (!best) break;
      run(t, best); started++;
    }
    return true;
  }

  // Cursors with nothing to do park along the left and right edges, tags tucked away,
  // so they never sit on top of what you're reading.
  function edgeTarget(c) {
    const top = scrollY + 84, h = innerHeight - 130, vw = document.documentElement.clientWidth;
    const x = c.side < 0 ? rand(6, small ? 10 : 26) : vw - rand(small ? 22 : 30, small ? 26 : 46);
    return [scrollX + x, top + rand(0, h)];
  }

  function wander(c, t) {
    if (c.busy || huddled) return;
    const off = c.y < scrollY - 30 || c.y > scrollY + innerHeight + 30;
    if (t < c.nextWander && !(off && !c.tw)) return;
    const p = edgeTarget(c);
    c.el.classList.add("is-idle");
    c.go(() => p, { mul: rand(1.1, 1.6) });
    c.nextWander = t + rand(3000, 7000);
  }

  // ── the slit: when you stop scrolling a little opening appears, the crew
  // gathers above it and drops in back to back; the next scroll pops them out the same way.
  const slitEl = document.createElement("div");
  slitEl.className = "slit";
  slitEl.setAttribute("aria-hidden", "true");
  document.body.appendChild(slitEl);
  const slit = { x: 0, y: 0 };
  let slitTimer = 0, popTimers = [];
  function placeSlit() {
    slit.x = clamp(innerWidth * .08, 22, 120); slit.y = innerHeight * .55; slit.h = small ? 120 : 150;
    slitEl.style.left = slit.x + "px"; slitEl.style.top = slit.y + "px";
  }
  placeSlit();
  addEventListener("resize", placeSlit);
  const openSlit = () => { clearTimeout(slitTimer); slitEl.classList.add("is-open"); };
  const closeSlit = (ms) => { clearTimeout(slitTimer); slitTimer = setTimeout(() => slitEl.classList.remove("is-open"), ms); };
  const slitDoc = () => [slit.x + scrollX, slit.y + scrollY];

  // Swoops: each cursor curves in toward the slit and shoots through it sideways from the right,
  // back to back with no waiting; on the way out they shoot right and curve off to their edge.
  const easeIn = (q) => q * q * (2.2 - 1.2 * q);   // gathers speed into the slit
  const easeOut = (q) => 1 - Math.pow(1 - q, 3);   // fast out, settles at the edge
  function swoopIn(c) {
    const x0 = c.x - scrollX, y0 = c.y - scrollY, sx = slit.x, sy = slit.y;
    const d = Math.hypot(sx - x0, sy - y0) || 1;
    const side = Math.random() < .5 ? -1 : 1, bulge = side * rand(.2, .45) * d;
    const nx = -(sy - y0) / d, ny = (sx - x0) / d;
    const B = [x0 + (sx - x0) * .3 + nx * bulge, y0 + (sy - y0) * .3 + ny * bulge];
    const C = [sx + clamp(d * .5, 90, 260), sy + rand(-8, 8)];
    c.cancel(); c.follow = null;
    c.el.classList.remove("is-idle");
    c.path = {
      pts: [[x0, y0], B, C, [sx - 60, sy]], t0: now(), dur: clamp(360 + d * .3, 420, 720), ease: easeIn,
      done() {
        c.inSlit = true; c.el.classList.add("is-in");
        if (crew.every((m) => m.inSlit)) closeSlit(240);
      }
    };
  }
  function swoopOut(c) {
    const sx = slit.x, sy = slit.y;
    const dest = edgeTarget(c), dx = dest[0] - scrollX, dy = dest[1] - scrollY;
    c.inSlit = false; c.held = true; c.busy = true; c.follow = null; c.cancel();
    c.el.classList.remove("is-in");
    c.el.classList.add("is-idle");
    c.path = {
      pts: [[sx - 36, sy], [sx + rand(110, 190), sy + rand(-12, 12)], [Math.max(dx, sx + 60) + rand(-40, 40), dy + (sy - dy) * rand(.15, .4)], [dx, dy]],
      t0: now(), dur: rand(620, 860), ease: easeOut,
      done() {
        c.busy = false; c.held = false; c.k = rand(150, 240);
        c.nextWander = now() + rand(3000, 6000);
      }
    };
  }

  function huddle() {
    huddled = true;
    layer.classList.add("is-huddled");
    placeSlit(); openSlit();
    popTimers.forEach(clearTimeout); popTimers = [];
    const sx = slit.x + scrollX, sy = slit.y + scrollY;
    const order = crew.slice().sort((a, b) => Math.hypot(a.x - sx, a.y - sy) - Math.hypot(b.x - sx, b.y - sy));
    let delay = 120;
    order.forEach((c) => {
      c.inSlit = false;
      popTimers.push(setTimeout(() => { if (huddled) swoopIn(c); }, delay));
      delay += rand(55, 90);
    });
  }

  function unhuddle() {
    if (!huddled) return;
    huddled = false;
    layer.classList.remove("is-huddled");
    popTimers.forEach(clearTimeout); popTimers = [];
    // anyone not inside yet just heads back to their edge
    crew.filter((c) => !c.inSlit).forEach((c) => {
      c.path = null; c.follow = null; c.k = rand(150, 240);
      c.el.classList.add("is-idle");
      c.nextWander = 0;
    });
    const inside = crew.filter((c) => c.inSlit);
    if (!inside.length) { closeSlit(200); return; }
    openSlit();
    let delay = 80;
    inside.forEach((c, i) => {
      c.busy = true; c.held = true; // held inside until its turn
      popTimers.push(setTimeout(() => {
        swoopOut(c);
        if (i === inside.length - 1) closeSlit(300);
      }, delay));
      delay += rand(55, 85);
    });
  }

  // ── welcome screen: the crew waits inside the slit until you press Start building
  const welcomeEl = $("[data-welcome]"), nudge = $(".nudge");
  let welcoming = root.classList.contains("welcoming"), startAt = 0, nudgeDone = false;
  const wFaces = $(".welcome__faces");
  for (let i = 0; i < Math.min(N, 12); i++) { const f = document.createElement("i"); f.style.background = colorAt(i); wFaces.appendChild(f); }
  function stowAll() {
    huddled = true;
    layer.classList.add("is-huddled");
    placeSlit();
    crew.forEach((c) => {
      const [sx, sy] = slitDoc();
      c.x = c.gx = sx - 60; c.y = c.gy = sy; c.vx = c.vy = 0;
      c.inSlit = true; c.el.classList.add("is-in");
      c.follow = () => { const p = slitDoc(); return [p[0] - 60, p[1]]; };
    });
  }
  function leaveWelcome() {
    if (!welcoming) return;
    welcoming = false;
    root.classList.remove("welcoming");
    welcomeEl.classList.add("is-gone");
    lastScroll = now(); startAt = now() + 320;
  }
  $("[data-start]").addEventListener("click", leaveWelcome);

  // ── the loop
  let raf = 0, prev = 0;
  function tick(t) {
    raf = 0;
    if (!crewOn) return;
    const dt = Math.min(.033, prev ? (t - prev) / 1000 : .016); prev = t;

    if (!welcoming && t > startAt) {
      if (scanN++ % 3 === 0) scanTasks();

      const working = dispatch() || crew.some((c) => c.busy);
      if (working) lastActive = t;
      // nothing left to build on screen: everyone heads into the slit, scrolling or not
      if (!huddled && !working && t - lastActive > 1200) huddle();

      // once the first section is up, tell them to scroll
      if (!nudgeDone && !working && t - lastActive > 500) {
        if (scrollY < 40) nudge.classList.add("is-on"); else nudgeDone = true;
      }
    }

    crew.forEach((c) => {
      wander(c, t);
      c.update(dt, t);
    });
    if (you) you.place();
    raf = requestAnimationFrame(tick);
  }
  const start = () => { if (!raf && crewOn) { prev = 0; raf = requestAnimationFrame(tick); } };

  // Idle cursors ride along with the screen while you scroll; working ones stay stuck to what they're building.
  let lastSY = scrollY;
  addEventListener("scroll", () => {
    lastScroll = now();
    const dy = scrollY - lastSY; lastSY = scrollY;
    if (scrollY > 40 && nudge.classList.contains("is-on")) { nudge.classList.remove("is-on"); nudgeDone = true; }
    // they only come back out when new unbuilt pieces scroll into view (see dispatch)
    if (dy) crew.forEach((c) => {
      if (c.busy) return;
      c.y += dy; c.gy += dy;
      if (c.tw) { c.tw.fy += dy; c.tw.cy += dy; c.tw.dy += dy; }
    });
  }, { passive: true });
  addEventListener("pointermove", (e) => { if (e.pointerType === "mouse" || e.pointerType === "pen") mouse = { x: e.clientX, y: e.clientY }; }, { passive: true });
  addEventListener("pointerdown", (e) => { if (e.pointerType === "touch") mouse = { x: e.clientX, y: e.clientY }; }, { passive: true });
  document.addEventListener("mouseout", (e) => { if (!e.relatedTarget) mouse = null; });

  // keyboard users never wait on the crew: focus into a section finishes it
  document.addEventListener("focusin", (e) => {
    const s = secs.find((x) => x.el.contains(e.target));
    if (s) finishSection(s);
  });

  // ── "you" tag that follows the visitor's own pointer
  let you = null;
  if (fine) {
    const el = document.createElement("div");
    el.className = "cur cur--you";
    el.innerHTML = '<span class="cur__tag">you</span>';
    el.style.opacity = "0";
    layer.appendChild(el);
    you = {
      el,
      place() {
        if (!mouse) { el.style.opacity = "0"; return; }
        el.style.opacity = "1";
        el.style.transform = `translate3d(${mouse.x + scrollX}px, ${mouse.y + scrollY}px, 0)`;
      }
    };
  }
  const swatches = $$(".swatch");
  const setYou = (c) => {
    swatches.forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.you === c)));
    if (you) you.el.style.setProperty("--c", c);
    store.set("ko-you", c);
  };
  let youColor = store.get("ko-you", "#ff5a5f");
  if (!swatches.some((s) => s.dataset.you === youColor)) youColor = "#ff5a5f";
  setYou(youColor);
  swatches.forEach((s) => s.addEventListener("click", () => setYou(s.dataset.you)));

  // ── on / off / rebuild
  function spawn() {
    if (crew.length) return;
    crew = Array.from({ length: N }, (_, i) => new Cur(i));
  }
  function setCrew(on) {
    crewOn = on;
    crewBtn.setAttribute("aria-pressed", String(on));
    crewBtn.setAttribute("aria-label", on ? "Crew is building. Turn the crew off" : "Crew is off. Turn the crew on");
    store.set("ko-crew", on ? "on" : "off");
    layer.classList.toggle("is-off", !on);
    if (on) { root.classList.add("build"); spawn(); lastScroll = now(); start(); }
    else { leaveWelcome(); nudge.classList.remove("is-on"); finishAll(); if (huddled) unhuddle(); }
  }
  crewBtn.addEventListener("click", () => setCrew(!crewOn));

  // Build again: back to the welcome screen with a fresh, unbuilt page behind it
  $("[data-rebuild]").addEventListener("click", () => {
    if (!crewOn) setCrew(true);
    tasks.forEach((t) => { t.abort = true; if (t.cur) t.cur.cancel(); });
    popTimers.forEach(clearTimeout); popTimers = [];
    crew.forEach((c) => {
      c.busy = false; c.held = false; c.path = null; c.onFrame = null; c.follow = null; c.cancel();
      c.typing(false); c.down(false); c.clipX = null; c.el.style.clipPath = "";
    });
    layer.querySelectorAll(".sel, .caret, .ping").forEach((n) => n.remove());
    welcoming = true;
    root.classList.add("welcoming");
    welcomeEl.classList.remove("is-gone");
    nudge.classList.remove("is-on"); nudgeDone = false;
    huddled = false; closeSlit(0);
    setTimeout(() => {
      tasks.forEach(reset);
      tasks.forEach((t) => { t.inView = false; });
      root.style.scrollBehavior = "auto"; scrollTo(0, 0); root.style.scrollBehavior = "";
      lastSY = scrollY;
      stowAll();
      $("[data-start]").focus({ preventScroll: true });
    }, 520);
  });

  if (crewOn) {
    tasks.forEach(stage);
    root.classList.add("crew-ready");
    spawn();
    if (welcoming) { stowAll(); $("[data-start]").focus({ preventScroll: true }); }
    start();
  } else {
    tasks.forEach(finish);
    setCrew(false);
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) start(); });
})();
