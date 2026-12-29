/* Order page: book a shoot or a website in six steps, all on this page.
   1. Service   the photo tiles
   2. Package   packages, property size and add ons, from the booking system (api/)
   3. Time      open dates and start times, worked out from business hours and the
                bookings already made
   4. Details   contact, shoot address and where the shoot is (for any travel fee)
   5. Agreement both documents with the order's details filled in, and the customer's
                signature, drawn or from a photo (sign.js)
   6. Payment   the order summary, the full amount or a deposit, then Apple Pay, Google
                Pay, PayPal, card or bank account (Stripe's fields on this page), or a
                bank or wire transfer. Which ones show is set in the admin.
   Afterwards the same page shows the order, its payment and invoice (PDF), and buttons to
   pay what is owed online (order.html?booking=REF&t=TOKEN).
   Prices always come from the server; the "Current total" shown on the way is the same
   calculation, for the customer to see as they choose.
   A website goes the same way: its time is the first meeting (a phone or video call), its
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
  var SIGN = 4, PAY = 5; // the steps that need the server's total
  var params = new URLSearchParams(window.location.search);
  var wantPackage = (params.get("package") || "").toLowerCase().replace(/^web development,\s*/, "");
  var wantFor = window.location.hash.replace("#", "");
  var step = 0;
  var reached = 0;
  var moving = false;

  var catalog = null;
  var state = { service: null, name: "", kind: "shoot", monthly: false, meeting: "phone", pkg: null, size: null, addons: [], date: null, time: null, area: null, plan: "full", payment: null };
  var monthCache = {};
  var month = null; // "YYYY-MM" on screen
  var monthInfo = null;

  /* ---------- small helpers ---------- */
  function isWeb() { return state.kind === "web"; }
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

  function go(to) {
    if (to === step || to < 0 || to > last) return;
    if (moving) {
      setTimeout(function () { go(to); }, 120);
      return;
    }
    if (working) return; // a payment is going through
    if (pending && to < PAY) dropPending().catch(function () {}); // changing the order frees the unpaid one
    if (to === 2) openCalendar();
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
    var any = p.card || p.ach || p.transfer || p.paypal;
    each(how.querySelectorAll("[data-when]"), function (el) {
      el.hidden = !el.getAttribute("data-when").split(" ").some(function (k) { return p[k]; });
    });
    var pay = !any ? "We contact you to take the payment, then confirm your booking."
      : p.deposit_percent ? "Pay in full, or a " + p.deposit_percent + "% deposit now. We email your confirmation."
      : "Pay in full when you order. We email your confirmation.";
    how.querySelector("[data-how-pay]").textContent = pay;
    how.querySelector("[data-how-transfer]").textContent = "Within " + p.transfer_days + " business days. We hold your time.";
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
  function drawLater() {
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
        setKind((catalog.services.filter(function (x) { return x.slug === slug; })[0] || {}).kind || "shoot");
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
      setTimeout(function () { go(1); }, delay || (reduceMotion ? 150 : 520));
    });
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
      html = '<p class="pack-note">Book your time and we\'ll confirm the price with you before sending an invoice.</p>';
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
          ? '<a class="text-link" href="contact.html" target="_blank" rel="noopener">' + esc(intro) + '<span class="visually-hidden"> Opens in a new tab</span></a>' : esc(intro)) + "</p>") + "</div>";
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
      if (c.addons.length) {
        html += '<div class="addon-row" data-addons-for="' + c.id + '" hidden><p class="size-label">Add ons <span class="opt">(optional)</span></p><div class="chip-set">';
        c.addons.forEach(function (a) {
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
    if (laterOn()) html += '<p class="later-note"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 9.5h17M8 2.8v4M16 2.8v4M8.5 15l2.4 2.4 4.6-4.8"/></svg><span><strong>Book now, pay later.</strong> $0 today, ' + catalog.payments.paylater_days + " days to pay.</span></p>";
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
        else el.textContent = now != null ? money(now) : from != null && p.tiers ? "From " + money(from) : "Price to be confirmed";
      });
      c.addons.forEach(function (a) {
        var el = packBox.querySelector('[data-addon-price="' + a.id + '"]');
        if (!el) return;
        var now = priceOf(a, size);
        el.textContent = now != null ? money(now) : a.tiers ? "from " + money(fromPrice(a)) : "priced for you";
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

  // "Current total" on every step, always in step with the package, extras and area
  function drawTotals() {
    var found = state.pkg ? findPackage(state.pkg) : null;
    var sum = found ? estimate() : null;
    var html = "";
    if (found) {
      if (sum.known == null) html = found.cat.sizes.length && state.size == null ? "Choose the property size" : "Price confirmed after booking";
      else html = "<span>Current total</span> <strong>" + money(sum.known) + "</strong>" + (sum.open ? " <small>plus a price to confirm</small>" : "");
    }
    each(root.querySelectorAll("[data-running-total]"), function (el) { if (el.innerHTML !== html) el.innerHTML = html; });
    each(root.querySelectorAll("[data-picked-pack]"), function (el) {
      el.textContent = found ? found.pkg.name + (found.cat.sizes.length && state.size != null ? ", " + found.cat.sizes[state.size] : "") : "";
      el.hidden = !found;
    });
  }

  // package, add ons and travel so far: what is known, and whether a part is still open
  function estimate() {
    var found = findPackage(state.pkg);
    var size = found.cat.sizes.length ? state.size : null;
    var known = priceOf(found.pkg, size);
    if (known == null) return { known: null, open: true };
    var open = false;
    state.addons.forEach(function (id) {
      found.cat.addons.forEach(function (a) {
        if (a.id !== id) return;
        var p = priceOf(a, size);
        if (p == null) open = true;
        else known += p;
      });
    });
    if (state.area && !isWeb()) {
      var fee = areaInfo().fee;
      if (fee == null) open = true;
      else known += fee;
    }
    return { known: known, open: open };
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
      if (state.pkg !== id) { state.pkg = id; clearTime(); invalidateFrom(2); }
    } else if (t.name === "size") {
      state.size = Number(t.value);
      invalidateFrom(4);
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
    if (!any) return true;
    var found = state.pkg ? findPackage(state.pkg) : null;
    if (!found) { showError(1, "Choose a package to continue."); bring(packBox.querySelector('[name="package"]')); return false; }
    if (found.cat.sizes.length && state.size == null) { showError(1, "Choose the property size to continue."); bring(packBox.querySelector('[name="size"]')); return false; }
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
    return "slots.php?service=" + encodeURIComponent(state.service) + (state.pkg ? "&package=" + state.pkg : "") + "&month=" + m;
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
      if (open) openCount++;
      var label = new Date(y, mo, day).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }) + (open ? "" : ", not available");
      html += '<button type="button" class="cal-day' + (open ? " is-open" : "") + '" data-day="' + key + '"' + (open ? "" : " disabled") +
        ' aria-pressed="' + (state.date === key) + '" aria-label="' + esc(label) + '">' + day + "</button>";
    }
    daysEl.innerHTML = html;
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
    if (state.date !== btn.getAttribute("data-day")) {
      state.date = btn.getAttribute("data-day");
      state.time = null;
      invalidateFrom(3);
    }
    each(daysEl.querySelectorAll("[data-day]"), function (b) { b.setAttribute("aria-pressed", String(b === btn)); });
    showError(2, "");
    drawTimes();
    if (window.innerWidth < 760) timesWrap.scrollIntoView({ behavior: behavior, block: "nearest" });
  });

  function niceTime(t) {
    var h = Number(t.slice(0, 2));
    return (h % 12 || 12) + ":" + t.slice(3, 5) + " " + (h < 12 ? "AM" : "PM");
  }
  function niceDate(key) {
    var p = key.split("-").map(Number);
    return new Date(p[0], p[1] - 1, p[2]).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  }

  function drawTimes() {
    var list = (state.date && monthInfo && monthInfo.days[state.date]) || [];
    timesWrap.classList.toggle("is-empty", !state.date);
    $("[data-times-title]").textContent = state.date ? niceDate(state.date).replace(/, \d{4}$/, "") : "Start times";
    $("[data-times-sub]").textContent = state.date ? "Start times, Eastern Time" : "Choose a day first.";
    var html = "";
    list.forEach(function (t) {
      html += '<label class="pill-choice"><input type="radio" name="time" value="' + t + '"' + (state.time === t ? " checked" : "") + "><span>" + niceTime(t) + "</span></label>";
    });
    timesEl.innerHTML = html;
  }

  drawTimes();

  timesEl.addEventListener("change", function (e) {
    if (e.target.name !== "time") return;
    state.time = e.target.value;
    showError(2, "");
    invalidateFrom(SIGN); // the date and time are in the agreement
  });

  // a website's first meeting: a phone or a video call
  $("[data-meeting]").addEventListener("change", function (e) {
    if (e.target.name === "meeting") state.meeting = e.target.value;
  });

  function checkTime() {
    if (!state.date) { showError(2, "Choose a date to continue."); return false; }
    if (!state.time) { showError(2, "Choose a start time to continue."); bring(timesEl.querySelector("input")); return false; }
    return true;
  }

  /* ---------- step 4: details ---------- */
  var form = $("[data-details]");
  var areasEl = $("[data-areas]");

  function drawAreas() {
    if (!catalog || areasEl.childElementCount) return;
    var html = "";
    catalog.areas.forEach(function (a) {
      var fee = a.fee === 0 ? "No travel fee" : a.fee ? money(a.fee) + " travel fee" : "";
      html += '<label class="check-chip area-chip"><input type="radio" name="area" value="' + a.id + '"><span>' + check + esc(a.name) + (fee ? " <em>" + fee + "</em>" : "") + "</span></label>";
    });
    html += '<label class="check-chip area-chip"><input type="radio" name="area" value="other"><span>' + check + "Somewhere else</span></label>";
    areasEl.innerHTML = html;
  }
  function chooseArea(id) {
    state.area = id;
    $("[data-area-note]").textContent = areaInfo().fee == null ? "We confirm the travel fee after you book." : "";
    drawTotals();
  }

  // A ZIP code listed on an area (in the admin) chooses that area.
  form.addEventListener("input", function (e) {
    if (e.target.name !== "zip" || !catalog) return;
    var zip = e.target.value.replace(/\D/g, "").slice(0, 5);
    if (zip.length !== 5) return;
    catalog.areas.forEach(function (a) {
      if (a.zips.indexOf(zip) < 0) return;
      var input = areasEl.querySelector('input[value="' + a.id + '"]');
      if (input) { input.checked = true; chooseArea(String(a.id)); }
    });
  });

  form.addEventListener("change", function (e) {
    if (e.target.name === "area") { chooseArea(e.target.value); showError(3, ""); }
    invalidateFrom(4);
  });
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
    if (!state.area && !isWeb()) {
      showError(3, "Choose the area of the shoot.");
      bring(areasEl.querySelector("input"));
      return false;
    }
    showError(3, "");
    return true;
  }

  /* ---------- step 5: the agreement ----------
     The official pages of both documents. What the server writes on the agreement's PDF
     (quote.agreement.marks: the details, the names, the business's signature) is written on
     its pages at the same places, and the customer's signature as soon as it's there. Open
     the PDF makes that very PDF (agreement-draft.php). The customer's signature belongs to exactly these details:
     when the date, the address, the package or the price changes, it's asked for again.
     An order whose price isn't final yet is signed here too: its amount says "To be
     confirmed". One that was placed without a signature is signed from its own page (showDone). */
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

  var sheetKind = "shoot"; // whose pages are on the sheet
  var NAMES = { shoot: { process: "Creative Process", agreement: "Media Services Agreement" }, web: { process: "Web Development Process", agreement: "Web Development Agreement" } };
  function paperOf(name) { return sheet.querySelector('[data-paper="' + name + '"][data-kind="' + sheetKind + '"]'); }

  function mustSign() { return !!(quote && quote.agreement && quote.total !== 0); } // no total yet: part of the price is still to confirm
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
    if (/^(https?:|assets\/)/.test(info.url)) $("[data-policy-pay]").href = info.url; // how payment, rescheduling and refunds work is in the agreement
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

  /* The agreement's PDF as it is on the page now. The link opens at once, as every link
     does; its details are posted under the random key in it, so they aren't in the address. */
  [].slice.call(sheet.querySelectorAll('[data-paper="agreement"] [data-paper-pdf]')).concat([boxFor("agreement").closest(".tick").querySelector("a"), $("[data-policy-pay]")]).forEach(function (draftLink) {
    ["click", "auxclick", "contextmenu"].forEach(function (t) { draftLink.addEventListener(t, function () {
      var info = placed ? placed.page : quote && quote.agreement;
      if (!info || !info.known) return; // another document: its own file
      var body = placed ? { ref: placed.ref, t: placed.t } : orderBody(), s = pad.get() || {}, key = uuid().replace(/-/g, "");
      body.sign = { image: s.image, way: s.way, title: signTitle.value.trim() };
      draftLink.href = API + "agreement-draft.php?d=" + key;
      post("agreement-draft.php", { d: key, order: body }).catch(function () { /* the new tab says so */ });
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
     Left: the full amount or a deposit, the express buttons (Apple Pay, Google Pay,
     PayPal), then the other ways to pay. Right: the order summary. Amounts come from the
     server (quote.php), with sales tax for the address, and an order is only taken at the
     total shown here. Card numbers and bank logins go into Stripe's own fields.

     Every order shows every way to pay:
     - While part of the price isn't final, nothing can be charged. The customer picks how
       they'd like to pay, and gets the link for it with the final price.
     - Before Stripe or PayPal is connected, the online ways say "Opens soon" and can't be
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
  var expressTitle = expressEl.querySelector(".group-title");
  var payGroup = $("[data-pay-group]");
  var payLegend = $("[data-pay-legend]");
  var payEl = $("[data-pay]");
  var policyBoxes = [].slice.call(root.querySelectorAll("[data-policy]")); // asked for with every way to pay
  function policiesOk() { return policyBoxes.every(isTicked); }
  var submitBtn = $("[data-submit]");
  var barTotal = $("[data-bar-total]");
  var barLabel = $("[data-bar-label]");
  var cardName = $("[data-card-name]");
  var taxNote = $("[data-tax-note]");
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

  function areaInfo() {
    var a = catalog.areas.filter(function (x) { return String(x.id) === state.area; })[0];
    return a ? { name: a.name, fee: a.fee } : { name: "Outside our listed areas", fee: null };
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
    } else lines.push({ label: state.name, cents: null });
    if (state.monthly && found && found.pkg.monthly != null) lines.push({ label: "Monthly maintenance, from " + money(found.pkg.monthly) + " a month", cents: 0, say: "Starts when your site is live" });
    if (isWeb()) return lines;
    var area = areaInfo();
    if (area.fee !== 0) lines.push({ label: "Travel fee, " + area.name, cents: area.fee });
    return lines;
  }

  function orderBody() {
    var body = {
      service: state.service, package: state.pkg, size: state.size, addons: state.addons,
      date: state.date, time: state.time, area: state.area,
      name: val("name"), company: val("company"), email: val("email"), phone: val("phone"),
      street: val("street"), unit: val("unit"), city: val("city"), state: val("state"), zip: val("zip"),
      details: val("details"), website: val("website")
    };
    if (isWeb()) {
      body.area = "";
      body.monthly = state.monthly;
      body.web = { meeting: state.meeting, site: val("site"), like: val("like") };
    }
    return body;
  }

  /* ---- what is due ---- */
  function priced() { return !!(quote && quote.total > 0); }
  // what an online payment takes now, whichever way is chosen
  function charge() { return !priced() ? null : state.plan === "deposit" ? quote.deposit : quote.total; }
  function billed() { return state.payment === "paylater"; } // nothing today
  function dueNow() { return !quote || quote.total == null ? null : billed() ? 0 : charge(); }
  function online() {
    var p = catalog.payments;
    return p.card || p.ach || p.transfer || p.paypal;
  }
  // the preview before anything is connected: on a computer of your own, or with ?preview=1
  var here = /^(localhost|127\.0\.0\.1|\[::1\]|)$/.test(window.location.hostname);
  var previewOn = params.has("preview") ? params.get("preview") !== "0" : here;
  function preview() { return previewOn && !online(); }
  // opened with ?preview=1, also on the live site: nothing at all is sent, not even an order to pay later
  function lookOnly() { return preview() && params.get("preview") === "1"; }

  // nothing is connected yet: the business contacts the customer to take the payment
  function byContact() { return !!quote && !online() && !preview(); }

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
      quote = d.quote;
      drawPayment();
      if (step === PAY) say("Current total " + (quote.total == null ? "confirmed after booking" : money(quote.total)));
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
      return '<a class="text-link" href="' + esc(/^(https?:|assets\/)/.test(d.url) ? d.url : "resources.html") + '" target="_blank" rel="noopener">' + esc(d.title) + "</a>";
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

  function drawSummary() {
    var found = state.pkg ? findPackage(state.pkg) : null;
    var address = [val("street") + (val("unit") ? ", " + val("unit") : ""), val("city"), val("state") + " " + val("zip")].join(", ");
    var rows = [
      [isWeb() ? "First meeting" : "Date and time", state.date && state.time ? niceDate(state.date) + "\n" + niceTime(state.time) + " Eastern Time" + (isWeb() ? "\n" + (state.meeting === "video" ? "Video call" : "Phone call") : "") : "", 2],
      [isWeb() ? "Business address" : "Address", address, 3],
      ["Contact", [val("name"), val("company"), val("email"), val("phone")].filter(Boolean).join("\n"), 3]
    ];
    var html = '<div class="sum-head"><h3>Order summary</h3><button type="button" class="review-edit sum-toggle" data-sum-toggle aria-expanded="' + sumOpen + '" aria-controls="sum-more">' + (sumOpen ? "Hide details" : "Show details") + '</button></div><div class="sum-plan"><div><p class="sum-service">' + esc(state.name) + '</p><p class="sum-package">' +
      esc(found ? found.pkg.name + (found.cat.sizes.length && state.size != null ? ", " + found.cat.sizes[state.size] : "") : "Price confirmed after booking") +
      '</p></div><button type="button" class="review-edit" data-step-to="1">Change<span class="visually-hidden"> package</span></button></div><div class="sum-more" id="sum-more"><dl class="sum-facts">';
    rows.forEach(function (r) {
      html += "<div><dt>" + r[0] + "</dt><dd>" + esc(r[1]) + '</dd><button type="button" class="review-edit" data-step-to="' + r[2] + '">Edit<span class="visually-hidden"> ' + r[0].toLowerCase() + "</span></button></div>";
    });
    html += '</dl><dl class="review-price">';
    var lines = quote ? quote.lines : priceLines(), sure = 0;
    lines.forEach(function (l) {
      sure += l.cents || 0;
      html += "<div><dt>" + esc(l.label) + "</dt><dd>" + (l.cents == null ? '<span class="tbc">To be confirmed</span>' : l.say ? '<span class="tbc is-say">' + esc(l.say) + "</span>" : money(l.cents)) + "</dd></div>";
    });
    if (quote && quote.tax > 0) html += "<div><dt>Sales tax</dt><dd>" + money(quote.tax) + "</dd></div>";
    html += '</dl></div><dl class="review-price sum-total">';
    if (quote && quote.total == null && sure) html += "<div><dt>Confirmed so far</dt><dd>" + money(sure) + "</dd></div>";
    html += '<div class="review-total' + (quote && quote.total == null ? " is-unsure" : "") + '"><dt>Current total</dt><dd>' + (quote ? (quote.total == null ? "To be confirmed" : money(quote.total)) : quoteError ? "Not loaded" : '<span class="tbc">Adding it up</span>') + "</dd></div></dl>";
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
    var wait = !!quote && !priced();
    var now = wait ? 0 : dueNow();
    due.hidden = now == null;
    if (now != null) {
      var rest = wait ? ""
        : state.payment === "paylater" ? money(quote.total) + " on your invoice, due by " + laterDay()
        : state.payment === "invoice" ? "We contact you to take the payment" + (state.plan === "deposit" ? ". Then " + money(quote.total - quote.deposit) + restWhen() : "")
        : state.plan === "deposit" ? money(quote.total - quote.deposit) + restWhen()
        : state.payment === "transfer" ? "Send it within " + catalog.payments.transfer_days + " business days" : "";
      due.innerHTML = "<p><span>Due today</span><strong>" + money(state.payment === "transfer" ? 0 : now) + "</strong></p>" +
        (state.payment === "transfer" && !wait ? "<p><span>" + (state.plan === "deposit" ? (isWeb() ? "First payment by transfer" : "Deposit by transfer") : "By transfer") + "</span><strong>" + money(now) + "</strong></p>" : "") +
        (rest ? "<small>" + rest + "</small>" : "");
    }
    barLabel.textContent = state.payment === "transfer" && !wait ? "To transfer" : "Due today";
    barTotal.textContent = now == null ? "" : money(now);
  }

  /* ---- the full amount or a deposit ---- */
  function drawPlan() {
    var show = priced() && quote.deposit > 0 && (online() || preview() || isWeb()); // a website's first payment is also taken by us, before anything is connected
    planGroup.hidden = !show;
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
  });

  /* ---- the ways to pay: each one opens its own details under it ---- */
  var wayEls = payEl.querySelectorAll("[data-way]");
  var openWay = null; // the one whose details show: the chosen one, until it's closed again
  function ways() {
    var p = catalog.payments;
    var out = [];
    if (!quote) return out;
    var none = !online();   // nothing is connected yet
    var wait = !priced();   // nothing can be charged yet
    var add = function (id, on, sub, tag, still) {
      if (!on && !none) return;
      var soon = none && !preview();
      out.push({ id: id, sub: sub, tag: soon ? "Opens soon" : tag, soon: soon ? still : "" });
    };
    if (laterOn() && state.plan !== "deposit") {
      out.push({ id: "paylater", sub: wait ? "$0 today, " + p.paylater_days + " days to pay" : "$0 today. Your invoice is due in " + p.paylater_days + " days", tag: "Recommended", top: true });
    }
    if (byContact()) out.push({ id: "invoice", sub: "We hold your time for you", tag: "" });
    add("card", p.card, "Visa, Mastercard, American Express, Discover", "Instant", "Card payments open soon.");
    add("ach", p.ach, "Connect your US bank account", "No card needed", "Bank payments open soon.");
    if (!wait || none) {
      add("scan", p.scan, "Scan and pay on your phone", "On your phone", "QR code payments open soon.");
      add("transfer", p.transfer, "You send it from your bank", "1 to 3 days", "Bank and wire transfers open soon.");
    }
    // PayPal is a button above; with nothing else connected, or nothing to pay yet, it's a choice like the others
    if (p.paypal && (wait || (!p.card && !p.ach && !p.transfer))) add("paypal", true, "Pay on PayPal's page", "Instant");
    return out;
  }
  function wayName(id) { return $('[data-way="' + id + '"] .pay-way-name').textContent; }
  function readyWay() { return ways().filter(function (o) { return !o.soon; })[0]; }
  // still a look at how it will be: these ways can be tried, and send nothing
  function trying(id) { return preview() && /^(card|ach|scan|transfer)$/.test(id); }
  function soonNote(id) { // why the chosen way can't be used yet, or ""
    var o = ways().filter(function (w) { return w.id === id; })[0];
    return (o && o.soon) || "";
  }

  function drawWays() {
    var opts = ways();
    payGroup.hidden = !opts.length;
    var wait = $("[data-pay-wait]");
    wait.hidden = !quote || priced();
    wait.textContent = "Nothing is charged today. We email you the final price" + (online() || preview() ? ", with a secure link to pay." : " first.");
    if (opts.length && !opts.some(function (o) { return o.id === state.payment; })) {
      var first = readyWay();
      state.payment = first ? first.id : null;
      openWay = state.payment;
    }
    each(wayEls, function (el) {
      var id = el.getAttribute("data-way");
      var o = opts.filter(function (w) { return w.id === id; })[0];
      el.hidden = !o;
      if (o) {
        el.querySelector("[data-way-sub]").textContent = o.sub;
        el.querySelector("[data-way-tag]").textContent = o.tag;
        el.classList.toggle("is-soon", !!o.soon);
        el.classList.toggle("is-top", !!o.top);
      }
      var note = el.querySelector("[data-way-soon]");
      if (!note) return;
      var soon = !!(o && o.soon), other = soon && readyWay();
      note.hidden = !soon;
      note.innerHTML = soon ? esc(o.soon) + (other ? ' To order today, <button type="button" class="way-switch" data-switch="' + other.id + '">choose ' + esc(wayName(other.id)) + "</button>." : "") : "";
      var shut = soon || (!priced() && !preview()); // nothing to fill in until there is something to pay
      each(el.querySelectorAll("[data-when-open]"), function (f) { f.hidden = shut; });
    });
    drawExpress();
    drawPanels();
  }

  function chooseWay(id) {
    var before = $(".pay-way.is-open");
    state.payment = id;
    openWay = id;
    showError(PAY, "");
    told("");
    keepInView($('[data-way="' + id + '"]'), before);
    drawPanels();
  }
  payEl.addEventListener("change", function (e) { if (e.target.name === "payment") chooseWay(e.target.value); });
  payEl.addEventListener("input", function () { told(""); });
  // the chosen one again: closes its details, or opens them
  payEl.addEventListener("click", function (e) {
    var other = e.target.closest("[data-switch]");
    if (other) {
      chooseWay(other.getAttribute("data-switch"));
      $('input[name="payment"]:checked').focus({ preventScroll: true });
      return;
    }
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
    var none = !!quote && !online(); // stand-ins until Stripe and PayPal draw or take over their buttons
    var paypal = none || (priced() && p.paypal && (p.card || p.ach || p.transfer));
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
    // Book now, pay later comes first where it's offered, above the express buttons
    var first = laterOn() && state.plan !== "deposit";
    payMain.classList.toggle("later-first", first);
    expressTitle.textContent = first ? "Or pay today" : "Express checkout";
    payLegend.textContent = !first && (paypal || any) ? "Or choose another way to pay" : "How would you like to pay?";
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
    if (open && state.payment === "ach" && onPage) getStripe().catch(function () {}); // so the bank window opens at once
    each(root.querySelectorAll("[data-test]"), function (el) {
      el.hidden = !(open && p.test_mode);
      el.textContent = el.closest("[data-pay-panel]").getAttribute("data-pay-panel") === "card"
        ? "Test mode: no real payment is taken. Use the card 4242 4242 4242 4242 with any future date and any security code."
        : "Test mode: no real payment is taken. Choose a test bank in Stripe's window.";
    });
    drawBank();
    drawScan();
    if (quote) { drawTransfer(); drawTransferSample(); }
    if (quote) { drawContactNote(); drawLaterNote(); }
    drawDue();
    updateSubmit();
  }

  // the same short facts on every way to pay: how much, and when
  function drawFacts(id, box) {
    if (!box) return;
    var p = catalog.payments;
    var rows = [];
    if (priced()) {
      if (id === "card") rows = [["You pay", money(charge())], ["When", "Today, with your order"]];
      if (id === "ach") rows = [["You pay", money(charge())], ["When", "Today, with your order"], ["Bank takes", "Up to 4 business days"]];
      if (id === "scan") rows = [["You pay", money(charge())], ["When", "Today, on your phone"]];
      if (id === "paypal") rows = [["You pay", money(charge())], ["When", "Today, with your order"]];
      if (id === "transfer") rows = [["You send", money(charge())], ["When", "Within " + p.transfer_days + " business days"]];
      if (id === "paylater") rows = [["Due today", money(0)], ["Your invoice", money(quote.total)], ["Due by", laterDay()]];
      if (id === "invoice") rows = [["You pay", money(charge())], ["When", "When we contact you"], ["Your booking", "Confirmed once it's paid"]];
    }
    if (quote && !priced() && !/^(paylater|invoice)$/.test(id)) rows = [["Due today", money(0)], ["You pay", "Once the price is final"]];
    box.hidden = !rows.length;
    box.innerHTML = rows.map(function (r) { return "<div><dt>" + r[0] + "</dt><dd>" + esc(r[1]) + "</dd></div>"; }).join("");
  }

  function drawTransfer() {
    var p = catalog.payments;
    $("[data-transfer-steps]").innerHTML = [
      "Place your order to get our bank details and your payment reference.",
      "Send " + (priced() ? money(charge()) : "the final amount") + " within " + p.transfer_days + " business days.",
      "We email you when it arrives."
    ].map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("");
  }

  // the preview shows where the bank details will be, with numbers that can't be mistaken for real ones
  function drawTransferSample() {
    var box = $("[data-transfer-sample]");
    box.hidden = !preview();
    if (!box.hidden && !box.innerHTML) {
      box.innerHTML = '<h3 class="panel-title">Where to send it</h3>' + detailRows([["Account name", "Complete Drone Imagery LLC"], ["Routing number", "000000000 (sample)"],
        ["Account number", "0000 0000 0000 (sample)"], ["Payment reference", "Your order number"]]);
    }
  }

  /* ---- pay by bank ----
     The list only finds the bank's name. Signing in happens in Stripe's own window
     (Financial Connections), which knows every bank it can reach; the payment is then
     confirmed here, under the words that allow the debit. */
  var BANKS = ("Chase|Bank of America|Wells Fargo|Citibank|Capital One|U.S. Bank|PNC Bank|Truist|TD Bank|" + // these nine show first
    "Achieva Credit Union|Addition Financial Credit Union|Alliant Credit Union|Ally Bank|America First Credit Union|American Express|Ameris Bank|Arvest Bank|Associated Bank|Axos Bank|" +
    "BankUnited|Bank OZK|BECU|BMO|Charles Schwab Bank|Chime|Citizens Bank|City National Bank|Community First Credit Union|Discover|EverBank|Fairwinds Credit Union|Fidelity|" +
    "Fifth Third Bank|First Citizens Bank|First Federal Bank|First Horizon Bank|First Tech Federal Credit Union|Florida Credit Union|Frost Bank|Golden 1 Credit Union|GTE Financial|" +
    "Hancock Whitney|Huntington Bank|JAX Federal Credit Union|KeyBank|M&T Bank|Marcus by Goldman Sachs|Mercury|MIDFLORIDA Credit Union|Morgan Stanley|Mountain America Credit Union|" +
    "Navy Federal Credit Union|Old National Bank|PenFed Credit Union|Regions Bank|Santander Bank|SchoolsFirst Federal Credit Union|Seacoast Bank|SoFi|SouthState Bank|" +
    "Space Coast Credit Union|State Employees' Credit Union|Suncoast Credit Union|Synchrony Bank|USAA|Valley Bank|VyStar Credit Union|Webster Bank|Zions Bank").split("|");
  var OTHER_BANK = "Another bank";
  var bank = "";          // the name chosen
  var bankAll = false;    // every bank on the list, or the first nine
  var linked = null;      // the account chosen in Stripe's window: {ref, name, last4}
  var bankName = $("#f-bank-name");
  var bankSearch = $("#f-bank-search");
  var banksEl = $("[data-banks]");
  var linkedEl = $("[data-bank-linked]");
  function isLinked() { return !!(linked && pending && pending.ref === linked.ref); }
  function initials(name) {
    if (name === OTHER_BANK) return "+";
    if (/^[A-Z&.]{2,4}\b/.test(name)) return name.split(" ")[0].replace(/\./g, "").replace(/[^A-Z&]/g, "").slice(0, 4);
    var w = name.replace(/\b(of|by|and)\b/g, "").split(/\s+/).filter(Boolean);
    if (w.length > 1 && /^(Bank|Credit)$/.test(w[1])) w.length = 1;
    return (w.length > 1 ? w[0][0] + w[1][0] : name.slice(0, 2)).toUpperCase();
  }
  // other names people type for the same bank
  var ALSO = { "Chase": "jp morgan chase", "Bank of America": "bofa boa", "Citibank": "citigroup", "Truist": "bbt suntrust", "U.S. Bank": "usbank", "BMO": "harris bank of the west", "Charles Schwab Bank": "td ameritrade", "First Citizens Bank": "silicon valley svb", "PenFed Credit Union": "pentagon", "M&T Bank": "mt peoples united" };
  function plain(t) { return t.toLowerCase().replace(/[^a-z0-9]/g, ""); }
  function drawBanks() {
    var q = plain(bankSearch.value);
    var list = q ? BANKS.filter(function (b) { return plain(b).indexOf(q) > -1 || plain(ALSO[b] || "").indexOf(q) > -1; }) : bankAll ? BANKS.slice() : BANKS.slice(0, 9);
    if (!q && bank && bank !== OTHER_BANK && list.indexOf(bank) < 0) list.unshift(bank);
    list.push(OTHER_BANK);
    banksEl.innerHTML = list.map(function (b) {
      return '<label class="bank-tile"><input type="radio" name="bank" value="' + esc(b) + '"' + (b === bank ? " checked" : "") + '><span><i aria-hidden="true">' + esc(initials(b)) + "</i><b>" + esc(b) +
        (b === OTHER_BANK ? "<small>" + (q && list.length === 1 ? "Not on this short list? Find it in the secure window" : "Find yours in the secure window") + "</small>" : "") + "</b></span></label>";
    }).join("");
    banksEl.classList.toggle("is-all", bankAll && !q);
    var all = $("[data-bank-all]");
    all.hidden = !!q;
    all.textContent = bankAll ? "Show fewer" : "Show all banks";
    all.setAttribute("aria-expanded", String(bankAll));
    if (q) say(list.length === 1 ? "No bank with that name on the list" : (list.length - 1) + " found");
  }
  function drawBank() {
    if (!banksEl.innerHTML) drawBanks();
    var on = isLinked();
    $("[data-bank-pick]").hidden = on || !(preview() || (priced() && catalog.payments.ach && catalog.payments.publishable_key));
    $("[data-bank-transfer]").hidden = !ways().some(function (w) { return w.id === "transfer"; });
    linkedEl.hidden = !on;
    if (on) {
      var pay = money(charge());
      linkedEl.innerHTML = '<div class="bank-account"><i aria-hidden="true">' + esc(initials(linked.name)) + "</i><p><b>" + esc(linked.name) + "</b>" + (linked.last4 ? "<span>Account ending in " + esc(linked.last4) + "</span>" : "") +
        '</p><button type="button" class="way-switch" data-bank-change>Change</button></div><p class="bank-mandate">By clicking Pay ' + pay + ", you authorize Complete Drone Imagery LLC to debit the bank account specified above for any amount owed for charges arising from your use of Complete Drone Imagery LLC's services and/or purchase of products from Complete Drone Imagery LLC, pursuant to Complete Drone Imagery LLC's website and terms, until this authorization is revoked. You may amend or cancel this authorization at any time by providing notice to Complete Drone Imagery LLC with 30 (thirty) days notice.</p>";
    }
  }
  bankSearch.addEventListener("input", drawBanks);
  banksEl.addEventListener("change", function (e) { bank = e.target.value; showError(PAY, ""); updateSubmit(); });
  $("[data-bank-all]").addEventListener("click", function () { bankAll = !bankAll; drawBanks(); });
  bankName.addEventListener("input", function () { if (bankName.getAttribute("aria-invalid")) checkBankName(); });
  linkedEl.addEventListener("click", function (e) {
    if (!e.target.closest("[data-bank-change]")) return;
    linked = null;
    dropPending().catch(function () {});
    drawPanels();
    bankSearch.focus();
  });
  function checkBankName() { // a bank debit needs a first and a last name
    var ok = /\S{2,}\s+(.*\s)?\S{2,}/.test(bankName.value.trim());
    fieldError(bankName, ok ? "" : bankName.getAttribute("data-msg"));
    return ok;
  }
  function checkBank() {
    if (isLinked()) return true;
    if (!bank) {
      showError(PAY, "Choose your bank first.");
      banksEl.querySelector("input").focus();
      return false;
    }
    if (checkBankName()) return true;
    bankName.focus();
    return false;
  }

  function payByBank() {
    var p = null;
    busy("Connecting your bank");
    getStripe().then(function () { return placeOrder("ach", true); }).then(function (placed) {
      p = placed;
      if (!p) return false;
      if (p.amount !== charge()) throw changedPrice();
      if (isLinked()) return true;
      busy("Opening your bank");
      return stripe.collectBankAccountForPayment({
        clientSecret: p.secret,
        params: { payment_method_type: "us_bank_account", payment_method_data: { billing_details: { name: bankName.value.trim(), email: val("email") } } },
        expand: ["payment_method"]
      }).then(function (r) {
        if (r.error) throw r.error;
        if (r.paymentIntent.status === "requires_payment_method") throw new Error("The bank window was closed before you finished. Nothing was charged. Try again, or choose another way to pay.");
        var us = (r.paymentIntent.payment_method && r.paymentIntent.payment_method.us_bank_account) || {};
        linked = { ref: p.ref, name: us.bank_name || (bank === OTHER_BANK ? "Your bank account" : bank), last4: us.last4 || "" };
        busy("");
        drawPanels();
        linkedEl.focus({ preventScroll: true });
        say("Your bank account is connected. Check it, then pay.");
        return false; // they see the account and the words that allow the debit, then pay
      });
    }).then(function (go) {
      if (!go) return null;
      busy("Paying " + money(p.amount));
      return stripe.confirmUsBankAccountPayment(p.secret).then(function (r) {
        if (r.error) throw r.error;
        if (/^(processing|succeeded)$/.test(r.paymentIntent.status)) return finish(p.ref, p.token, p.pi);
        throw new Error("Your bank didn't accept this payment, and nothing was charged. Try another account, or choose another way to pay.");
      });
    }).catch(function (err) {
      if (err.payment_intent && /^(succeeded|processing)$/.test(err.payment_intent.status)) return finish(p.ref, p.token, p.pi);
      if (isLinked()) { linked = null; }
      failed(timedOut(err));
      drawPanels();
    });
  }

  /* ---- a QR code: the order is held, and the code opens it on a phone to pay there ---- */
  var SCAN_FOR = 40 * 60000; // as long as the server holds the time
  var scanTimer = 0;
  function scanning() { return !!(pending && pending.link); }
  function drawScan() {
    var on = scanning(), code = $("[data-scan-code]"), wait = $("[data-scan-wait]");
    var text = on ? pending.link : preview() ? "https://completedroneimagery.com" : "";
    if (code.getAttribute("data-of") !== text) {
      code.setAttribute("data-of", text);
      code.innerHTML = text ? window.cdiQr(text) + (on ? "" : '<span class="scan-sample">Sample</span>') : '<p>Your code appears here</p>';
    }
    code.classList.toggle("is-empty", !text);
    wait.hidden = !(on || preview());
    if (on) wait.innerHTML = '<span class="spin" aria-hidden="true"></span> <span>Waiting for your payment of <strong>' + money(pending.amount) + "</strong>. We hold your time until " + esc(pending.until) + ".</span>";
    else wait.textContent = "This is a sample code. Yours is made for each order once the Stripe account is connected.";
    $("[data-scan-actions]").hidden = !on;
  }
  function startScan() {
    busy("Making your QR code");
    placeOrder("card", false, true).then(function (p) {
      if (!p) return;
      busy("");
      drawPanels();
      say("Your QR code is ready. Scan it with your phone to pay.");
      watchScan();
    }).catch(failed);
  }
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
    dropPending().then(function (paid) {
      if (paid) return;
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
    var name = bank && bank !== OTHER_BANK ? bank : "your bank";
    told({
      card: "The card form is filled in correctly.",
      ach: "Stripe's secure window opens here to sign in to " + name + ".",
      scan: "Your order's own QR code appears here, and this page waits for the payment.",
      transfer: "The order is placed here, and the bank details appear with a payment reference.",
      paypal: "PayPal's secure page opens here.",
      paylater: "Your time is booked here, and your invoice is emailed with " + catalog.payments.paylater_days + " days to pay.",
      invoice: "Your order is placed here and your time is held. We contact you to take the payment."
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
    $("[data-later-note]").textContent = priced()
      ? "Booked right away. We email your invoice" + (online() || preview() ? " with a link to pay." : ".")
      : "Your " + catalog.payments.paylater_days + " days start once the price is final.";
  }
  function checkLater() {
    var none = !laterCompany.value.trim();
    fieldError(laterCompany, none ? laterCompany.getAttribute("data-msg") : "");
    if (none) laterCompany.focus();
    return !none;
  }
  laterCompany.addEventListener("input", function () { if (laterCompany.value.trim()) fieldError(laterCompany, ""); });

  /* ---- nothing is connected yet: the business takes the payment itself ---- */
  function drawContactNote() {
    $("[data-contact-note]").hidden = priced(); // the facts above it say the rest
    $("[data-contact-note]").textContent = "We email the final price first, then contact you to pay.";
  }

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
    theme: "night",
    variables: {
      colorPrimary: "#ffffff",
      colorBackground: "#161616",
      colorText: "#ffffff",
      colorTextSecondary: "#a7a7a7",
      colorTextPlaceholder: "#8c8c8c",
      colorDanger: "#ff8a80",
      fontFamily: "Archivo, system-ui, sans-serif",
      fontSizeBase: "16px",
      borderRadius: "14px",
      spacingUnit: "5px"
    },
    rules: {
      ".Label": { color: "rgba(255, 255, 255, 0.9)", fontWeight: "600", fontSize: "15px", marginBottom: "7px" },
      ".Input": { border: "1.5px solid rgba(255, 255, 255, 0.14)", backgroundColor: "#161616", boxShadow: "none", padding: "14px 16px" },
      ".Input:hover": { borderColor: "rgba(255, 255, 255, 0.4)" },
      ".Input:focus": { borderColor: "#ffffff", backgroundColor: "#1c1c1c", boxShadow: "0 0 0 4px rgba(255, 255, 255, 0.12)" },
      ".Input--invalid": { borderColor: "#ff8a80", boxShadow: "none" },
      ".Error": { color: "#ff8a80", fontWeight: "600", fontSize: "14px" }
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
    else if (bankPay) words = isLinked() ? "Pay " + money(now) : "Continue with " + (bank && bank !== OTHER_BANK ? bank : "your bank");
    else if ((way === "card" || way === "ach") && !onPage && !preview()) words = "Continue to secure payment";
    else if (way === "card") words = "Pay " + money(now) + (state.plan === "deposit" && !isWeb() ? " deposit" : "");
    else if (way === "paypal") words = "Pay " + money(now) + " with PayPal";
    else if (way === "transfer") words = "Get the bank details";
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
    pending = null;
    linked = null;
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
    if (err.type === "card_error") text += " Nothing was charged. Try another card, or choose another way to pay.";
    showError(PAY, text);
    if (err.code === "price_changed") {
      // look at the new prices first
      quote = null;
      quoteKey = "";
      api("catalog.php").then(function (d) { catalog = d; }).catch(function () {}).then(loadQuote).then(function () {
        // the amount is part of the agreement, so a new one is signed again
        if (step === PAY && mustSign() && !signed) { go(SIGN); showError(SIGN, (quote.total == null ? "Part of the price has to be confirmed first." : "The total changed to " + money(quote.total) + ".") + " Check it, then sign the agreement again."); }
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
    body.plan = (way === "invoice" && !isWeb()) || way === "paylater" ? "full" : state.plan;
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
      busy(scan ? "Making your QR code" : way === "invoice" || way === "paylater" || way === "transfer" || !priced() ? "Placing your order" : "Holding your time");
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
  policyBoxes.forEach(function (x) { x.addEventListener("change", function () { if (policiesOk()) showError(PAY, ""); updateSubmit(); }); });
  shutButton(submitBtn, function () { return quote && !working && !policiesOk(); }, askPolicies);

  // everything filled in and agreed to
  function canOrder() {
    if (working) return false;
    if (!checkPackage()) { go(1); return false; }
    if (!checkTime()) { go(2); return false; }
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
    if (!preview()) { expressNote.textContent = name + " isn't open yet. Choose another way to pay below."; return true; }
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
    var soon = soonNote(way), other = soon && readyWay();
    if (soon) return showError(PAY, soon + (other ? " Choose " + wayName(other.id) + " to place your order today." : ""));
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
      if (step === 2 && !checkTime()) return;
      if (step === 3 && !checkDetails()) return;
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
    var error = doneEl.querySelector("[data-done-error]");
    var paid = params.get("paid") || "";
    var paypal = params.get("paypal") || "";
    var tries = 0, looks = 0, said = "";
    var onPhone = params.get("pay") === "1"; // the QR code was scanned: go straight to the payment
    keep(null);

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
      var web = b.kind === "web", first = web && b.deposit && !b.deposit_paid; // a website's first payment
      var link = web ? "The other " + (b.due_now || "") + " is due before your website goes live. We email you when it's time."
        : "Pay the other " + (b.due_now || "") + " before delivery. We email you the link.";
      if (b.status === "cancelled") {
        return ["This order was cancelled", st === "failed" ? "The payment didn't go through, so the time has been released." : "The time has been released.", "Cancelled", true];
      }
      if (checking) return ["Confirming your payment", "This takes a few seconds.", "Pending", false];
      if (onPhone && b.can_pay) return ["Opening your payment", "You pay " + (b.due_now || "") + " on Stripe's secure page.", "Pending", false];
      var billTo = b.email + (b.bill_email ? " and " + b.bill_email : "");
      if (b.delivery && web) return ["Your website is live", "Open it below. Thank you for choosing us.", "Live", false];
      if (b.delivery) return ["Your media is ready", "Download it below." + (inv && inv.owed ? " Invoice " + inv.number + " is due by " + inv.due + "." : ""), inv && inv.state === "overdue" ? "Invoice overdue" : "Completed", !!inv && inv.state === "overdue"];
      if (b.status === "completed" && st === "paid") return ["This order is complete", "Thank you for choosing us.", "Completed", false];
      if (b.agreement && b.agreement.status === "to_sign") {
        return ["Sign your agreement", "Your total is " + b.total + ". Read both, sign, then tick the boxes." + (b.can_pay || b.pay_ways.length ? " Then you can pay." : ""), "Waiting for your signature", false];
      }
      if (b.can_pay) {
        return ["Payment not finished", again + "Pay now to confirm your booking. We hold your time for a short while.", "Pending", true];
      }
      if (st === "refunded") return ["This payment was refunded", "Your refund is on its way. Banks can take 5 to 10 business days.", "Refunded", true];
      if (st === "disputed") return ["This payment is being looked at", "Your bank is checking this payment. Questions? Contact us.", "Pending", true];
      if (st === "paid") return ["Payment received", "You're booked, thank you. We emailed your confirmation" + (inv ? " and paid invoice" : "") + " to " + b.email + ".", "Payment received", false];
      if (st === "processing") return ["You're booked, payment pending", "The payment can take up to 4 business days. We email you when it arrives.", "Pending", false];
      if (st === "awaiting_transfer" && b.transfer) return ["You're almost booked", "Send " + b.transfer.amount + " to the account below" + (b.transfer.by ? " by " + b.transfer.by : "") + ", with your payment reference. We emailed you these details too.", "Waiting for your transfer", false];
      if (st === "expired") return ["We haven't received your transfer", b.pay_ways.length ? "Pay online now to keep your time. Already sent it? Contact us." : "Already sent it? Contact us to keep your time.", "Transfer not received", true];
      if (st === "failed") return ["Your payment didn't go through", "Nothing was taken. " + (b.pay_ways.length ? "Pay another way below to keep your booking." : "Contact us to keep your booking."), "Payment failed", true];
      if (b.rest_open) return [st === "deposit_paid" ? "First payment received" : "You're booked", again + (st === "deposit_paid" ? "You're booked, thank you. " : "") + link, "Booked", false];
      if (web && b.due_now && inv && b.paid_total !== "$0.00" && !first && inv.state !== "overdue") {
        return ["Your website is ready", again + "Pay the last " + b.due_now + " and we put it live. " + (b.pay_ways.length ? "You can pay below." : "We contact you to take it."), "Payment due", false];
      }
      if (!web && (st === "deposit_paid" || (b.deposit && b.deposit_paid))) return ["Deposit received", again + "You're booked, thank you. " + link, "Deposit paid", false];
      if (b.terms.request === "requested") return ["Net 30 request received", "Your time is held. We look at each request ourselves, then email your invoice to " + billTo + ".", "Pending", false];
      if (b.total == null && !inv) return ["Order received", "We hold your time and email the final price to " + billTo + "." + (b.terms.later ? " Then you have " + b.terms.days + " days to pay." : " Payment is due then."), "Price to confirm", false];
      if (inv && inv.state === "overdue") return ["Your invoice is overdue", "Invoice " + inv.number + " was due on " + inv.due + ". " + (b.pay_ways.length ? "Pay it online below." : "Please pay it now, or contact us."), "Overdue", true];
      if (inv) {
        var atBooking = inv.due === inv.issued, held = b.status === "pending";
        var due = !atBooking ? (b.pay_ways.length ? (b.terms.later ? "Pay it online any time up to " : "Pay it online now, or any time before ") + inv.due + "." : "It's due by " + inv.due + ".")
          : (first ? "Your first payment of " + b.due_now : "Payment") + " is due now" + (b.pay_ways.length ? ". Pay it online below." : b.pay_note ? "." : ". We contact you to take it.");
        return [held ? "Order received" : "You're booked", again + (inv.sent ? "Invoice " + inv.number + " was emailed to " + billTo + ". " : "Your invoice " + inv.number + " is below. ") +
          due + (held ? " Your booking is confirmed once it's paid." : ""), b.terms.later ? "Pay by " + inv.due : atBooking ? "Payment due" : "Invoice sent", false];
      }
      if (b.status === "pending") return [b.agreement && b.agreement.status !== "to_sign" ? "Agreement signed" : "Order received", again + "We hold your time and email your invoice to " + billTo + "." + (b.terms.later ? " You have " + b.terms.days + " days to pay." : " Your booking is confirmed once it's paid."), "Invoice to follow", false];
      return ["You're booked", "We emailed your confirmation to " + b.email + ". Your invoice is next.", "Pending", false];
    }

    function draw(b) {
      var inv = b.invoice, web = b.kind === "web";
      setKind(web ? "web" : "shoot");
      // back from Stripe's page after paying an invoice: Stripe may need a few seconds to report it
      var paying = paid.indexOf("cs_") === 0 && b.due_now && ["processing", "refunded", "disputed", "failed"].indexOf(b.payment_status) < 0;
      var checking = b.status !== "cancelled" && (((paid || paypal) && b.can_pay) || paying) && tries < 5;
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
        [web ? "First meeting" : "Date and time", b.date + "\n" + b.time + " Eastern Time" + (b.meeting ? "\n" + b.meeting.say : "")], [web ? "Business address" : "Address", b.address], [b.terms.later ? "Payment" : "Paying by", b.pay_wish ? b.pay_wish.charAt(0).toUpperCase() + b.pay_wish.slice(1) + ", once the price is final" : b.payment_way]].concat(sign ? [["Agreement", sign.label]] : []).forEach(function (r) {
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

      var a = "";
      if (!checking) {
        var media = /^https:\/\//.test(b.delivery || "");
        if (media) a += '<a class="btn btn-white" href="' + esc(b.delivery) + '" target="_blank" rel="noopener">' + (web ? "Open your website" : "Download your media") + '<span class="visually-hidden">, opens in a new tab</span></a>';
        (toSign ? [] : b.pay_ways).forEach(function (way, i) { // signed first, then paid
          a += '<button type="button" class="btn ' + (i || media ? "btn-line" : "btn-white") + '" data-pay-again="' + way + '">' +
            (way === "card" ? "Pay " + esc(b.due_now) + (b.pay_bank ? " by card or bank" : " by card") : way === "paypal" ? "Pay with PayPal" : "Contact me to pay") + "</button>";
        });
        if (sign && sign.pdf) a += '<a class="btn btn-line" href="' + esc(sign.pdf) + '" target="_blank" rel="noopener">View your agreement<span class="visually-hidden">, opens in a new tab</span></a>';
        if (inv) a += '<a class="btn btn-line" href="' + esc(inv.pdf) + '" target="_blank" rel="noopener">Invoice PDF<span class="visually-hidden">, opens in a new tab</span></a>';
        a += '<a class="btn btn-line" href="order.html">' + (b.status === "cancelled" ? "Choose a new time" : "Place another order") + "</a>";
      }
      actions.innerHTML = a;
      each(actions.querySelectorAll("[data-pay-again]"), function (btn) {
        btn.addEventListener("click", function () { payAgain(btn.getAttribute("data-pay-again"), btn); });
      });
      if (!checking && said !== w[0]) say(w[0] + ". " + w[1]);
      if (!checking) said = w[0];
      var go = onPhone && b.can_pay && actions.querySelector('[data-pay-again="card"]');
      if (onPhone && !checking) { // once: coming back from the payment page doesn't open it again
        onPhone = false;
        params.delete("pay");
        history.replaceState(null, "", "order.html?" + params.toString());
      }
      if (go) payAgain("card", go);
    }

    // an order signed after it was placed: the same sheet, on the order's own page
    var signBox = doneEl.querySelector("[data-done-sign]");
    var signErr = signBox.querySelector("[data-done-sign-error]");
    var signBtn = signBox.querySelector("[data-done-sign-send]");
    var signWords = signBtn.innerHTML;
    var signing = null; // the order on the sheet
    var signFail = function (msg) { signErr.textContent = msg || ""; signErr.hidden = !msg; };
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
      btn.innerHTML = '<span class="spin" aria-hidden="true"></span> ' + (method === "invoice" ? "One moment" : "Opening secure payment");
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
  try {
    var open = JSON.parse(sessionStorage.getItem("cdi-open-order") || "null");
    if (open) { pending = { ref: open.ref, token: open.token, pi: "", key: "" }; dropPending().catch(function () {}); }
  } catch (e) { /* storage is off */ }
  if (window.location.hash && "scrollRestoration" in history) history.scrollRestoration = "manual";
  drawProgress();
  ready.then(drawAreas);
  fromHash();
  window.addEventListener("hashchange", fromHash);
})();
