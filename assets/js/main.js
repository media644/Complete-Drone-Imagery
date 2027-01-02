/* Complete Drone Imagery — shared site behaviour (menu, scroll effects, contact form) */
(function () {
  "use strict";

  var root = document.documentElement;
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };

  /* Mobile navigation ------------------------------------------------------ */
  var toggle = document.querySelector(".nav-toggle");
  var nav = document.getElementById("site-nav");

  function setNav(open) {
    root.classList.toggle("nav-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    document.body.style.overflow = open ? "hidden" : "";
  }
  if (toggle && nav) {
    toggle.addEventListener("click", function () { setNav(!root.classList.contains("nav-open")); });
    nav.addEventListener("click", function (e) { if (e.target.closest("a")) setNav(false); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && root.classList.contains("nav-open")) { setNav(false); toggle.focus(); }
    });
    window.matchMedia("(min-width: 981px)").addEventListener("change", function (mq) { if (mq.matches) setNav(false); });
  }

  /* Hero headline: split into letters for the load-in ---------------------- */
  document.querySelectorAll("[data-split]").forEach(function (el) {
    var i = 0;
    el.querySelectorAll(".line").forEach(function (line) {
      var words = line.textContent.trim().split(/\s+/);
      line.textContent = "";
      line.setAttribute("aria-hidden", "true");
      words.forEach(function (word, w) {
        var wspan = document.createElement("span");
        wspan.style.display = "inline-block";
        wspan.style.whiteSpace = "nowrap";
        word.split("").forEach(function (c) {
          var s = document.createElement("span");
          s.className = "ch";
          s.style.setProperty("--i", String(i++));
          s.textContent = c;
          wspan.appendChild(s);
        });
        line.appendChild(wspan);
        if (w < words.length - 1) line.appendChild(document.createTextNode(" "));
      });
    });
  });

  /* Scroll-driven effects ---------------------------------------------------- */
  var stackCards = Array.prototype.slice.call(document.querySelectorAll(".stack-card"));
  var work = document.querySelector(".work");
  var workTrack = work && work.querySelector(".work-track");
  var workCards = workTrack ? Array.prototype.slice.call(workTrack.children) : [];
  var workStage = work && work.querySelector(".work-stage");
  var workBar = work && work.querySelector(".work-progress span");
  var pinned = window.matchMedia("(min-width: 761px) and (prefers-reduced-motion: no-preference)");
  // On phones the service cards only slide over each other. Zooming, shrinking and dimming
  // them on every step of a scroll was more drawing than a phone keeps up with, and a card
  // showed white for a moment before its picture was there.
  var phone = window.matchMedia("(max-width: 760px)");
  var ticking = false, stackNear = true, workNear = true;

  // On phones and small tablets a card can be taller than the screen. The CSS holds each one
  // when its last button is on screen, and it needs the height of the cards for that.
  var stack = document.querySelector(".stack");
  var stackTops = [];
  function measureStack() {
    if (!stack || !stackCards.length) return;
    stack.classList.toggle("is-stacking", !reduceMotion);
    stack.style.setProperty("--card-h", stackCards[0].offsetHeight + "px"); // all the same height
    // where each card sticks: read here once, not on every frame of a scroll
    stackTops = stackCards.map(function (card) { return parseFloat(getComputedStyle(card).top) || 0; });
    requestTick();
  }
  function updateStack() {
    if (reduceMotion || phone.matches || !stack || !stackCards.length) return;
    var vh = window.innerHeight;
    // everything is measured first and changed after, so the browser lays the page out once
    var area = stack.getBoundingClientRect();
    var near = area.top < vh * 1.5 && area.bottom > -vh * 0.5;
    if (!near && !stackNear) return; // far away, and already drawn in its last state
    stackNear = near;
    var tops = stackCards.map(function (card) { return card.getBoundingClientRect().top; });
    stackCards.forEach(function (card, i) {
      var next = stackCards[i + 1];
      var top = stackTops[i] || 0;
      // the photo settles as the card rises into place: 0 below the fold, 1 once it has
      // reached its spot, like a camera finding its framing
      var own = tops[i];
      card.style.setProperty("--arrive", clamp((vh - own) / Math.max(1, vh - top), 0, 1).toFixed(3));
      if (!next) { card.style.transform = card.style.filter = ""; return; }
      var nt = tops[i + 1];
      // 0 while the next card is below the fold, 1 once it has fully covered this one
      var p = clamp((vh - nt) / (vh - top), 0, 1);
      card.style.transform = "scale(" + (1 - p * 0.06).toFixed(4) + ")";
      card.style.filter = p > 0 ? "brightness(" + (1 - p * 0.18).toFixed(3) + ")" : "";
    });
  }

  function coverflow(centerX) {
    var boxes = workCards.map(function (card) { return card.getBoundingClientRect(); });
    workCards.forEach(function (card, i) {
      var r = boxes[i];
      var d = (r.left + r.width / 2 - centerX) / (r.width * 1.25); // distance in card widths
      var c = clamp(d, -2.2, 2.2);
      if (reduceMotion) { card.style.transform = ""; return; }
      card.style.transform =
        "rotateY(" + (-c * 26).toFixed(2) + "deg) " +
        "translateZ(" + (-Math.abs(c) * 140).toFixed(1) + "px) " +
        "scale(" + (1 - Math.min(Math.abs(c), 1.5) * 0.06).toFixed(3) + ")";
      card.style.opacity = String(clamp(1.15 - Math.abs(c) * 0.32, 0.35, 1).toFixed(3));
    });
  }

  function updateWork() {
    if (!work || !workTrack) return;
    var r = work.getBoundingClientRect();
    var near = r.top < window.innerHeight * 1.5 && r.bottom > -window.innerHeight * 0.5;
    if (!near && !workNear) return;
    workNear = near;
    if (pinned.matches) {
      var total = work.offsetHeight - window.innerHeight;
      var p = clamp(-r.top / total, 0, 1);
      var dist = workTrack.scrollWidth - window.innerWidth;
      workTrack.style.transform = "translate3d(" + (-p * dist).toFixed(1) + "px,0,0)";
      if (workBar) workBar.style.transform = "scaleX(" + p.toFixed(4) + ")";
    }
    coverflow(window.innerWidth / 2);
  }

  var parallax = Array.prototype.slice.call(document.querySelectorAll("[data-parallax]"));
  function updateParallax() {
    if (reduceMotion) return;
    var vh = window.innerHeight;
    parallax.forEach(function (el) {
      var r = el.parentElement.getBoundingClientRect();
      if (r.bottom < 0 || r.top > vh) return;
      var d = (r.top + r.height / 2 - vh / 2) * -0.12;
      el.style.transform = "translate3d(0," + d.toFixed(1) + "px,0)";
    });
  }

  function onScroll() {
    root.classList.toggle("is-scrolled", window.scrollY > 30);
    updateParallax();
    updateStack();
    updateWork();
    ticking = false;
  }
  function requestTick() {
    if (!ticking) { window.requestAnimationFrame(onScroll); ticking = true; }
  }
  window.addEventListener("scroll", requestTick, { passive: true });
  window.addEventListener("resize", requestTick);
  if (workStage) workStage.addEventListener("scroll", requestTick, { passive: true });
  if (stack) {
    measureStack();
    if ("ResizeObserver" in window) new ResizeObserver(measureStack).observe(stack);
    window.addEventListener("resize", measureStack); // also when a phone's address bar slides away
    phone.addEventListener("change", function () { // turned on its side, or a window made narrow
      stackNear = true;
      if (phone.matches) stackCards.forEach(function (card) {
        card.style.transform = card.style.filter = "";
        card.style.removeProperty("--arrive");
      });
    });
  }

  // Phones: where the strip comes to rest. The photos turn in 3D as they move, so stopping at
  // the photos themselves could leave one off centre. These stand still under each photo.
  if (workTrack) {
    workCards.forEach(function (card, i) {
      var stop = document.createElement("span");
      stop.className = "work-stop";
      stop.setAttribute("aria-hidden", "true");
      stop.style.setProperty("--i", i);
      workTrack.appendChild(stop);
    });
    workTrack.classList.add("has-stops");
  }

  // Phones: the arrows beside the photos of the recent work
  var workArrows = work ? Array.prototype.slice.call(work.querySelectorAll("[data-work-step]")) : [];
  var middleOf = function (card) { return card.offsetLeft + card.offsetWidth / 2 - workStage.clientWidth / 2; };
  var workAt = function () { // the photo nearest the middle
    var best = 0;
    workCards.forEach(function (card, i) {
      if (Math.abs(middleOf(card) - workStage.scrollLeft) < Math.abs(middleOf(workCards[best]) - workStage.scrollLeft)) best = i;
    });
    return best;
  };
  function updateArrows() {
    if (!workArrows.length || !phone.matches) return;
    var at = workAt();
    workArrows.forEach(function (b) {
      var end = Number(b.getAttribute("data-work-step")) < 0 ? at === 0 : at === workCards.length - 1;
      b.setAttribute("aria-disabled", String(end));
    });
  }
  // quick presses add up: each goes on from where the last one is heading, until the strip
  // is there or a finger takes over
  var goal = -1;
  var forget = function () { goal = -1; };
  workArrows.forEach(function (b) {
    b.addEventListener("click", function () {
      goal = clamp((goal < 0 ? workAt() : goal) + Number(b.getAttribute("data-work-step")), 0, workCards.length - 1);
      workStage.scrollTo({ left: middleOf(workCards[goal]), behavior: reduceMotion ? "auto" : "smooth" });
    });
  });
  if (workArrows.length) {
    workStage.addEventListener("scroll", function () {
      if (goal >= 0 && Math.abs(middleOf(workCards[goal]) - workStage.scrollLeft) < 2) forget();
      updateArrows();
    }, { passive: true });
    ["touchstart", "wheel", "focusin"].forEach(function (type) { workStage.addEventListener(type, forget, { passive: true }); });
    phone.addEventListener("change", updateArrows);
    updateArrows();
  }

  // Tabbing to a card in the pinned strip scrolls the page to the point where it's centred
  if (workTrack) workTrack.addEventListener("focusin", function (e) {
    var i = workCards.indexOf(e.target.closest(".work-card"));
    if (i < 0 || !pinned.matches || !e.target.matches(":focus-visible")) return;
    var total = work.offsetHeight - window.innerHeight;
    window.scrollTo({
      top: work.getBoundingClientRect().top + window.scrollY + total * i / (workCards.length - 1),
      behavior: "smooth",
    });
  });

  // The pinned strip also follows a sideways swipe, a drag with the mouse and a trackpad
  if (workStage) {
    var grab = null;
    var slide = function (dx) { // px sideways, turned into the page scroll that moves the strip that far
      var total = work.offsetHeight - window.innerHeight, dist = workTrack.scrollWidth - window.innerWidth;
      if (dist > 0) window.scrollBy({ top: dx * total / dist, behavior: "instant" });
    };
    workStage.addEventListener("pointerdown", function (e) {
      if (pinned.matches && e.button === 0) grab = { x: e.clientX, y: e.clientY, last: e.clientX, on: false };
    });
    window.addEventListener("pointermove", function (e) {
      if (!grab) return;
      if (!grab.on && Math.abs(e.clientX - grab.x) > 8 && Math.abs(e.clientX - grab.x) > Math.abs(e.clientY - grab.y)) {
        grab.on = true;
        workStage.classList.add("is-dragging");
      }
      if (grab.on) slide(grab.last - e.clientX);
      grab.last = e.clientX;
    });
    var letGo = function () {
      if (!grab) return;
      if (grab.on) setTimeout(function () { workStage.classList.remove("is-dragging"); }, 0); // after the click it would have made
      grab = null;
    };
    window.addEventListener("pointerup", letGo);
    window.addEventListener("pointercancel", letGo);
    workStage.addEventListener("dragstart", function (e) { if (pinned.matches) e.preventDefault(); });
    workStage.addEventListener("click", function (e) { if (workStage.classList.contains("is-dragging")) { e.preventDefault(); e.stopPropagation(); } }, true);
    workStage.addEventListener("wheel", function (e) {
      if (!pinned.matches || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      slide(e.deltaX);
    }, { passive: false });
  }

  /* Photos ahead of the screen ---------------------------------------------- */
  // Browsers wait with a lazy photo until it is close (iPhones very close), so on a phone
  // it would still be empty as it scrolls in. Once the page itself has loaded, photos a
  // few screens ahead start loading too. Not for visitors who asked to save data.
  var saving = navigator.connection && navigator.connection.saveData;
  var ahead = !saving && "IntersectionObserver" in window ? new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      ahead.unobserve(entry.target);
      entry.target.loading = "eager";
    });
  }, { rootMargin: "100% 0px 300% 0px" }) : null;
  var pageLoaded = document.readyState === "complete", early = [];
  window.cdiAhead = function (img) {
    if (!ahead) return;
    if (pageLoaded) ahead.observe(img); else early.push(img);
  };
  document.querySelectorAll('main img[loading="lazy"]').forEach(window.cdiAhead);
  if (!pageLoaded) window.addEventListener("load", function () {
    pageLoaded = true;
    early.forEach(window.cdiAhead);
    early = [];
  });

  // The coverflow cards sit off to the side, where native lazy loading waits too long.
  // Start loading all of them once the section is about a screen away.
  if (work && "IntersectionObserver" in window) {
    var preload = new IntersectionObserver(function (entries) {
      if (!entries[0].isIntersecting) return;
      work.querySelectorAll('img[loading="lazy"]').forEach(function (im) { im.loading = "eager"; });
      preload.disconnect();
    }, { rootMargin: "150% 0px" });
    preload.observe(work);
  }
  onScroll();

  /* Footer year ---------------------------------------------------------------- */
  document.querySelectorAll("[data-year]").forEach(function (el) { el.textContent = String(new Date().getFullYear()); });
})();

