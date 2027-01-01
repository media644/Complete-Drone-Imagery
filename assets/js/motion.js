/* Complete Drone Imagery — motion and light, on every page
   1. Reveals: blocks move in from the side they sit on and turn in 3D as they come.
      Left-hand blocks swing in from the left, right-hand ones from the right, and
      full-width or centred ones rise up tilted back. Each plays once, the first time it
      scrolls into view.
   2. Spotlight: a soft light follows the pointer. Over a card, photo, heading or button
      it gathers around that element and the rest of the screen dims a touch, so the
      element stands out. As the page scrolls, the light moves with the element.
      Desktop only (it needs a mouse).
   Both are off for visitors who have reduced motion turned on. */
(function () {
  "use strict";

  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var main = document.querySelector("main");
  if (!main) return;

  /* 1. Reveals ---------------------------------------------------------------- */
  var REVEAL = [
    // home (page headers move by themselves from the first paint, see .page-head in styles.css)
    ".who-head", ".stat", ".statement-title", ".statement-intro", ".brings > li",
    ".statement-body", ".statement-close", ".services-head", ".stack-text", ".stack-media",
    ".work-head", ".compare-head", ".vs-card", ".section-head", ".steps > li",
    ".faq-side", ".faq-list details", ".faq-main > .ask-card", ".takeoff .wrap > *",
    // services, about, resources, contact, order, portfolio
    ".svc-detail > *", ".band", ".facts > div", ".approach > *", ".value",
    ".story > *", ".photo-strip > *", ".contact-side", ".contact-layout .form",
    ".doc", ".aside-card", ".notice", ".order-help > div", ".gallery-item"
  ].join(",");
  // these move under their own scroll effects already
  var SKIP = ".hero, .work-pin, .wizard";

  var alt = 0;
  var queue = [];
  var flushing = false;

  function reveal(el) {
    queue.push(el);
    if (flushing) return;
    flushing = true;
    requestAnimationFrame(function () {
      // stagger the blocks that arrive together, top-left first
      queue.sort(function (a, b) {
        var ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
        return (ra.top - rb.top) || (ra.left - rb.left);
      });
      // a short stagger: enough to read as one movement, never long enough to wait on
      var photos = 0, blocks = 0;
      queue.forEach(function (node) {
        var i = node.classList.contains("gallery-item") ? photos++ : blocks++;
        node.style.transitionDelay = Math.min(i, 4) * (node.classList.contains("gallery-item") ? 40 : 70) + "ms";
        node.classList.add("is-in");
      });
      queue = [];
      flushing = false;
    });
  }

  function done(e) {
    if (e.target !== this || e.propertyName !== "transform" || !this.classList.contains("is-in")) return;
    this.classList.remove("rv", "rv-l", "rv-r", "rv-up", "is-in");
    this.style.transitionDelay = "";
    this.removeEventListener("transitionend", done);
  }

  // Blocks start moving the moment their top edge comes on screen. Gallery photos start
  // a little before, so they are already arriving as they scroll in, never blank. On
  // phones, where a flick moves a whole screen, blocks start a little before too.
  function onSeen(entries, obs) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      obs.unobserve(entry.target);
      reveal(entry.target);
    });
  }
  var phone = window.matchMedia("(max-width: 760px)").matches;
  var ioBlocks = new IntersectionObserver(onSeen, { rootMargin: phone ? "0px 0px 16% 0px" : "0px", threshold: 0 });
  var ioPhotos = new IntersectionObserver(onSeen, { rootMargin: phone ? "0px 0px 45% 0px" : "0px 0px 20% 0px", threshold: 0 });
  var io = {
    observe: function (el) { (el.classList.contains("gallery-item") ? ioPhotos : ioBlocks).observe(el); },
    unobserve: function (el) { ioBlocks.unobserve(el); ioPhotos.unobserve(el); },
  };

  function prepare(el) {
    if (el.classList.contains("rv") || el.closest(SKIP) || el.closest("[data-rv-settled]")) return;
    // only the outermost block moves, so motion never doubles up
    var parent = el.parentElement && el.parentElement.closest(".rv, [data-rv-done]");
    if (parent) return;
    var r = el.getBoundingClientRect();
    var vw = window.innerWidth;
    var centre = (r.left + r.width / 2) / vw;
    var dir = centre < 0.46 ? "l" : centre > 0.54 ? "r" : "up";
    if (r.width > vw * 0.62) {
      // on phones nearly everything is full width, so blocks take turns from each side
      dir = vw < 761 ? (alt++ % 2 ? "r" : "l") : "up";
    }
    el.classList.add("rv", "rv-" + dir);
    el.setAttribute("data-rv-done", "");
    el.addEventListener("transitionend", done);
    io.observe(el);
  }

  function scan(scope) {
    if (scope.matches && scope.matches(REVEAL)) prepare(scope);
    if (scope.querySelectorAll) Array.prototype.forEach.call(scope.querySelectorAll(REVEAL), prepare);
  }
  scan(main);

  // the portfolio gallery is drawn (and redrawn by the filters) after this runs
  new MutationObserver(function (records) {
    records.forEach(function (rec) {
      Array.prototype.forEach.call(rec.addedNodes, function (n) { if (n.nodeType === 1) scan(n); });
    });
  }).observe(main, { childList: true, subtree: true });

  // The drone's route (drone3d.js) opens each section as a whole, so it asks for the
  // blocks inside to stay put rather than slide in on their own.
  window.cdiMotion = {
    settle: function (root) {
      if (!root || root.hasAttribute("data-rv-settled")) return;
      root.setAttribute("data-rv-settled", "");
      var list = root.classList.contains("rv") ? [root] : [];
      Array.prototype.push.apply(list, root.querySelectorAll(".rv"));
      list.forEach(function (el) {
        io.unobserve(el);
        el.removeEventListener("transitionend", done);
        el.classList.remove("rv", "rv-l", "rv-r", "rv-up", "is-in");
        el.style.transitionDelay = "";
      });
    },
  };

  /* 2. Spotlight -------------------------------------------------------------- */
  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;

  var CARDS = [
    ".stat", ".stack-card", ".vs-card", ".steps > li", ".ask-card", ".faq-list details",
    ".value", ".doc", ".aside-card", ".notice", ".svc-media", ".gallery-item", ".work-card",
    ".mission-btn", ".facts > div", ".brings > li", ".statement-close", ".order-card",
    ".order-help > div", ".band", ".contact-methods > *", ".drone-stage",
    ".price-card", ".addons", ".price-custom"
  ].join(",");
  var TEXT = "h1, h2, h3, p, dd, .chips li, .ticks li";
  var SMALL = "a:not(.work-open):not(.svc-media):not(.stack-media), button, summary, label, input, textarea, select";

  var glow = document.createElement("div");
  var shade = document.createElement("div");
  glow.className = "spot-glow";
  shade.className = "spot-shade";
  glow.setAttribute("aria-hidden", "true");
  shade.setAttribute("aria-hidden", "true");
  document.body.append(shade, glow);

  // the layers are 600px circles: the shade is clear to 150px, the glow fades out by 300px
  var HOLE = 150, GLOW = 300;
  var px = window.innerWidth / 2, py = window.innerHeight / 2, inside = false;
  var target = null, kind = "";
  var cur = { x: px, y: py, hx: 180, hy: 180, g: 0, s: 0 };
  var want = { x: px, y: py, hx: 180, hy: 180, g: 0, s: 0 };
  var awake = false, last = 0, repick = false;
  var quiet = false; // over the home drone hub, where the drone's own spotlight is the light

  function pick() {
    target = null;
    kind = "";
    if (!inside) return;
    var el = document.elementFromPoint(px, py);
    quiet = !!(el && el.closest(".hub-stage"));
    if (!el || quiet || el.closest(".nav-shell, dialog")) return;
    var small = el.closest(SMALL);
    var card = el.closest(CARDS);
    var text = el.closest(TEXT);
    // a button or link lights on its own; inside a card the whole card lights;
    // headings and paragraphs elsewhere light by themselves
    var best = small ? [small, "small"] : card ? [card, "card"] : text ? [text, "text"] : null;
    if (!best) return;
    if (best[0].closest(".rv:not(.is-in)")) return; // not on screen yet
    target = best[0];
    kind = best[1];
  }

  function aim() {
    if (!inside || quiet) { want.g = 0; want.s = 0; return; }
    if (target && target.isConnected) {
      var r = target.getBoundingClientRect();
      var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      var pad = kind === "small" ? 26 : kind === "text" ? 40 : 56;
      var hx = r.width / 2 + pad, hy = r.height / 2 + pad;
      // keep it an oval rather than a stripe
      hx = Math.max(hx, hy * 0.6);
      hy = Math.max(hy, hx * 0.5);
      // lean a little toward the pointer so the light feels held, not snapped
      want.x = cx + (px - cx) * 0.25;
      want.y = cy + (py - cy) * 0.25;
      want.hx = clamp(hx, 60, 640);
      want.hy = clamp(hy, 50, 520);
      want.g = kind === "card" ? 1 : 0.8;
      want.s = kind === "card" ? 1 : kind === "text" ? 0.6 : 0.4;
    } else {
      want.x = px;
      want.y = py;
      want.hx = want.hy = 180;
      want.g = 0.55;
      want.s = 0;
    }
  }

  function place(el, x, y, sx, sy, o) {
    el.style.transform = "translate3d(" + x.toFixed(1) + "px," + y.toFixed(1) + "px,0) translate(-50%,-50%) scale(" +
      sx.toFixed(4) + "," + sy.toFixed(4) + ")";
    el.style.opacity = o.toFixed(3);
  }

  function draw() {
    place(shade, cur.x, cur.y, cur.hx / HOLE, cur.hy / HOLE, cur.s);
    place(glow, cur.x, cur.y, (cur.hx * 1.4) / GLOW, (cur.hy * 1.4) / GLOW, cur.g);
  }

  function frame(now) {
    var dt = Math.min(0.05, (now - (last || now)) / 1000) || 0.016;
    last = now;
    // finding the element under a still pointer is done once a frame, not on every scroll event
    if (repick) { repick = false; pick(); }
    aim();
    var k = 1 - Math.exp(-dt * 9);
    var kf = 1 - Math.exp(-dt * 5); // brightness changes a little slower than the light moves
    cur.x += (want.x - cur.x) * k;
    cur.y += (want.y - cur.y) * k;
    cur.hx += (want.hx - cur.hx) * k;
    cur.hy += (want.hy - cur.hy) * k;
    cur.g += (want.g - cur.g) * kf;
    cur.s += (want.s - cur.s) * kf;
    draw();
    var settled = Math.abs(want.x - cur.x) < 0.5 && Math.abs(want.y - cur.y) < 0.5 &&
      Math.abs(want.hx - cur.hx) < 0.5 && Math.abs(want.hy - cur.hy) < 0.5 &&
      Math.abs(want.g - cur.g) < 0.004 && Math.abs(want.s - cur.s) < 0.004;
    if (settled) { awake = false; last = 0; return; }
    requestAnimationFrame(frame);
  }

  function wake() {
    if (awake) return;
    awake = true;
    requestAnimationFrame(frame);
  }

  document.addEventListener("pointermove", function (e) {
    if (e.pointerType !== "mouse") return;
    if (!inside && cur.g < 0.01) { cur.x = e.clientX; cur.y = e.clientY; }
    px = e.clientX;
    py = e.clientY;
    inside = true;
    pick();
    wake();
  }, { passive: true });
  document.documentElement.addEventListener("pointerleave", function () { inside = false; target = null; wake(); });
  window.addEventListener("blur", function () { inside = false; target = null; wake(); });
  // while the page scrolls under a still pointer, follow the element and pick up the next one
  window.addEventListener("scroll", function () { if (!inside) return; repick = true; wake(); }, { passive: true });
  window.addEventListener("resize", wake);
})();
