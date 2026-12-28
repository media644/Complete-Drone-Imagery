/* Complete Drone Imagery: virtual tour and floor plan (services, residential
   details).
   The plan draws itself as it scrolls into view. Choosing a room walks the pin there
   through the doors, then the room's photo opens out of a doorway. Left alone, the tour
   moves on by itself; the first click hands control to the visitor. On desktop the photo
   turns a little with the mouse, as if looking round. */
(function () {
  "use strict";

  var root = document.querySelector("[data-walk]");
  if (!root) return;
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var all = function (sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); };
  var one = function (sel) { return root.querySelector(sel); };
  var view = one("[data-walk-view]"), pin = one("[data-walk-pin]"), trail = one("[data-walk-trail]");
  var now = one("[data-walk-now]"), next = one("[data-walk-next]"), play = one("[data-walk-play]");
  var plan = one(".walk-plan");

  // where the pin stands in each room, and the doors between them (plan units, 600 x 432)
  var SPOT = { entry: [324, 394], sitting: [150, 380], living: [305, 268], kitchen: [135, 238], bedroom: [440, 236], bath: [452, 382], pool: [305, 98] };
  var DOOR = [["entry", "living", 322, 320], ["entry", "sitting", 250, 355], ["living", "kitchen", 215, 190], ["living", "bedroom", 395, 217], ["bedroom", "bath", 467, 280], ["living", "pool", 305, 110]];
  var rooms = all(".walk-room"), shots = {};
  all(".walk-shot").forEach(function (s) { shots[s.getAttribute("data-room")] = s; });
  var order = rooms.map(function (b) { return b.getAttribute("data-room"); });
  var here = order[0], z = 1, raf = 0, timer = 0, playing = false, inView = false, asked = false;

  function route(from, to) {
    var seen = {}, queue = [[from, [SPOT[from]]]];
    seen[from] = true;
    while (queue.length) {
      var at = queue.shift();
      if (at[0] === to) return at[1];
      DOOR.forEach(function (d) {
        var other = d[0] === at[0] ? d[1] : d[1] === at[0] ? d[0] : null;
        if (!other || seen[other]) return;
        seen[other] = true;
        queue.push([other, at[1].concat([[d[2], d[3]], SPOT[other]])]);
      });
    }
    return [SPOT[from], SPOT[to]];
  }
  function place(x, y, ang) {
    pin.style.left = (x / 6).toFixed(2) + "%";
    pin.style.top = (y / 4.32).toFixed(2) + "%";
    if (ang != null) pin.style.setProperty("--turn", ang.toFixed(1) + "deg");
  }

  function open(id, side) {
    var from = shots[here], to = shots[id];
    here = id;
    rooms.forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-room") === id)); });
    now.textContent = rooms[order.indexOf(id)].textContent;
    if (from === to) return;
    to.style.setProperty("--door", side + "%");
    from.style.setProperty("--door", side + "%");
    to.style.zIndex = ++z;
    from.classList.remove("is-on", "is-opening");
    from.classList.add("is-leaving");
    from.setAttribute("aria-hidden", "true");
    to.classList.remove("is-leaving");
    to.classList.add("is-on", "is-opening");
    to.removeAttribute("aria-hidden");
    setTimeout(function () { from.classList.remove("is-leaving"); to.classList.remove("is-opening"); }, 1150);
  }

  function go(id) {
    if (id === here && !raf) return;
    var img = shots[id].querySelector("img");
    img.loading = "eager";
    var pts = route(here, id);
    var last = pts[pts.length - 1], before = pts[pts.length - 2] || pts[0];
    var side = Math.max(22, Math.min(78, 50 + (last[0] - pts[0][0]) * 0.18));
    if (reduce) { place(last[0], last[1]); open(id, 50); return; }
    var seg = [], total = 0;
    for (var i = 1; i < pts.length; i++) {
      var dx = pts[i][0] - pts[i - 1][0], dy = pts[i][1] - pts[i - 1][1], l = Math.sqrt(dx * dx + dy * dy);
      seg.push({ x: pts[i - 1][0], y: pts[i - 1][1], dx: dx, dy: dy, l: l, at: total });
      total += l;
    }
    trail.setAttribute("d", "M" + pts.map(function (p) { return p.join(" "); }).join("L"));
    trail.style.strokeDasharray = "0 " + total;
    var start = 0, time = Math.min(1400, 500 + total * 2.6), opened = false;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(function step(t) {
      if (!start) start = t;
      var k = Math.min(1, (t - start) / time), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      var d = e * total, s = seg[0];
      seg.forEach(function (q) { if (d >= q.at) s = q; });
      var u = s.l ? Math.min(1, (d - s.at) / s.l) : 1;
      place(s.x + s.dx * u, s.y + s.dy * u, Math.atan2(s.dy, s.dx) * 180 / Math.PI);
      trail.style.strokeDasharray = d + " " + total;
      if (!opened && k > 0.6) { opened = true; open(id, side); }
      raf = k < 1 ? requestAnimationFrame(step) : 0;
    });
  }

  function queueNext(ms) {
    clearTimeout(timer);
    if (playing && inView) timer = setTimeout(function () { step(); queueNext(5600); }, ms);
  }
  function step() { go(order[(order.indexOf(here) + 1) % order.length]); }
  function setPlay(on) {
    playing = on;
    play.setAttribute("aria-pressed", String(on));
    play.textContent = on ? "Pause tour" : "Play tour";
    if (on) queueNext(1800); else clearTimeout(timer);
  }

  place(SPOT[here][0], SPOT[here][1], -90);
  rooms.forEach(function (b) {
    b.addEventListener("click", function () { asked = true; setPlay(false); go(b.getAttribute("data-room")); });
  });
  next.addEventListener("click", function () { asked = true; setPlay(false); step(); });
  play.addEventListener("click", function () { asked = true; setPlay(!playing); });

  // swipe left for the next room, right for the one before
  var sx = null, sy = 0;
  view.addEventListener("touchstart", function (e) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  view.addEventListener("touchend", function (e) {
    if (sx === null) return;
    var dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    sx = null;
    if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy)) return;
    asked = true;
    setPlay(false);
    go(order[(order.indexOf(here) + (dx < 0 ? 1 : order.length - 1)) % order.length]);
  }, { passive: true });

  if (!reduce) {
    view.addEventListener("pointermove", function (e) {
      if (e.pointerType !== "mouse") return;
      var r = view.getBoundingClientRect();
      view.style.setProperty("--lx", ((0.5 - (e.clientX - r.left) / r.width) * 2).toFixed(3));
      view.style.setProperty("--ly", ((0.5 - (e.clientY - r.top) / r.height) * 2).toFixed(3));
    });
    view.addEventListener("pointerleave", function () { view.style.setProperty("--lx", "0"); view.style.setProperty("--ly", "0"); });
  }

  if ("IntersectionObserver" in window) {
    if (!reduce) plan.classList.add("is-blank");
    new IntersectionObserver(function (es) {
      inView = es[0].isIntersecting;
      if (inView) {
        plan.classList.remove("is-blank");
        if (!reduce && !asked && !playing) setPlay(true); else queueNext(2600);
      } else clearTimeout(timer);
    }, { threshold: 0.35 }).observe(view);
  }
})();
