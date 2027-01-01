/* Order page: book a shoot or a website in six steps, all on this page.
   1. Service   the photo tiles
   2. Package   packages, property size and add ons, from the booking system (api/)
   3. Time      open dates and start times: each package (and property size) has its own
                first and last start and its own calendar block, around the bookings made
   4. Details   contact and shoot address
   5. Agreement both documents with the order's details filled in, and the customer's
                signature, drawn or from a photo (sign.js)
   6. Payment   the order summary, the full amount or a deposit, then card or bank account
                (Stripe's fields on this page), Apple Pay, Google Pay or PayPal. Which
                ones show is set in the admin.
   Afterwards the same page shows the order, its payment and invoice (PDF), and buttons to
   pay what is owed online (order.html?booking=REF&t=TOKEN).
   Prices always come from the server; the "Current total" shown on the way is the same
   calculation, for the customer to see as they choose.
   Web development and construction progress have no date to choose: step 3 says that we
   contact the customer about the timeline. They can also be ordered without paying ("Pay
   Later – We Will Contact You"), which no other service has. A website goes the same way for the rest: its
   address is the business's, so there is no travel, it has an agreement of its own, and
   it's paid in full or with a first payment and the rest before launch. Words that differ
   are in the page twice, marked data-only="shoot" and data-only="web".
   order.html#residential opens straight on that service, and
   order.html?package=Premium+Package#residential also chooses the package. */
