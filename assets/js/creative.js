/* Complete Drone Imagery: small creative touches, on every page
   Focus lock: photos and screens get a drone camera's focus brackets, which close in
   and settle the first time each one scrolls into view (styles: .hud).
   With reduced motion the brackets simply show.
   Drone hub (services page): the services wait in the dark round the drone; tapping the drone
   turns its spotlight on, and the service the light lands on lights up (styles: .hub;
   drone3d.js aims the drone's beams at window.cdiHubAim).
   Ordering steps (home and about): a small moving picture of each step (styles: .step-art).
   Service details (services page): one service shows at a time; choosing one in the
   hub, or any link to #<service>, shows it and brings it into view (styles: .svc-panel). */
(function () {
  "use strict";

  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var TARGETS = ".stack-media, .svc-media, .gallery-item, .work-card";
  var seen = "IntersectionObserver" in window ? new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      e.target.classList.add("is-locked");
      seen.unobserve(e.target);
    });
  }, { threshold: 0.45 }) : null;

  function frame(el) {
    if (el.classList.contains("has-hud")) return;
    el.classList.add("has-hud");
    if (getComputedStyle(el).position === "static") el.style.position = "relative";
    var hud = document.createElement("span");
    hud.className = "hud";
    hud.setAttribute("aria-hidden", "true");
    el.appendChild(hud);
    if (reduce || !seen) el.classList.add("is-locked");
    else seen.observe(el);
  }
  function scan() { Array.prototype.forEach.call(document.querySelectorAll(TARGETS), frame); }
  scan();
  // the portfolio grid is drawn by script, so look again when it changes
  var main = document.querySelector("main");
  if (main && "MutationObserver" in window) {
    var queued = false;
    new MutationObserver(function () {
      if (queued) return;
      queued = true;
      requestAnimationFrame(function () { queued = false; scan(); });
    }).observe(main, { childList: true, subtree: true });
  }
  // Drone hub (services page) --------------------------------------------------------------
  // The services stand still in the dark round the drone. Tapping the drone turns its
  // spotlight on: the light follows the pointer round the ring, settling on the service
  // nearest it, and each service lights up as the light reaches it (--lit). With no
  // pointer (touch screens, or the mouse resting) the light moves from one service to
  // the next by itself. drone3d.js points the drone's beams at window.cdiHubAim.
  var hub = document.querySelector("[data-hub]");
  if (hub) {
    var stage = hub.querySelector(".hub-stage");
    var core = hub.querySelector("[data-hub-core]");
    var label = hub.querySelector("[data-hub-label]");
    var title = hub.querySelector("[data-hub-title]");
    var text = hub.querySelector("[data-hub-text]");
    var pool = hub.querySelector(".hub-pool");
    var hover = window.matchMedia("(hover: hover)").matches;
    var TAU = Math.PI * 2;
    var diff = function (a, b) { return ((a - b) % TAU + TAU * 1.5) % TAU - Math.PI; };
    var nodes = Array.prototype.map.call(hub.querySelectorAll(".hub-node"), function (n) {
      var a = n.querySelector(".hub-link");
      return { el: n, link: a, pic: a.querySelector(".hub-pic"), cap: a.querySelector(".hub-cap"), ang: parseFloat(n.style.getPropertyValue("--a")) * Math.PI / 180, lit: -1 };
    });
    var aim = -Math.PI / 2, want = aim, moved = 0, held = null, step = 0, stepAt = 0, last = 0;
    var raf = 0, inView = false, shown;
    var G = { cx: 0, cy: 0, rx: 1, ry: 1, node: 0 };

    // where the ring is on screen, measured from the photos themselves
    var measure = function () {
      var c = core.getBoundingClientRect();
      G.cx = c.left + c.width / 2;
      G.cy = c.top + c.height / 2;
      var rx = 0, ry = 0;
      nodes.forEach(function (n) {
        var r = n.pic.getBoundingClientRect();
        var dx = r.left + r.width / 2 - G.cx, dy = r.top + r.height / 2 - G.cy;
        if (Math.abs(Math.cos(n.ang)) > 0.5) rx = Math.max(rx, Math.abs(dx / Math.cos(n.ang)));
        if (Math.abs(Math.sin(n.ang)) > 0.5) ry = Math.max(ry, Math.abs(dy / Math.sin(n.ang)));
        G.node = r.width;
      });
      G.rx = rx || 1;
      G.ry = ry || 1;
    };
    // Space the services evenly along the ring itself, not by angle: on a wide, flat
    // screen (or a tall phone) equal angles bunch them up at the ends. Bigger screens
    // leave a gap under the drone, so no photo or caption sits beneath it.
    var phone = window.matchMedia("(max-width: 560px)");
    var spread = function () {
      measure();
      var a = G.rx, b = G.ry, N = 720, len = [0], t, i;
      for (i = 1; i <= N; i++) {
        t = -Math.PI / 2 + (i - 0.5) * TAU / N;
        len.push(len[i - 1] + Math.sqrt(a * a * Math.sin(t) * Math.sin(t) + b * b * Math.cos(t) * Math.cos(t)) * TAU / N);
      }
      var whole = len[N], half = nodes.length / 2;
      var at = function (want) {
        var k = 0;
        while (k < N - 1 && len[k + 1] < want) k++;
        return -Math.PI / 2 + (k + (want - len[k]) / ((len[k + 1] - len[k]) || 1)) * TAU / N;
      };
      var gap = phone.matches ? 1 : 2;
      var each = whole / (nodes.length - 1 + gap);
      nodes.forEach(function (n, j) {
        n.ang = at(j < half ? j * each : j * each + (gap - 1) * each);
        n.el.style.setProperty("--a", (n.ang * 180 / Math.PI).toFixed(2) + "deg");
        n.el.classList.toggle("is-up", Math.sin(n.ang) < -0.3);
      });
      // keep the captions at the ends of the ring inside the screen
      var W = document.documentElement.clientWidth;
      nodes.forEach(function (n) {
        var w = n.cap ? n.cap.offsetWidth : 0, x = G.cx + Math.cos(n.ang) * G.rx;
        var nudge = Math.max(14 - (x - w / 2), 0) - Math.max(x + w / 2 - (W - 14), 0);
        if (n.cap) n.cap.style.setProperty("--nudge", nudge.toFixed(1) + "px");
      });
    };
    var spreadSoon = 0;
    window.addEventListener("resize", function () {
      cancelAnimationFrame(spreadSoon);
      spreadSoon = requestAnimationFrame(spread);
    });

    var say = function (n) {
      if (n === shown) return;
      shown = n;
      if (n) {
        title.textContent = n.link.getAttribute("data-name");
        text.textContent = n.link.getAttribute("data-line");
      } else {
        title.textContent = "";
        text.textContent = !hub.classList.contains("is-open")
          ? (hover ? "Click" : "Tap") + " the drone to turn on its spotlight"
          : "Tap a service to see the details";
      }
    };
    var paint = function (lights) {
      var best = null, top = 0;
      nodes.forEach(function (n, i) {
        var v = lights ? lights[i] : 0;
        if (Math.abs(v - n.lit) > 0.004) { n.lit = v; n.el.style.setProperty("--lit", v.toFixed(3)); }
        if (v > top) { top = v; best = n; }
      });
      // phones name the service in the light below the ring (elsewhere its own caption
      // opens); while the light moves on, the last name stays until the next
      if (top > 0.55) say(best);
      else if (top < 0.15 && hover && performance.now() - moved < 2600) say(null);
    };

    var tick = function (now) {
      raf = 0;
      if (!hub.classList.contains("is-open") || !inView) return;
      raf = requestAnimationFrame(tick);
      var dt = Math.min(0.05, (now - (last || now)) / 1000);
      last = now;
      measure();
      // resting (or no mouse): the light visits each service in turn
      if (!held && now - moved > 2600 && now - stepAt > 1900) {
        var near = 0, gap = 9;
        nodes.forEach(function (n, i) { var d = Math.abs(diff(n.ang, aim)); if (d < gap) { gap = d; near = i; } });
        step = stepAt ? (step + 1) % nodes.length : near;
        stepAt = now;
        want = nodes[step].ang;
      }
      if (held) want = held.ang;
      // a searchlight has weight: it swings round, slowing as it arrives
      aim += diff(want, aim) * (1 - Math.exp(-dt * 5));
      var lights = nodes.map(function (n) {
        var t = Math.max(0, 1 - Math.abs(diff(n.ang, aim)) / 0.5);
        return t * t * (3 - 2 * t);
      });
      paint(lights);
      var x = Math.cos(aim) * G.rx, y = Math.sin(aim) * G.ry;
      var on = Math.max.apply(null, lights);
      pool.style.setProperty("--px", x.toFixed(1) + "px");
      pool.style.setProperty("--py", y.toFixed(1) + "px");
      pool.style.setProperty("--on", (0.35 + on * 0.65).toFixed(3));
      window.cdiHubAim = { x: G.cx + x, y: G.cy + y, r: G.node };
    };
    var run = function () { if (!raf) { last = 0; raf = requestAnimationFrame(tick); } };

    var setOpen = function (open) {
      hub.classList.toggle("is-open", open);
      core.setAttribute("aria-expanded", String(open));
      label.textContent = open ? "Turn off the spotlight" : "Turn on the spotlight and show our services";
      window.cdiHubAim = null;
      pool.style.setProperty("--on", "0");
      shown = undefined;
      if (open && reduce) { paint(nodes.map(function () { return 1; })); return; }
      paint(null);
      say(null);
      if (open) { stepAt = 0; moved = 0; run(); }
    };

    spread();
    hub.classList.add("is-ready");
    label.textContent = "Turn on the spotlight and show our services";
    say(null);
    core.addEventListener("click", function () { setOpen(!hub.classList.contains("is-open")); });
    hub.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && hub.classList.contains("is-open")) { setOpen(false); core.focus(); }
    });
    // the light goes where the mouse is, settling on a service when it's close to one
    stage.addEventListener("pointermove", function (e) {
      if (e.pointerType !== "mouse" || !hub.classList.contains("is-open") || reduce) return;
      var dx = (e.clientX - G.cx) / G.rx, dy = (e.clientY - G.cy) / G.ry;
      if (dx * dx + dy * dy < 0.06) return; // over the drone itself
      var a = Math.atan2(dy, dx), near = null, gap = 0.34;
      nodes.forEach(function (n) { var d = Math.abs(diff(n.ang, a)); if (d < gap) { gap = d; near = n; } });
      want = near ? near.ang : a;
      moved = performance.now();
      stepAt = moved;
    });
    nodes.forEach(function (n) {
      n.link.addEventListener("focus", function () { held = n; });
      n.link.addEventListener("blur", function () { if (held === n) held = null; moved = performance.now(); });
    });
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        inView = entries[0].isIntersecting;
        if (inView && hub.classList.contains("is-open") && !reduce) run();
        if (!inView) window.cdiHubAim = null;
      }).observe(hub);
    } else inView = true;
  }

  /* Service details: one at a time ------------------------------------------------ */
  var box = document.querySelector("[data-svc-panels]");
  if (box) {
    var list = function (root, sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); };
    var panels = list(box, ".svc-panel");
    var section = box.closest("section");
    var byId = {};
    panels.forEach(function (p) { byId[p.id] = p; });
    var current = null;
    // which service a #link belongs to: the service itself, or something inside its details
    // (#walkthrough). at is where to scroll to: the details' top, or that part of them.
    var find = function (id) {
      if (byId[id]) return { id: id, at: section };
      var el = id && document.getElementById(id), p = el && el.closest(".svc-panel");
      return p && byId[p.id] ? { id: p.id, at: el } : null;
    };
    var pickLinks = function () {
      return list(document, 'a[href^="#"]').filter(function (a) {
        return byId[a.getAttribute("href").slice(1)] && !box.contains(a);
      });
    };

    // each service's viewfinder: a slideshow that moves on by itself while it's in view
    panels.forEach(function (p) {
      var view = p.querySelector("[data-svc-view]");
      if (!view) return;
      var frames = list(view, ".svc-frame");
      var thumbs = list(p, ".svc-thumb");
      var count = view.querySelector(".svc-count strong");
      var bar = view.querySelector(".svc-bar i");
      var at = 0;
      var two = function (n) { return (n < 10 ? "0" : "") + n; };
      var play = function () {
        view.classList.remove("is-playing");
        if (reduce || p !== current || frames.length < 2) return;
        void view.offsetWidth; // start the countdown again
        view.classList.add("is-playing");
      };
      var to = function (i, dir) {
        i = (i + frames.length) % frames.length;
        if (i !== at) {
          frames.forEach(function (f) { f.classList.remove("is-prev", "is-moving", "from-left"); });
          frames[at].classList.remove("is-active");
          frames[at].classList.add("is-prev");
          var f = frames[i];
          f.classList.add("is-active");
          if (!reduce) {
            if (dir < 0) f.classList.add("from-left");
            void f.offsetWidth;
            f.classList.add("is-moving");
          }
          frames.forEach(function (g, k) { if (k === i) g.removeAttribute("aria-hidden"); else g.setAttribute("aria-hidden", "true"); });
          thumbs.forEach(function (t, k) {
            t.classList.toggle("is-active", k === i);
            t.setAttribute("aria-pressed", k === i ? "true" : "false");
          });
          at = i;
          if (count) count.textContent = two(i + 1);
        }
        play();
      };
      p.svcPlay = play;
      list(view, ".svc-arrow").forEach(function (b) {
        b.addEventListener("click", function () { var d = +b.getAttribute("data-dir"); to(at + d, d); });
      });
      thumbs.forEach(function (t, k) {
        t.addEventListener("click", function () { if (k !== at) to(k, k > at ? 1 : -1); });
      });
      if (bar) bar.addEventListener("animationend", function () { to(at + 1, 1); });
      // a swipe across the photo moves to the next or the one before
      var sx = null, sy = 0;
      view.addEventListener("pointerdown", function (e) { if (!e.target.closest("button")) { sx = e.clientX; sy = e.clientY; } });
      view.addEventListener("pointerup", function (e) {
        if (sx === null) return;
        var dx = e.clientX - sx, dy = e.clientY - sy;
        sx = null;
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) to(at + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
      });
      view.addEventListener("pointercancel", function () { sx = null; });
    });

    var show = function (id, animate) {
      var p = byId[id] || panels[0];
      if (p !== current) {
        panels.forEach(function (q) {
          q.hidden = q !== p;
          var v = q.querySelector("[data-svc-view]");
          if (v && q !== p) v.classList.remove("is-playing");
        });
        current = p;
        // the links that pick a service say which one is showing
        pickLinks().forEach(function (a) {
          if (a.getAttribute("href") === "#" + p.id) a.setAttribute("aria-current", "true");
          else a.removeAttribute("aria-current");
        });
      }
      if (animate && !reduce) {
        p.classList.remove("is-in");
        void p.offsetWidth; // open the shutter again
        p.classList.add("is-in");
      }
      if (p.svcPlay) p.svcPlay();
      return p;
    };
    var go = function (to, smooth) {
      var p = show(to.id, true);
      var h = to.at === section ? p.querySelector("h2") : null;
      if (h) h.focus({ preventScroll: true });
      to.at.scrollIntoView({ behavior: smooth && !reduce ? "smooth" : "instant", block: "start" });
    };
    document.addEventListener("click", function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target.closest && e.target.closest('a[href^="#"]');
      if (!a) return;
      var id = a.getAttribute("href").slice(1), to = find(id);
      if (!to) return;
      e.preventDefault();
      if (location.hash !== "#" + id) history.pushState(null, "", "#" + id);
      go(to, true);
    });
    var fromAddress = function () {
      var to = find(location.hash.slice(1));
      if (to && (byId[to.id] !== current || to.at !== section)) go(to, false);
    };
    window.addEventListener("popstate", fromAddress);
    window.addEventListener("hashchange", fromAddress);

    // first view: the service named in the address, or the first one
    var first = find(location.hash.slice(1));
    if (first) {
      if ("scrollRestoration" in history) history.scrollRestoration = "manual";
      show(first.id, false);
      // straight there, and once more when everything has loaded, unless the visitor has moved
      var land = function () { first.at.scrollIntoView({ behavior: "instant", block: "start" }); };
      var moved = false;
      ["wheel", "touchstart", "keydown", "pointerdown"].forEach(function (n) {
        window.addEventListener(n, function () { moved = true; }, { once: true, passive: true });
      });
      land();
      if (document.readyState !== "complete") window.addEventListener("load", function () { if (!moved) land(); });
    } else show(panels[0].id, false);
    // the slideshow waits while the section is off screen, and the shutter opens the
    // first time it comes into view
    section.classList.add("is-away");
    if ("IntersectionObserver" in window) {
      var opened = false;
      new IntersectionObserver(function (entries) {
        var on = entries[0].isIntersecting;
        section.classList.toggle("is-away", !on);
        if (on && !opened) {
          opened = true;
          if (!reduce && !current.classList.contains("is-in")) show(current.id, true);
        }
      }, { threshold: 0.15 }).observe(section);
    } else section.classList.remove("is-away");
  }

  /* ---------- the ordering steps: small moving pictures ---------- */
  var arts = document.querySelectorAll(".step-art");
  if (arts.length && !reduce && "IntersectionObserver" in window) {
    var playArt = function (art, wait) {
      art.style.setProperty("--at", wait + "s");
      art.classList.remove("is-armed", "is-live");
      void art.offsetWidth; // starts the animation again from the beginning
      art.classList.add("is-armed", "is-live");
      art.cdiPlayed = Date.now() + wait * 1000;
    };
    var artSeen = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        artSeen.unobserve(e.target);
        // side by side they play one after the other, like the steps themselves
        var li = e.target.parentNode, wait = 0;
        for (var p = li.previousElementSibling; p; p = p.previousElementSibling) if (p.offsetTop === li.offsetTop) wait += 0.55;
        playArt(e.target, wait);
      });
    }, { threshold: 0.45 });
    Array.prototype.forEach.call(arts, function (art) {
      Array.prototype.forEach.call(art.querySelectorAll(".sa-days i, i"), function (d, i) { d.style.setProperty("--d", (i % 7) + Math.floor(i / 7)); });
      art.classList.add("is-armed");
      artSeen.observe(art);
      art.parentNode.addEventListener("pointerenter", function (e) {
        if (e.pointerType === "mouse" && art.cdiPlayed && Date.now() - art.cdiPlayed > 2600) playArt(art, 0);
      });
    });
  }
})();
