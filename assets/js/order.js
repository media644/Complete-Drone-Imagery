/* Order page: choose a service, then book it without leaving the page.
   1. Service: the tiles.
   2. Book: that service's booking form from the company's Aryeo account, shown in
      the page. Aryeo handles the packages and prices, the address and any travel fee,
      the open dates and times, contact details, payment and the confirmation, so
      every order lands in Aryeo with nothing to copy across by hand.
   Moving on slides the current step out and the next one in, and the progress line
   on top fills. order.html#residential (any service slug) opens straight on that
   service's booking form, and order.html?package=Team+Highlight+Reel#sports also
   names the package picked on the pricing page. */
(function () {
  "use strict";

  // The Aryeo order form for each service. To change one, open Order Forms in Aryeo,
  // copy the form's link and paste the part after /order-forms/ here.
  var ARYEO = "https://media.completedroneimagery.com/order-forms/";
  var FORMS = {
    residential: "01a008c5-f748-732c-b194-e4ec90f99710",
    commercial: "01a008d2-1b67-71a1-badb-f22bf629c493",
    construction: "01a02935-3b95-7365-b6af-999fac02ba5b",
    events: "01a00d6c-ec34-7395-8f9f-be7abbfb89cd",
    sports: "01a02255-3c4f-71bc-a432-5df7ddbff61d",
    business: "01a02252-fb89-7293-95ef-43b77c96bc7a",
    food: "01a027f6-1ba9-729b-ae93-13bf2bf70c90",
    headshots: "01a02250-c6ea-73a5-9cb7-508b6caa0b41"
  };
  // every form, for a service that has none of its own
  var ALL_FORMS = "https://media.completedroneimagery.com/order";

  var root = document.querySelector("[data-order-form]");
  if (!root) return;

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var behavior = reduceMotion ? "auto" : "smooth";
  var wizard = document.querySelector("[data-wizard]");
  var progress = wizard.querySelector("[data-progress]");
  var progressItems = progress.querySelectorAll("li");
  var viewport = root.querySelector(".wizard-viewport");
  var stepEls = root.querySelectorAll(".wizard-step");
  var tiles = Array.prototype.slice.call(root.querySelectorAll(".mission-btn"));
  var missions = root.querySelector(".missions");
  var frameBox = root.querySelector("[data-book-frame]");
  var frame = root.querySelector("[data-book-iframe]");
  var frameLink = root.querySelector("[data-book-link]");
  var packageNote = root.querySelector("[data-package]");
  var last = stepEls.length - 1;
  var pack = new URLSearchParams(window.location.search).get("package");
  var packFor = window.location.hash.replace("#", ""); // the service that package belongs to
  var step = 0;      // the step on screen
  var reached = 0;   // the furthest step opened so far
  var moving = false;

  function each(list, fn) { Array.prototype.forEach.call(list, fn); }

  /* ---- progress line ---- */
  function drawProgress() {
    progress.style.setProperty("--p", step / last);
    each(progressItems, function (li, i) {
      var btn = li.querySelector("button");
      li.classList.toggle("is-active", i === step);
      li.classList.toggle("is-done", i < step || (i !== step && i < reached));
      btn.disabled = i > reached;
      if (i === step) btn.setAttribute("aria-current", "step");
      else btn.removeAttribute("aria-current");
    });
  }

  /* ---- moving between steps ---- */
  function scrollToTop() {
    var top = wizard.getBoundingClientRect().top;
    if (top < 90 || top > window.innerHeight * 0.45) wizard.scrollIntoView({ behavior: behavior, block: "start" });
  }

  function focusStep(el) {
    var h = el.querySelector("h2");
    if (h) h.focus({ preventScroll: true });
  }

  function go(to) {
    if (to === step || to < 0 || to > last) return;
    if (moving) {
      setTimeout(function () { go(to); }, 120);
      return;
    }
    var dir = to > step ? 1 : -1;
    var from = stepEls[step];
    var next = stepEls[to];
    step = to;
    reached = Math.max(reached, to);
    drawProgress();
    scrollToTop();

    if (reduceMotion || !from.animate) {
      from.hidden = true;
      next.hidden = false;
      focusStep(next);
      return;
    }

    moving = true;
    var shift = Math.min(64, window.innerWidth * 0.08);
    viewport.style.height = viewport.offsetHeight + "px";
    viewport.classList.add("is-moving");

    var out = from.animate(
      [{ opacity: 1, transform: "translateX(0)" }, { opacity: 0, transform: "translateX(" + (-dir * shift) + "px)" }],
      { duration: 280, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" }
    );
    out.onfinish = function () {
      from.hidden = true;
      out.cancel();
      next.hidden = false;
      viewport.style.height = next.offsetHeight + "px";
      var inn = next.animate(
        [{ opacity: 0, transform: "translateX(" + dir * shift + "px)" }, { opacity: 1, transform: "translateX(0)" }],
        { duration: 480, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)", fill: "backwards" }
      );
      focusStep(next);
      inn.onfinish = function () {
        viewport.style.height = "";
        viewport.classList.remove("is-moving");
        moving = false;
      };
    };
  }

  /* ---- the booking form ---- */
  frame.addEventListener("load", function () {
    if (frame.getAttribute("src")) frameBox.classList.add("is-loaded");
  });

  function book(slug, name) {
    var url = FORMS[slug] ? ARYEO + FORMS[slug] : ALL_FORMS;
    frameLink.href = url;
    frame.title = "Booking form: " + name;
    if (frame.getAttribute("src") !== url) {
      frameBox.classList.remove("is-loaded");
      frame.src = url;
    }
  }

  /* ---- step 1: choose a service ---- */
  function choose(tile, delay) {
    tiles.forEach(function (t) { t.setAttribute("aria-pressed", t === tile ? "true" : "false"); });
    missions.classList.add("has-choice");

    var slug = tile.getAttribute("data-service");
    var name = tile.getAttribute("data-name");
    root.querySelector("[data-picked-img]").src = tile.getAttribute("data-thumb");
    root.querySelector("[data-picked-name]").textContent = name;
    book(slug, name);
    // the package note only applies to the service it was picked for
    if (pack) packageNote.hidden = slug !== packFor;

    // a moment to see it highlighted, then on to booking
    setTimeout(function () { go(1); }, delay || (reduceMotion ? 150 : 520));
  }

  tiles.forEach(function (tile) {
    tile.addEventListener("click", function () { choose(tile); });
  });

  each(document.querySelectorAll("[data-step-to]"), function (btn) {
    btn.addEventListener("click", function () {
      var to = Number(btn.getAttribute("data-step-to"));
      if (to <= reached) go(to);
    });
  });

  /* ---- arriving with a service (and maybe a package) already picked ---- */
  function fromHash() {
    var slug = window.location.hash.replace("#", "").replace(/[^a-z-]/g, "");
    var tile = tiles.filter(function (t) { return t.getAttribute("data-service") === slug; })[0];
    if (tile) choose(tile, 1);
  }

  if (pack) {
    var strong = document.createElement("strong");
    strong.textContent = pack.slice(0, 120);
    packageNote.textContent = "You chose ";
    packageNote.appendChild(strong);
    packageNote.appendChild(document.createTextNode(" on our pricing page. Select it in the Services step of the form below."));
    packageNote.hidden = !packFor;
  }

  if (window.location.hash && "scrollRestoration" in history) history.scrollRestoration = "manual";
  drawProgress();
  fromHash();
  window.addEventListener("hashchange", fromHash);
})();
