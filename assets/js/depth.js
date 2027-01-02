/* Complete Drone Imagery — depth on every page (CSS 3D and 2D canvas, no WebGL)
   1. Depth cards: cards and photos tilt toward the pointer in 3D, lift a little, and
      carry a glare that follows the pointer. Photo collages also lean as they scroll
      past. On touch screens every card leans gently as it scrolls through the screen.
   2. Globe: the "26 countries" card gets a slowly turning dotted globe with 26 points lit.
   3. Extruded headings and hero depth: big headings get a stack of shadows that shifts
      away from the pointer, like letters cut from a thick block, and the hero photo
      moves a little against the pointer so the page has layers.
   Everything holds still for visitors who turn on reduced motion. */
(function () {
  "use strict";

  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var main = document.querySelector("main");
  if (!main) return;

  var pointer = { x: 0, y: 0, sx: 0, sy: 0, moved: false };
  document.addEventListener("pointermove", function (e) {
    if (e.pointerType !== "mouse") return;
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
    pointer.moved = true;
  }, { passive: true });

  /* 1. Depth cards ---------------------------------------------------------- */
  var CARDS = ".stat, .vs-card, .steps > li, .ask-card, .value, .doc, .aside-card, .svc-media, " +
    ".stack-media, .gallery-item, .mission-btn, .order-help > div, .statement-close";
  var HOVER = CARDS + ", .price-card"; // price cards tilt to the pointer but never lean on touch
  var LEAN = ".svc-media, .stack-media"; // photo collages lean as they scroll
  // on phones the service cards of the home page stay flat: see updateStack in main.js
  var TOUCH = window.matchMedia("(max-width: 760px)").matches ? CARDS.replace(".stack-media, ", "") : CARDS;

  var states = new Map(); // element -> { rx, ry, lift, glare, tx, ty, tl, tg, gx, gy, lean }
  var hovered = null;

  function stateOf(el) {
    var s = states.get(el);
    if (!s) {
      s = { rx: 0, ry: 0, lift: 0, glare: 0, tx: 0, ty: 0, tl: 0, tg: 0, gx: 50, gy: 50, lean: 0, tlean: 0, glareEl: null };
      states.set(el, s);
    }
    return s;
  }
  function glareFor(el, s) {
    if (s.glareEl) return s.glareEl;
    if (getComputedStyle(el).position === "static") el.style.position = "relative";
    var g = document.createElement("span");
    g.className = "depth-glare";
    g.setAttribute("aria-hidden", "true");
    el.appendChild(g);
    s.glareEl = g;
    return g;
  }

  if (!reduce && fine) {
    document.addEventListener("pointermove", function (e) {
      if (e.pointerType !== "mouse") return;
      var el = e.target.closest ? e.target.closest(HOVER) : null;
      if (el && el.classList.contains("rv")) el = null; // still arriving
      if (hovered && hovered !== el) {
        var old = stateOf(hovered);
        old.tx = old.ty = old.tl = old.tg = 0;
      }
      hovered = el;
      if (el) {
        var r = el.getBoundingClientRect();
        var px = clamp((e.clientX - r.left) / r.width, 0, 1);
        var py = clamp((e.clientY - r.top) / r.height, 0, 1);
        var s = stateOf(el);
        var max = clamp(3200 / (r.width + r.height), 3, 10); // big cards tilt less
        s.tx = -(py - 0.5) * 2 * max;
        s.ty = (px - 0.5) * 2 * max;
        s.tl = 1;
        s.tg = 1;
        s.gx = px * 100;
        s.gy = py * 100;
        glareFor(el, s);
      }
      wake();
    }, { passive: true });
    document.documentElement.addEventListener("pointerleave", function () {
      if (hovered) { var s = stateOf(hovered); s.tx = s.ty = s.tl = s.tg = 0; hovered = null; wake(); }
    });
  }

  // cards that lean with the scroll: photo collages everywhere, every card on touch screens
  var leaning = new Set();
  if (!reduce) {
    var leanIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) leaning.add(en.target);
        else { leaning.delete(en.target); if (states.has(en.target)) states.get(en.target).tlean = 0; }
      });
      wake();
    }, { rootMargin: "10% 0px" });
    var observeLean = function (scope) {
      var sel = fine ? LEAN : TOUCH;
      if (scope.matches && scope.matches(sel)) leanIO.observe(scope);
      if (scope.querySelectorAll) Array.prototype.forEach.call(scope.querySelectorAll(sel), function (el) { leanIO.observe(el); });
    };
    observeLean(main);
    // the portfolio draws its gallery after load
    new MutationObserver(function (recs) {
      recs.forEach(function (rec) {
        Array.prototype.forEach.call(rec.addedNodes, function (n) { if (n.nodeType === 1) observeLean(n); });
      });
    }).observe(main, { childList: true, subtree: true });
    // start leaning as soon as a card has finished arriving
    document.addEventListener("transitionend", function (e) { if (leaning.has(e.target)) wake(); });
  }

  function stepCards(k) {
    var vh = window.innerHeight;
    var busy = false;
    leaning.forEach(function (el) {
      if (el.classList.contains("rv")) return;
      var r = el.getBoundingClientRect();
      // lean back below the middle of the screen, forward above it
      stateOf(el).tlean = clamp(((r.top + r.height / 2) - vh / 2) / vh, -1, 1) * (fine ? 7 : 6);
    });
    states.forEach(function (s, el) {
      s.rx += (s.tx - s.rx) * k;
      s.ry += (s.ty - s.ry) * k;
      s.lift += (s.tl - s.lift) * k;
      s.glare += (s.tg - s.glare) * k;
      s.lean += (s.tlean - s.lean) * k;
      var rx = s.rx + s.lean;
      var idle = Math.abs(s.rx) < 0.02 && Math.abs(s.ry) < 0.02 && s.lift < 0.005 && s.glare < 0.005 &&
        Math.abs(s.lean) < 0.02 && !leaning.has(el);
      if (idle) {
        el.style.transform = "";
        el.style.boxShadow = "";
        s.lastT = s.lastS = "";
        if (s.glareEl) s.glareEl.style.opacity = "0";
        states.delete(el);
        return;
      }
      // styles are only written when they change, so cards at rest cost nothing
      var tf = "perspective(1000px) rotateX(" + rx.toFixed(2) + "deg) rotateY(" + s.ry.toFixed(2) +
        "deg) translateZ(" + (s.lift * 14).toFixed(1) + "px)";
      if (tf !== s.lastT) { el.style.transform = tf; s.lastT = tf; }
      // the shadow falls away from the pointer, as if it were the light
      var sh = s.lift > 0.005 ? (-s.ry * 1.6).toFixed(1) + "px " + (s.rx * 1.6 + 22 * s.lift).toFixed(1) + "px " +
        (46 * s.lift).toFixed(0) + "px rgba(0,0,0," + (0.22 * s.lift).toFixed(3) + ")" : "";
      if (sh !== s.lastS) { el.style.boxShadow = sh; s.lastS = sh; }
      if (s.glareEl) {
        s.glareEl.style.opacity = s.glare.toFixed(3);
        s.glareEl.style.setProperty("--gx", s.gx.toFixed(1) + "%");
        s.glareEl.style.setProperty("--gy", s.gy.toFixed(1) + "%");
      }
      if (Math.abs(s.tx - s.rx) > 0.02 || Math.abs(s.ty - s.ry) > 0.02 || Math.abs(s.tl - s.lift) > 0.005 ||
        Math.abs(s.tlean - s.lean) > 0.02) busy = true;
    });
    return busy;
  }

  /* 2. Globe for the "26 countries" card -------------------------------------- */
  var globe = null;
  (function () {
    var card = Array.prototype.find.call(document.querySelectorAll(".stat"), function (s) {
      var n = s.querySelector(".stat-num");
      return n && n.textContent.trim() === "26";
    });
    if (!card) return;
    var c = document.createElement("canvas");
    c.className = "stat-globe";
    c.setAttribute("aria-hidden", "true");
    card.classList.add("has-globe");
    card.appendChild(c);
    var ctx = c.getContext("2d");
    // dots spread evenly over a sphere; 26 of them are the countries
    var N = 360, pts = [], golden = Math.PI * (3 - Math.sqrt(5));
    for (var i = 0; i < N; i++) {
      var y = 1 - (i / (N - 1)) * 2, rad = Math.sqrt(1 - y * y), th = golden * i;
      pts.push([Math.cos(th) * rad, y, Math.sin(th) * rad, false]);
    }
    for (var j = 0, seed = 7; j < 26; j++) {
      seed = (seed * 9301 + 49297) % 233280;
      // keep the lit ones away from the poles, where most of the world isn't
      var idx = Math.floor(N * 0.18 + (seed / 233280) * N * 0.6);
      pts[idx][3] = true;
    }
    var size = 0, dpr = 1, spin = 0, visible = false, hoverBoost = 0;
    function resize() {
      size = c.clientWidth;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      c.width = c.height = Math.round(size * dpr);
    }
    resize();
    window.addEventListener("resize", resize);
    new IntersectionObserver(function (en) { visible = en[0].isIntersecting; wake(); }).observe(c);
    card.addEventListener("pointerenter", function () { hoverBoost = 1; });
    card.addEventListener("pointerleave", function () { hoverBoost = 0; });

    function draw(time) {
      if (!size) return;
      var R = (size / 2 - 3) * dpr, cx = size * dpr / 2, cy = cx;
      ctx.clearRect(0, 0, c.width, c.height);
      // rim and a soft lit side
      var grd = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R);
      grd.addColorStop(0, "rgba(0,0,0,0.05)");
      grd.addColorStop(1, "rgba(0,0,0,0.0)");
      ctx.fillStyle = grd;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.22)";
      ctx.lineWidth = dpr;
      ctx.stroke();
      var tilt = 0.38 + pointer.sy * 0.12;
      var ct = Math.cos(tilt), st = Math.sin(tilt), cs = Math.cos(spin), sn = Math.sin(spin);
      for (var i = 0; i < N; i++) {
        var p = pts[i];
        var x = p[0] * cs + p[2] * sn, z = -p[0] * sn + p[2] * cs; // turn about the pole
        var y = p[1] * ct - z * st; z = p[1] * st + z * ct;      // tip it toward you
        var front = z > 0;
        var a = front ? 0.25 + z * 0.55 : 0.07;
        var sx = cx + x * R, sy = cy - y * R;
        if (p[3]) {
          ctx.fillStyle = "rgba(0,0,0," + (front ? 1 : 0.18) + ")";
          ctx.beginPath(); ctx.arc(sx, sy, (front ? 2.2 : 1.2) * dpr, 0, Math.PI * 2); ctx.fill();
          if (front && !reduce) {
            var ph = (time * 0.7 + i * 0.37) % 1;
            ctx.strokeStyle = "rgba(0,0,0," + (0.5 * (1 - ph) * z).toFixed(3) + ")";
            ctx.beginPath(); ctx.arc(sx, sy, (2 + ph * 7) * dpr, 0, Math.PI * 2); ctx.stroke();
          }
        } else {
          ctx.fillStyle = "rgba(0,0,0," + a.toFixed(3) + ")";
          ctx.fillRect(sx - 0.7 * dpr, sy - 0.7 * dpr, 1.4 * dpr, 1.4 * dpr);
        }
      }
    }
    globe = {
      step: function (dt, time) {
        if (!visible) return false;
        if (!reduce) spin += dt * (0.25 + hoverBoost * 0.6);
        draw(time);
        return !reduce;
      },
    };
  })();

  /* 3. Extruded headings and hero depth ----------------------------------------- */
  var EXTRUDE = ".hero h1, .page-head h1, .who-head h2, .takeoff h2, .work-head h2, .compare-head h2, .statement-title";
  Array.prototype.forEach.call(document.querySelectorAll(EXTRUDE), function (h) {
    // light letters on a dark section get dark sides; dark letters on white get grey sides
    var rgb = (getComputedStyle(h).color.match(/\d+/g) || [255, 255, 255]).map(Number);
    var light = rgb[0] * 0.3 + rgb[1] * 0.59 + rgb[2] * 0.11 > 128;
    h.classList.add(light ? "extrude" : "extrude-on-light");
  });
  // the light is set on the headings themselves: set on the page root it would make the
  // browser restyle every element on the page each frame
  var lit = Array.prototype.slice.call(document.querySelectorAll(".extrude, .extrude-on-light"));
  var heroImg = document.querySelector(".hero-bg img");
  var lastEx = "", lastHero = "";
  function stepLight() {
    // the light sits where the pointer is, so the block's sides fall away from it
    var ex = (-pointer.sx).toFixed(3), ey = (0.55 - pointer.sy * 0.6).toFixed(3);
    if (ex + ey !== lastEx) {
      lastEx = ex + ey;
      lit.forEach(function (h) { h.style.setProperty("--ex", ex); h.style.setProperty("--ey", ey); });
    }
    if (heroImg && window.scrollY < window.innerHeight * 1.2) {
      var ht = "scale(1.07) translate3d(" + (-pointer.sx * 14).toFixed(1) + "px," + (-pointer.sy * 10).toFixed(1) + "px,0)";
      if (ht !== lastHero) { heroImg.style.transform = ht; lastHero = ht; }
    }
  }

  /* 5. Runway floors: a 3D grid rolling toward you, under the
        big "take off" call to action and along the top of the footer. CSS does the
        motion; these are just the elements. */
  function floor(parent, cls) {
    var f = document.createElement("div");
    f.className = "runway " + cls;
    f.setAttribute("aria-hidden", "true");
    f.innerHTML = '<div class="runway-plane"><span class="runway-grid"></span></div>';
    parent.insertBefore(f, parent.firstChild);
    return f;
  }
  Array.prototype.forEach.call(document.querySelectorAll(".takeoff"), function (t) {
    var bg = t.querySelector(".takeoff-bg");
    var f = floor(t, "runway-takeoff");
    if (bg && bg.nextSibling) t.insertBefore(f, bg.nextSibling);
  });
  var footer = document.querySelector(".site-footer");
  if (footer) floor(footer, "runway-footer");
  // only run the CSS motion while a floor is on screen
  var floorIO = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) { en.target.classList.toggle("is-on", en.isIntersecting); });
  });
  Array.prototype.forEach.call(document.querySelectorAll(".runway"), function (f) { floorIO.observe(f); });

  /* One loop for all of it, asleep whenever nothing is moving ------------------- */
  var awake = false, last = 0, start = performance.now();
  function frame(now) {
    var dt = Math.min(0.05, (now - (last || now)) / 1000) || 0.016;
    last = now;
    var k = 1 - Math.exp(-dt * 10);
    var kp = 1 - Math.exp(-dt * 5);
    var px0 = pointer.sx, py0 = pointer.sy;
    pointer.sx += (pointer.x - pointer.sx) * kp;
    pointer.sy += (pointer.y - pointer.sy) * kp;
    var pointerBusy = Math.abs(pointer.x - pointer.sx) > 0.001 || Math.abs(pointer.y - pointer.sy) > 0.001 ||
      Math.abs(px0 - pointer.sx) > 0.0005 || Math.abs(py0 - pointer.sy) > 0.0005;
    var busy = stepCards(k);
    if (fine) stepLight();
    var spinning = globe ? globe.step(dt, (now - start) / 1000) : false;
    if (busy || pointerBusy || spinning) { requestAnimationFrame(frame); }
    else { awake = false; last = 0; }
  }
  function wake() {
    if (reduce && awake) return;
    if (awake) return;
    awake = true;
    requestAnimationFrame(frame);
  }
  if (!reduce) {
    window.addEventListener("scroll", wake, { passive: true });
    document.addEventListener("pointermove", wake, { passive: true });
    window.addEventListener("resize", wake);
  }
  wake();
})();