(function () {
  "use strict";

  // the booking system's address (meta cdi-api in the page), or this same site
  var API = (((document.querySelector('meta[name="cdi-api"]') || {}).content || "").replace(/\/?$/, "/").replace(/^\/$/, "")) + "api/";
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
  var doneEl = wizard.querySelector("[data-done]");
  var unavailable = wizard.querySelector("[data-unavailable]");
  var last = stepEls.length - 1;
  var TIME = 2, SIGN = 4, PAY = 5; // the last two need the server's total
  var params = new URLSearchParams(window.location.search);
  var wantPackage = (params.get("package") || "").toLowerCase().replace(/^web development,\s*/, "");
  var wantFor = window.location.hash.replace("#", "");
  var step = 0;
  var reached = 0;
  var moving = false;

  var catalog = null;
  var state = { service: null, name: "", kind: "shoot", timed: true, monthly: false, meeting: "phone", pkg: null, size: null, addons: [], date: null, time: null, plan: "full", payment: null, coupon: null };
  var monthCache = {};
  var month = null; // "YYYY-MM" on screen
  var monthInfo = null;

  /* ---------- small helpers ---------- */
  function isWeb() { return state.kind === "web"; }
  // Web development and construction progress aren't done in one day: they are ordered without
  // a date and time (the service says so), and that step says how it's planned instead
  function setTimed(on) {
    state.timed = on;
    each(wizard.querySelectorAll("[data-timed]"), function (el) { el.hidden = (el.getAttribute("data-timed") === "yes") !== on; });
  }
  // shows the words for a shoot or for a website
  function setKind(kind) {
    state.kind = kind;
    wizard.closest(".order-section").setAttribute("data-kind", kind);
  }
  function each(list, fn) { Array.prototype.forEach.call(list, fn); }
  function $(sel, el) { return (el || root).querySelector(sel); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function money(cents) {
    if (cents == null) return null;
    return new Intl.NumberFormat("en-US", {
      style: "currency", currency: "USD", minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2
    }).format(cents / 100);
  }
  function api(path, opts) {
    return fetch(API + path, opts).then(function (res) {
      return res.json().catch(function () { return { ok: false }; }).then(function (data) {
        if (!res.ok || !data.ok) {
          var err = new Error(data.error || "Something went wrong. Please try again.");
          err.status = res.status;
          err.code = data.code;
          throw err;
        }
        return data;
      });
    });
  }
  function showError(n, msg) {
    var el = root.querySelector('[data-error="' + n + '"]');
    if (!el) return;
    el.textContent = msg || "";
    el.hidden = !msg;
    if (msg && n === PAY) bringUp(el); // on a phone the button stays in view, this text may not
  }
  function bringUp(el) {
    var r = el.getBoundingClientRect();
    if (r.top < 100 || r.bottom > window.innerHeight - 96) el.scrollIntoView({ behavior: behavior, block: "center" });
  }
  /* "I have read and agree to ..." boxes. The button after them stays shut until all are
     ticked; a press on the shut button shows which ones are left. */
  function isTicked(x) { return x.checked; }
  function askTicks(boxes, show) {
    var left = boxes.filter(function (x) { return !x.checked; });
    if (!left.length) return;
    show(boxes.length > 1 ? "Tick both boxes to continue." : "Tick the box to continue.");
    var all = left[0].closest(".ticks");
    all.classList.remove("is-asked");
    void all.offsetWidth; // so it can play again
    all.classList.add("is-asked");
    all.scrollIntoView({ behavior: behavior, block: "center" });
    left[0].focus({ preventScroll: true });
  }
  function shutButton(btn, shut, ask) {
    btn.parentNode.addEventListener("click", function (e) { // a shut button lets the press through to what is behind it
      var r = btn.getBoundingClientRect();
      if (btn.disabled && shut() && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) ask();
    });
  }
  // tells screen readers what just happened or is happening
  var sayEl = wizard.querySelector("[data-say]");
  function say(msg) { sayEl.textContent = ""; setTimeout(function () { sayEl.textContent = msg; }, 60); }
  var check = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

  /* ---------- progress line and moving between steps ---------- */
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

  // what shows under the form: how it works before starting, nothing while ordering
  function place(at) { wizard.closest(".order-section").setAttribute("data-at", at); }

  function scrollToTop() {
    var top = wizard.getBoundingClientRect().top;
    if (top < 90 || top > window.innerHeight * 0.45) wizard.scrollIntoView({ behavior: behavior, block: "start" });
  }

  function focusStep(el) {
    var h = el.querySelector("h2");
    if (h) h.focus({ preventScroll: true });
  }

  var still = false; // straight to a step, without moving: back on the page
  function go(to) {
    if (to === step || to < 0 || to > last) return;
    if (moving) {
      setTimeout(function () { go(to); }, 120);
      return;
    }
    if (working) return; // a payment is going through
    if (pending && to < PAY) dropPending().catch(function () {}); // changing the order frees the unpaid one
    if (to === TIME && state.timed) openCalendar();
    if (to >= SIGN) loadQuote();
    document.documentElement.classList.toggle("has-pay-bar", to === PAY);
    wizard.setAttribute("data-drone-away", to > 0 ? "on" : "off"); // nothing flies in front of the form
    place(to > 0 ? "steps" : "start");
    var dir = to > step ? 1 : -1;
    var from = stepEls[step];
    var next = stepEls[to];
    step = to;
    reached = Math.max(reached, to);
    drawProgress();
    if (!still) scrollToTop();

    if (still || reduceMotion || !from.animate) {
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

  // Later steps depend on earlier choices; changing one closes the steps after it.
  function invalidateFrom(n) {
    if (reached >= n) {
      reached = Math.max(step, n - 1);
      drawProgress();
    }
  }

  /* ---------- the catalog ---------- */
  // a dropped connection gets one more try before the page says booking is unavailable
  var ready = api("catalog.php?web=1").catch(function () {
    return new Promise(function (go) { setTimeout(go, 1200); }).then(function () { return api("catalog.php?web=1"); });
  }).then(function (data) {
    catalog = data;
    $("[data-coupon]").hidden = !(data.payments && data.payments.coupon);
    each(document.querySelectorAll("[data-texts]"), function (el) { el.hidden = !(data.payments && data.payments.texts); });
    // a service hidden in the admin can't be booked: hide its tile
    var live = data.services.map(function (x) { return x.slug; });
    tiles.forEach(function (t) {
      if (live.indexOf(t.getAttribute("data-service")) < 0) t.closest("li").hidden = true;
    });
    drawHow(data.payments);
    if (data.agreement) each(document.querySelectorAll("[data-agreement]"), function (a) { a.href = data.agreement; });
    return data;
  }).catch(function () {
    unavailable.hidden = false;
    return null;
  });

  // "How ordering works": the numbers and the ways to pay that are on right now
  function drawHow(p) {
    var how = document.querySelector("[data-how]");
    var any = p.card || p.ach || p.paypal;
    each(how.querySelectorAll("[data-when]"), function (el) {
      el.hidden = !el.getAttribute("data-when").split(" ").some(function (k) { return p[k]; });
    });
    var pay = p.deposit_percent ? "Pay in full, or a " + p.deposit_percent + "% deposit now. We email your confirmation."
      : "Pay in full when you order. We email your confirmation.";
    how.querySelector("[data-how-pay]").textContent = pay;
    how.querySelector("[data-how-rest]").hidden = !(any && p.deposit_percent);
    drawWhen();
  }
  // the list only says more than step 2 when there is more than one way to pay
  function drawWhen() {
    document.querySelector("[data-when-more]").hidden = document.querySelectorAll("[data-when-more] .when-list > div:not([hidden])").length < 2;
  }

  // Book now, pay later is only for the service set in the admin (residential real estate):
  // nothing about it shows for any other service
  function laterOn() { return !!catalog.payments.paylater && state.service === catalog.payments.paylater_service; }
  // Pay Later – We Will Contact You: only for the services the server names (construction
  // progress and web development). Nothing is paid; the business calls about it.
  function contactOn() { return !!catalog.payments.contact && (catalog.payments.contact_services || []).indexOf(state.service) > -1; }
  function drawLater() {
    document.querySelector("[data-how-contact]").hidden = !contactOn();
    document.querySelector("[data-how-later]").hidden = !laterOn();
    document.querySelector("[data-how-later-text]").textContent = "$0 today. Your invoice is due in " + catalog.payments.paylater_days + " days.";
    drawWhen();
  }

  function categoriesFor(slug) {
    return catalog.categories.filter(function (c) { return c.service === slug; });
  }
  function findPackage(id) {
    var out = null;
    catalog.categories.forEach(function (c) {
      c.packages.forEach(function (p) { if (p.id === id) out = { pkg: p, cat: c }; });
    });
    return out;
  }
  function priceOf(item, size) {
    if (item.tiers) return size == null ? null : (item.tiers[size] == null ? null : item.tiers[size]);
    return item.price;
  }
  // the add ons that can be ordered here: one without a price is asked for on a discovery call
  function extrasOf(cat) { return cat.addons.filter(function (a) { return a.tiers || a.price != null; }); }
  // what the package already has isn't offered with it: the server never charges it either
  function isIncluded(pkg, id) { return (pkg.included || []).indexOf(id) > -1; }
  function callLink(words) { return '<a class="text-link" href="contact.html">' + words + "</a>"; }
  function soonLine() { return "Online payment opens soon. To book today, " + callLink("schedule a discovery call") + "."; }
  function fromPrice(item) {
    if (!item.tiers) return item.price;
    var known = item.tiers.filter(function (t) { return t != null; });
    return known.length ? Math.min.apply(null, known) : null;
  }

  /* ---------- step 1: service ---------- */
  var details = $("#b-details"); // its example text depends on the service
  details.setAttribute("data-shoot-placeholder", details.placeholder);
  function choose(tile, delay) {
    ready.then(function () {
      if (!catalog) {
        unavailable.scrollIntoView({ behavior: behavior, block: "center" });
        return;
      }
      pickService(tile);
      setTimeout(function () { go(1); }, delay || (reduceMotion ? 150 : 520));
    });
  }
  function pickService(tile) {
    tiles.forEach(function (t) { t.setAttribute("aria-pressed", t === tile ? "true" : "false"); });
    missions.classList.add("has-choice");
    var slug = tile.getAttribute("data-service");
    if (state.service !== slug) {
      state.service = slug;
      state.name = tile.getAttribute("data-name");
      state.pkg = null;
      state.size = null;
      state.addons = [];
      state.monthly = false;
      var service = catalog.services.filter(function (x) { return x.slug === slug; })[0] || {};
      setKind(service.kind || "shoot");
      setTimed(service.timed !== false);
      state.plan = isWeb() ? "deposit" : "full"; // a website starts with its first payment
      state.payment = null; // the first way to pay of this service
      details.placeholder = details.getAttribute(isWeb() ? "data-web-placeholder" : "data-shoot-placeholder");
      clearTime();
      invalidateFrom(2);
      var photo = tile.querySelector("img");
      each(root.querySelectorAll("[data-picked-photo]"), function (img) { img.src = photo.currentSrc || photo.src; });
      each(root.querySelectorAll("[data-picked-name]"), function (el) { el.textContent = state.name; });
      drawPackages();
      drawLater();
    }
  }

  tiles.forEach(function (tile) {
    tile.addEventListener("click", function () { choose(tile); });
  });

  /* ---------- step 2: package ---------- */
  var packBox = $("[data-packages]");

  function drawPackages() {
    var cats = categoriesFor(state.service);
    var all = [];
    cats.forEach(function (c) { all = all.concat(c.packages); });
    // from the pricing page: "Premium Package" or "Premium Package, 2,001 to 3,500 SQ FT"
    if (wantPackage && wantFor === state.service) {
      cats.forEach(function (c) {
        c.packages.forEach(function (p) {
          var name = p.name.toLowerCase();
          if (wantPackage === name || wantPackage === p.title.toLowerCase()) state.pkg = p.id;
          else if (wantPackage.indexOf(name + ", ") === 0) {
            var size = wantPackage.slice(name.length + 2);
            var i = c.sizes.map(function (x) { return x.toLowerCase(); }).indexOf(size);
            if (i > -1) { state.pkg = p.id; state.size = i; }
          }
        });
      });
    }
    if (all.length === 1) state.pkg = all[0].id;

    var html = "";
    if (!all.length) {
      html = '<p class="pack-note">Need a custom quote? ' + callLink("Schedule a discovery call") + "</p>";
    }
    cats.forEach(function (c) {
      if (!c.packages.length) return;
      html += '<fieldset class="group pack-group" data-cat="' + c.id + '">';
      html += cats.length > 1 ? "<legend>" + esc(c.title) + "</legend>" : '<legend class="visually-hidden">Packages</legend>';
      var intro = isWeb() ? "We confirm the final price after your first meeting." : c.intro.join(" ");
      // the sizes to choose from say this by themselves
      if (c.sizes.length) intro = (intro.match(/[^.]+\.?/g) || []).filter(function (t) { return !/priced by the size/i.test(t); }).join("").trim();
      else if (intro) html += '<p class="group-hint">' + esc(intro) + "</p>";
      if (c.sizes.length) {
        html += '<div class="size-row"><p class="size-label" id="size-' + c.id + '">Property size</p><div class="chip-set" role="radiogroup" aria-labelledby="size-' + c.id + '">';
        c.sizes.forEach(function (s, i) {
          html += '<label class="check-chip"><input type="radio" name="size" value="' + i + '"' + (state.size === i ? " checked" : "") + "><span>" + check + esc(s) + "</span></label>";
        });
        html += "</div>" + (!intro ? "" : '<p class="size-more">' + (/quote/i.test(intro)
          ? callLink(esc(intro)) : esc(intro)) + "</p>") + "</div>";
      }
      html += '<div class="pack-grid' + (c.packages.length > 2 ? " cols-3" : "") + '">';
      c.packages.forEach(function (p) {
        html += '<label class="pack-card"><input type="radio" name="package" value="' + p.id + '"' + (state.pkg === p.id ? " checked" : "") + ">" +
          '<span class="pack-body"><span class="pack-top"><span class="pack-title">' + esc(p.title) + '</span><span class="pack-tick" aria-hidden="true">' + check + "</span></span>" +
          '<span class="pack-price" data-price-for="' + p.id + '"></span>';
        if (p.bullets.length) {
          html += '<span class="pack-list">';
          p.bullets.forEach(function (b) { html += "<span>" + esc(b) + "</span>"; });
          html += "</span>";
        }
        html += "</span></label>";
      });
      html += "</div>";
      var extras = extrasOf(c);
      if (extras.length) {
        html += '<div class="addon-row" data-addons-for="' + c.id + '" hidden><p class="size-label">Add ons <span class="opt">(optional)</span></p><div class="chip-set">';
        extras.forEach(function (a) {
          html += '<label class="check-chip"><input type="checkbox" name="addon" value="' + a.id + '"' + (state.addons.indexOf(a.id) > -1 ? " checked" : "") + "><span>" + check +
            esc(a.name) + ' <em data-addon-price="' + a.id + '"></em></span></label>';
        });
        html += "</div></div>";
      }
      if (c.packages.some(function (p) { return p.monthly != null; })) {
        html += '<div class="addon-row" data-monthly hidden><p class="size-label">After your launch <span class="opt">(optional)</span></p><div class="chip-set"><label class="check-chip"><input type="checkbox" name="monthly"' + (state.monthly ? " checked" : "") +
          "><span>" + check + '<i class="chip-two"><b>Monthly maintenance</b> <em data-monthly-price></em></i></span></label></div><p class="size-more">Nothing to pay for it today. It starts when your site is live.</p></div>';
      }
      html += "</fieldset>";
    });
    if (laterOn()) html += '<p class="later-note"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 9.5h17M8 2.8v4M16 2.8v4M8.5 15l2.4 2.4 4.6-4.8"/></svg><span>Realtors can also book now and pay within ' + catalog.payments.paylater_days + " days.</span></p>";
    if (all.length && !canPay()) html += '<p class="pack-note">' + soonLine() + "</p>";
    packBox.innerHTML = html;
    showError(1, "");
    updatePackages();
  }

  function updatePackages() {
    var found = state.pkg ? findPackage(state.pkg) : null;
    categoriesFor(state.service).forEach(function (c) {
      var size = c.sizes.length ? state.size : null;
      c.packages.forEach(function (p) {
        var el = packBox.querySelector('[data-price-for="' + p.id + '"]');
        if (!el) return;
        var now = priceOf(p, size);
        var from = fromPrice(p);
        if (p.starting && now != null) el.innerHTML = '<span class="pack-from">Starting at</span> ' + money(now);
        else el.textContent = now != null ? money(now) : from != null && p.tiers ? "From " + money(from) : "Custom quote";
      });
      extrasOf(c).forEach(function (a) {
        var el = packBox.querySelector('[data-addon-price="' + a.id + '"]');
        if (!el) return;
        var now = priceOf(a, size);
        el.textContent = now != null ? money(now) : "from " + money(fromPrice(a));
        if (found && found.cat.id === c.id) el.closest("label").hidden = isIncluded(found.pkg, a.id);
      });
      var row = packBox.querySelector('[data-addons-for="' + c.id + '"]');
      if (row) row.hidden = !(found && found.cat.id === c.id);
    });
    var care = packBox.querySelector("[data-monthly]");
    if (care) {
      care.hidden = !found || found.pkg.monthly == null;
      if (!care.hidden) care.querySelector("[data-monthly-price]").textContent = "from " + money(found.pkg.monthly) + " a month";
    }
    drawTotals();
  }

  // "Current total" on every step, always in step with the package and extras
  function drawTotals() {
    var found = state.pkg ? findPackage(state.pkg) : null;
    var sum = found ? estimate() : null;
    var html = "";
    if (found) {
      if (sum == null) html = found.cat.sizes.length && state.size == null ? "Choose the property size" : "Custom quote";
      else html = "<span>Current total</span> <strong>" + money(sum) + "</strong>";
    }
    each(root.querySelectorAll("[data-running-total]"), function (el) { if (el.innerHTML !== html) el.innerHTML = html; });
    each(root.querySelectorAll("[data-picked-pack]"), function (el) {
      el.textContent = found ? found.pkg.name + (found.cat.sizes.length && state.size != null ? ", " + found.cat.sizes[state.size] : "") : "";
      el.hidden = !found;
    });
  }

  // what an accepted coupon takes off this amount, like the server does
  function couponOff(sum) { return state.coupon ? Math.round(sum * state.coupon.percent / 100) : 0; }

  // package and add ons so far; null when the package has no price for this size
  function estimate() {
    var found = findPackage(state.pkg);
    var size = found.cat.sizes.length ? state.size : null;
    var sum = priceOf(found.pkg, size);
    if (sum == null) return null;
    state.addons.forEach(function (id) {
      found.cat.addons.forEach(function (a) {
        if (a.id === id) sum += priceOf(a, size) || 0;
      });
    });
    return sum - couponOff(sum);
  }

  packBox.addEventListener("change", function (e) {
    var t = e.target;
    if (t.name === "package") {
      var id = Number(t.value);
      var before = state.pkg ? findPackage(state.pkg) : null;
      var now = findPackage(id);
      if (before && before.cat.id !== now.cat.id) {
        state.addons = [];
        each(packBox.querySelectorAll('input[name="addon"]'), function (i) { i.checked = false; });
      }
      // chosen before for another package, and part of this one
      state.addons = state.addons.filter(function (x) { return !isIncluded(now.pkg, x); });
      each(packBox.querySelectorAll('input[name="addon"]'), function (i) { if (isIncluded(now.pkg, Number(i.value))) i.checked = false; });
      if (state.pkg !== id) { state.pkg = id; clearTime(); invalidateFrom(2); }
    } else if (t.name === "size") {
      state.size = Number(t.value);
      clearTime(); // each size has its own start times
      invalidateFrom(2);
    } else if (t.name === "addon") {
      var aid = Number(t.value);
      state.addons = state.addons.filter(function (x) { return x !== aid; });
      if (t.checked) state.addons.push(aid);
      invalidateFrom(4);
    } else if (t.name === "monthly") {
      state.monthly = t.checked;
      invalidateFrom(4);
    }
    showError(1, "");
    updatePackages();
  });

  function checkPackage() {
    var any = categoriesFor(state.service).some(function (c) { return c.packages.length; });
    if (!any) { showError(1, "This service needs a custom quote. Schedule a discovery call."); return false; }
    var found = state.pkg ? findPackage(state.pkg) : null;
    if (!found) { showError(1, "Choose a package to continue."); bring(packBox.querySelector('[name="package"]')); return false; }
    if (found.cat.sizes.length && state.size == null) { showError(1, "Choose the property size to continue."); bring(packBox.querySelector('[name="size"]')); return false; }
    if (estimate() == null) { showError(1, "This package needs a custom quote. Schedule a discovery call."); return false; }
    return true;
  }
  // to the choice that is still open
  function bring(input) {
    if (!input) return;
    input.parentNode.scrollIntoView({ behavior: behavior, block: "center" });
    input.focus({ preventScroll: true });
  }

  /* ---------- step 3: date and time ---------- */
  var daysEl = $("[data-days]");
  var monthTitle = $("[data-month-title]");
  var timesWrap = $("[data-times-wrap]");
  var timesEl = $("[data-times]");

  function clearTime() {
    state.date = null;
    state.time = null;
    monthCache = {};
    month = null;
    drawTimes();
  }

  function slotsUrl(m) {
    return "slots.php?service=" + encodeURIComponent(state.service) + (state.pkg ? "&package=" + state.pkg : "") + (state.size != null ? "&size=" + state.size : "") + "&month=" + m;
  }

  function loadMonth(m) {
    if (monthCache[m]) return Promise.resolve(monthCache[m]);
    return api(slotsUrl(m)).then(function (d) { monthCache[m] = d; return d; });
  }

  function shiftMonth(m, by) {
    var y = Number(m.slice(0, 4));
    var mo = Number(m.slice(5, 7)) - 1 + by;
    y += Math.floor(mo / 12);
    mo = ((mo % 12) + 12) % 12;
    return y + "-" + String(mo + 1).padStart(2, "0");
  }

  function openCalendar() {
    if (month) return;
    monthTitle.textContent = "Loading open dates";
    daysEl.innerHTML = "";
    showError(2, "");
    // start on the first month that has an open time
    function tryMonth(m, left) {
      return loadMonth(m).then(function (d) {
        if (Object.keys(d.days).length || left <= 0 || m >= d.last) return m;
        return tryMonth(shiftMonth(m, 1), left - 1);
      });
    }
    api(slotsUrl("")).then(function (d) {
      monthCache[d.month] = d;
      return tryMonth(d.first, 4);
    }).then(showMonth).catch(function (err) {
      monthTitle.textContent = "Open dates didn't load";
      showError(2, err.message);
    });
  }

  function showMonth(m) {
    month = m;
    loadMonth(m).then(function (d) {
      monthInfo = d;
      drawMonth();
    }).catch(function (err) { showError(2, err.message); });
  }

  function drawMonth() {
    var d = monthInfo;
    var y = Number(month.slice(0, 4));
    var mo = Number(month.slice(5, 7)) - 1;
    var first = new Date(y, mo, 1);
    var count = new Date(y, mo + 1, 0).getDate();
    monthTitle.textContent = first.toLocaleDateString("en-US", { month: "long", year: "numeric" });
    root.querySelector('[data-month="-1"]').disabled = month <= d.first;
    root.querySelector('[data-month="1"]').disabled = month >= d.last;

    var html = "";
    ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].forEach(function (w) {
      html += '<span class="cal-dow" aria-hidden="true">' + w + "</span>";
    });
    for (var i = 0; i < first.getDay(); i++) html += '<span class="cal-pad" aria-hidden="true"></span>';
    var openCount = 0;
    for (var day = 1; day <= count; day++) {
      var key = month + "-" + String(day).padStart(2, "0");
      var open = !!d.days[key];
      var busy = (d.busy || {})[key]; // hours already booked; with no open time left the day is full
      if (open) openCount++;
      var label = new Date(y, mo, day).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }) + (busy ? (open ? ", partly booked" : ", fully booked") : open ? "" : ", not available");
      html += '<button type="button" class="cal-day' + (open ? " is-open" : busy ? " is-full" : "") + '" data-day="' + key + '"' + (open || busy ? "" : " disabled") +
        ' aria-pressed="' + (state.date === key) + '" aria-label="' + esc(label) + '">' + day + (busy ? '<i class="cal-bar" aria-hidden="true">' + (open ? spans(key, busy, d) : "<b></b>") + "</i>" : "") + "</button>";
    }
    daysEl.innerHTML = html;
    $("[data-cal-key]").hidden = !Object.keys(d.busy || {}).length;
    if (!openCount) daysEl.insertAdjacentHTML("beforeend", '<p class="cal-empty">No open times this month. Try the next month.</p>');
    if (state.date && state.date.slice(0, 7) === month) drawTimes();
  }

  each(root.querySelectorAll("[data-month]"), function (btn) {
    btn.addEventListener("click", function () {
      if (!month) return;
      showMonth(shiftMonth(month, Number(btn.getAttribute("data-month"))));
    });
  });

  daysEl.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-day]");
    if (!btn || btn.disabled) return;
    chooseDay(btn.getAttribute("data-day"));
    if (window.innerWidth < 760) timesWrap.scrollIntoView({ behavior: behavior, block: "nearest" });
  });

  function chooseDay(key) {
    if (state.date !== key) {
      state.date = key;
      state.time = null;
      invalidateFrom(3);
    }
    each(daysEl.querySelectorAll("[data-day]"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-day") === key)); });
    showError(2, "");
    drawTimes();
  }

  // the first day after this one with an open time, in this month or a later one
  function nextOpen(after) {
    function look(m) {
      return loadMonth(m).then(function (d) {
        var day = Object.keys(d.days).sort().filter(function (k) { return k > after; })[0];
        return day || (m < d.last ? look(shiftMonth(m, 1)) : null);
      });
    }
    return look(after.slice(0, 7));
  }

  // hours of a day as parts of the hours that matter for this package, for the bars that show what is booked
  function mins(t) { return Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)); }
  function hoursOf(key, d) {
    var p = key.split("-").map(Number);
    var h = ((d.hours || [])[new Date(p[0], p[1] - 1, p[2]).getDay()] || ["09:00", "17:00"]).slice();
    ((d.busy || {})[key] || []).forEach(function (s) { // a booking later that day, like an evening event
      if (allDay(s)) return;
      if (s[0] < h[0]) h[0] = s[0];
      if (s[1] > h[1]) h[1] = s[1];
    });
    return h;
  }
  function allDay(s) { return s[0] === "00:00" && s[1] === "24:00"; }
  function wholeDay(d) { return d.minutes >= 1440; } // this package takes the entire day
  function share(t, h) { return Math.max(0, Math.min(100, 100 * (t - h[0]) / (h[1] - h[0]))); }
  function spans(key, list, d) {
    var h = hoursOf(key, d).map(mins);
    return list.map(function (s) {
      var a = share(mins(s[0]), h), z = share(mins(s[1]), h);
      return '<b style="left:' + a.toFixed(2) + "%;width:" + (z - a).toFixed(2) + '%"></b>';
    }).join("");
  }

  function niceTime(t) {
    var h = Number(t.slice(0, 2));
    return (h % 12 || 12) + ":" + t.slice(3, 5) + " " + (h % 24 < 12 ? "AM" : "PM");
  }
  function niceDate(key) {
    var p = key.split("-").map(Number);
    return new Date(p[0], p[1] - 1, p[2]).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  }

  function drawTimes() {
    var info = state.date && monthCache[state.date.slice(0, 7)];
    var list = (info && info.days[state.date]) || [];
    timesWrap.classList.toggle("is-empty", !state.date);
    $("[data-times-title]").textContent = state.date ? dayName(state.date) : "Start times";
    $("[data-times-sub]").textContent = state.date ? "Start times, Eastern Time" : "Choose a day first.";
    $("[data-times-sub]").hidden = !!state.date && !list.length;
    drawBooked(info, list);
    var html = "";
    list.forEach(function (t) {
      html += '<label class="pill-choice"><input type="radio" name="time" value="' + t + '"' + (state.time === t ? " checked" : "") + "><span>" + niceTime(t) + "</span></label>";
    });
    timesEl.innerHTML = html;
  }

  function dayName(key) { return niceDate(key).replace(/, \d{4}$/, ""); }

  // a day with bookings: from when to when it's booked, and what can still be chosen
  var noteEl = $("[data-day-note]");
  function drawBooked(info, list) {
    var day = state.date;
    var busy = (info && (info.busy || {})[day]) || [];
    noteEl.hidden = !busy.length;
    noteEl.innerHTML = "";
    if (!busy.length) return;
    var h = hoursOf(day, info);
    var last = busy[busy.length - 1][1];
    var after = list.length && list[0] >= last;
    noteEl.innerHTML = '<div class="day-bar" aria-hidden="true"><span class="day-track">' + spans(day, busy, info) + '<b class="day-mine" data-day-mine hidden></b></span><span class="day-ends"><span>' + niceTime(h[0]) + "</span><span>" + niceTime(h[1]) + "</span></span></div>" +
      busy.map(function (s) { return '<p class="day-booked"><i aria-hidden="true"></i>Booked ' + (allDay(s) ? "all day" : niceTime(s[0]) + " to " + niceTime(s[1])) + "</p>"; }).join("") +
      '<p class="day-say">' + (after ? "You can book from " + niceTime(list[0]) : list.length ? "Choose an open time below" : wholeDay(info) ? "This package needs a full day" : "Not enough time left on this day") + '<span data-day-next></span>.</p>';
    drawMine();
    nextOpen(day).then(function (next) {
      var el = noteEl.querySelector("[data-day-next]");
      if (!next || !el || state.date !== day) return;
      el.innerHTML = (list.length ? ", or choose " : ". The next open day is ") + '<button type="button" class="way-switch" data-go-day="' + next + '">' + esc(dayName(next)) + "</button>";
    }).catch(function () {}); // the calendar is still there to choose from
  }

  // the chosen time on the bar, as long as it keeps the calendar
  function drawMine() {
    var mine = noteEl.querySelector("[data-day-mine]");
    var info = state.date && monthCache[state.date.slice(0, 7)];
    if (!mine || !info) return;
    mine.hidden = !state.time;
    if (!state.time) return;
    var h = hoursOf(state.date, info).map(mins);
    var a = wholeDay(info) ? 0 : share(mins(state.time), h), z = wholeDay(info) ? 100 : share(mins(state.time) + (info.minutes || 60), h);
    mine.style.left = a.toFixed(2) + "%";
    mine.style.width = (z - a).toFixed(2) + "%";
  }

  noteEl.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-go-day]");
    if (!btn) return;
    var day = btn.getAttribute("data-go-day");
    loadMonth(day.slice(0, 7)).then(function (d) {
      month = day.slice(0, 7);
      monthInfo = d;
      chooseDay(day);
      drawMonth();
      var first = timesEl.querySelector("input");
      if (first) first.focus({ preventScroll: true });
    }).catch(function (err) { showError(2, err.message); });
  });

  drawTimes();

  timesEl.addEventListener("change", function (e) {
    if (e.target.name !== "time") return;
    state.time = e.target.value;
    drawMine();
    showError(2, "");
    invalidateFrom(SIGN); // the date and time are in the agreement
  });

  // how a website's first meeting is held, chosen with the details: a phone or a video call
  $("[data-meeting]").addEventListener("change", function (e) {
    if (e.target.name === "meeting") state.meeting = e.target.value;
  });

  function checkTime() {
    if (!state.timed) return true;
    if (!state.date) { showError(2, "Choose a date to continue."); return false; }
    if (!state.time && !timesEl.querySelector("input")) { showError(2, "Not enough time left on this day. Choose another day."); return false; }
    if (!state.time) { showError(2, "Choose a start time to continue."); bring(timesEl.querySelector("input")); return false; }
    return true;
  }

  /* ---------- step 4: details ---------- */
  var form = $("[data-details]");
  form.addEventListener("change", function () { invalidateFrom(4); });
  form.addEventListener("submit", function (e) { e.preventDefault(); });

  function fieldError(input, msg) {
    var box = input.closest(".field");
    var err = box && box.querySelector(".field-error");
    if (msg) {
      input.setAttribute("aria-invalid", "true");
      if (box && !err) {
        err = document.createElement("p");
        err.className = "field-error";
        err.id = input.id + "-err";
        box.appendChild(err);
        input.setAttribute("aria-describedby", err.id);
      }
      if (err) err.textContent = msg;
    } else {
      input.removeAttribute("aria-invalid");
      if (err) err.remove();
      input.removeAttribute("aria-describedby");
    }
  }

  function validateField(input) {
    var v = input.value.trim();
    var bad = input.required && !v;
    if (!bad && input.type === "email") bad = !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
    if (!bad && input.type === "tel") bad = v.replace(/\D/g, "").length < 10;
    if (!bad && input.name === "zip") bad = !/^\d{5}(-\d{4})?$/.test(v);
    fieldError(input, bad ? input.getAttribute("data-msg") : "");
    return !bad;
  }

  form.addEventListener("blur", function (e) {
    if (e.target.getAttribute && e.target.getAttribute("aria-invalid")) validateField(e.target);
  }, true);

  function checkDetails() {
    var firstBad = null;
    each(form.querySelectorAll("[required]"), function (input) {
      if (!validateField(input) && !firstBad) firstBad = input;
    });
    if (firstBad) {
      showError(3, "Check the highlighted fields.");
      firstBad.focus();
      return false;
    }
    showError(3, "");
    return true;
  }

  /* ---- the thank you coupon ----
     For a customer who booked before: the server knows by the email or the phone. It is
     asked for here, before the agreement, because the agreement has the final amount. */
  var couponIn = $("#b-coupon");
  var couponBtn = $("[data-coupon-apply]");
  var couponSays = $("[data-coupon-says]");
  function couponTyped() { return couponIn.value.toUpperCase().replace(/[^A-Z0-9]/g, ""); }
  function sayCoupon(text, good) {
    couponSays.hidden = !text;
    couponSays.textContent = text || "";
    couponSays.classList.toggle("is-good", !!good);
  }
  function dropCoupon() {
    if (state.coupon) { state.coupon = null; drawTotals(); }
    sayCoupon("");
  }
  // asks the server; answers whether the order can go on: a code that works, or none
  function applyCoupon() {
    var code = couponTyped();
    if (!code) { dropCoupon(); return Promise.resolve(true); }
    if (state.coupon && state.coupon.code === code) return Promise.resolve(true);
    dropCoupon();
    if (!validateField(form.elements.email)) { sayCoupon("Enter your email address first, the same one as on your last order."); return Promise.resolve(false); }
    var body = orderBody();
    body.coupon = code;
    couponBtn.disabled = true;
    couponBtn.textContent = "Checking";
    return post("quote.php", body).then(function (d) {
      var c = d.quote.coupon;
      if (couponTyped() !== code) return false; // changed meanwhile
      if (!c || !c.ok) { sayCoupon(c ? c.error : "This coupon can't be used right now."); return false; }
      state.coupon = { code: c.code, percent: c.percent };
      drawTotals();
      sayCoupon(c.percent + "% off: " + money(c.off) + " less on this order.", true);
      return true;
    }).catch(function (err) { sayCoupon(err.message); return false; }).then(function (ok) {
      couponBtn.disabled = false;
      couponBtn.textContent = "Apply";
      return ok;
    });
  }
  couponBtn.addEventListener("click", applyCoupon);
  couponIn.addEventListener("input", function () { dropCoupon(); invalidateFrom(4); });
  couponIn.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); applyCoupon(); } });
  // it belongs to the person: with another email or phone it's checked again
  each([form.elements.email, form.elements.phone], function (x) { x.addEventListener("input", function () { if (state.coupon) dropCoupon(); }); });

  /* ---------- step 5: the agreement ----------
     The official pages of both documents. What the server writes on the agreement's PDF
     (quote.agreement.marks: the details, the names, the business's signature) is written on
     its pages at the same places, and the customer's signature as soon as it's there. Open
     the PDF makes that very PDF (agreement-draft.php). The customer's signature belongs to exactly these details:
     when the date, the address, the package or the price changes, it's asked for again.
     An order placed without a signature is signed from its own page (showDone). */
  var sheet = $("[data-sheet]");
  var sheetWait = $("[data-sheet-wait]");
  var signTitle = $("#f-sign-title");
  var signSeen = $("[data-sign-seen]");
  // "I have read and agree to ...", one box for each document: next to the signature, never instead of it
  var agreeBoxes = [].slice.call(sheet.querySelectorAll("[data-agree]"));
  function boxFor(doc) { return agreeBoxes.filter(function (x) { return x.getAttribute("data-agree") === doc; })[0]; }
  function shownBoxes() { return agreeBoxes.filter(function (x) { return !x.closest(".tick").hidden; }); }
  function allAgreed() { return shownBoxes().every(isTicked); }
  function untick() { agreeBoxes.forEach(function (x) { x.checked = false; }); }
  var signNext = $('[data-step="4"] [data-next]'); // before the pad: it draws at once
  var pad = SignPad($("[data-sign-pad]"), { change: function () { signed = null; showError(SIGN, ""); drawSignWord(); drawInk(); } });
  var signed = null;  // {image, way, title, key}: what was signed, and for which details
  var signKey = "";   // the details on the sheet now
  var placed = null;  // an order that is already placed and signed from its link: {ref, t, page}
  var signFail = function () {}; // says on that order's page what is still missing

  var policyLink = $("[data-policy] + span a"); // the agreement, named in the box on the payment step
  var sheetKind = "shoot"; // whose pages are on the sheet
  var NAMES = { shoot: { process: "Creative Process", agreement: "Media Services Agreement" }, web: { process: "Web Development Process", agreement: "Web Development Agreement" } };
  function paperOf(name) { return sheet.querySelector('[data-paper="' + name + '"][data-kind="' + sheetKind + '"]'); }

  function mustSign() { return !!(quote && quote.agreement && quote.total !== 0); }
  function keyOf(f) { return JSON.stringify([f.client, f.services, f.place, f.day, f.time, f.amount]); }

  // fills in both documents; info is quote.agreement, or the order's own on its page
  function fillSheet(info, name) {
    var f = info.facts;
    sheetKind = info.kind === "web" ? "web" : "shoot";
    each(sheet.querySelectorAll("[data-paper]"), function (el) { if (el.getAttribute("data-kind") !== sheetKind) el.hidden = true; });
    each(sheet.querySelectorAll("[data-fact]"), function (el) {
      var k = el.getAttribute("data-fact");
      el.textContent = k === "signer" ? name : f[k] || "";
    });
    [["process", info.process], ["agreement", info]].forEach(function (d) {
      var paper = paperOf(d[0]), doc = d[1];
      paper.hidden = !doc;
      if (!doc) return;
      paper.querySelector("h3").textContent = doc.known ? paper.querySelector("h3").textContent : doc.title;
      paper.querySelector("[data-paper-body]").hidden = !doc.known; // another file: its own PDF is what counts
      paper.querySelector("[data-pages]").hidden = !doc.known;
      paper.querySelector("[data-zoom]").hidden = !doc.known;
      paper.querySelector("[data-paper-other]").hidden = !!doc.known;
      if (/^(https?:|assets\/)/.test(doc.url)) paper.querySelector("[data-paper-pdf]").href = doc.url;
    });
    sheet.querySelector("[data-papers]").classList.toggle("is-one", !info.process);
    [["process", info.process, NAMES[sheetKind].process], ["agreement", info, NAMES[sheetKind].agreement]].forEach(function (d) {
      var tick = boxFor(d[0]).closest(".tick");
      tick.hidden = !d[1];
      if (!d[1]) return;
      tick.querySelector("[data-agree-name]").textContent = d[1].known ? d[2] : d[1].title;
      if (/^(https?:|assets\/)/.test(d[1].url)) tick.querySelector("a").href = d[1].url;
    });
    if (/^(https?:|assets\/)/.test(info.url)) policyLink.href = info.url; // the same document again, before the last button
    policyLink.querySelector("[data-policy-name]").textContent = info.known ? NAMES[sheetKind].agreement : info.title;
    drawMarks(info.marks);
  }

  // the words and signatures on the agreement's pages, in the PDF's own points (612 by 792)
  var SVG = "http://www.w3.org/2000/svg";
  function svgEl(name, attrs) {
    var el = document.createElementNS(SVG, name);
    Object.keys(attrs).forEach(function (k) { el.setAttribute(k, attrs[k]); });
    return el;
  }
  function drawMarks(marks) {
    each(sheet.querySelectorAll('[data-paper="agreement"] .page'), function (page) {
      var n = Number(page.getAttribute("data-page")), old = page.querySelector("svg");
      if (old) page.removeChild(old);
      if (!marks || !paperOf("agreement").contains(page)) return;
      var svg = svgEl("svg", { viewBox: "0 0 612 792", focusable: "false" });
      marks.words.forEach(function (w) {
        if (w.page !== n) return;
        var t = svgEl("text", { x: w.x, y: 792 - w.y, "font-size": w.size });
        if (w.key) t.setAttribute("data-mark", w.key);
        t.textContent = w.text;
        svg.appendChild(t);
      });
      marks.signs.forEach(function (s) {
        if (s.page !== n) return;
        var i = svgEl("image", { x: s.x, y: 792 - s.y - s.h, width: s.w, height: s.h, preserveAspectRatio: "xMinYMax meet", "data-mark": s.key });
        if (s.png) i.setAttribute("href", s.png);
        svg.appendChild(i);
      });
      page.appendChild(svg);
    });
    drawInk();
  }
  // the customer's own title and signature, while they are being written
  function drawInk() {
    var mark = sheet.querySelector('[data-mark="client"]'), title = sheet.querySelector('[data-mark="client.title"]');
    var s = mark ? pad.get() : null;
    if (mark) {
      if (s) mark.setAttribute("href", s.image);
      else mark.removeAttribute("href");
    }
    signSeen.hidden = !s;
    if (!title) return;
    title.textContent = signTitle.value.trim();
    for (var size = 10.5; size >= 7; size -= 0.25) {
      title.setAttribute("font-size", size);
      if (title.getComputedTextLength() <= 170) break;
    }
  }

  // closer, around the point that was pressed, or where the lines at the top begin
  function zoom(paper, at) {
    var view = paper.querySelector(".paper-view"), pages = paper.querySelector("[data-pages]"), btn = paper.querySelector("[data-zoom]");
    var before = pages.offsetWidth, x = at ? at.x : view.clientWidth * 0.1, y = at ? at.y : 0;
    var left = view.scrollLeft + x, top = view.scrollTop + y;
    var on = !pages.classList.contains("is-close");
    pages.classList.toggle("is-close", on);
    btn.setAttribute("aria-pressed", String(on));
    btn.textContent = on ? "Zoom out" : "Zoom in";
    var k = pages.offsetWidth / before;
    view.scrollLeft = left * k - x;
    view.scrollTop = top * k - y;
  }
  each(sheet.querySelectorAll(".paper[data-paper]"), function (paper) {
    var view = paper.querySelector(".paper-view");
    paper.querySelector("[data-zoom]").addEventListener("click", function () { zoom(paper); });
    paper.querySelector("[data-pages]").addEventListener("click", function (e) {
      var b = view.getBoundingClientRect();
      zoom(paper, { x: e.clientX - b.left, y: e.clientY - b.top });
    });
  });
  signSeen.addEventListener("click", function () {
    var paper = paperOf("agreement"), view = paper.querySelector(".paper-view"), mark = paper.querySelector('[data-mark="client"]');
    if (!mark) return;
    var v = view.getBoundingClientRect(), m = mark.getBoundingClientRect();
    view.scrollTop += m.top - v.top - view.clientHeight * 0.6;
    view.scrollLeft += m.left - v.left - (view.clientWidth - m.width) / 2;
    paper.scrollIntoView({ behavior: behavior, block: "center" });
    view.focus({ preventScroll: true });
  });

  /* The agreement's PDF as it is on the page now. Its details are posted first, under the
     random key in the link, so they aren't in the address; then it opens in this tab, and
     the back button returns to the order as it was (see "coming back to an order"). */
  [].slice.call(sheet.querySelectorAll('[data-paper="agreement"] [data-paper-pdf]')).concat([boxFor("agreement").closest(".tick").querySelector("a"), policyLink]).forEach(function (draftLink) {
    ["click", "auxclick", "contextmenu"].forEach(function (t) { draftLink.addEventListener(t, function (e) {
      var info = placed ? placed.page : quote && quote.agreement;
      if (!info || !info.known) return; // another document: its own file
      var body = placed ? { ref: placed.ref, t: placed.t } : orderBody(), s = pad.get() || {}, key = uuid().replace(/-/g, "");
      body.sign = { image: s.image, way: s.way, title: signTitle.value.trim() };
      draftLink.href = API + "agreement-draft.php?d=" + key;
      var sent = post("agreement-draft.php", { d: key, order: body });
      if (t !== "click" || e.ctrlKey || e.metaKey || e.shiftKey) { sent.catch(function () { /* the page that opens says so */ }); return; }
      e.preventDefault();
      if (draftLink.getAttribute("aria-busy")) return;
      draftLink.setAttribute("aria-busy", "true");
      var at = step, tell = function (msg) { if (placed) signFail(msg); else showError(at, msg); };
      tell("");
      say("Opening the PDF");
      sent.then(function () { window.location.href = draftLink.href; }, function (err) { tell(err.message); }).then(function () { draftLink.removeAttribute("aria-busy"); });
    }); });
  });

  function drawSheet() {
    var info = quote && quote.agreement;
    var papers = $("[data-papers]"), part = $("[data-sign-part]");
    papers.hidden = !info;
    part.hidden = !mustSign();
    sheetWait.hidden = mustSign();
    sheetWait.textContent = !quote ? quoteError || "Filling in your details"
      : "There is nothing to sign for this order.";
    if (info) {
      fillSheet(info, val("name"));
      var key = keyOf(info.facts);
      if (signKey && key !== signKey) {
        untick();
        if (pad.get()) {
          pad.clear();
          showError(SIGN, "Your order changed. Please sign again.");
        }
      }
      signKey = key;
      if (signed && signed.key !== key) signed = null;
    }
    drawSignWord();
    drawAgreed();
  }
  function drawSignWord() {
    $("[data-sign-word]").textContent = mustSign() && !signed ? "Sign and continue" : "Continue to payment";
    signNext.disabled = !quote || (mustSign() && !allAgreed()); // opens once both boxes are ticked
    if (!signed && step === SIGN) invalidateFrom(PAY);
  }
  // on the payment step, before the last button
  function drawAgreed() {
    var box = $("[data-agreed]");
    box.hidden = !quote || !quote.agreement;
    box.classList.toggle("is-later", !signed);
    $("[data-agreed-words]").textContent = signed ? "Agreement signed by " + val("name") + "." : "The agreement still needs your signature.";
  }

  // the signature on the sheet with both boxes ticked, or null with the reason under it
  function takeSign(show) {
    var s = pad.get(), ok = {};
    shownBoxes().forEach(function (x) { ok[x.getAttribute("data-agree")] = x.checked; });
    if (s && allAgreed()) return { image: s.image, way: s.way, title: signTitle.value.trim(), agree: ok };
    if (s) { askTicks(shownBoxes(), show); return null; }
    show(pad.small() ? "Too small to be a signature. Clear it and sign again." : "Sign first: draw your signature or upload a photo.");
    sheet.querySelector("[data-sign-pad]").scrollIntoView({ behavior: behavior, block: "center" }); // the sheet also opens from a link, outside the steps
    pad.focus();
    return null;
  }
  function checkSign() {
    if (!quote) return false;
    if (!mustSign()) return true;
    signed = takeSign(function (msg) { showError(SIGN, msg); });
    if (signed) { signed.key = signKey; showError(SIGN, ""); }
    drawSignWord();
    drawAgreed();
    return !!signed;
  }
  signTitle.addEventListener("input", function () { signed = null; drawSignWord(); drawInk(); });
  agreeBoxes.forEach(function (x) { x.addEventListener("change", function () { signed = null; showError(SIGN, ""); drawSignWord(); }); });
  shutButton(signNext, function () { return quote && mustSign() && !allAgreed(); }, function () { askTicks(shownBoxes(), function (msg) { showError(SIGN, msg); }); });

  /* ---------- step 6: payment ----------
     Left: the full amount or a deposit, the ways to pay, then the buttons for Apple Pay,
     Google Pay and PayPal. Right: the order summary. Amounts come from the
     server (quote.php), with sales tax for the address, and an order is only taken at the
     total shown here. Card numbers go into Stripe's own fields, and bank account numbers
     straight to Stripe.

     Everyone pays while booking, with two exceptions. Residential real estate can also be
     booked now and paid later: the last choice there, never chosen for the customer. And
     construction progress and web development can be ordered with "Pay Later – We Will
     Contact You": the first choice there, and nothing to pay until it was talked through.

     Before Stripe or PayPal is connected, the online ways say "Opens soon" and can't be
     used. On your own computer, or with ?preview=1 in the address, they show as they will
     look, for trying out: that preview sends nothing and takes no payment. */
  var reviewEl = $("[data-review]");
  var payMain = $("[data-pay-main]");
  var planGroup = $("[data-plan-group]");
  var planEl = $("[data-plan]");
  var planNote = $("[data-plan-note]");
  var expressEl = $("[data-express]");
  var walletsEl = $("[data-wallets]");
  var paypalBtn = $("[data-paypal]");
  var soonBtns = root.querySelectorAll("[data-soon-pay]");
  var expressNote = $("[data-express-note]");
  var payGroup = $("[data-pay-group]");
  var payEl = $("[data-pay]");
  var policyBoxes = [].slice.call(root.querySelectorAll("[data-policy]")); // asked for with every way to pay
  function policiesOk() { return policyBoxes.every(isTicked); }
  var submitBtn = $("[data-submit]");
  var barTotal = $("[data-bar-total]");
  var cardName = $("[data-card-name]");
  var taxNote = $("[data-tax-note]");
  var tickSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  var lockSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
  var arrowSvg = submitBtn.querySelector("svg").outerHTML;
  var copySvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5V5.5a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3"/></svg>';

  var quote = null;       // what the server says this order costs, in cents
  var quoteKey = "";
  var quoteError = "";
  var working = false;
  var pending = null;     // an order placed here whose payment isn't finished: {ref, token, secret, pi, amount, key}
  var dropping = null;
  var lastKey = "";
  var requestId = "";

  function post(path, body) {
    return api(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  }
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, function (c) {
      return (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16);
    });
  }

  function val(name) { return (form.elements[name] && form.elements[name].value.trim()) || ""; }

  // the same price lines as the server's, to show while its answer is on the way
  function priceLines() {
    var lines = [];
    var found = state.pkg ? findPackage(state.pkg) : null;
    if (found) {
      var size = found.cat.sizes.length ? state.size : null;
      var sizeLabel = size != null ? found.cat.sizes[size] : "";
      lines.push({ label: found.pkg.name + (sizeLabel ? ", " + sizeLabel : ""), cents: priceOf(found.pkg, size) });
      state.addons.forEach(function (id) {
        found.cat.addons.forEach(function (a) {
          if (a.id === id) lines.push({ label: a.name + (a.tiers && sizeLabel ? ", " + sizeLabel : ""), cents: priceOf(a, size) });
        });
      });
      var sum = lines.reduce(function (t, l) { return l.cents == null ? null : t == null ? t : t + l.cents; }, 0);
      if (state.coupon && sum) lines.push({ label: "Coupon " + state.coupon.code + ", " + state.coupon.percent + "% off", cents: -couponOff(sum) });
    } else lines.push({ label: state.name, cents: null });
    if (state.monthly && found && found.pkg.monthly != null) lines.push({ label: "Monthly maintenance, from " + money(found.pkg.monthly) + " a month", cents: 0, say: "Starts when your site is live" });
    return lines;
  }

  function orderBody() {
    var body = {
      service: state.service, package: state.pkg, size: state.size, addons: state.addons,
      date: state.timed ? state.date : "", time: state.timed ? state.time : "",
      name: val("name"), company: val("company"), email: val("email"), phone: val("phone"),
      street: val("street"), unit: val("unit"), city: val("city"), state: val("state"), zip: val("zip"),
      details: val("details"), website: val("website")
    };
    if (state.coupon) body.coupon = state.coupon.code;
    if (isWeb()) {
      body.monthly = state.monthly;
      body.web = { meeting: state.meeting, site: val("site"), like: val("like") };
    }
    return body;
  }

  /* ---- what is due ---- */
  function priced() { return !!(quote && quote.total > 0); }
  // what an online payment takes now, whichever way is chosen
  function charge() { return !priced() ? null : state.plan === "deposit" ? quote.deposit : quote.total; }
  function billed() { return state.payment === "paylater" || state.payment === "contact"; } // nothing today
  function dueNow() { return !quote || quote.total == null ? null : billed() ? 0 : charge(); }
  function online() {
    var p = catalog.payments;
    return p.card || p.ach || p.paypal;
  }
  // the preview before anything is connected: on a computer of your own, or with ?preview=1
  var here = /^(localhost|127\.0\.0\.1|\[::1\]|)$/.test(window.location.hostname);
  var previewOn = params.has("preview") ? params.get("preview") !== "0" : here;
  function preview() { return previewOn && !online(); }
  // opened with ?preview=1, also on the live site: nothing at all is sent, not even an order to pay later
  function lookOnly() { return preview() && params.get("preview") === "1"; }

  // can this service be paid for here today? If not, the page says so with the packages, not at the end
  function canPay() { return !!online() || preview() || laterOn() || contactOn(); }

  function loadQuote() {
    var body = orderBody();
    var key = JSON.stringify(body);
    if (quote && key === quoteKey) { drawPayment(); return Promise.resolve(); }
    quote = null;
    quoteKey = key;
    quoteError = "";
    drawPayment();
    return post("quote.php", body).then(function (d) {
      if (quoteKey !== key) return;
      if (d.quote.coupon && !d.quote.coupon.ok) { // it can't be used after all: back to where it was typed
        state.coupon = null;
        quoteKey = "";
        drawTotals();
        sayCoupon(d.quote.coupon.error);
        go(3);
        return;
      }
      if (d.quote.total == null) { quoteError = "This order needs a custom quote. Please schedule a discovery call."; quoteKey = ""; return drawPayment(); }
      quote = d.quote;
      drawPayment();
      if (step === PAY) say("Current total " + money(quote.total));
    }).catch(function (err) {
      if (quoteKey !== key) return;
      quoteError = err.message;
      quoteKey = "";
      drawPayment();
    });
  }

  function drawPayment() {
    drawSheet();
    if (!cardName.value) cardName.value = val("name");
    if (!bankName.value) bankName.value = val("name");
    $("[data-preview]").hidden = !preview();
    if (lookOnly()) $("[data-preview-note]").textContent = "Try every way to pay. No payment is taken here and no order is placed.";
    if (!laterCompany.value) laterCompany.value = val("company");
    drawReadFirst();
    drawSummary();
    drawPlan();
    drawWays();
  }

  // documents to read before ordering, set on the admin's Documents page for each service
  function drawReadFirst() {
    var box = $("[data-read-first]");
    var docs = (catalog.requirements || []).filter(function (d) { return (!d.services.length && !isWeb()) || d.services.indexOf(state.service) > -1; });
    box.hidden = !docs.length;
    box.innerHTML = docs.length ? "Please also read " + docs.map(function (d) {
      return '<a class="text-link" href="' + esc(/^(https?:|assets\/)/.test(d.url) ? d.url : "resources.html") + '">' + esc(d.title) + "</a>";
    }).join(docs.length > 2 ? ", " : " and ") + " before you order." : "";
  }

  // on phones and tablets the summary comes first, so its details stay folded until asked for
  var sumOpen = false;
  reviewEl.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-sum-toggle]");
    if (!btn) return;
    sumOpen = !sumOpen;
    reviewEl.classList.toggle("is-open", sumOpen);
    btn.setAttribute("aria-expanded", String(sumOpen));
    btn.textContent = sumOpen ? "Hide details" : "Show details";
  });

  function howWeMeet() { return state.meeting === "video" ? "Video call" : "Phone call"; }

  function drawSummary() {
    var found = state.pkg ? findPackage(state.pkg) : null;
    var address = [val("street") + (val("unit") ? ", " + val("unit") : ""), val("city"), val("state") + " " + val("zip")].join(", ");
    var rows = [
      state.timed ? [isWeb() ? "First meeting" : "Date and time", state.date && state.time ? niceDate(state.date) + "\n" + niceTime(state.time) + " Eastern Time" + (isWeb() ? "\n" + howWeMeet() : "") : "", TIME]
        : isWeb() ? ["First meeting", howWeMeet() + "\nWe contact you to plan it", 3] : ["Timeline", "We contact you to discuss it", null],
      [isWeb() ? "Business address" : "Address", address, 3],
      ["Contact", [val("name"), val("company"), val("email"), val("phone")].filter(Boolean).join("\n"), 3]
    ];
    var html = '<div class="sum-head"><h3>Order summary</h3><button type="button" class="review-edit sum-toggle" data-sum-toggle aria-expanded="' + sumOpen + '" aria-controls="sum-more">' + (sumOpen ? "Hide details" : "Show details") + '</button></div><div class="sum-plan"><div><p class="sum-service">' + esc(state.name) + '</p><p class="sum-package">' +
      esc(found ? found.pkg.name + (found.cat.sizes.length && state.size != null ? ", " + found.cat.sizes[state.size] : "") : "") +
      '</p></div><button type="button" class="review-edit" data-step-to="1">Change<span class="visually-hidden"> package</span></button></div><div class="sum-more" id="sum-more"><dl class="sum-facts">';
    rows.forEach(function (r) {
      html += "<div><dt>" + r[0] + "</dt><dd>" + esc(r[1]) + "</dd>" + (r[2] == null ? "" : '<button type="button" class="review-edit" data-step-to="' + r[2] + '">Edit<span class="visually-hidden"> ' + r[0].toLowerCase() + "</span></button>") + "</div>";
    });
    html += '</dl><dl class="review-price">';
    var lines = quote ? quote.lines : priceLines();
    lines.forEach(function (l) {
      html += "<div><dt>" + esc(l.label) + "</dt><dd>" + (l.cents == null ? '<span class="tbc">Custom quote</span>' : l.say ? '<span class="tbc is-say">' + esc(l.say) + "</span>" : money(l.cents)) + "</dd></div>";
    });
    if (quote && quote.tax > 0) html += "<div><dt>Sales tax</dt><dd>" + money(quote.tax) + "</dd></div>";
    html += '</dl></div><dl class="review-price sum-total"><div class="review-total"><dt>Current total</dt><dd>' + (quote ? money(quote.total) : quoteError ? "Not loaded" : '<span class="tbc">Adding it up</span>') + "</dd></div></dl>";
    html += '<div class="sum-due" data-sum-due hidden></div>';
    if (found && found.pkg.starting) html += '<p class="review-note">We confirm the final price after your first meeting.</p>';
    if (quoteError) html += '<p class="review-note" role="alert">' + esc(quoteError) + ' <button type="button" class="review-edit" data-requote>Try again</button></p>';
    reviewEl.innerHTML = html;
    reviewEl.classList.toggle("is-open", sumOpen);
    bindStepLinks(reviewEl);
    var again = reviewEl.querySelector("[data-requote]");
    if (again) again.addEventListener("click", loadQuote);
  }

  function restWhen() { return isWeb() ? " before your site goes live" : " before we deliver your media"; }
  function drawDue() {
    var due = $("[data-sum-due]");
    if (!due) return; // the summary isn't drawn yet
    var now = dueNow();
    due.hidden = now == null;
    if (now != null) {
      var rest = state.payment === "contact" ? "We contact you to discuss payment."
        : state.payment === "paylater" ? money(quote.total) + " on your invoice, due by " + laterDay()
        : state.plan === "deposit" ? money(quote.total - quote.deposit) + restWhen() : "";
      due.innerHTML = "<p><span>Due today</span><strong>" + money(now) + "</strong></p>" + (rest ? "<small>" + rest + "</small>" : "");
    }
    barTotal.textContent = now == null ? "" : money(now);
  }

  /* ---- the full amount or a deposit ---- */
  function drawPlan() {
    var show = priced() && quote.deposit > 0 && (online() || preview());
    planGroup.hidden = !show || state.payment === "contact"; // how much now is only a question when something is paid now
    if (!show) { if (quote) state.plan = "full"; return; }
    var pct = quote.deposit_percent;
    var rest = money(quote.total - quote.deposit);
    var opts = [
      ["full", "Pay in full", money(quote.total), "Nothing more to pay later"],
      ["deposit", "Pay a " + pct + "% deposit", money(quote.deposit), "Then " + rest + " before delivery"]
    ];
    if (isWeb()) opts = [["deposit", "Pay " + pct + "% to start", money(quote.deposit), "Then " + rest + " before your site goes live"], opts[0]];
    planEl.innerHTML = opts.map(function (o) {
      return '<label class="pay-method is-plan"><input type="radio" name="plan" value="' + o[0] + '"' + (state.plan === o[0] ? " checked" : "") + '><span class="pay-method-body">' +
        '<span class="pay-method-name">' + o[1] + '</span><span class="plan-price">' + o[2] + '</span><span class="pay-method-sub">' + o[3] + '</span><span class="pay-method-tick" aria-hidden="true">' + check + "</span></span></label>";
    }).join("");
    drawPlanNote();
  }
  function drawPlanNote() {
    var dep = state.plan === "deposit" && priced();
    planNote.hidden = !dep;
    if (dep && isWeb()) planNote.textContent = "We start your website once this is paid.";
    else if (dep) {
      planNote.innerHTML = "<strong>The " + quote.deposit_percent + "% deposit is not refundable.</strong> Pay the other " + money(quote.total - quote.deposit) + " before delivery.";
    }
  }
  planEl.addEventListener("change", function (e) {
    if (e.target.name !== "plan") return;
    state.plan = e.target.value;
    showError(PAY, "");
    drawPlanNote();
    drawWays();
    if (scanning()) dropPending().then(function (paid) { if (!paid) { drawPanels(); autoScan(); } }).catch(failed); // a code is for one amount
  });

  /* ---- the ways to pay: each one opens its own details under it ---- */
  var wayEls = payEl.querySelectorAll("[data-way]");
  var onHandheld = window.matchMedia("(pointer: coarse), (max-width: 700px)"); // a phone or a tablet
  var openWay = null; // the one whose details show: the chosen one, until it's closed again
  function ways() {
    var p = catalog.payments;
    var out = [];
    if (!quote) return out;
    if (contactOn()) out.push({ id: "contact", sub: "No payment today", tag: "$0 today" });
    var none = !online();   // nothing is connected yet
    var add = function (id, on, sub, tag, still) {
      if (!on && !none) return;
      var soon = none && !preview();
      out.push({ id: id, sub: sub, tag: soon ? "Opens soon" : tag, soon: soon ? still : "" });
    };
    add("card", p.card, "Visa, Mastercard, American Express, Discover", "Instant", "Card payments open soon.");
    add("ach", p.ach, "Pay from your US bank account", "No card needed", "Bank payments open soon.");
    // a code on the screen, scanned with a phone: no use to someone who is on the phone already
    if (!onHandheld.matches || state.payment === "scan") add("scan", p.scan, "Scan a code with your camera", "QR code", "Paying on your phone opens soon.");
    // PayPal is a button below; with nothing else connected it's a choice like the others
    if (p.paypal && !p.card && !p.ach) add("paypal", true, "Pay on PayPal's page", "Instant");
    if (laterOn() && state.plan !== "deposit") out.push({ id: "paylater", sub: "For realtors. Your invoice is due in " + p.paylater_days + " days", tag: "Optional" });
    return out;
  }
  // still a look at how it will be: these ways can be tried, and send nothing
  function trying(id) { return preview() && /^(card|ach|scan)$/.test(id); }
  function soonNote(id) { // why the chosen way can't be used yet, or ""
    var o = ways().filter(function (w) { return w.id === id; })[0];
    return (o && o.soon) || "";
  }

  function drawWays() {
    var opts = ways();
    payGroup.hidden = !opts.length;
    var wait = $("[data-pay-wait]");
    wait.hidden = canPay();
    if (!wait.hidden) wait.innerHTML = soonLine();
    if (opts.length && !opts.some(function (o) { return o.id === state.payment; })) {
      var first = opts[0]; // the first way to pay today; paying later is only ever the customer's own choice
      state.payment = first.soon || first.id === "paylater" ? null : first.id;
      openWay = state.payment;
      if (state.payment === "contact") planGroup.hidden = true;
    }
    each(wayEls, function (el) {
      var id = el.getAttribute("data-way");
      var o = opts.filter(function (w) { return w.id === id; })[0];
      el.hidden = !o;
      if (o) {
        el.querySelector("[data-way-sub]").textContent = o.sub;
        el.querySelector("[data-way-tag]").textContent = o.tag;
        el.classList.toggle("is-soon", !!o.soon);
      }
      var note = el.querySelector("[data-way-soon]");
      if (!note) return;
      var soon = !!(o && o.soon);
      note.hidden = !soon;
      note.textContent = soon ? o.soon : "";
      var shut = soon || (!priced() && !preview()); // nothing to fill in until there is something to pay
      each(el.querySelectorAll("[data-when-open]"), function (f) { f.hidden = shut; });
    });
    drawExpress();
    drawPanels();
  }

  function chooseWay(id) {
    var before = $(".pay-way.is-open");
    var swap = (state.payment === "contact") !== (id === "contact"); // paying now, or not
    state.payment = id;
    openWay = id;
    showError(PAY, "");
    told("");
    var at = $('[data-way="' + id + '"]');
    if (swap) { // the question above opens or closes: this way stays where it was
      var top = at.getBoundingClientRect().top;
      drawPlan();
      window.scrollBy({ top: at.getBoundingClientRect().top - top, behavior: "instant" });
      drawExpress();
    }
    keepInView(at, before);
    drawPanels();
    if (id === "scan") autoScan();
  }
  payEl.addEventListener("change", function (e) { if (e.target.name === "payment") chooseWay(e.target.value); });
  payEl.addEventListener("input", function () { told(""); });
  // the chosen one again: closes its details, or opens them
  payEl.addEventListener("click", function (e) {
    if (e.target.name !== "payment" || e.target.value !== state.payment) return;
    openWay = openWay === state.payment ? null : state.payment;
    drawPanels();
  });

  // details closing further up pull the page along: keep the way just chosen on screen
  function keepInView(el, closing) {
    var above = closing && closing !== el && closing.compareDocumentPosition(el) & 4 ? closing.querySelector("[data-pay-panel]").offsetHeight : 0;
    var top = el.getBoundingClientRect().top - above;
    if (top < 110) window.scrollBy({ top: top - 110, behavior: behavior });
  }

  function drawExpress() {
    var p = catalog.payments;
    if (state.payment === "contact") { expressEl.hidden = true; return; } // those buttons all pay now
    var none = !!quote && !online(); // stand-ins until Stripe and PayPal draw or take over their buttons
    var paypal = none || (priced() && p.paypal && (p.card || p.ach));
    var wallets = priced() && p.wallets;
    if (wallets) mountWallets();
    var any = wallets && groups.wallet && groups.wallet.any;
    each(soonBtns, function (b) { b.hidden = !none; });
    paypalBtn.hidden = !paypal;
    walletsEl.classList.toggle("is-empty", !any);
    // until the browser says which wallets it has, their holder is there but takes no room
    expressEl.hidden = !(paypal || wallets);
    expressEl.classList.toggle("is-empty", !(paypal || any));
    expressEl.classList.toggle("is-soon", none && !preview());
    expressNote.hidden = !(none && !preview());
    expressNote.textContent = "Apple Pay, Google Pay and PayPal open soon.";
  }

  function drawPanels() {
    var p = catalog.payments;
    each(wayEls, function (el) {
      var id = el.getAttribute("data-way");
      var open = id === openWay;
      el.classList.toggle("is-on", id === state.payment);
      el.classList.toggle("is-open", open);
      el.querySelector('input[name="payment"]').checked = id === state.payment;
      el.querySelector("[data-pay-panel]").inert = !open;
      drawFacts(id, el.querySelector("[data-way-facts]"));
    });
    var onPage = !!p.publishable_key;
    var open = priced() && online();
    if (open && state.payment === "card") {
      var panel = $('[data-pay-panel="card"]');
      var holder = panel.querySelector("[data-fields]");
      each(panel.querySelectorAll("[data-on-page]"), function (el) { el.hidden = !onPage; });
      if (onPage) mountFields("card", holder);
      else holder.innerHTML = '<p class="card-handoff">You pay on Stripe\'s secure page next, then come back here.</p>';
    }
    $("[data-card-sample]").hidden = !preview();
    if (open && state.payment === "ach" && onPage) getStripe().catch(function () {}); // so paying doesn't wait for it
    each(root.querySelectorAll("[data-test]"), function (el) {
      el.hidden = !(open && p.test_mode);
      el.textContent = el.closest("[data-pay-panel]").getAttribute("data-pay-panel") === "card"
        ? "Test mode: no real payment is taken. " + (p.card_verify ? "The card 4000 0000 0000 3220 shows the bank's check; 4242 4242 4242 4242 goes straight through." : "Use the card 4242 4242 4242 4242.") + " Any future date and any security code."
        : "Test mode: no real payment is taken. Use routing number 110000000 and account number 000123456789.";
    });
    drawBank();
    drawScan();
    if (quote) drawLaterNote();
    drawDue();
    updateSubmit();
  }

  // the same short facts on every way to pay: how much, and when
  function drawFacts(id, box) {
    if (!box) return;
    var p = catalog.payments;
    var rows = [];
    if (priced()) {
      if (id === "card") rows = [["You pay", money(charge())], ["When", "Today, with your order"]].concat(p.card_verify ? [["Bank check", "Your bank may send you a code"]] : []);
      if (id === "ach") rows = [["You pay", money(charge())], ["Service", state.name]];
      if (id === "scan") rows = [["You pay", money(charge())], ["When", "Today, on your phone"]].concat(p.card_verify ? [["Bank check", "Your bank may send you a code"]] : []);
      if (id === "paypal") rows = [["You pay", money(charge())], ["When", "Today, with your order"]];
      if (id === "paylater") rows = [["Due today", money(0)], ["Your invoice", money(quote.total)], ["Due by", laterDay()]];
      if (id === "contact") rows = [["Due today", money(0)], ["Order total", money(quote.total)]];
    }
    box.hidden = !rows.length;
    box.innerHTML = rows.map(function (r) { return "<div><dt>" + r[0] + "</dt><dd>" + esc(r[1]) + "</dd></div>"; }).join("");
  }

  /* ---- pay by bank ----
     The customer types the routing and account number. The routing number says which bank it
     is, from a list kept on this website, and that bank is shown to choose. Stripe's script
     sends the numbers straight to Stripe: they never reach our server, and are never kept in
     this browser. Stripe then sends the account 1 cent with a code. The payment starts once
     the customer enters that code. */
  var banks = null;       // {names, logos: how many of them have one, at: {routing number: name}}
  var banksAsked = null;
  var bank = "";          // the routing number of the bank that was chosen
  var routingEl = $("#f-bank-routing");
  var accountEl = $("#f-bank-account");
  var bankName = $("#f-bank-name");
  var bankType = $("#f-bank-type");
  var foundEl = $("[data-bank-found]");
  var mandateEl = $("[data-bank-mandate]");
  function digits(el) { return el.value.replace(/\D/g, ""); }
  function isRouting(n) { // the last digit checks the other eight
    return /^[0-3]\d{8}$/.test(n) && (3 * (+n[0] + +n[3] + +n[6]) + 7 * (+n[1] + +n[4] + +n[7]) + +n[2] + +n[5] + +n[8]) % 10 === 0;
  }
  function loadBanks() {
    if (banksAsked) return banksAsked;
    banksAsked = fetch("assets/js/banks.json?v=2d4fa0c7").then(function (r) { if (!r.ok) throw new Error("No list"); return r.json(); }).then(function (d) {
      var at = {}, n = 0;
      d.numbers.split(",").forEach(function (x) { // each is the step from the one before, and its name
        var p = x.split(" ");
        n += parseInt(p[0], 36);
        at[n] = parseInt(p[1], 36);
      });
      banks = { names: d.names, logos: d.logos, at: at };
      drawFound();
    }).catch(function () { banksAsked = null; }); // without the list the bank has no name here, and can still be paid from
    return banksAsked;
  }
  function bankOf(n) { // [name, number of its logo or -1]
    var i = banks ? banks.at[+n.slice(0, 8)] : undefined;
    return i === undefined ? ["Your bank", -1] : [banks.names[i], i < banks.logos ? i : -1];
  }
  var bankSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 9.5L12 4l9 5.5"/><path d="M5 10.5v7M9.5 10.5v7M14.5 10.5v7M19 10.5v7M3 20.5h18"/></svg>';
  function logoOf(i) { // one picture holds every logo, 8 in a row
    return i < 0 ? '<i class="bank-logo is-plain" aria-hidden="true">' + bankSvg + "</i>"
      : '<i class="bank-logo" aria-hidden="true" style="background-position:' + (i % 8) * 100 / 7 + "% " + Math.floor(i / 8) * 100 / 7 + '%"></i>';
  }
  function drawFound() {
    var n = digits(routingEl);
    if (bank && bank !== n) bank = "";
    var html = "";
    if (isRouting(n)) {
      var b = bankOf(n);
      html = '<label class="bank-tile"><input type="checkbox" value="' + n + '"' + (bank ? " checked" : "") + "><span>" + logoOf(b[1]) + "<b>" + esc(b[0]) + "<small>" + (bank ? "Chosen" : "Tap to choose") + '</small></b><span class="pay-method-tick" aria-hidden="true">' + tickSvg + "</span></span></label>";
    }
    if (foundEl.getAttribute("data-is") !== html) { foundEl.setAttribute("data-is", html); foundEl.innerHTML = html; }
    foundEl.classList.toggle("is-on", !!html);
    mandateEl.hidden = !bank;
    if (bank) {
      $("[data-bank-terms]").textContent = "By clicking Pay " + money(charge()) + ", you authorize Complete Drone Imagery LLC to debit the bank account specified above for any amount owed for charges arising from your use of Complete Drone Imagery LLC's services and/or purchase of products from Complete Drone Imagery LLC, pursuant to Complete Drone Imagery LLC's website and terms, until this authorization is revoked. You may amend or cancel this authorization at any time by providing notice to Complete Drone Imagery LLC with 30 (thirty) days notice.";
    }
  }
  function soonSession() { // the bank check may not be done before the session
    if (!state.timed || !state.date) return false;
    var d = state.date.split("-");
    return new Date(+d[0], d[1] - 1, +d[2]) - new Date() < 4 * 86400000;
  }
  function drawBank() {
    var on = preview() || (priced() && catalog.payments.ach && !!catalog.payments.publishable_key);
    $("[data-bank-pick]").hidden = !on;
    if (!on) return;
    if (state.payment === "ach") loadBanks();
    var soon = $("[data-bank-soon]");
    soon.hidden = !soonSession();
    soon.textContent = soon.hidden ? "" : "Your session is in a few days. Pay by card to book it right away.";
    drawFound();
  }
  function checkRouting(now) { // while typing: only once it's 9 digits and can't be right
    var n = digits(routingEl);
    var msg = isRouting(n) ? "" : n.length < 9 ? (now ? "Enter the 9 digits of your routing number." : "") : "This routing number isn't right. Check its 9 digits.";
    fieldError(routingEl, msg);
    return !msg;
  }
  function checkAccount() {
    var ok = /^\d{4,17}$/.test(digits(accountEl));
    fieldError(accountEl, ok ? "" : "Enter your account number, 4 to 17 digits.");
    return ok;
  }
  routingEl.addEventListener("input", function () { checkRouting(false); drawFound(); updateSubmit(); });
  routingEl.addEventListener("blur", function () { if (digits(routingEl)) checkRouting(true); });
  accountEl.addEventListener("input", function () { if (accountEl.getAttribute("aria-invalid")) checkAccount(); });
  foundEl.addEventListener("change", function (e) {
    bank = e.target.checked ? e.target.value : "";
    showError(PAY, "");
    drawFound();
    var box = foundEl.querySelector("input"); // drawn again: the keyboard stays where it was
    if (box) box.focus({ preventScroll: true });
    updateSubmit();
  });
  bankName.addEventListener("input", function () { if (bankName.getAttribute("aria-invalid")) checkBankName(); });
  function checkBankName() { // a bank debit needs a first and a last name
    var ok = /\S{2,}\s+(.*\s)?\S{2,}/.test(bankName.value.trim());
    fieldError(bankName, ok ? "" : bankName.getAttribute("data-msg"));
    return ok;
  }
  function checkBank() {
    var bad = [[checkAccount(), accountEl], [checkRouting(true), routingEl], [checkBankName(), bankName]].filter(function (x) { return !x[0]; })[0];
    if (bad) { bad[1].focus(); return false; }
    if (bank) return true;
    showError(PAY, "Choose your bank to continue.");
    bring(foundEl.querySelector("input"));
    return false;
  }
  function forgetBank() { // the numbers don't stay on the page once they are used
    routingEl.value = accountEl.value = bank = "";
    drawFound();
  }

  function payByBank() {
    var p = null;
    busy("Checking your details");
    getStripe().then(function () { return placeOrder("ach", true); }).then(function (placed) {
      p = placed;
      if (!p) return null;
      if (p.amount !== charge()) throw changedPrice();
      busy("Sending it to your bank");
      var type = bankType.value.split(" ");
      return stripe.confirmUsBankAccountPayment(p.secret, {
        payment_method: {
          billing_details: { name: bankName.value.trim(), email: val("email") },
          us_bank_account: { routing_number: digits(routingEl), account_number: digits(accountEl), account_holder_type: type[0], account_type: type[1] }
        }
      }).then(function (r) {
        if (r.error) throw r.error;
        var pi = r.paymentIntent;
        // almost always: 1 cent is on its way, and its code comes next
        if (/^(processing|succeeded)$/.test(pi.status) || (pi.next_action && pi.next_action.type === "verify_with_microdeposits")) { forgetBank(); return finish(p.ref, p.token, p.pi); }
        throw new Error("Your bank didn't accept this payment, and nothing was charged. Try another account, or choose another way to pay.");
      });
    }).catch(function (err) {
      if (err.payment_intent && (/^(succeeded|processing)$/.test(err.payment_intent.status) || (err.payment_intent.next_action || {}).type === "verify_with_microdeposits")) { forgetBank(); return finish(p.ref, p.token, p.pi); }
      failed(timedOut(err));
    });
  }

  /* ---- a QR code: the order is held, and the code opens it on a phone to pay there ---- */
  var SCAN_FOR = 30 * 60000; // as long as the server holds the time and Stripe's page is open
  var scanTimer = 0;
  var scanHeld = false; // it ran out, failed or was put away: the next code is asked for with the button
  function scanning() { return !!(pending && pending.link); }
  function drawScan() {
    var on = scanning(), code = $("[data-scan-code]"), wait = $("[data-scan-wait]");
    var text = on ? pending.link : preview() ? "https://completedroneimagery.com" : "";
    if (code.getAttribute("data-of") !== text) {
      code.setAttribute("data-of", text);
      code.innerHTML = text ? window.cdiQr(text) + (on ? "" : '<span class="scan-sample">Sample</span>') : "";
    }
    code.classList.toggle("is-empty", !text);
    if (!text) { // no code yet: what is left to do for it, or that it's on its way
      var ask = making ? '<p><span class="spin" aria-hidden="true"></span><br>Making your code</p>'
        : '<p>' + (policiesOk() ? "Your code is one press away." : "Tick the box below and your code appears here.") + '</p><button type="button" class="btn btn-black" data-scan-show>' + (policiesOk() ? "Show my QR code" : "Go to the box") + "</button>";
      if (code.innerHTML !== ask) code.innerHTML = ask;
    }
    wait.hidden = !(on || preview());
    if (on) wait.innerHTML = '<span class="spin" aria-hidden="true"></span> <span>Waiting for your payment of <strong>' + money(pending.amount) + "</strong>. " + (state.timed ? "We hold your time until " : "You can pay it until ") + esc(pending.until) + ".</span>";
    else wait.textContent = "This is a sample code. Yours is made for each order once the Stripe account is connected.";
    $("[data-scan-actions]").hidden = !on;
  }
  var making = false;
  function startScan() {
    busy("Making your QR code");
    making = true;
    drawScan();
    placeOrder("card", false, true).then(function (p) {
      making = false;
      if (!p) return;
      scanHeld = false;
      busy("");
      drawPanels();
      say("Your QR code is ready. Scan it with your phone to pay.");
      watchScan();
    }).catch(function (err) {
      making = false;
      scanHeld = true;
      failed(err);
      drawScan();
    });
  }
  // the code comes by itself once this way is chosen and the box is ticked
  function autoScan() {
    if (state.payment !== "scan" || scanHeld || scanning() || working || !priced() || !online() || soonNote("scan") || !policiesOk() || (mustSign() && !signed)) return;
    if (canOrder()) startScan();
  }
  $("[data-scan-code]").addEventListener("click", function (e) {
    if (!e.target.closest("[data-scan-show]")) return;
    if (!policiesOk()) return askPolicies();
    scanHeld = false;
    if (canOrder()) startScan();
  });
  // asks now and then whether the phone has paid
  function watchScan() {
    clearTimeout(scanTimer);
    if (!scanning()) return;
    var p = pending;
    scanTimer = setTimeout(function () {
      if (pending !== p) return;
      api("booking.php?ref=" + encodeURIComponent(p.ref) + "&t=" + encodeURIComponent(p.token)).then(function (d) {
        if (pending !== p || working) return watchScan();
        if (d.booking.status === "cancelled") {
          pending = null;
          keep(null);
          lastKey = "";
          scanHeld = true;
          drawPanels();
          return showError(PAY, "This QR code ran out, and nothing was charged. Make a new one, or choose another way to pay.");
        }
        if (!d.booking.can_pay) return finish(p.ref, p.token, "");
        watchScan();
      }, watchScan);
    }, document.hidden ? 15000 : 6000);
  }
  $("[data-scan-copy]").addEventListener("click", function (e) {
    if (!scanning()) return;
    var btn = e.currentTarget, link = pending.link;
    if (!navigator.clipboard) return window.prompt("Copy this:", link);
    navigator.clipboard.writeText(link).then(function () {
      btn.textContent = "Link copied";
      say("Link copied");
      setTimeout(function () { btn.textContent = "Copy the payment link"; }, 1800);
    }, function () { window.prompt("Copy this:", link); });
  });
  $("[data-scan-stop]").addEventListener("click", function () {
    busy("Closing your code");
    dropPending().then(function (paid) {
      if (paid) return;
      busy("");
      scanHeld = true;
      drawPanels();
      $('input[name="payment"]:checked').focus({ preventScroll: true });
    }).catch(failed);
  });

  /* ---- the preview: the card form checks what is typed, like the real one, and sends nothing ---- */
  var sCard = $("#s-card"), sExp = $("#s-exp"), sCvc = $("#s-cvc"), sZip = $("#s-zip"), sCountry = $("#s-country"), brandEl = $("[data-card-brand]");
  var CARDS = [["American Express", /^3[47]/, [15], 4], ["Visa", /^4/, [13, 16, 19], 3], ["Mastercard", /^(5[1-5]|2[2-7])/, [16], 3], ["Discover", /^(6011|64[4-9]|65)/, [16, 19], 3]];
  function digits(el) { return el.value.replace(/\D/g, ""); }
  function cardKind() { var n = digits(sCard); return CARDS.filter(function (c) { return c[1].test(n); })[0] || null; }
  // puts the spaces in while typing, and leaves the cursor after the same digit
  function reshape(el, shape) {
    var before = el.value.slice(0, el.selectionStart).replace(/\D/g, "").length;
    var v = shape(digits(el)), at = 0;
    if (v === el.value) return;
    el.value = v;
    for (var seen = 0; at < v.length && seen < before; at++) if (/\d/.test(v[at])) seen++;
    el.setSelectionRange(at === v.length || seen < before ? v.length : at, at === v.length || seen < before ? v.length : at);
  }
  sCard.addEventListener("input", function () {
    var kind = cardKind(), amex = kind && kind[0] === "American Express";
    reshape(sCard, function (n) { return amex ? n.slice(0, 15).replace(/^(\d{4})(\d{1,6})?(\d{1,5})?$/, function (m, a, b, c) { return [a, b, c].filter(Boolean).join(" "); }) : n.slice(0, 19).replace(/(\d{4})(?=\d)/g, "$1 "); });
    brandEl.textContent = kind ? kind[0] : "";
    if (sCard.getAttribute("aria-invalid")) fieldError(sCard, "");
  });
  sExp.addEventListener("input", function (e) {
    var gone = /^delete/.test(e.inputType || "");
    reshape(sExp, function (n) {
      if (/^[2-9]/.test(n)) n = "0" + n;
      n = n.slice(0, 4);
      return n.length > 2 ? n.slice(0, 2) + " / " + n.slice(2) : n.length === 2 && !gone ? n + " / " : n;
    });
    if (!gone && digits(sExp).length <= 2) sExp.setSelectionRange(sExp.value.length, sExp.value.length);
    if (sExp.getAttribute("aria-invalid")) fieldError(sExp, "");
  });
  sCvc.addEventListener("input", function () { reshape(sCvc, function (n) { return n.slice(0, 4); }); fieldError(sCvc, ""); });
  sZip.addEventListener("input", function () { fieldError(sZip, ""); });
  sCountry.addEventListener("change", function () {
    var us = sCountry.selectedIndex === 0;
    $("[data-zip-label]").textContent = us ? "ZIP code" : "Postal code";
    sZip.placeholder = us ? "Billing ZIP" : "Billing postal code";
    fieldError(sZip, "");
  });
  function checkSample() {
    var n = digits(sCard), kind = cardKind(), sum = 0;
    for (var i = 0; i < n.length; i++) { var d = +n[n.length - 1 - i] * (i % 2 ? 2 : 1); sum += d > 9 ? d - 9 : d; }
    var e = digits(sExp), month = +e.slice(0, 2), today = new Date();
    var late = (2000 + +e.slice(2)) * 12 + month < today.getFullYear() * 12 + today.getMonth() + 1;
    var bad = [
      [cardName, cardName.value.trim() ? "" : cardName.getAttribute("data-msg")],
      [sCard, !n ? "Enter your card number." : !kind || kind[2].indexOf(n.length) < 0 ? "Your card number is incomplete." : sum % 10 ? "Your card number isn't right. Check it and try again." : ""],
      [sExp, e.length < 4 ? "Enter the month and year on the card." : month < 1 || month > 12 ? "The month is 01 to 12." : late ? "This card has expired." : ""],
      [sCvc, digits(sCvc).length < (kind ? kind[3] : 3) ? "Enter the " + (kind ? kind[3] : 3) + " digit code on the card." : ""],
      [sZip, sCountry.selectedIndex === 0 ? (/^\d{5}(-\d{4})?$/.test(sZip.value.trim()) ? "" : "Enter a 5 digit ZIP code.") : (sZip.value.trim() ? "" : "Enter your postal code.")]
    ].filter(function (f) { fieldError(f[0], f[1]); return f[1]; });
    if (bad.length) bad[0][0].focus();
    return !bad.length;
  }
  var tellEl = $("[data-told]");
  function told(msg) { tellEl.hidden = !msg; tellEl.textContent = msg; }
  function tryOut(way) {
    if (way === "card" && !checkSample()) return;
    if (way === "ach" && !checkBank()) return;
    told({
      card: "The card form is filled in correctly.",
      ach: "Your bank details are filled in correctly.",
      scan: "Your order's own QR code appears here, and this page waits for the payment.",
      paypal: "PayPal's secure page opens here.",
      paylater: "Your time is booked here, and your invoice is emailed with " + catalog.payments.paylater_days + " days to pay.",
      contact: "Your order is placed here, and we contact you."
    }[way] || way + " opens here on phones and browsers that have it.");
    tellEl.textContent += " This is a preview: no payment was taken and no order was placed.";
  }

  /* ---- book now, pay later: an invoice in the brokerage's name ---- */
  var laterCompany = $("#f-later-company");
  function laterDay() { // counted from today in Florida, like the invoice
    var due = new Date(new Date().toLocaleString("en-US", { timeZone: "America/New_York" }));
    due.setDate(due.getDate() + catalog.payments.paylater_days);
    return due.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  }
  function drawLaterNote() {
    $("[data-later-note]").textContent = "Booked right away. We email your invoice" + (online() || preview() ? " with a link to pay." : ".");
  }
  function checkLater() {
    var none = !laterCompany.value.trim();
    fieldError(laterCompany, none ? laterCompany.getAttribute("data-msg") : "");
    if (none) laterCompany.focus();
    return !none;
  }
  laterCompany.addEventListener("input", function () { if (laterCompany.value.trim()) fieldError(laterCompany, ""); });

  /* ---- nothing is connected yet: the business takes the payment itself ---- */

  /* ---- Stripe's own fields, styled like the rest of the form ---- */
  var stripeJs = null;
  var stripe = null;
  var groups = {}; // card and wallet: {els, amount, ready, any}
  function loadStripe() {
    if (stripeJs) return stripeJs;
    stripeJs = new Promise(function (resolve, reject) {
      if (window.Stripe) return resolve(window.Stripe);
      var tag = document.createElement("script");
      tag.src = "https://js.stripe.com/v3/";
      tag.onload = function () { if (window.Stripe) resolve(window.Stripe); else reject(new Error()); };
      tag.onerror = function () { reject(new Error()); };
      document.head.appendChild(tag);
    }).catch(function () {
      stripeJs = null;
      throw new Error("The secure payment form didn't load. Check your connection and try again, or choose another way to pay.");
    });
    return stripeJs;
  }

  function getStripe() {
    return loadStripe().then(function (Stripe) { return stripe || (stripe = Stripe(catalog.payments.publishable_key)); });
  }

  var appearance = {
    theme: "stripe",
    variables: {
      colorPrimary: "#0d0d0d",
      colorBackground: "#ffffff",
      colorText: "#0d0d0d",
      colorTextSecondary: "#5e5e5e",
      colorTextPlaceholder: "#6f6f6f",
      colorDanger: "#b3261e",
      fontFamily: "Archivo, system-ui, sans-serif",
      fontSizeBase: "16px",
      borderRadius: "14px",
      spacingUnit: "5px"
    },
    rules: {
      ".Label": { color: "#0d0d0d", fontWeight: "600", fontSize: "15px", marginBottom: "7px" },
      ".Input": { border: "1.5px solid #bdbdbd", backgroundColor: "#ffffff", boxShadow: "none", padding: "14px 16px" },
      ".Input:hover": { borderColor: "#7a7a7a" },
      ".Input:focus": { borderColor: "#0d0d0d", backgroundColor: "#ffffff", boxShadow: "0 0 0 4px rgba(0, 0, 0, 0.1)" },
      ".Input--invalid": { borderColor: "#b3261e", boxShadow: "none" },
      ".Error": { color: "#b3261e", fontWeight: "600", fontSize: "14px" }
    }
  };

  // one Stripe form per way to pay; later calls only keep its amount right
  function stripeGroup(kind, make, broken) {
    var g = groups[kind];
    var amount = charge();
    if (!amount) return;
    if (g) {
      if (g.els && g.amount !== amount) { g.els.update({ amount: amount }); g.amount = amount; }
      return;
    }
    g = groups[kind] = { els: null, amount: amount, ready: false, any: false };
    getStripe().then(function () {
      g.amount = charge() || amount;
      var o = {
        mode: "payment", amount: g.amount, currency: "usd", paymentMethodTypes: ["card"], appearance: appearance,
        fonts: [{ cssSrc: "https://fonts.googleapis.com/css2?family=Archivo:wght@400;500;600;700&display=swap" }]
      };
      g.els = stripe.elements(o);
      make(g);
    }).catch(function (err) { delete groups[kind]; broken(err.message); });
  }

  function mountFields(kind, holder) {
    var broken = function (msg) {
      delete groups[kind];
      holder.removeAttribute("aria-busy");
      holder.innerHTML = '<p class="group-error" role="alert">' + esc(msg || "The secure payment form didn't load.") + ' <button type="button" class="review-edit" data-refields>Try again</button></p>';
      holder.querySelector("[data-refields]").addEventListener("click", function () { drawPanels(); });
    };
    if (!groups[kind] && charge()) {
      holder.setAttribute("aria-busy", "true");
      holder.innerHTML = '<p class="card-loading">Loading the secure card form</p>';
    }
    stripeGroup(kind, function (g) {
      var el = g.els.create("payment", {
        layout: "tabs",
        wallets: { applePay: "never", googlePay: "never", link: "never" }, // they have their own buttons above
        defaultValues: { billingDetails: { name: cardName.value.trim() || val("name"), email: val("email"), address: { country: "US" } } }
      });
      var box = document.createElement("div");
      holder.appendChild(box);
      el.on("ready", function () {
        g.ready = true;
        holder.removeAttribute("aria-busy");
        var wait = holder.querySelector(".card-loading");
        if (wait) wait.remove();
      });
      el.on("change", function () { showError(PAY, ""); });
      el.on("loaderror", function () { broken("The secure payment form didn't load."); });
      el.mount(box);
    }, broken);
  }

  // Apple Pay and Google Pay, drawn by Stripe in every browser that can use them, also
  // when the customer still has to sign in to theirs
  function mountWallets() {
    stripeGroup("wallet", function (g) {
      var el = g.els.create("expressCheckout", {
        buttonHeight: 52,
        buttonTheme: { applePay: "white", googlePay: "white" },
        buttonType: { applePay: "plain", googlePay: "plain" },
        layout: { maxColumns: 2, maxRows: 2 },
        paymentMethods: { applePay: "always", googlePay: "always", link: "never", amazonPay: "never", paypal: "never" }
      });
      el.on("ready", function (e) {
        var m = e.availablePaymentMethods;
        g.any = !!(m && (m.applePay || m.googlePay));
        drawExpress();
      });
      el.on("click", function (e) {
        if (canOrder()) e.resolve({});
        else if (e.reject) e.reject();
      });
      el.on("confirm", function (e) { payOnPage("wallet", e); });
      el.on("loaderror", function () { g.any = false; drawExpress(); });
      el.mount(walletsEl);
    }, function () {});
  }

  /* ---- placing the order ---- */
  function updateSubmit() {
    if (working) return;
    var now = charge();
    var way = state.payment;
    var onPage = !!catalog.payments.publishable_key;
    submitBtn.disabled = !quote || !way || !policiesOk(); // opens once both boxes are ticked
    var words = "Place order";
    var bankPay = way === "ach" && priced() && !soonNote(way) && (onPage || preview());
    if (!quote && !quoteError) words = "Adding up your total";
    else if (soonNote(way) || !priced()) words = "Place order";
    else if (way === "scan") words = scanning() ? "Waiting for your payment" : "Show my QR code";
    else if (bankPay) words = "Pay " + money(now) + (state.plan === "deposit" && !isWeb() ? " deposit" : "");
    else if ((way === "card" || way === "ach") && !onPage && !preview()) words = "Continue to secure payment";
    else if (way === "card") words = "Pay " + money(now) + (state.plan === "deposit" && !isWeb() ? " deposit" : "");
    else if (way === "paypal") words = "Pay " + money(now) + " with PayPal";
    else if (way === "paylater") words = "Book now, pay later";
    if (way === "scan" && scanning()) submitBtn.disabled = true;
    submitBtn.innerHTML = /^Pay /.test(words) && way !== "paypal" ? lockSvg + " " + words : esc(words) + " " + arrowSvg;
  }

  function busy(label) {
    working = !!label;
    each(payMain.querySelectorAll("[data-lock]"), function (el) { el.inert = working; });
    submitBtn.setAttribute("aria-busy", String(working));
    if (label) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span class="spin" aria-hidden="true"></span> ' + esc(label);
      say(label);
    } else updateSubmit();
  }

  // an unfinished order is remembered for this tab, so coming back frees its time
  function keep(p) {
    try {
      if (p) sessionStorage.setItem("cdi-open-order", JSON.stringify({ ref: p.ref, token: p.token }));
      else sessionStorage.removeItem("cdi-open-order");
    } catch (e) { /* storage is off: the hold runs out by itself */ }
  }

  function finish(ref, token, paid) {
    drop(DRAFT);
    pending = null;
    clearTimeout(scanTimer);
    keep(null);
    working = false;
    history.replaceState(null, "", "order.html?booking=" + encodeURIComponent(ref) + "&t=" + encodeURIComponent(token) + (paid ? "&paid=" + encodeURIComponent(paid) : ""));
    params = new URLSearchParams(window.location.search);
    showDone(ref, token);
  }

  function changedPrice() { // never charge an amount that isn't on the screen
    var err = new Error("The amount to pay changed. Check it, then pay again.");
    err.code = "price_changed";
    return err;
  }
  // its hold ran out before it was paid: the next try places the order again
  function timedOut(err) {
    if (err.code !== "payment_intent_unexpected_state") return err;
    pending = null;
    keep(null);
    lastKey = "";
    return new Error("This payment timed out before it was finished. Nothing was charged. Please try again.");
  }

  function failed(err) {
    busy("");
    var text = err.message || "Something went wrong. Please try again.";
    // the bank said no: Stripe gives the reason, this adds what to do next
    if (err.code === "payment_intent_authentication_failure") text = "Your bank's security check wasn't finished. Nothing was charged. Try again, or choose another way to pay.";
    else if (err.type === "card_error") text += " Nothing was charged. Try another card, or choose another way to pay.";
    showError(PAY, text);
    if (err.code === "price_changed") {
      // look at the new prices first
      quote = null;
      quoteKey = "";
      api("catalog.php").then(function (d) { catalog = d; }).catch(function () {}).then(loadQuote).then(function () {
        if (!quote) return;
        // the amount is part of the agreement, so a new one is signed again
        if (step === PAY && mustSign() && !signed) { go(SIGN); showError(SIGN, "The total changed to " + money(quote.total) + ". Check it, then sign the agreement again."); }
      });
    }
    // a time that was just taken: reload the open times
    if (err.status === 422 && /time/i.test(err.message)) { var m = month; monthCache = {}; month = null; if (m) showMonth(m); }
  }

  // Cancels an unpaid order made here, when it's changed or paid another way. True when it
  // turns out to be paid already.
  function dropPending() {
    if (dropping) return dropping;
    if (!pending) return Promise.resolve(false);
    var p = pending;
    dropping = post("pay.php", { ref: p.ref, t: p.token, method: "release" }).then(function (res) {
      dropping = null;
      pending = null;
      keep(null);
      if (res.paid) finish(p.ref, p.token, p.pi);
      return !!res.paid;
    }, function (err) {
      dropping = null;
      if (err.status === 404) { pending = null; keep(null); return false; }
      if (err.status === 409) { finish(p.ref, p.token, p.pi); return true; }
      throw err;
    });
    return dropping;
  }

  // Saves the order. The same order sent twice (a double click, a lost connection) carries
  // the same request_id, so it's made once.
  function placeOrder(way, inPage, scan) {
    var body = orderBody();
    body.payment = way;
    body.plan = way === "paylater" || way === "contact" ? "full" : state.plan;
    body.expect = quote.total;
    body.in_page = inPage;
    if (scan) body.scan = true;
    body.policies = {};
    policyBoxes.forEach(function (x) { body.policies[x.getAttribute("data-policy")] = x.checked; });
    // the signature, with the company name it was signed under (a brokerage can be added after)
    if (signed) body.sign = { image: signed.image, way: signed.way, title: signed.title, agree: signed.agree, company: body.company };
    if (way === "paylater") body.company = laterCompany.value.trim();
    var key = JSON.stringify(body);
    if (pending && pending.key === key && (pending.secret || pending.link)) return Promise.resolve(pending);
    return dropPending().then(function (paid) {
      if (paid) return null;
      if (key !== lastKey) { lastKey = key; requestId = uuid(); }
      body.request_id = requestId;
      busy(scan ? "Making your QR code" : way === "paylater" || way === "contact" || !priced() || !state.timed ? "Placing your order" : "Holding your time");
      return post("book.php", body).then(function (res) {
        var p = { ref: res.ref, token: res.token, secret: res.client_secret, pi: res.client_secret ? res.client_secret.split("_secret_")[0] : "", amount: res.amount, key: key };
        if (res.redirect) {
          pending = p;
          keep(p);
          busy(way === "paypal" ? "Opening PayPal" : "Opening secure payment");
          window.location.href = res.redirect;
          return null;
        }
        if (!res.client_secret && !res.link) { finish(p.ref, p.token, ""); return null; }
        if (res.link) {
          p.link = res.link;
          p.amount = charge();
          p.until = new Date(Date.now() + SCAN_FOR).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
        }
        pending = p;
        keep(p);
        return p;
      });
    });
  }

  function payOnPage(kind, walletEvent) {
    var g = groups[kind];
    busy("Checking your details");
    g.els.submit().then(function (r) {
      if (r.error) throw r.error;
      return placeOrder("card", true);
    }).then(function (p) {
      if (!p) return null;
      if (p.amount !== g.amount) throw changedPrice();
      busy("Paying " + money(p.amount));
      var url = new URL("order.html", window.location.href);
      url.search = "?booking=" + encodeURIComponent(p.ref) + "&t=" + encodeURIComponent(p.token) + "&paid=" + encodeURIComponent(p.pi);
      var confirm = { return_url: url.href };
      if (kind === "card") confirm.payment_method_data = { billing_details: { name: cardName.value.trim(), email: val("email"), phone: val("phone") } };
      return stripe.confirmPayment({ elements: g.els, clientSecret: p.secret, redirect: "if_required", confirmParams: confirm }).then(function (result) {
        if (!result.error) return finish(p.ref, p.token, p.pi);
        var done = result.error.payment_intent && /^(succeeded|processing)$/.test(result.error.payment_intent.status);
        if (done) return finish(p.ref, p.token, p.pi); // it had gone through already
        throw timedOut(result.error);
      });
    }).catch(function (err) {
      if (walletEvent && walletEvent.paymentFailed) walletEvent.paymentFailed({ reason: "fail" });
      failed(err);
    });
  }

  function askPolicies() { askTicks(policyBoxes, function (msg) { showError(PAY, msg); }); }
  policyBoxes.forEach(function (x) { x.addEventListener("change", function () { if (policiesOk()) showError(PAY, ""); updateSubmit(); drawScan(); autoScan(); }); });
  shutButton(submitBtn, function () { return quote && !working && !policiesOk(); }, askPolicies);

  // everything filled in and agreed to
  function canOrder() {
    if (working) return false;
    if (!checkPackage()) { go(1); return false; }
    if (!checkTime()) { go(TIME); return false; }
    if (!checkDetails()) { go(3); return false; }
    if (!quote) { showError(PAY, quoteError || "Your total is still loading. Try again in a moment."); return false; }
    if (mustSign() && !signed) { go(SIGN); showError(SIGN, "Sign the agreement first."); return false; }
    if (!policiesOk()) { askPolicies(); return false; } // Apple Pay, Google Pay and PayPal have their own buttons
    showError(PAY, "");
    return true;
  }

  function goElsewhere(way) { // PayPal's page, or Stripe's page when the site has no publishable key
    busy(way === "paypal" ? "Opening PayPal" : "Placing your order");
    placeOrder(way, false).catch(failed);
  }
  function soonExpress(name) { // before they're connected: say so, or show how it goes on
    if (!preview()) { expressNote.textContent = name + " isn't open yet. Choose another way to pay."; return true; }
    if (canOrder()) tryOut(name === "PayPal" ? "paypal" : name);
    return true;
  }
  paypalBtn.addEventListener("click", function () {
    if (!online()) return soonExpress("PayPal");
    if (canOrder()) goElsewhere("paypal");
  });
  each(soonBtns, function (b) { b.addEventListener("click", function () { soonExpress(b.getAttribute("data-soon-pay")); }); });

  submitBtn.addEventListener("click", function () {
    var way = state.payment;
    var soon = soonNote(way);
    if (soon) return showError(PAY, soon);
    if (!canOrder()) return;
    if (!way) return showError(PAY, "Choose how you'd like to pay.");
    if (openWay !== way) { openWay = way; drawPanels(); } // what's still missing may be inside
    if (trying(way)) return tryOut(way);
    if (priced() && way === "scan") return startScan();
    if (priced() && catalog.payments.publishable_key && way === "ach") { if (checkBank()) payByBank(); return; }
    if (priced() && catalog.payments.publishable_key && way === "card") {
      if (!groups.card || !groups.card.ready) return showError(PAY, "The secure payment form is still loading. Try again in a moment.");
      fieldError(cardName, cardName.value.trim() ? "" : cardName.getAttribute("data-msg"));
      if (!cardName.value.trim()) return cardName.focus();
      return payOnPage("card");
    }
    if (way === "paylater" && !checkLater()) return;
    if (lookOnly()) return tryOut(way);
    goElsewhere(way);
  });

  // back from PayPal or Stripe's page with the browser's back button
  window.addEventListener("pageshow", function (e) { if (e.persisted && working) busy(""); });

  // a "Copy" button beside each bank detail
  function detailRows(rows) {
    return '<dl class="bank-details">' + rows.map(function (r) {
      return "<div><dt>" + esc(r[0]) + '</dt><dd><span class="bank-value">' + esc(r[1]) + '</span><button type="button" class="bank-copy" data-copy="' + esc(r[1]) + '">' + copySvg +
        '<span class="visually-hidden">Copy ' + esc(r[0].toLowerCase()) + "</span></button></dd></div>";
    }).join("") + "</dl>";
  }
  wizard.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-copy]");
    if (!btn) return;
    var text = btn.getAttribute("data-copy");
    if (!navigator.clipboard) return window.prompt("Copy this:", text);
    navigator.clipboard.writeText(text).then(function () {
      btn.classList.add("is-copied");
      say("Copied");
      setTimeout(function () { btn.classList.remove("is-copied"); }, 1600);
    }, function () { window.prompt("Copy this:", text); });
  });

  /* ---------- buttons ---------- */
  function bindStepLinks(scope) {
    each(scope.querySelectorAll("[data-step-to]"), function (btn) {
      btn.addEventListener("click", function () {
        var to = Number(btn.getAttribute("data-step-to"));
        if (to <= reached) go(to);
      });
    });
  }
  bindStepLinks(document);

  each(root.querySelectorAll("[data-back]"), function (btn) {
    btn.addEventListener("click", function () { go(step - 1); });
  });

  each(root.querySelectorAll("[data-next]"), function (btn) {
    btn.addEventListener("click", function () {
      if (step === 1 && !checkPackage()) return;
      if (step === TIME && !checkTime()) return;
      if (step === 3) {
        if (!checkDetails()) return;
        applyCoupon().then(function (ok) {
          if (step !== 3) return;
          if (ok) go(4);
          else bringUp(couponSays);
        });
        return;
      }
      if (step === SIGN && !checkSign()) return;
      go(step + 1);
    });
  });

  /* ---------- after ordering: the confirmation, and paying what is still owed ---------- */
  function showDone(ref, token) {
    progress.hidden = true;
    root.hidden = true;
    doneEl.hidden = false;
    place("done");
    document.documentElement.classList.remove("has-pay-bar");
    wizard.setAttribute("data-drone-away", "on");
    var title = doneEl.querySelector("[data-done-title]");
    var lede = doneEl.querySelector("[data-done-lede]");
    var badge = doneEl.querySelector("[data-done-badge]");
    var box = doneEl.querySelector("[data-done-review]");
    var actions = doneEl.querySelector("[data-done-actions]");
    var first = doneEl.querySelector("[data-done-first]");
    var error = doneEl.querySelector("[data-done-error]");
    var paid = params.get("paid") || "";
    var paypal = params.get("paypal") || "";
    var tries = 0, looks = 0, said = "";
    keep(null);
    drop(DRAFT);

    function load() {
      api("booking.php?ref=" + encodeURIComponent(ref) + "&t=" + encodeURIComponent(token) + (paid ? "&paid=" + encodeURIComponent(paid) : "") + (paypal ? "&paypal=1" : ""))
        .then(function (d) { draw(d.booking); })
        .catch(function (err) {
          title.textContent = "We couldn't load this order";
          lede.textContent = err.message;
          badge.hidden = true;
          box.hidden = true;
          doneEl.classList.add("is-warn");
          actions.innerHTML = '<button type="button" class="btn btn-white" data-reload>Try again</button><a class="btn btn-line" href="order.html">Place a new order</a>';
          actions.querySelector("[data-reload]").addEventListener("click", load);
        });
    }

    // what happened, in words: [title, text, badge, warn]
    function words(b, checking) {
      var inv = b.invoice;
      var st = b.payment_status;
      var again = params.get("cancelled") && b.due_now ? "Your payment wasn't finished, and nothing was charged. " : "";
      var dated = !!b.date; // an order without a date has no time to hold
      var web = b.kind === "web", first = web && b.deposit && !b.deposit_paid; // a website's first payment
      var link = web ? "The other " + (b.due_now || "") + " is due before your website goes live. We email you when it's time."
        : "Pay the other " + (b.due_now || "") + " before delivery. We email you the link.";
      if (b.status === "cancelled") {
        return ["This order was cancelled", (st === "failed" ? "The payment didn't go through" + (dated ? ", so the time has been released." : ".") : dated ? "The time has been released." : "Questions? Contact us."), "Cancelled", true];
      }
      if (checking) return ["Confirming your payment", "This takes a few seconds.", "Pending", false];
      var billTo = b.email + (b.bill_email ? " and " + b.bill_email : "");
      if (b.delivery && web) return ["Your website is live", "Open it below. Thank you for choosing us.", "Live", false];
      if (b.delivery) return ["Your media is ready", "Download it below." + (inv && inv.owed ? " Invoice " + inv.number + " is due by " + inv.due + "." : ""), inv && inv.state === "overdue" ? "Invoice overdue" : "Completed", !!inv && inv.state === "overdue"];
      if (b.status === "completed" && st === "paid") return ["This order is complete", "Thank you for choosing us.", "Completed", false];
      if (b.agreement && b.agreement.status === "to_sign") {
        return ["Sign your agreement", "Your total is " + b.total + ". Read both, sign, then tick the boxes." + (b.can_pay || b.pay_ways.length ? " Then you can pay." : ""), "Waiting for your signature", false];
      }
      if (b.bank_check) {
        return ["One step left", "We send 1 cent to your bank account. It arrives in 1 to 2 business days, with a code that starts with SM. Enter the code and " + (dated ? "your time is booked. We hold it" : "your order is booked. It waits") + " until " + b.bank_check.until + ". You get the link by email too.", "Bank check", true];
      }
      if (b.can_pay) {
        return ["Payment not finished", again + "Pay now to confirm your booking." + (dated ? " We hold your time for a short while." : ""), "Pending", true];
      }
      if (st === "discuss") return ["You're booked", "Nothing to pay today. We will contact you shortly to discuss your project timeline and payment details. We emailed your confirmation to " + b.email + ".", "Pay later", false];
      if (st === "refunded") return ["This payment was refunded", "Your refund is on its way. Banks can take 5 to 10 business days.", "Refunded", true];
      if (st === "disputed") return ["This payment is being looked at", "Your bank is checking this payment. Questions? Contact us.", "Pending", true];
      if (st === "paid") return ["Payment received", "You're booked, thank you. We emailed your confirmation" + (inv ? " and paid invoice" : "") + " to " + b.email + ".", "Payment received", false];
      if (st === "processing") return ["You're booked, payment pending", "The payment can take up to 4 business days. We email you when it arrives.", "Pending", false];
      if (st === "awaiting_transfer" && b.transfer) return ["You're almost booked", "Send " + b.transfer.amount + " to the account below" + (b.transfer.by ? " by " + b.transfer.by : "") + ", with your payment reference. We emailed you these details too.", "Waiting for your transfer", false];
      if (st === "expired") return ["We haven't received your transfer", b.pay_ways.length ? "Pay online now to keep your " + (dated ? "time" : "order") + ". Already sent it? Contact us." : "Already sent it? Contact us to keep your " + (dated ? "time." : "order."), "Transfer not received", true];
      if (st === "failed") return ["Your payment didn't go through", "Nothing was taken. " + (b.pay_ways.length ? "Pay another way below to keep your booking." : "Contact us to keep your booking."), "Payment failed", true];
      if (b.rest_open) return [st === "deposit_paid" ? "First payment received" : "You're booked", again + (st === "deposit_paid" ? "You're booked, thank you. " : "") + link, "Booked", false];
      if (web && b.due_now && inv && b.paid_total !== "$0.00" && !first && inv.state !== "overdue") {
        return ["Your website is ready", again + "Pay the last " + b.due_now + " and we put it live. " + (b.pay_ways.length ? "You can pay below." : "Call or email us to pay."), "Payment due", false];
      }
      if (!web && (st === "deposit_paid" || (b.deposit && b.deposit_paid))) return ["Deposit received", again + "You're booked, thank you. " + link, "Deposit paid", false];
      if (b.terms.request === "requested") return ["Net 30 request received", (dated ? "Your time is held. " : "") + "We look at each request ourselves, then email your invoice to " + billTo + ".", "Pending", false];
      if (b.total == null && !inv) return ["Order received", (dated ? "We hold your time and email" : "We email") + " the final price to " + billTo + "." + (b.terms.later ? " Then you have " + b.terms.days + " days to pay." : " Payment is due then."), "Price to confirm", false];
      if (inv && inv.state === "overdue") return ["Your invoice is overdue", "Invoice " + inv.number + " was due on " + inv.due + ". " + (b.pay_ways.length ? "Pay it online below." : "Please pay it now, or contact us."), "Overdue", true];
      if (inv) {
        var atBooking = inv.due === inv.issued, held = b.status === "pending";
        var due = !atBooking ? (b.pay_ways.length ? (b.terms.later ? "Pay it online any time up to " : "Pay it online now, or any time before ") + inv.due + "." : "It's due by " + inv.due + ".")
          : (first ? "Your first payment of " + b.due_now : "Payment") + " is due now" + (b.pay_ways.length ? ". Pay it online below." : b.pay_note ? "." : ". Call or email us to pay.");
        return [held ? "Order received" : "You're booked", again + (inv.sent ? "Invoice " + inv.number + " was emailed to " + billTo + ". " : "Your invoice " + inv.number + " is below. ") +
          due + (held ? " Your booking is confirmed once it's paid." : ""), b.terms.later ? "Pay by " + inv.due : atBooking ? "Payment due" : "Invoice sent", false];
      }
      if (b.status === "pending") return [b.agreement && b.agreement.status !== "to_sign" ? "Agreement signed" : "Order received", again + (dated ? "We hold your time and email" : "We email") + " your invoice to " + billTo + "." + (b.terms.later ? " You have " + b.terms.days + " days to pay." : " Your booking is confirmed once it's paid."), "Invoice to follow", false];
      return ["You're booked", "We emailed your confirmation to " + b.email + ". Your invoice is next.", "Pending", false];
    }

    function draw(b) {
      var inv = b.invoice, web = b.kind === "web";
      setKind(web ? "web" : "shoot");
      state.timed = !!b.date;
      // back from Stripe's page after paying an invoice: Stripe may need a few seconds to report it
      var paying = paid.indexOf("cs_") === 0 && b.due_now && ["processing", "refunded", "disputed", "failed"].indexOf(b.payment_status) < 0;
      var checking = b.status !== "cancelled" && (((paid || paypal) && b.can_pay && !b.bank_check) || paying) && tries < 5;
      if (checking) { tries++; setTimeout(load, 2000); }
      var w = words(b, checking);
      title.textContent = w[0];
      lede.textContent = w[1];
      badge.textContent = w[2];
      badge.hidden = false;
      doneEl.classList.toggle("is-warn", w[3]);

      var html = "";
      var sign = b.agreement;
      var toSign = !!sign && sign.status === "to_sign" && !checking;
      drawToSign(toSign ? b : null);
      if (sign && sign.soon && looks < 4) { looks++; setTimeout(load, 3000); } // our signature is being added
      if (b.transfer && !checking) {
        html += '<div class="done-bank"><h3>Where to send ' + esc(b.transfer.amount) + "</h3>" + detailRows([["Amount", b.transfer.amount], ["Payment reference", b.transfer.reference]]);
        b.transfer.accounts.forEach(function (a) { html += "<h4>" + esc(a.title) + "</h4>" + detailRows(a.rows); });
        html += "<p>Send US dollars, with the payment reference in the memo.</p></div>";
      }
      html += '<div class="order-review"><h3>Your order</h3><dl>';
      [["Order number", b.ref], ["Service", b.service + (b.package ? "\n" + b.package + (b.size ? ", " + b.size : "") : "")],
        b.date ? [web ? "First meeting" : "Date and time", b.date + "\n" + b.time + " Eastern Time" + (b.meeting ? "\n" + b.meeting.say : "")] : [web ? "First meeting" : "Dates", b.plan], [web ? "Business address" : "Address", b.address], [b.terms.later || b.payment_method === "contact" ? "Payment" : "Paying by", b.pay_wish ? b.pay_wish.charAt(0).toUpperCase() + b.pay_wish.slice(1) + ", once the price is final" : b.payment_way]].concat(sign ? [["Agreement", sign.label]] : []).forEach(function (r) {
        html += "<div><dt>" + r[0] + "</dt><dd>" + esc(r[1]) + "</dd></div>";
      });
      html += '</dl><h3 class="review-price-title">Price</h3><dl class="review-price">';
      b.items.forEach(function (i) {
        html += "<div><dt>" + esc(i.label) + "</dt><dd>" + (i.amount === "To be confirmed" ? '<span class="tbc">To be confirmed</span>' : esc(i.amount)) + "</dd></div>";
      });
      html += '<div class="review-total"><dt>Total</dt><dd>' + esc(b.total || "To be confirmed") + "</dd></div>";
      if (b.deposit) html += "<div><dt>" + (web ? "First payment" : "Deposit") + (b.deposit_paid ? ", paid" : "") + (web ? "" : " (not refundable)") + "</dt><dd>" + esc(b.deposit) + "</dd></div>";
      if (b.paid_total !== "$0.00" && b.due_now) html += "<div><dt>Still to pay before " + (web ? "launch" : "delivery") + "</dt><dd>" + esc(b.due_now) + "</dd></div>";
      html += "</dl>";
      if (inv) {
        html += '<h3 class="review-price-title">Invoice</h3><dl class="review-price invoice-facts">' +
          "<div><dt>Number</dt><dd>" + esc(inv.number) + "</dd></div>" +
          "<div><dt>Issued</dt><dd>" + esc(inv.issued) + "</dd></div>" +
          (inv.state === "paid" ? "" : "<div><dt>Due</dt><dd>" + (web && b.deposit ? (b.deposit_paid ? esc(b.rest_open ? "Before launch" : inv.due) : "First payment now, the rest before launch") : inv.due === inv.issued ? "At booking" : esc(inv.due) + (b.terms.net30 ? ", Net 30" : "")) + "</dd></div>") +
          "<div><dt>Status</dt><dd>" + esc(b.payment_status === "processing" ? "Payment on its way" : inv.state === "open" && !b.rest_open ? "Waiting for payment" : inv.state_label) + "</dd></div>" +
          (inv.paid !== "$0.00" ? "<div><dt>Paid</dt><dd>" + esc(inv.paid) + "</dd></div>" : "") +
          '<div class="review-total"><dt>' + (inv.owed ? (web ? "Still to pay" : "Amount due") : "Paid in full") + "</dt><dd>" + esc(inv.balance) + "</dd></div></dl>";
        if (b.pay_note) html += '<p class="review-note pay-note">' + esc(b.pay_note) + "</p>";
      }
      box.innerHTML = html + "</div>";
      box.hidden = false;

      var a = "", next = "";
      if (!checking) {
        var media = /^https:\/\//.test(b.delivery || "");
        if (media) a += '<a class="btn btn-white" href="' + esc(b.delivery) + '">' + (web ? "Open your website" : "Download your media") + "</a>";
        var check = b.bank_check && /^https:\/\/([a-z0-9-]+\.)*stripe\.com\//.test(b.bank_check.url) ? b.bank_check.url : "";
        if (check) next += '<a class="btn btn-white" href="' + esc(check) + '">Enter your code</a>';
        (toSign ? [] : b.pay_ways).forEach(function (way, i) { // signed first, then paid
          var btn = '<button type="button" class="btn ' + (i || media || check ? "btn-line" : "btn-white") + '" data-pay-again="' + way + '">' +
            (way === "card" ? (b.bank_check ? "Pay by card instead" : "Pay " + esc(b.due_now) + (b.pay_bank ? " by card or bank" : " by card")) : "Pay with PayPal") + "</button>";
          if (b.bank_check) next += btn; else a += btn;
        });
        if (sign && sign.pdf) a += '<a class="btn btn-line" href="' + esc(sign.pdf) + '">View your agreement</a>';
        if (inv) a += '<a class="btn btn-line" href="' + esc(inv.pdf) + '">Invoice PDF</a>';
        a += '<a class="btn btn-line" href="order.html">' + (b.status === "cancelled" ? (b.date ? "Choose a new time" : "Place a new order") : "Place another order") + "</a>";
      }
      actions.innerHTML = a;
      first.innerHTML = next; // what's left to do comes before the order itself
      first.hidden = !next;
      each(doneEl.querySelectorAll("[data-pay-again]"), function (btn) {
        btn.addEventListener("click", function () { payAgain(btn.getAttribute("data-pay-again"), btn); });
      });
      if (!checking && said !== w[0]) say(w[0] + ". " + w[1]);
      if (!checking) said = w[0];
    }

    // an order signed after it was placed: the same sheet, on the order's own page
    var signBox = doneEl.querySelector("[data-done-sign]");
    var signErr = signBox.querySelector("[data-done-sign-error]");
    var signBtn = signBox.querySelector("[data-done-sign-send]");
    var signWords = signBtn.innerHTML;
    var signing = null; // the order on the sheet
    signFail = function (msg) { signErr.textContent = msg || ""; signErr.hidden = !msg; };
    function drawToSign(b) {
      signBox.hidden = !b;
      placed = b && { ref: ref, t: token, page: b.agreement.page };
      if (!b) { signing = null; return; }
      signBox.querySelector("[data-done-sheet]").appendChild(sheet);
      sheetWait.hidden = true;
      each(sheet.querySelectorAll("[data-papers], [data-sign-part]"), function (el) { el.hidden = false; });
      fillSheet(b.agreement.page, b.name);
      if (signing && keyOf(signing.agreement.page.facts) !== keyOf(b.agreement.page.facts)) { pad.clear(); untick(); }
      var first = !signing;
      signing = b;
      if (first) backToSign(ref);
      drawSignBtn();
      if (first && params.get("sign") === "1") setTimeout(function () { signBox.scrollIntoView({ behavior: behavior, block: "start" }); }, 80);
    }
    function drawSignBtn() { signBtn.disabled = !allAgreed(); }
    agreeBoxes.forEach(function (x) { x.addEventListener("change", function () { signFail(""); drawSignBtn(); }); });
    shutButton(signBtn, function () { return signing && !allAgreed(); }, function () { askTicks(shownBoxes(), signFail); });
    signBtn.addEventListener("click", function () {
      if (!signing || signBtn.disabled) return;
      var s = takeSign(signFail);
      if (!s) return;
      signFail("");
      signBtn.disabled = true;
      signBtn.innerHTML = '<span class="spin" aria-hidden="true"></span> Signing';
      post("sign.php", { ref: ref, t: token, sign: s, seen: signing.agreement.page.facts }).then(function (d) {
        params.delete("sign");
        drop(SIGNING);
        history.replaceState(null, "", "order.html?" + params.toString());
        draw(d.booking);
        say("Signed. Thank you.");
        wizard.scrollIntoView({ behavior: behavior, block: "start" });
      }).catch(function (err) {
        signFail(err.message);
        if (err.status === 409) load();
      }).then(function () { drawSignBtn(); signBtn.innerHTML = signWords; });
    });

    function payAgain(method, btn) {
      var label = btn.innerHTML;
      var all = actions.querySelectorAll("button");
      each(all, function (x) { x.disabled = true; });
      btn.setAttribute("aria-busy", "true");
      btn.innerHTML = '<span class="spin" aria-hidden="true"></span> ' + "Opening secure payment";
      error.hidden = true;
      post("pay.php", { ref: ref, t: token, method: method })
        .then(function (res) {
          if (res.redirect) { window.location.href = res.redirect; return; }
          if (!res.paid) { paid = ""; paypal = ""; }
          params.delete("cancelled");
          history.replaceState(null, "", "order.html?booking=" + encodeURIComponent(ref) + "&t=" + encodeURIComponent(token));
          load();
        })
        .catch(function (err) {
          error.textContent = err.message;
          error.hidden = false;
          each(all, function (x) { x.disabled = false; });
          btn.removeAttribute("aria-busy");
          btn.innerHTML = label;
        });
    }
    // back from the payment page with the browser's back button
    window.addEventListener("pageshow", function (e) { if (e.persisted) load(); });
    load();
    wizard.scrollIntoView({ behavior: "auto", block: "start" });
    doneEl.focus({ preventScroll: true });
  }

  // "Place an order" in the menu of this page: to the form, without losing what is filled in
  each(document.querySelectorAll('a[href="order.html"]'), function (a) {
    a.addEventListener("click", function (e) {
      if (root.hidden || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      wizard.scrollIntoView({ behavior: behavior, block: "start" });
    });
  });

  /* ---------- coming back to an order ----------
     Every link opens in this same tab: a document, the contact page, a photo. What was
     filled in is kept in this tab only, for two hours, and it's here again with the back
     button or when the order page is opened again. Prices, times and the coupon are asked
     for again, and the signature only stays on exactly the details it was given for. */
  var DRAFT = "cdi-order-draft", SIGNING = "cdi-sign-draft", DRAFT_FOR = 7200000;
  function read(key) {
    try { return JSON.parse(sessionStorage.getItem(key) || "null"); } catch (e) { return null; } // storage is off
  }
  function write(key, value) {
    try { sessionStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage is off or full: nothing is kept */ }
  }
  function drop(key) {
    try { sessionStorage.removeItem(key); } catch (e) { /* storage is off */ }
  }
  function ticked() { return agreeBoxes.filter(isTicked).map(function (x) { return x.getAttribute("data-agree"); }); }
  function signature() { return { pad: pad.keep(), title: signTitle.value, agree: ticked() }; }
  function putSignature(s) {
    signTitle.value = s.title || "";
    pad.back(s.pad);
    agreeBoxes.forEach(function (x) { x.checked = (s.agree || []).indexOf(x.getAttribute("data-agree")) > -1; });
  }
  function leaving() {
    if (placed) return write(SIGNING, { ref: placed.ref, sign: signature() });
    if (root.hidden || !state.service) return;
    var fields = {};
    each(form.elements, function (x) { if (x.id && x.type !== "radio" && !x.hasAttribute("data-private")) fields[x.id] = x.value; });
    write(DRAFT, { at: Date.now(), step: step, reached: reached, state: state, fields: fields, signKey: signKey, sign: signature(),
      policies: policyBoxes.filter(isTicked).map(function (x) { return x.getAttribute("data-policy"); }), company: laterCompany.value });
  }
  window.addEventListener("pagehide", leaving);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") leaving(); }); // a phone may close the page without a word

  // the signature on the page of an order that is already placed
  function backToSign(ref) {
    var was = read(SIGNING);
    if (was && was.ref === ref && was.sign) { putSignature(was.sign); drawInk(); }
  }

  function backToOrder(d) {
    ready.then(function () {
      var was = d.state || {};
      var tile = tiles.filter(function (t) { return t.getAttribute("data-service") === was.service && !t.closest("li").hidden; })[0];
      if (!catalog || !tile) return;
      wantPackage = ""; // the choice made after it counts
      pickService(tile);
      Object.keys(d.fields || {}).forEach(function (id) { var x = document.getElementById(id); if (x) x.value = d.fields[id]; });
      state.meeting = was.meeting === "video" ? "video" : "phone";
      each(root.querySelectorAll('input[name="meeting"]'), function (x) { x.checked = x.value === state.meeting; });
      laterCompany.value = d.company || "";
      var found = was.pkg ? findPackage(was.pkg) : null, to = Math.min(d.step || 0, PAY);
      if (found && found.cat.service === state.service) {
        state.pkg = was.pkg;
        state.size = was.size != null && found.cat.sizes[was.size] ? was.size : null;
        state.addons = (was.addons || []).filter(function (id) { return !isIncluded(found.pkg, id) && extrasOf(found.cat).some(function (a) { return a.id === id; }); });
        state.monthly = !!was.monthly;
        state.coupon = was.coupon || null;
        state.plan = was.plan === "deposit" ? "deposit" : "full";
        state.payment = was.payment || null;
        drawPackages();
      } else to = Math.min(to, 1);
      if (to > 1 && !checkPackage()) to = 1;
      reached = Math.max(to, Math.min(d.reached || 0, 3));
      var day = state.timed && to > 1 ? was.date : null;
      return (day ? loadMonth(day.slice(0, 7)).then(function (info) {
        month = day.slice(0, 7);
        if (!info.days[day]) { state.date = state.time = null; } // booked by someone else meanwhile
        else { state.date = day; state.time = info.days[day].indexOf(was.time) > -1 ? was.time : null; }
        showMonth(month);
        if (!state.date) drawTimes();
      }).catch(function () { month = null; }) : Promise.resolve()).then(function () {
        if (to > TIME && state.timed && !state.time) to = reached = TIME;
        if (to < SIGN) return to;
        if (d.sign) putSignature(d.sign);
        signKey = d.signKey || "";
        return loadQuote().then(function () { return to; });
      }).then(function (to) {
        still = true;
        go(Math.min(to, SIGN));
        if (to === PAY && quote && checkSign()) {
          policyBoxes.forEach(function (x) { x.checked = (d.policies || []).indexOf(x.getAttribute("data-policy")) > -1; });
          go(PAY);
          updateSubmit();
        }
        still = false;
        wizard.scrollIntoView({ behavior: "auto", block: "start" });
      });
    });
  }

  /* ---------- arriving with a service, a package or a booking ---------- */
  function fromHash() {
    var slug = window.location.hash.replace("#", "").replace(/[^a-z-]/g, "");
    var tile = tiles.filter(function (t) { return t.getAttribute("data-service") === slug; })[0];
    if (tile) choose(tile, 1);
  }

  if (params.get("booking") && params.get("t")) {
    // back from a card check at the bank: Stripe adds its own details to the address
    if (params.get("payment_intent_client_secret")) {
      ["payment_intent", "payment_intent_client_secret", "redirect_status"].forEach(function (k) { params.delete(k); });
      history.replaceState(null, "", "order.html?" + params.toString());
    }
    showDone(params.get("booking"), params.get("t"));
    return;
  }
  // left in the middle of paying, then came back: free that order's time
  var open = read("cdi-open-order"), freed = Promise.resolve(false);
  if (open) { pending = { ref: open.ref, token: open.token, pi: "", key: "" }; freed = dropPending().catch(function () { return false; }); }
  // a link to a service starts a new order, unless the customer came back to this page
  var came = (window.performance && performance.getEntriesByType && performance.getEntriesByType("navigation")[0] || {}).type;
  var draft = came === "back_forward" || came === "reload" || !window.location.hash ? read(DRAFT) : null;
  if (draft && !(Date.now() - draft.at < DRAFT_FOR)) draft = null;
  if ((window.location.hash || draft) && "scrollRestoration" in history) history.scrollRestoration = "manual";
  drawProgress();
  if (draft) freed.then(function (paid) { if (!paid) backToOrder(draft); });
  else fromHash();
  window.addEventListener("hashchange", fromHash);
})();