(function () {
  "use strict";
  /* Contact form ----------------------------------------------------------
     If the form has a data-endpoint (e.g. a Formspree or Netlify URL), the
     message is posted there. Without one, the visitor's email app opens with
     the message filled in, so the form works on any static host. */
  var form = document.querySelector("[data-contact-form]");
  if (form) {
    var status = form.querySelector(".form-status");
    var to = form.getAttribute("data-mailto");

    function showError(field, msg) {
      var id = field.id + "-error";
      var err = document.getElementById(id);
      if (!err) {
        err = document.createElement("p");
        err.className = "field-error";
        err.id = id;
        field.insertAdjacentElement("afterend", err);
      }
      err.textContent = msg;
      field.setAttribute("aria-invalid", "true");
      field.setAttribute("aria-describedby", id);
    }

    function clearError(field) {
      var err = document.getElementById(field.id + "-error");
      if (err) err.remove();
      field.removeAttribute("aria-invalid");
      field.removeAttribute("aria-describedby");
    }

    function validate() {
      var firstBad = null;
      form.querySelectorAll("[required]").forEach(function (field) {
        clearError(field);
        var v = field.value.trim();
        var msg = "";
        if (!v) {
          msg = field.getAttribute("data-required-msg") || "Fill in this field.";
        } else if (field.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) {
          msg = "Enter an email address like name@example.com.";
        }
        if (msg) {
          showError(field, msg);
          if (!firstBad) firstBad = field;
        }
      });
      if (firstBad) {
        firstBad.focus({ preventScroll: true });
        firstBad.closest(".field").scrollIntoView({ block: "center" });
      }
      return !firstBad;
    }

    form.querySelectorAll("input, textarea, select").forEach(function (field) {
      field.addEventListener("input", function () {
        if (field.getAttribute("aria-invalid")) clearError(field);
      });
    });

    function say(msg) {
      status.textContent = msg;
      status.hidden = false;
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!validate()) return;

      var data = new FormData(form);
      var endpoint = form.getAttribute("data-endpoint");
      // a relative endpoint goes to the booking system's address (meta cdi-api), if set
      var apiBase = (document.querySelector('meta[name="cdi-api"]') || {}).content || "";
      if (endpoint && apiBase && !/^https?:/.test(endpoint)) endpoint = apiBase.replace(/\/?$/, "/") + endpoint;
      var button = form.querySelector('button[type="submit"]');

      if (endpoint) {
        button.disabled = true;
        button.textContent = "Sending…";
        fetch(endpoint, { method: "POST", body: data, headers: { Accept: "application/json" } })
          .then(function (res) {
            return res.json().then(function (body) {
              if (!res.ok || !body || !body.ok) throw new Error((body && body.error) || String(res.status));
            });
          })
          .then(function () {
            form.reset();
            say("Message sent. We'll reply by email.");
          })
          .catch(function () {
            say("Your message didn't send. Check your connection and try again, or email us at " + to + ".");
          })
          .finally(function () {
            button.disabled = false;
            button.textContent = "Send message";
          });
        return;
      }

      var lines = [
        "Name: " + data.get("name"),
        "Email: " + data.get("email"),
        data.get("phone") ? "Phone: " + data.get("phone") : null,
        data.get("service") ? "Service: " + data.get("service") : null,
        "",
        data.get("message")
      ].filter(function (l) { return l !== null; });

      var subject = "Website inquiry" + (data.get("service") ? ": " + data.get("service") : "");
      window.location.href = "mailto:" + to +
        "?subject=" + encodeURIComponent(subject) +
        "&body=" + encodeURIComponent(lines.join("\n"));
      say("Your email app should open with the message ready to send. If it doesn't, email us at " + to + ".");
    });
  }
})();

/* Contact form: a link such as contact.html?service=Web%20development picks that
   service in the form. */
(function () {
  "use strict";
  var sel = document.getElementById("f-service");
  var want = sel && new URLSearchParams(location.search).get("service");
  if (!want) return;
  Array.prototype.forEach.call(sel.options, function (o) {
    if (o.text.toLowerCase() === want.toLowerCase()) sel.value = o.value || o.text;
  });
})();
