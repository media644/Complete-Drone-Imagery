/* Order page: book a shoot in five steps, all on this page.
   1. Service   the photo tiles
   2. Package   packages, property size and add ons, from the booking system (api/)
   3. Time      open dates and start times, worked out from business hours and the
                bookings already made
   4. Details   contact, shoot address and where the shoot is (for any travel fee)
   5. Payment   the order summary, the full amount or a deposit, then Apple Pay, Google
                Pay, PayPal, card or bank account (Stripe's fields on this page), a bank
                or wire transfer, or an invoice. Which ones show is set in the admin.
   Afterwards the same page shows the order, its payment and invoice (PDF), and buttons to
   pay what is owed online (order.html?booking=REF&t=TOKEN).
   Prices always come from the server; the "Current total" shown on the way is the same
   calculation, for the customer to see as they choose.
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
  // shoots booked through the steps below; web development has its own request form
  var tiles = Array.prototype.slice.call(root.querySelectorAll(".mission-btn:not([data-project])"));
  var missions = root.querySelector(".missions");
  var doneEl = wizard.querySelector("[data-done]");
  var unavailable = wizard.querySelector("[data-unavailable]");
  var last = stepEls.length - 1;
  var params = new URLSearchParams(window.location.search);
  var wantPackage = (params.get("package") || "").toLowerCase();
  var wantFor = window.location.hash.replace("#", "");
  var step = 0;
  var reached = 0;
  var moving = false;

  var catalog = null;
  var state = { service: null, name: "", pkg: null, size: null, addons: [], date: null, time: null, area: null, plan: "full", payment: null };
  var monthCache = {};
  var month = null; // "YYYY-MM" on screen
  var monthInfo = null;

  /* ---------- small helpers ---------- */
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
    if (pending && to < 4) dropPending().catch(function () {}); // changing the order frees the unpaid one
    if (to === 2) openCalendar();
    if (to === 4) loadQuote();
    document.documentElement.classList.toggle("has-pay-bar", to === 4);
    wizard.setAttribute("data-drone-away", to > 0 ? "on" : "off"); // nothing flies in front of the form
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
  var ready = api("catalog.php").catch(function () {
    return new Promise(function (go) { setTimeout(go, 1200); }).then(function () { return api("catalog.php"); });
  }).then(function (data) {
    catalog = data;
    // a service hidden in the admin can't be booked: hide its tile
    var live = data.services.map(function (x) { return x.slug; });
    tiles.forEach(function (t) {
      if (live.indexOf(t.getAttribute("data-service")) < 0) t.closest("li").hidden = true;
    });
    drawHow(data.payments);
    if (data.agreement) each(document.querySelectorAll("[data-agreement]"), function (a) { a.href = data.agreement; });
    if (data.signing) { // the agreement comes by email to sign; the box only says it was read
      $("[data-agree-words]").textContent = "I've read the";
      $("[data-agree-sign]").hidden = false;
      document.querySelector("[data-how-sign]").hidden = false;
    }
    if (data.hours.some(function (h) { return h.open; })) {
      $("[data-hours-hint]").textContent = "Times are Eastern Time. We shoot " + hoursText(data.hours) + "." + (data.lead_hours >= 24 ? " Please book at least " + data.lead_hours + " hours ahead." : "");
    }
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
    var pay = !any ? "Place your order and we email your invoice, which says how to pay it."
      : p.deposit_percent ? "Pay the full amount, or a " + p.deposit_percent + "% deposit now and the rest before delivery. The deposit is not refundable."
      : "Pay the full amount when you place your order.";
    how.querySelector("[data-how-pay]").textContent = pay;
    how.querySelector("[data-how-invoice]").textContent = "Due " + p.invoice_days + " days after we send it" + (p.net30 ? ". Companies can ask for Net 30, and we approve each request" : "") + ".";
    how.querySelector("[data-how-transfer]").textContent = "Your time is held for " + p.transfer_days + " business days while your transfer arrives.";
    how.querySelector("[data-how-rest]").hidden = !(any && p.deposit_percent);
  }

  // Book now, pay later is only for the service set in the admin (residential real estate):
  // nothing about it shows for any other service
  function laterOn() { return !!catalog.payments.paylater && state.service === catalog.payments.paylater_service; }
  function drawLater() {
    document.querySelector("[data-how-later]").hidden = !laterOn();
    document.querySelector("[data-how-later-text]").textContent = "Nothing to pay when you book. Your invoice is due in " + catalog.payments.paylater_days + " days.";
  }

  function hoursText(hours) {
    var open = hours.filter(function (h) { return h.open; });
    var same = open.every(function (h) { return h.open === open[0].open && h.close === open[0].close; });
    if (!same) return "on the days shown";
    var days = open.map(function (h) { return h.day; });
    var span = days.length > 2 ? days[0] + " to " + days[days.length - 1] : days.join(" and ");
    return span + ", " + open[0].open + " to " + open[0].close;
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
        clearTime();
        invalidateFrom(2);
        each(root.querySelectorAll("[data-picked-img]"), function (img) { img.src = tile.getAttribute("data-thumb"); });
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
      html += "<legend>" + esc(cats.length > 1 ? c.title : "Packages") + "</legend>";
      if (c.intro.length) html += '<p class="group-hint">' + esc(c.intro.join(" ")) + "</p>";
      if (c.sizes.length) {
        html += '<div class="size-row"><p class="size-label" id="size-' + c.id + '">Property size</p><div class="chip-set" role="radiogroup" aria-labelledby="size-' + c.id + '">';
        c.sizes.forEach(function (s, i) {
          html += '<label class="check-chip"><input type="radio" name="size" value="' + i + '"' + (state.size === i ? " checked" : "") + "><span>" + check + esc(s) + "</span></label>";
        });
        html += "</div></div>";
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
      html += "</fieldset>";
    });
    if (laterOn()) html += '<p class="pack-note"><strong>Book now, pay later.</strong> For residential real estate you can book without paying today. Choose it on the last step, and your invoice is due in ' + catalog.payments.paylater_days + " days.</p>";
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
        el.textContent = now != null ? money(now) : from != null && p.tiers ? "From " + money(from) : "Price to be confirmed";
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
    drawTotals();
  }

  // "Current total" on every step, always in step with the package, extras and area
  function drawTotals() {
    var found = state.pkg ? findPackage(state.pkg) : null;
    var sum = found ? estimate() : null;
    var html = "";
    if (found) {
      if (sum.known == null) html = found.cat.sizes.length && state.size == null ? "Choose the property size to see the price" : "Price confirmed after booking";
      else html = "<span>Current total</span> <strong>" + money(sum.known) + "</strong>" + (sum.open ? " <small>plus what we price for you</small>" : "");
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
    if (state.area) {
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
    }
    showError(1, "");
    updatePackages();
  });

  function checkPackage() {
    var any = categoriesFor(state.service).some(function (c) { return c.packages.length; });
    if (!any) return true;
    var found = state.pkg ? findPackage(state.pkg) : null;
    if (!found) { showError(1, "Choose a package to continue."); return false; }
    if (found.cat.sizes.length && state.size == null) { showError(1, "Choose the property size to continue."); return false; }
    return true;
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
    timesWrap.hidden = true;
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
    var list = (monthInfo && monthInfo.days[state.date]) || [];
    $("[data-times-title]").textContent = "Start times on " + niceDate(state.date);
    var html = "";
    list.forEach(function (t) {
      html += '<label class="pill-choice"><input type="radio" name="time" value="' + t + '"' + (state.time === t ? " checked" : "") + "><span>" + niceTime(t) + "</span></label>";
    });
    timesEl.innerHTML = html;
    timesWrap.hidden = false;
  }

  timesEl.addEventListener("change", function (e) {
    if (e.target.name !== "time") return;
    state.time = e.target.value;
    showError(2, "");
  });

  function checkTime() {
    if (!state.date) { showError(2, "Choose a date to continue."); return false; }
    if (!state.time) { showError(2, "Choose a start time to continue."); return false; }
    return true;
  }

  /* ---------- step 4: details ---------- */
  var form = $("[data-details]");
  var areasEl = $("[data-areas]");

  function drawAreas() {
    if (!catalog || areasEl.childElementCount) return;
    var html = "";
    catalog.areas.forEach(function (a) {
      var fee = a.fee === 0 ? "No travel fee" : a.fee ? money(a.fee) + " travel fee" : "Travel fee confirmed after booking";
      html += '<label class="check-chip area-chip"><input type="radio" name="area" value="' + a.id + '"><span>' + check + esc(a.name) + " <em>" + fee + "</em></span></label>";
    });
    html += '<label class="check-chip area-chip"><input type="radio" name="area" value="other"><span>' + check + "Somewhere else <em>Travel fee confirmed after booking</em></span></label>";
    areasEl.innerHTML = html;
  }

  // A ZIP code listed on an area (in the admin) chooses that area.
  form.addEventListener("input", function (e) {
    if (e.target.name !== "zip" || !catalog) return;
    var zip = e.target.value.replace(/\D/g, "").slice(0, 5);
    if (zip.length !== 5) return;
    catalog.areas.forEach(function (a) {
      if (a.zips.indexOf(zip) < 0) return;
      var input = areasEl.querySelector('input[value="' + a.id + '"]');
      if (input) { input.checked = true; state.area = String(a.id); drawTotals(); }
    });
  });

  form.addEventListener("change", function (e) {
    if (e.target.name === "area") { state.area = e.target.value; showError(3, ""); drawTotals(); }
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
    if (!state.area) {
      showError(3, "Choose where the shoot is.");
      var first = areasEl.querySelector("input");
      if (first) first.focus();
      return false;
    }
    showError(3, "");
    return true;
  }

  /* ---------- step 5: payment ----------
     Left: the full amount or a deposit, the express buttons (Apple Pay, Google Pay,
     PayPal), then the other ways to pay. Right: the order summary. Amounts come from the
     server (quote.php), with sales tax for the address, and an order is only taken at the
     total shown here. Card numbers and bank logins go into Stripe's own fields.
     A way to pay that isn't connected yet says "Opens soon" and can't be chosen. */
  var reviewEl = $("[data-review]");
  var payMain = $("[data-pay-main]");
  var planGroup = $("[data-plan-group]");
  var planEl = $("[data-plan]");
  var planNote = $("[data-plan-note]");
  var expressEl = $("[data-express]");
  var walletsEl = $("[data-wallets]");
  var paypalBtn = $("[data-paypal]");
  var payGroup = $("[data-pay-group]");
  var payLegend = $("[data-pay-legend]");
  var payEl = $("[data-pay]");
  var agreeBox = $("[data-agree]");
  var agreeDeposit = $("[data-agree-deposit]");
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
    var area = areaInfo();
    if (area.fee !== 0) lines.push({ label: "Travel fee, " + area.name, cents: area.fee });
    return lines;
  }

  function orderBody() {
    return {
      service: state.service, package: state.pkg, size: state.size, addons: state.addons,
      date: state.date, time: state.time, area: state.area,
      name: val("name"), company: val("company"), email: val("email"), phone: val("phone"),
      street: val("street"), unit: val("unit"), city: val("city"), state: val("state"), zip: val("zip"),
      details: val("details"), website: val("website")
    };
  }

  /* ---- what is due ---- */
  function priced() { return !!(quote && quote.total > 0); }
  // what an online payment takes now, whichever way is chosen
  function charge() { return !priced() ? null : state.plan === "deposit" ? quote.deposit : quote.total; }
  function billed() { return state.payment === "invoice" || state.payment === "paylater"; } // nothing today
  function dueNow() { return !quote || quote.total == null ? null : billed() ? 0 : charge(); }
  function online() {
    var p = catalog.payments;
    return p.card || p.ach || p.transfer || p.paypal;
  }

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
      if (step === 4) say("Current total " + (quote.total == null ? "confirmed after booking" : money(quote.total)));
    }).catch(function (err) {
      if (quoteKey !== key) return;
      quoteError = err.message;
      quoteKey = "";
      drawPayment();
    });
  }

  function drawPayment() {
    if (!cardName.value) cardName.value = val("name");
    var company = $("#f-inv-company");
    if (!company.value) company.value = val("company");
    if (!laterCompany.value) laterCompany.value = val("company");
    drawReadFirst();
    drawSummary();
    drawPlan();
    drawWays();
  }

  // documents to read before ordering, set on the admin's Documents page for each service
  function drawReadFirst() {
    var box = $("[data-read-first]");
    var docs = (catalog.requirements || []).filter(function (d) { return !d.services.length || d.services.indexOf(state.service) > -1; });
    box.hidden = !docs.length;
    box.innerHTML = docs.length ? "Please also read " + docs.map(function (d) {
      return '<a class="text-link" href="' + esc(/^(https?:|assets\/)/.test(d.url) ? d.url : "resources.html") + '" target="_blank" rel="noopener">' + esc(d.title) + "</a>";
    }).join(docs.length > 2 ? ", " : " and ") + " before you order." : "";
  }

  function drawSummary() {
    var found = state.pkg ? findPackage(state.pkg) : null;
    var address = [val("street") + (val("unit") ? ", " + val("unit") : ""), val("city"), val("state") + " " + val("zip")].join(", ");
    var rows = [
      ["Date and time", state.date && state.time ? niceDate(state.date) + "\n" + niceTime(state.time) + " Eastern Time" : "", 2],
      ["Address", address, 3],
      ["Contact", [val("name"), val("company"), val("email"), val("phone")].filter(Boolean).join("\n"), 3]
    ];
    var html = '<h3>Order summary</h3><div class="sum-plan"><div><p class="sum-service">' + esc(state.name) + '</p><p class="sum-package">' +
      esc(found ? found.pkg.name + (found.cat.sizes.length && state.size != null ? ", " + found.cat.sizes[state.size] : "") : "Price confirmed after booking") +
      '</p></div><button type="button" class="review-edit" data-step-to="1">Change<span class="visually-hidden"> package</span></button></div><dl class="sum-facts">';
    rows.forEach(function (r) {
      html += "<div><dt>" + r[0] + "</dt><dd>" + esc(r[1]) + '</dd><button type="button" class="review-edit" data-step-to="' + r[2] + '">Edit<span class="visually-hidden"> ' + r[0].toLowerCase() + "</span></button></div>";
    });
    html += '</dl><dl class="review-price">';
    (quote ? quote.lines : priceLines()).forEach(function (l) {
      html += "<div><dt>" + esc(l.label) + "</dt><dd>" + (l.cents == null ? '<span class="tbc">To be confirmed</span>' : money(l.cents)) + "</dd></div>";
    });
    if (quote && quote.tax > 0) html += "<div><dt>Sales tax</dt><dd>" + money(quote.tax) + "</dd></div>";
    html += '<div class="review-total"><dt>Current total</dt><dd>' + (quote ? (quote.total == null ? "Confirmed after booking" : money(quote.total)) : quoteError ? "Not loaded" : '<span class="tbc">Adding it up</span>') + "</dd></div></dl>";
    html += '<div class="sum-due" data-sum-due hidden></div>';
    if (quoteError) html += '<p class="review-note" role="alert">' + esc(quoteError) + ' <button type="button" class="review-edit" data-requote>Try again</button></p>';
    if (quote && quote.total == null) html += '<p class="review-note">Part of this price needs our confirmation. We hold your time, then email you the final price and an invoice.</p>';
    reviewEl.innerHTML = html;
    bindStepLinks(reviewEl);
    var again = reviewEl.querySelector("[data-requote]");
    if (again) again.addEventListener("click", loadQuote);
  }

  function drawDue() {
    var due = $("[data-sum-due]");
    if (!due) return; // the summary isn't drawn yet
    var now = dueNow();
    due.hidden = now == null;
    if (now != null) {
      var rest = state.payment === "paylater" ? money(quote.total) + " on your invoice, due by " + laterDay()
        : state.payment === "invoice" ? money(quote.total) + " on your invoice" + (terms() === "net30" ? "" : ", due in " + catalog.payments.invoice_days + " days")
        : state.plan === "deposit" ? money(quote.total - quote.deposit) + " before we deliver your media"
        : state.payment === "transfer" ? "Send it within " + catalog.payments.transfer_days + " business days" : "";
      due.innerHTML = "<p><span>Due today</span><strong>" + money(state.payment === "transfer" ? 0 : now) + "</strong></p>" +
        (state.payment === "transfer" ? "<p><span>" + (state.plan === "deposit" ? "Deposit by transfer" : "By transfer") + "</span><strong>" + money(now) + "</strong></p>" : "") +
        (rest ? "<small>" + rest + "</small>" : "");
    }
    barLabel.textContent = state.payment === "transfer" ? "To transfer" : "Due today";
    barTotal.textContent = now == null ? (quote ? "Price to confirm" : "") : money(now);
  }

  /* ---- the full amount or a deposit ---- */
  function drawPlan() {
    var show = priced() && quote.deposit > 0 && online();
    planGroup.hidden = !show;
    if (!show) { if (quote) state.plan = "full"; return; }
    var pct = quote.deposit_percent;
    var rest = money(quote.total - quote.deposit);
    var opts = [
      ["full", "Pay in full", money(quote.total), "Nothing more to pay later"],
      ["deposit", "Pay a " + pct + "% deposit", money(quote.deposit), "Then " + rest + " before delivery"]
    ];
    planEl.innerHTML = opts.map(function (o) {
      return '<label class="pay-method is-plan"><input type="radio" name="plan" value="' + o[0] + '"' + (state.plan === o[0] ? " checked" : "") + '><span class="pay-method-body">' +
        '<span class="pay-method-name">' + o[1] + '</span><span class="plan-price">' + o[2] + '</span><span class="pay-method-sub">' + o[3] + '</span><span class="pay-method-tick" aria-hidden="true">' + check + "</span></span></label>";
    }).join("");
    drawPlanNote();
  }
  function drawPlanNote() {
    var dep = state.plan === "deposit" && priced();
    planNote.hidden = !dep;
    agreeDeposit.hidden = !dep;
    if (dep) {
      planNote.innerHTML = "<strong>The " + quote.deposit_percent + "% deposit is not refundable.</strong> We email you a secure link to pay the other " + money(quote.total - quote.deposit) +
        ". We deliver your finished media once it's paid.";
    }
  }
  planEl.addEventListener("change", function (e) {
    if (e.target.name !== "plan") return;
    state.plan = e.target.value;
    showError(4, "");
    drawPlanNote();
    drawWays();
  });

  /* ---- the ways to pay: each one opens its own details under it ---- */
  var wayEls = payEl.querySelectorAll("[data-way]");
  var openWay = null; // the one whose details show: the chosen one, until it's closed again
  function ways() {
    var p = catalog.payments;
    var out = [];
    if (priced()) {
      // with nothing connected yet they can still be opened and read
      var soon = !online();
      var add = function (id, on, sub, still) { if (on || soon) out.push({ id: id, sub: soon ? "Opens soon" : sub, soon: soon ? still : "" }); };
      add("card", p.card, "Credit or debit", "Card payments aren't open yet.");
      add("ach", p.ach, "ACH, paid online", "Bank account payments aren't open yet.");
      add("transfer", p.transfer, "You send it from your bank", "Bank and wire transfers aren't open yet.");
      // PayPal is a button above; with nothing else connected it's a choice like the others
      if (p.paypal && !p.card && !p.ach && !p.transfer) add("paypal", true, "Pay on PayPal's page");
    }
    if (quote && laterOn() && state.plan !== "deposit") {
      out.push({ id: "paylater", sub: priced() ? "Invoice due in " + p.paylater_days + " days" : "After we confirm the price, with " + p.paylater_days + " days to pay" });
    }
    if (quote && (!priced() || (p.invoice && state.plan !== "deposit"))) {
      out.push({ id: "invoice", sub: priced() ? "Due in " + p.invoice_days + " days" : "After we confirm the price" });
    }
    return out;
  }
  function wayName(id) { return $('[data-way="' + id + '"] .pay-way-name').textContent; }
  function readyWay() { return ways().filter(function (o) { return !o.soon; })[0]; }
  function soonNote(id) { // why the chosen way can't be used yet, or ""
    var o = ways().filter(function (w) { return w.id === id; })[0];
    return (o && o.soon) || "";
  }

  function drawWays() {
    var opts = ways();
    payGroup.hidden = !opts.length;
    if (opts.length && !opts.some(function (o) { return o.id === state.payment; })) {
      var first = readyWay();
      state.payment = first ? first.id : null;
      openWay = state.payment;
    }
    each(wayEls, function (el) {
      var id = el.getAttribute("data-way");
      var o = opts.filter(function (w) { return w.id === id; })[0];
      el.hidden = !o;
      if (o) el.querySelector("[data-way-sub]").textContent = o.sub;
      var note = el.querySelector("[data-way-soon]");
      if (!note) return;
      var soon = !!(o && o.soon), other = soon && readyWay();
      note.hidden = !soon;
      note.innerHTML = soon ? esc(o.soon) + (other ? ' To order today, <button type="button" class="way-switch" data-switch="' + other.id + '">choose ' + esc(wayName(other.id)) + "</button>." : "") : "";
      each(el.querySelectorAll("[data-when-open]"), function (f) { f.hidden = soon; });
    });
    drawExpress();
    drawPanels();
  }

  function chooseWay(id) {
    var before = $(".pay-way.is-open");
    state.payment = id;
    openWay = id;
    showError(4, "");
    keepInView($('[data-way="' + id + '"]'), before);
    drawPanels();
  }
  payEl.addEventListener("change", function (e) { if (e.target.name === "payment") chooseWay(e.target.value); });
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
    var paypal = priced() && p.paypal && (p.card || p.ach || p.transfer);
    var wallets = priced() && p.wallets;
    if (wallets) mountWallets();
    var any = wallets && groups.wallet && groups.wallet.any;
    paypalBtn.hidden = !paypal;
    walletsEl.classList.toggle("is-empty", !any);
    // until the browser says which wallets it has, their holder is there but takes no room
    expressEl.hidden = !(paypal || wallets);
    expressEl.classList.toggle("is-empty", !(paypal || any));
    payLegend.textContent = paypal || any ? "Or pay another way" : "How would you like to pay?";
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
    var soon = soonNote(state.payment);
    if ((state.payment === "card" || state.payment === "ach") && !soon) {
      var panel = $('[data-pay-panel="' + state.payment + '"]');
      var holder = panel.querySelector("[data-fields]");
      each(panel.querySelectorAll("[data-on-page]"), function (el) { el.hidden = !onPage; });
      if (onPage) mountFields(state.payment, holder);
      else holder.innerHTML = '<p class="card-handoff">You pay on Stripe\'s secure page next, then come back here.</p>';
      var test = panel.querySelector("[data-test]");
      test.hidden = !p.test_mode;
      test.textContent = state.payment === "card"
        ? "Test mode: no real payment is taken. Use the card 4242 4242 4242 4242 with any future date and any security code."
        : "Test mode: no real payment is taken. Choose a test bank in Stripe's window.";
    }
    if (priced()) drawTransfer();
    if (quote) { drawInvoice(); drawLaterNote(); }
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
      if (id === "transfer") rows = [["You send", money(charge())], ["When", "Within " + p.transfer_days + " business days"]];
      if (id === "paylater") rows = [["Due today", money(0)], ["Your invoice", money(quote.total)], ["Due by", laterDay()]];
      if (id === "invoice") rows = [["Due today", money(0)], ["Your invoice", money(quote.total)], ["Due", terms() === "net30" ? "In 30 days, once approved" : "By " + invoiceDay()]];
    }
    box.hidden = !rows.length;
    box.innerHTML = rows.map(function (r) { return "<div><dt>" + r[0] + "</dt><dd>" + esc(r[1]) + "</dd></div>"; }).join("");
  }

  function drawTransfer() {
    var p = catalog.payments;
    $("[data-transfer-steps]").innerHTML = [
      "Place your order. Your time is held and you get the bank details and a payment reference right away, here and by email.",
      "Send " + money(charge()) + " from your bank by ACH or wire within " + p.transfer_days + " business days, with that reference.",
      "We email you when it arrives. ACH can take 1 to 3 business days, and a wire usually arrives the same day."
    ].map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("");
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
      ? "Nothing to pay today. Your shoot is booked right away and we email your invoice for " + money(quote.total) + ", due by " + laterDay() + ". Pay it online any time before then. We remind you before it's due."
      : "Nothing to pay today. We confirm the final price first, then email your invoice. You have " + catalog.payments.paylater_days + " days to pay it.";
  }
  function checkLater() {
    var none = !laterCompany.value.trim();
    fieldError(laterCompany, none ? laterCompany.getAttribute("data-msg") : "");
    if (none) laterCompany.focus();
    return !none;
  }
  laterCompany.addEventListener("input", function () { if (laterCompany.value.trim()) fieldError(laterCompany, ""); });

  /* ---- invoice: who it's for and when it's due ---- */
  function terms() {
    var t = root.querySelector('input[name="terms"]:checked');
    return t && catalog.payments.net30 ? t.value : "due";
  }
  function invoiceDay() {
    var due = new Date();
    due.setDate(due.getDate() + catalog.payments.invoice_days);
    return due.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  }
  function drawInvoice() {
    var p = catalog.payments;
    var day = invoiceDay();
    var net = terms() === "net30";
    $("[data-terms-group]").hidden = !p.net30;
    $("[data-due-label]").textContent = "Due in " + p.invoice_days + " days";
    $("[data-inv-company-opt]").hidden = net;
    $("[data-invoice-note]").textContent = net
      ? "We look at each Net 30 request ourselves. Your time is held meanwhile. Once we approve it, we email your invoice, due in 30 days."
      : priced()
        ? "We email your invoice right away as a PDF, with a secure link to pay it online. It's due by " + day + ", and always before we deliver your finished media."
        : "We confirm the final price first, then email your invoice as a PDF with a secure link to pay it online.";
  }
  each(root.querySelectorAll('input[name="terms"]'), function (el) {
    el.addEventListener("change", function () { fieldError($("#f-inv-company"), ""); drawPanels(); });
  });
  each(root.querySelectorAll('[data-pay-panel="invoice"] input[type="text"]'), function (el) {
    el.addEventListener("blur", function () { if (el.getAttribute("aria-invalid")) checkInvoice(true); });
  });
  function checkInvoice(quiet) {
    var company = $("#f-inv-company"), ein = $("#f-inv-ein");
    var noCompany = terms() === "net30" && !company.value.trim();
    var badEin = ein.value.trim() && !/^\d{2}-?\d{7}$/.test(ein.value.trim());
    fieldError(company, noCompany ? company.getAttribute("data-msg") : "");
    fieldError(ein, badEin ? ein.getAttribute("data-msg") : "");
    if (!quiet && (noCompany || badEin)) (noCompany ? company : ein).focus();
    return !noCompany && !badEin;
  }

  /* ---- Stripe's own fields, styled like the rest of the form ---- */
  var stripeJs = null;
  var stripe = null;
  var groups = {}; // card, ach and wallet: {els, amount, ready, any}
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
    loadStripe().then(function (Stripe) {
      if (!stripe) stripe = Stripe(catalog.payments.publishable_key);
      g.amount = charge() || amount;
      var o = {
        mode: "payment", amount: g.amount, currency: "usd", paymentMethodTypes: [kind === "ach" ? "us_bank_account" : "card"], appearance: appearance,
        fonts: [{ cssSrc: "https://fonts.googleapis.com/css2?family=Archivo:wght@400;500;600;700&display=swap" }]
      };
      if (kind === "ach") o.paymentMethodOptions = { us_bank_account: { verification_method: "instant" } };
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
      holder.innerHTML = '<p class="card-loading">Loading the secure ' + (kind === "ach" ? "bank" : "card") + " form</p>";
    }
    stripeGroup(kind, function (g) {
      var el = g.els.create("payment", {
        layout: "tabs",
        wallets: { applePay: "never", googlePay: "never", link: "never" }, // they have their own buttons above
        defaultValues: { billingDetails: { name: (kind === "card" ? cardName.value.trim() : "") || val("name"), email: val("email"), address: { country: "US" } } }
      });
      var box = document.createElement("div");
      holder.appendChild(box);
      el.on("ready", function () {
        g.ready = true;
        holder.removeAttribute("aria-busy");
        var wait = holder.querySelector(".card-loading");
        if (wait) wait.remove();
      });
      el.on("change", function () { showError(4, ""); });
      el.on("loaderror", function () { broken("The secure payment form didn't load."); });
      el.mount(box);
    }, broken);
  }

  // Apple Pay and Google Pay: Stripe shows a button only where the customer has one set up
  function mountWallets() {
    stripeGroup("wallet", function (g) {
      var el = g.els.create("expressCheckout", {
        buttonHeight: 52,
        buttonTheme: { applePay: "white", googlePay: "white" },
        buttonType: { applePay: "plain", googlePay: "plain" },
        layout: { maxColumns: 2, maxRows: 2 },
        paymentMethods: { link: "never", amazonPay: "never", paypal: "never" }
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
    submitBtn.disabled = !quote || !way;
    var words = "Place order";
    if (!quote && !quoteError) words = "Adding up your total";
    else if (soonNote(way)) words = "Place order";
    else if ((way === "card" || way === "ach") && !onPage) words = "Continue to secure payment";
    else if (way === "card" || way === "ach") words = "Pay " + money(now) + (state.plan === "deposit" ? " deposit" : "");
    else if (way === "paypal") words = "Pay " + money(now) + " with PayPal";
    else if (way === "transfer") words = "Get the bank details";
    else if (way === "invoice" && terms() === "net30") words = "Ask for Net 30";
    else if (way === "paylater") words = "Book now, pay later";
    submitBtn.innerHTML = ((way === "card" || way === "ach") && onPage && quote && !soonNote(way) ? lockSvg + " " + words : words + " " + arrowSvg);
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
    keep(null);
    working = false;
    history.replaceState(null, "", "order.html?booking=" + encodeURIComponent(ref) + "&t=" + encodeURIComponent(token) + (paid ? "&paid=" + encodeURIComponent(paid) : ""));
    params = new URLSearchParams(window.location.search);
    showDone(ref, token);
  }

  function failed(err) {
    busy("");
    showError(4, err.message || "Something went wrong. Please try again.");
    if (err.code === "price_changed") {
      // look at the new prices first
      quote = null;
      quoteKey = "";
      api("catalog.php").then(function (d) { catalog = d; }).catch(function () {}).then(loadQuote);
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
  function placeOrder(way, inPage) {
    var body = orderBody();
    body.payment = way;
    body.plan = way === "invoice" || way === "paylater" ? "full" : state.plan;
    body.agree = true;
    body.expect = quote.total;
    body.in_page = inPage;
    if (way === "invoice") {
      body.company = $("#f-inv-company").value.trim() || body.company;
      body.ein = $("#f-inv-ein").value.trim();
      body.po = $("#f-inv-po").value.trim();
      body.terms = terms();
    }
    if (way === "paylater") body.company = laterCompany.value.trim();
    var key = JSON.stringify(body);
    if (pending && pending.key === key && pending.secret) return Promise.resolve(pending);
    return dropPending().then(function (paid) {
      if (paid) return null;
      if (key !== lastKey) { lastKey = key; requestId = uuid(); }
      body.request_id = requestId;
      busy(way === "invoice" || way === "paylater" || way === "transfer" ? "Placing your order" : "Holding your time");
      return post("book.php", body).then(function (res) {
        var p = { ref: res.ref, token: res.token, secret: res.client_secret, pi: res.client_secret ? res.client_secret.split("_secret_")[0] : "", amount: res.amount, key: key };
        if (res.redirect) {
          pending = p;
          keep(p);
          busy(way === "paypal" ? "Opening PayPal" : "Opening secure payment");
          window.location.href = res.redirect;
          return null;
        }
        if (!res.client_secret) { finish(p.ref, p.token, ""); return null; }
        pending = p;
        keep(p);
        return p;
      });
    });
  }

  function payOnPage(kind, walletEvent) {
    var g = groups[kind];
    busy(kind === "ach" ? "Connecting your bank" : "Checking your details");
    g.els.submit().then(function (r) {
      if (r.error) throw r.error;
      return placeOrder(kind === "ach" ? "ach" : "card", true);
    }).then(function (p) {
      if (!p) return null;
      if (p.amount !== g.amount) { // never charge an amount that isn't on the screen
        var changed = new Error("The amount to pay changed. Check it, then pay again.");
        changed.code = "price_changed";
        throw changed;
      }
      busy("Paying " + money(p.amount));
      var url = new URL("order.html", window.location.href);
      url.search = "?booking=" + encodeURIComponent(p.ref) + "&t=" + encodeURIComponent(p.token) + "&paid=" + encodeURIComponent(p.pi);
      var confirm = { return_url: url.href };
      if (kind === "card") confirm.payment_method_data = { billing_details: { name: cardName.value.trim(), email: val("email"), phone: val("phone") } };
      return stripe.confirmPayment({ elements: g.els, clientSecret: p.secret, redirect: "if_required", confirmParams: confirm }).then(function (result) {
        if (!result.error) return finish(p.ref, p.token, p.pi);
        var done = result.error.payment_intent && /^(succeeded|processing)$/.test(result.error.payment_intent.status);
        if (done) return finish(p.ref, p.token, p.pi); // it had gone through already
        if (result.error.code === "payment_intent_unexpected_state") {
          pending = null; // its hold ran out: the next try places the order again
          keep(null);
          lastKey = "";
          throw new Error("This payment timed out before it was finished. Nothing was charged. Please try again.");
        }
        throw result.error;
      });
    }).catch(function (err) {
      if (walletEvent && walletEvent.paymentFailed) walletEvent.paymentFailed({ reason: "fail" });
      failed(err);
    });
  }

  // everything filled in and agreed to
  function canOrder() {
    if (working) return false;
    if (!checkPackage()) { go(1); return false; }
    if (!checkTime()) { go(2); return false; }
    if (!checkDetails()) { go(3); return false; }
    if (!quote) { showError(4, quoteError || "Your total is still loading. Try again in a moment."); return false; }
    if (!agreeBox.checked) {
      showError(4, catalog.signing ? "Please read the Media Services Agreement and tick the box first." : "Please agree to the Media Services Agreement first.");
      agreeBox.focus();
      return false;
    }
    showError(4, "");
    return true;
  }
  agreeBox.addEventListener("change", function () { showError(4, ""); });

  function goElsewhere(way) { // PayPal's page, or Stripe's page when the site has no publishable key
    busy(way === "paypal" ? "Opening PayPal" : "Placing your order");
    placeOrder(way, false).catch(failed);
  }
  paypalBtn.addEventListener("click", function () { if (canOrder()) goElsewhere("paypal"); });

  submitBtn.addEventListener("click", function () {
    var way = state.payment;
    var soon = soonNote(way), other = soon && readyWay();
    if (soon) return showError(4, soon + (other ? " Choose " + wayName(other.id) + " to place your order today." : ""));
    if (!canOrder()) return;
    if (!way) return showError(4, "Choose how you'd like to pay.");
    if (openWay !== way) { openWay = way; drawPanels(); } // what's still missing may be inside
    if ((way === "card" || way === "ach") && catalog.payments.publishable_key) {
      if (!groups[way] || !groups[way].ready) return showError(4, "The secure payment form is still loading. Try again in a moment.");
      if (way === "card") {
        fieldError(cardName, cardName.value.trim() ? "" : cardName.getAttribute("data-msg"));
        if (!cardName.value.trim()) return cardName.focus();
      }
      return payOnPage(way);
    }
    if (way === "invoice" && !checkInvoice()) return;
    if (way === "paylater" && !checkLater()) return;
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
      go(step + 1);
    });
  });

  /* ---------- after ordering: the confirmation, and paying what is still owed ---------- */
  function showDone(ref, token) {
    progress.hidden = true;
    root.hidden = true;
    doneEl.hidden = false;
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
      var link = "We email you a secure link to pay the other " + (b.due_now || "") + ", and deliver your finished media once it's paid.";
      if (b.status === "cancelled") {
        return ["This order was cancelled", (st === "failed" ? "The payment didn't go through, so the time has been released." : "The time has been released.") + " You're welcome to choose a new time.", "Cancelled", true];
      }
      if (checking) return ["Confirming your payment", "This takes a few seconds.", "Pending", false];
      if (b.delivery) return ["Your media is ready", "Download it below. The link is also in the email we sent to " + b.email + "." + (inv && inv.owed ? " Invoice " + inv.number + " is due by " + inv.due + "." : ""), inv && inv.state === "overdue" ? "Invoice overdue" : "Completed", !!inv && inv.state === "overdue"];
      if (b.status === "completed" && st === "paid") return ["This order is complete", "Thank you for choosing us.", "Completed", false];
      if (b.can_pay) {
        return ["Payment not finished", (again || "Your order isn't confirmed yet. ") + "Your time is held for a short while. Pay now to confirm it" + (b.pay_ways.indexOf("invoice") > -1 ? ", or choose an invoice instead." : "."), "Pending", true];
      }
      if (st === "refunded") return ["This payment was refunded", "Your refund is on its way back to the way you paid. Banks can take 5 to 10 business days to show it.", "Refunded", true];
      if (st === "disputed") return ["This payment is being looked at", "Your bank is checking this payment. Contact us if you have a question about it.", "Pending", true];
      if (st === "paid") return ["Payment received", "You're booked, thank you. Your confirmation" + (inv ? " and paid invoice were" : " was") + " emailed to " + b.email + ".", "Payment received", false];
      if (st === "processing") return ["You're booked, payment pending", "Your bank is working on the payment. That takes up to 4 business days. We email " + b.email + " when it arrives, and deliver your finished media after that.", "Pending", false];
      if (st === "awaiting_transfer" && b.transfer) return ["You're almost booked", "Your time is held. Send " + b.transfer.amount + " to the account below" + (b.transfer.by ? " by " + b.transfer.by : "") + " with your payment reference. We emailed these details to " + b.email + ".", "Waiting for your transfer", false];
      if (st === "expired") return ["We haven't received your transfer", b.pay_ways.length ? "Your time may be released. You can pay online now to keep it, or contact us if you've already sent it." : "Contact us if you've already sent it, or to keep your time.", "Transfer not received", true];
      if (st === "failed") return ["Your payment didn't go through", "Nothing was taken. " + (b.pay_ways.length ? "Please pay another way below to keep your booking." : "Please contact us to keep your booking."), "Payment failed", true];
      if (st === "deposit_paid" || (b.deposit && b.deposit_paid)) return ["Deposit received", again + "You're booked, thank you. " + link, "Deposit paid", false];
      if (b.terms.request === "requested") return ["Net 30 request received", "Your time is held. We look at each request ourselves, then email your invoice to " + b.email + ".", "Pending", false];
      if (b.total == null && !inv) return ["Order received", "We confirm the final price, then email your invoice to " + b.email + "." + (b.terms.later ? " You'll have " + b.terms.days + " days to pay it." : "") + " Your time is held for you.", "Price to confirm", false];
      if (inv && inv.state === "overdue") return ["Your invoice is overdue", "Invoice " + inv.number + " was due on " + inv.due + ". " + (b.pay_ways.length ? "You can pay it online below." : "Please pay it as soon as you can, or contact us."), "Overdue", true];
      if (inv) {
        return ["You're booked", again + (inv.sent ? "Invoice " + inv.number + " was emailed to " + b.email + ". " : "Your invoice " + inv.number + " is below. ") +
          (b.pay_ways.length ? (b.terms.later ? "Pay it online any time up to " : "Pay it online now, or any time before ") + inv.due + "." : "It's due by " + inv.due + "."), b.terms.later ? "Pay by " + inv.due : "Invoice sent", false];
      }
      return ["You're booked", "We emailed your confirmation to " + b.email + ". Your invoice follows shortly.", "Pending", false];
    }

    function draw(b) {
      var inv = b.invoice;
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
      // the agreement is signed on the signing service's own page; this only links to it
      var sign = b.agreement;
      if (sign && !checking && b.status !== "completed") {
        var open = /^https:\/\//.test(sign.url);
        if (open) html += '<div class="done-bank done-sign"><h3>One more step: sign your agreement</h3><p>We need your signature on the Media Services Agreement before the shoot. It takes a minute, and we also emailed it to ' + esc(b.email) + '.</p>' +
          '<a class="btn btn-white" href="' + esc(sign.url) + '" target="_blank" rel="noopener" data-sign>Sign the agreement<span class="visually-hidden">, opens in a new tab</span></a></div>';
      } else if (b.agreement_soon && !checking) {
        html += '<div class="done-bank done-sign"><h3>One more step: sign your agreement</h3><p>We\'re emailing the Media Services Agreement to ' + esc(b.email) + " for you to sign online before the shoot.</p></div>";
        if (looks < 4) { looks++; setTimeout(load, 4000); }
      }
      if (b.transfer && !checking) {
        html += '<div class="done-bank"><h3>Where to send ' + esc(b.transfer.amount) + "</h3>" + detailRows([["Amount", b.transfer.amount], ["Payment reference", b.transfer.reference]]);
        b.transfer.accounts.forEach(function (a) { html += "<h4>" + esc(a.title) + "</h4>" + detailRows(a.rows); });
        html += "<p>Send US dollars, and put the payment reference in your bank's memo or reference box so we can match your transfer.</p></div>";
      }
      html += '<div class="order-review"><h3>Your order</h3><dl>';
      [["Order number", b.ref], ["Service", b.service + (b.package ? "\n" + b.package + (b.size ? ", " + b.size : "") : "")],
        ["Date and time", b.date + "\n" + b.time + " Eastern Time"], ["Address", b.address], [b.terms.later ? "Payment" : "Paying by", b.payment_way]].concat(sign ? [["Agreement", sign.label + (sign.test ? " (test)" : "")]] : []).forEach(function (r) {
        html += "<div><dt>" + r[0] + "</dt><dd>" + esc(r[1]) + "</dd></div>";
      });
      html += '</dl><h3 class="review-price-title">Price</h3><dl class="review-price">';
      b.items.forEach(function (i) {
        html += "<div><dt>" + esc(i.label) + "</dt><dd>" + (i.amount === "To be confirmed" ? '<span class="tbc">To be confirmed</span>' : esc(i.amount)) + "</dd></div>";
      });
      html += '<div class="review-total"><dt>Total</dt><dd>' + esc(b.total || "To be confirmed") + "</dd></div>";
      if (b.deposit) html += "<div><dt>Deposit" + (b.deposit_paid ? ", paid" : "") + " (not refundable)</dt><dd>" + esc(b.deposit) + "</dd></div>";
      if (b.paid_total !== "$0.00" && b.due_now) html += "<div><dt>Still to pay before delivery</dt><dd>" + esc(b.due_now) + "</dd></div>";
      html += "</dl>";
      if (inv) {
        html += '<h3 class="review-price-title">Invoice</h3><dl class="review-price invoice-facts">' +
          "<div><dt>Number</dt><dd>" + esc(inv.number) + "</dd></div>" +
          "<div><dt>Issued</dt><dd>" + esc(inv.issued) + "</dd></div>" +
          (inv.state === "paid" ? "" : "<div><dt>Due</dt><dd>" + esc(inv.due) + (b.terms.net30 ? ", Net 30" : "") + "</dd></div>") +
          "<div><dt>Status</dt><dd>" + esc(b.payment_status === "processing" ? "Payment on its way" : inv.state === "open" ? "Waiting for payment" : inv.state_label) + "</dd></div>" +
          (inv.paid !== "$0.00" ? "<div><dt>Paid</dt><dd>" + esc(inv.paid) + "</dd></div>" : "") +
          '<div class="review-total"><dt>' + (inv.owed ? "Amount due" : "Paid in full") + "</dt><dd>" + esc(inv.balance) + "</dd></div></dl>";
        if (b.pay_note) html += '<p class="review-note pay-note">' + esc(b.pay_note) + "</p>";
      }
      box.innerHTML = html + "</div>";
      box.hidden = false;

      var a = "";
      if (!checking) {
        var media = /^https:\/\//.test(b.delivery || "");
        if (media) a += '<a class="btn btn-white" href="' + esc(b.delivery) + '" target="_blank" rel="noopener">Download your media<span class="visually-hidden">, opens in a new tab</span></a>';
        b.pay_ways.forEach(function (way, i) {
          a += '<button type="button" class="btn ' + (i || media || (sign && sign.url) ? "btn-line" : "btn-white") + '" data-pay-again="' + way + '">' +
            (way === "card" ? "Pay " + esc(b.due_now) + (b.pay_bank ? " by card or bank" : " by card") : way === "paypal" ? "Pay with PayPal" : "Pay by invoice instead") + "</button>";
        });
        if (inv) a += '<a class="btn btn-line" href="' + esc(inv.pdf) + '" target="_blank" rel="noopener">Invoice PDF<span class="visually-hidden">, opens in a new tab</span></a>';
        a += '<a class="btn btn-line" href="order.html">' + (b.status === "cancelled" ? "Choose a new time" : "Place another order") + "</a>";
      }
      actions.innerHTML = a;
      each(actions.querySelectorAll("[data-pay-again]"), function (btn) {
        btn.addEventListener("click", function () { payAgain(btn.getAttribute("data-pay-again"), btn); });
      });
      if (!checking && said !== w[0]) say(w[0] + ". " + w[1]);
      if (!checking) said = w[0];
    }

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
    // back from signing in the other tab
    box.addEventListener("click", function (e) {
      if (!e.target.closest("[data-sign]")) return;
      window.addEventListener("focus", function () { setTimeout(load, 1500); }, { once: true });
    });

    load();
    wizard.scrollIntoView({ behavior: "auto", block: "start" });
    doneEl.focus({ preventScroll: true });
  }

  /* ---------- web development: a project request, not a booked shoot ----------
     Websites aren't booked by time slot or paid up front. Its tile opens a short form:
     a starting package, contact and project details. The request goes to the admin's
     inquiries (api/contact.php), like a contact form message. */
  var webTile = root.querySelector('[data-project="web"]');
  var webBox = document.querySelector("[data-web]");
  var webDone = document.querySelector("[data-web-done]");
  var webForm = webBox && webBox.querySelector("[data-web-form]");
  var webError = webBox && webBox.querySelector("[data-web-error]");
  var webSend = webBox && webBox.querySelector("[data-web-send]");

  function webShow(on) {
    progress.hidden = on;
    root.hidden = on;
    webBox.hidden = !on;
    wizard.setAttribute("data-drone-away", on || step > 0 ? "on" : "off");
    webDone.hidden = true;
    if (!on) {
      webTile.setAttribute("aria-pressed", "false");
      tiles.forEach(function (t) { t.setAttribute("aria-pressed", t.getAttribute("data-service") === state.service ? "true" : "false"); });
      missions.classList.toggle("has-choice", !!state.service);
    }
    wizard.scrollIntoView({ behavior: behavior, block: "start" });
    var h = (on ? webBox : stepEls[step]).querySelector("h2");
    if (h) h.focus({ preventScroll: true });
  }

  function webChoose(delay) {
    tiles.forEach(function (t) { t.setAttribute("aria-pressed", "false"); });
    webTile.setAttribute("aria-pressed", "true");
    missions.classList.add("has-choice");
    // from the pricing page the package arrives as "Web development, Stand Out"
    var want = wantPackage.replace(/^web development,\s*/, "");
    each(webForm.querySelectorAll('input[name="package"]'), function (i) {
      if (want && i.value.toLowerCase() === want) i.checked = true;
    });
    setTimeout(function () { webShow(true); }, delay || (reduceMotion ? 150 : 520));
  }

  if (webTile && webBox && webDone) {
    webTile.addEventListener("click", function () { webChoose(); });
    each(document.querySelectorAll("[data-web-change]"), function (b) {
      b.addEventListener("click", function () { webShow(false); });
    });
    webForm.addEventListener("submit", function (e) { e.preventDefault(); });
    webForm.addEventListener("change", function (e) {
      if (e.target.name === "package") webError.hidden = true;
    });
    webForm.addEventListener("blur", function (e) {
      if (e.target.getAttribute && e.target.getAttribute("aria-invalid")) validateField(e.target);
    }, true);

    webSend.addEventListener("click", function () {
      var chosen = webForm.querySelector('input[name="package"]:checked');
      var firstBad = null;
      each(webForm.querySelectorAll("[required]"), function (input) {
        if (!validateField(input) && !firstBad) firstBad = input;
      });
      webError.hidden = true;
      if (!chosen) {
        webError.textContent = "Choose a starting package.";
        webError.hidden = false;
        webForm.querySelector('input[name="package"]').focus();
        return;
      }
      if (firstBad) { firstBad.focus(); return; }

      var f = webForm.elements;
      var val = function (name) { return f[name].value.trim(); };
      var lines = ["Package: " + chosen.value + " (starting at " + chosen.getAttribute("data-price") + ")"];
      if (val("company")) lines.push("Business: " + val("company"));
      if (val("site")) lines.push("Current website: " + val("site"));
      lines.push("", "Project details:", val("details") || "Not given");
      var data = new FormData();
      data.append("name", val("name"));
      data.append("email", val("email"));
      data.append("phone", val("phone"));
      data.append("service", "Web development");
      data.append("message", lines.join("\n"));
      data.append("website", f.website.value);

      var label = webSend.innerHTML;
      webSend.disabled = true;
      webSend.textContent = "Sending";
      api("contact.php", { method: "POST", body: data, headers: { Accept: "application/json" } })
        .then(function () {
          webBox.hidden = true;
          webDone.querySelector("[data-web-done-lede]").textContent = "Thanks, " + val("name").split(/\s+/)[0] +
            ". We got your request for the " + chosen.value + " package and will email you within one business day to set up a call about your website.";
          webDone.hidden = false;
          wizard.scrollIntoView({ behavior: behavior, block: "start" });
          webDone.focus({ preventScroll: true });
        })
        .catch(function (err) {
          webError.textContent = err.message + " You can also email media@completedroneimagery.com.";
          webError.hidden = false;
        })
        .then(function () { webSend.disabled = false; webSend.innerHTML = label; });
    });
  }

  /* ---------- arriving with a service, a package or a booking ---------- */
  function fromHash() {
    var slug = window.location.hash.replace("#", "").replace(/[^a-z-]/g, "");
    if (slug === "web-development" && webTile && webBox) { webChoose(1); return; }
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
