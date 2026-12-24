/* Order page: book a shoot in five steps, all on this page.
   1. Service   the photo tiles
   2. Package   packages, property size and add ons, from the booking system (api/)
   3. Time      open dates and start times, worked out from business hours and the
                bookings already made
   4. Details   contact, shoot address and where the shoot is (for any travel fee)
   5. Payment   the order summary, then pay by card (Stripe's card fields on this page)
                or by invoice
   Afterwards the same page shows the booking, its invoice (PDF) and a button to pay
   what is owed online.
   After booking, the confirmation shows here too (order.html?booking=REF&t=TOKEN).
   Prices always come from the server; what's shown here is the same calculation for
   the customer to see as they choose.
   order.html#residential opens straight on that service, and
   order.html?package=Premium+Package#residential also picks the package. */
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
  var state = { service: null, name: "", pkg: null, size: null, addons: [], date: null, time: null, area: null, payment: null };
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
    if (pending && to < 4) releasePending();
    if (to === 2) openCalendar();
    if (to === 4) drawReview();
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
    if (data.agreement) each(document.querySelectorAll("[data-agreement]"), function (a) { a.href = data.agreement; });
    if (data.hours.some(function (h) { return h.open; })) $("[data-hours-hint]").textContent = "Times are Eastern Time. We shoot " + hoursText(data.hours) + ".";
    return data;
  }).catch(function () {
    unavailable.hidden = false;
    return null;
  });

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
        el.textContent = now != null ? money(now) : a.tiers ? "from " + money(fromPrice(a)) : "";
      });
      var row = packBox.querySelector('[data-addons-for="' + c.id + '"]');
      if (row) row.hidden = !(found && found.cat.id === c.id);
    });
    var total = estimate();
    var el = $("[data-running-total]");
    if (!found) el.textContent = "";
    else if (total == null) el.textContent = found.cat.sizes.length && state.size == null ? "Choose the property size to see the price" : "Price confirmed after booking";
    else el.innerHTML = "<span>Estimated total</span> <strong>" + money(total) + "</strong>";
  }

  // package and add ons, before any travel fee
  function estimate() {
    var found = state.pkg ? findPackage(state.pkg) : null;
    if (!found) return null;
    var size = found.cat.sizes.length ? state.size : null;
    var total = priceOf(found.pkg, size);
    if (total == null) return null;
    var unknown = false;
    state.addons.forEach(function (id) {
      found.cat.addons.forEach(function (a) {
        if (a.id !== id) return;
        var p = priceOf(a, size);
        if (p == null) unknown = true;
        else total += p;
      });
    });
    return unknown ? null : total;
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

  // A ZIP code listed on an area (in the admin) picks that area.
  form.addEventListener("input", function (e) {
    if (e.target.name !== "zip" || !catalog) return;
    var zip = e.target.value.replace(/\D/g, "").slice(0, 5);
    if (zip.length !== 5) return;
    catalog.areas.forEach(function (a) {
      if (a.zips.indexOf(zip) < 0) return;
      var input = areasEl.querySelector('input[value="' + a.id + '"]');
      if (input) { input.checked = true; state.area = String(a.id); }
    });
  });

  form.addEventListener("change", function (e) {
    if (e.target.name === "area") { state.area = e.target.value; showError(3, ""); }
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
     Left, how to pay: Card (Stripe's own card fields, the Payment Element, so the card
     number goes straight to Stripe), Bank transfer, or Invoice. Right, the order summary.
     Until Stripe is connected the Card tab shows the look of the card form, and until the
     business adds its bank details (catalog.payments.bank) the Bank transfer tab shows
     sample details; neither can take a payment yet, so Invoice is chosen to start with. */
  var reviewEl = $("[data-review]");
  var payEl = $("[data-pay]");
  var cardPanel = $('[data-pay-panel="card"]');
  var invoicePanel = $('[data-pay-panel="invoice"]');
  var cardHolder = $("[data-card-element]");
  var cardName = $("[data-card-name]");
  var cardNameField = $("[data-card-name-field]");
  var cardNote = $("[data-card-note]");
  var cardTest = $("[data-card-test]");
  var bankPanel = $('[data-pay-panel="bank"]');
  var bankEl = $("[data-bank]");
  var invoicePreview = $("[data-invoice-preview]");
  var lockSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
  var cardSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6.5 15h4"/></svg>';
  var invoiceSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 2.5h8.5L19 7v14.5H6z"/><path d="M14 2.5V7h5M9.5 12h6M9.5 16h6"/></svg>';
  var bankSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 9.5L12 4l9 5.5"/><path d="M5 10.5v7M9.5 10.5v7M14.5 10.5v7M19 10.5v7M3 20.5h18"/></svg>';
  var copySvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5V5.5a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3"/></svg>';
  var infoSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></svg>';

  /* Where a bank transfer goes. These are samples that show the layout only; the real
     details come from the booking system as catalog.payments.bank, in the same shape. */
  var SAMPLE_BANK = {
    sample: true,
    account: [
      ["Bank name", "Bank name"],
      ["Account holder name", "Account holder name"],
      ["Account number", "0000 0000 0000 0000"],
      ["IBAN", "XX00 XXXX 0000 0000 0000 0000"],
      ["SWIFT/BIC code", "XXXXXXXX", "For international transfers"],
      ["Branch", "Branch name and code", "If your bank asks for it"]
    ],
    apps: ["NayaPay", "UBL Digital", "Other banking app"],
    app: [
      ["Account title", "Account title"],
      ["Account or wallet number", "0000 0000000"],
      ["Mobile number", "+00 000 0000000", "If the app pays by mobile number"]
    ],
    steps: [
      "Send the total shown in your order summary.",
      "Use your booking number as the payment reference.",
      "Keep your receipt. Your booking is confirmed once the transfer arrives."
    ]
  };
  var bankKind = "account";
  var bankApp = 0;
  var total = null; // what the summary shows, in cents
  var pending = null; // a card booking made on this page whose payment isn't finished: {ref, token, secret, pi, amount}

  function areaInfo() {
    var a = catalog.areas.filter(function (x) { return String(x.id) === state.area; })[0];
    return a ? { name: a.name, fee: a.fee } : { name: "Outside our listed areas", fee: null };
  }

  function priceLines() {
    var lines = [];
    var found = state.pkg ? findPackage(state.pkg) : null;
    var unknown = false;
    if (found) {
      var size = found.cat.sizes.length ? state.size : null;
      var sizeLabel = size != null ? found.cat.sizes[size] : "";
      var p = priceOf(found.pkg, size);
      if (p == null) unknown = true;
      lines.push([found.pkg.name + (sizeLabel ? ", " + sizeLabel : ""), p]);
      state.addons.forEach(function (id) {
        found.cat.addons.forEach(function (a) {
          if (a.id !== id) return;
          var ap = priceOf(a, size);
          if (ap == null) unknown = true;
          lines.push([a.name + (a.tiers && sizeLabel ? ", " + sizeLabel : ""), ap]);
        });
      });
    } else {
      unknown = true;
      lines.push([state.name, null]);
    }
    var area = areaInfo();
    if (area.fee == null) unknown = true;
    if (area.fee !== 0) lines.push(["Travel fee, " + area.name, area.fee]);
    var sum = 0;
    lines.forEach(function (l) { sum += l[1] || 0; });
    return { lines: lines, total: unknown ? null : sum };
  }

  function val(name) { return (form.elements[name] && form.elements[name].value.trim()) || ""; }

  /* how a card is paid here: "element" (Stripe's fields on this page), "checkout" (Stripe's
     own page, when the site has no publishable key), or "preview" (the look only, until
     Stripe is connected) */
  function cardMode() {
    var p = catalog.payments;
    if (p.card) return p.publishable_key ? "element" : "checkout";
    return "preview";
  }
  function bankInfo() { return catalog.payments.bank || SAMPLE_BANK; }
  // methods that can take a booking now
  function payable(m) { return m === "invoice" || (m === "card" && cardMode() !== "preview") || (m === "bank" && !bankInfo().sample); }

  function drawReview() {
    var pr = priceLines();
    total = pr.total;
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
    pr.lines.forEach(function (l) {
      html += "<div><dt>" + esc(l[0]) + "</dt><dd>" + (l[1] == null ? '<span class="tbc">To be confirmed</span>' : money(l[1])) + "</dd></div>";
    });
    html += '<div class="review-total"><dt>Total</dt><dd>' + (pr.total == null ? "Confirmed after booking" : money(pr.total)) + "</dd></div></dl>";
    html += '<p class="sum-due" data-sum-due></p>';
    if (pr.total == null) html += '<p class="review-note">Part of this price needs our confirmation. We\'ll email you the final price and an invoice, and your time is held for you.</p>';
    reviewEl.innerHTML = html;
    bindStepLinks(reviewEl);
    if (!cardName.value) cardName.value = val("name");
    drawPay();
  }

  function drawPay() {
    var p = catalog.payments;
    var opts = [];
    if (total != null && total > 0) {
      opts.push(["card", "Card", "Credit or debit", cardSvg]);
      opts.push(["bank", "Bank transfer", "Any bank or app", bankSvg]);
    }
    if (p.invoice || total == null) opts.push(["invoice", "Invoice", total == null ? "After we confirm the price" : "Due in " + p.invoice_days + " days", invoiceSvg]);
    if (!opts.some(function (o) { return o[0] === state.payment; })) {
      var first = opts.filter(function (o) { return payable(o[0]); })[0] || opts[0];
      state.payment = first ? first[0] : null;
    }
    var html = "";
    opts.forEach(function (o) {
      html += '<label class="pay-method"><input type="radio" name="payment" value="' + o[0] + '"' + (state.payment === o[0] ? " checked" : "") + '><span class="pay-method-body">' + o[3] +
        '<span class="pay-method-name">' + o[1] + '</span><span class="pay-method-sub">' + esc(o[2]) + '</span><span class="pay-method-tick" aria-hidden="true">' + check + "</span></span></label>";
    });
    payEl.innerHTML = html;
    payEl.classList.toggle("is-single", opts.length === 1);
    payEl.classList.toggle("is-three", opts.length === 3);
    drawPanels();
  }

  function drawPanels() {
    var mode = cardMode();
    var card = state.payment === "card";
    cardPanel.hidden = !card;
    bankPanel.hidden = state.payment !== "bank";
    invoicePanel.hidden = state.payment !== "invoice";
    if (card) {
      cardNameField.hidden = mode === "checkout";
      cardPanel.classList.toggle("is-preview", mode === "preview");
      cardTest.hidden = !(catalog.payments.test_mode && mode !== "preview");
      cardTest.textContent = "Test mode: no real payment is taken. Use the card 4242 4242 4242 4242 with any future date and any security code.";
      if (mode === "element") mountCard();
      else if (mode === "preview") drawCardPreview();
      else cardHolder.innerHTML = '<p class="card-handoff">You\'ll type your card on Stripe\'s secure payment page next, then come back here.</p>';
      cardNote.textContent = mode === "preview"
        ? "Card payments open soon. Until then, choose Invoice to book."
        : "Your card goes straight to Stripe, encrypted. We never see or store the card number.";
    }
    if (state.payment === "bank") drawBank();
    if (state.payment === "invoice") drawInvoice();
    var due = $("[data-sum-due]");
    if (due) {
      due.hidden = total == null;
      due.innerHTML = state.payment === "invoice"
        ? "<span>Due today</span><strong>" + money(0) + "</strong><small>" + money(total) + " on your invoice, due in " + catalog.payments.invoice_days + " days</small>"
        : "<span>Due today</span><strong>" + money(total) + "</strong>" + (state.payment === "bank" ? "<small>By bank transfer</small>" : "");
    }
    updateSubmit();
  }

  payEl.addEventListener("change", function (e) {
    if (e.target.name !== "payment") return;
    state.payment = e.target.value;
    showError(4, "");
    drawPanels();
  });

  /* bank transfer: a bank account or a banking app, the details to send to, and how */
  function detailRows(rows, sample) {
    var html = '<dl class="bank-details">';
    rows.forEach(function (r) {
      html += "<div><dt>" + esc(r[0]) + (r[2] ? "<small>" + esc(r[2]) + "</small>" : "") + '</dt><dd><span class="bank-value' + (sample ? " is-sample" : "") + '">' + esc(r[1]) +
        '</span><button type="button" class="bank-copy" data-copy="' + esc(r[1]) + '"' + (sample ? " disabled" : "") + ">" + copySvg + '<span class="visually-hidden">Copy ' + esc(r[0]) + "</span></button></dd></div>";
    });
    return html + "</dl>";
  }

  function drawBank() {
    var b = bankInfo();
    var html = '<div class="bank-head"><h3>Pay by bank transfer</h3><p>Send the payment from any bank, local or international, or from a banking app.</p></div>';
    if (b.sample) html += '<p class="pay-sample">' + infoSvg + "<span>Sample details for now. The real account details are added soon, so please don't send a transfer yet.</span></p>";
    html += '<div class="seg" role="radiogroup" aria-label="Transfer from">' +
      '<label><input type="radio" name="bank-kind" value="account"' + (bankKind === "account" ? " checked" : "") + "><span>Bank account</span></label>" +
      '<label><input type="radio" name="bank-kind" value="app"' + (bankKind === "app" ? " checked" : "") + "><span>Banking app</span></label></div>";
    html += '<div class="bank-sub">';
    if (bankKind === "account") {
      html += detailRows(b.account, b.sample);
    } else {
      html += '<div class="app-chips" role="radiogroup" aria-label="App">';
      b.apps.forEach(function (name, i) {
        html += '<label class="app-chip"><input type="radio" name="bank-app" value="' + i + '"' + (bankApp === i ? " checked" : "") + "><span>" + esc(name) + "</span></label>";
      });
      html += "</div>" + detailRows(b.app, b.sample);
    }
    html += "</div>";
    html += '<div class="pay-instructions"><p class="pay-instructions-title">Payment instructions' + (b.sample ? ' <span class="sample-tag">Sample</span>' : "") + "</p><ol>";
    b.steps.forEach(function (t) { html += "<li>" + esc(t) + "</li>"; });
    html += "</ol></div>";
    bankEl.innerHTML = html;
  }

  bankEl.addEventListener("change", function (e) {
    if (e.target.name === "bank-kind") { bankKind = e.target.value; drawBank(); bankEl.querySelector('input[name="bank-kind"]:checked').focus(); }
    if (e.target.name === "bank-app") { bankApp = Number(e.target.value); }
  });
  bankEl.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-copy]");
    if (!btn || btn.disabled || !navigator.clipboard) return;
    navigator.clipboard.writeText(btn.getAttribute("data-copy")).then(function () {
      btn.classList.add("is-copied");
      setTimeout(function () { btn.classList.remove("is-copied"); }, 1600);
    });
  });

  /* invoice: what the invoice will say, from the order and details given so far */
  function drawInvoice() {
    var p = catalog.payments;
    var fmt = function (d) { return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }); };
    var today = new Date();
    var due = new Date(today.getFullYear(), today.getMonth(), today.getDate() + p.invoice_days);
    var known = total != null;
    var address = [val("street") + (val("unit") ? ", " + val("unit") : ""), val("city") + ", " + val("state") + " " + val("zip")].join("\n");
    var who = [val("company"), val("email"), val("phone"), address].filter(Boolean).join("\n");
    invoicePreview.innerHTML =
      '<div class="inv">' +
        '<div class="inv-head"><div><p class="inv-title">Invoice</p><p class="inv-no">Number assigned when you book</p></div><span class="inv-status">Unpaid</span></div>' +
        '<div class="inv-grid">' +
          '<div class="inv-to"><p class="inv-label">Billed to</p><p class="inv-name">' + esc(val("name")) + '</p><p class="inv-lines">' + esc(who) + "</p></div>" +
          '<dl class="inv-facts">' +
            "<div><dt>Issue date</dt><dd>" + (known ? fmt(today) : "When we confirm the price") + "</dd></div>" +
            "<div><dt>Due date</dt><dd>" + (known ? fmt(due) : p.invoice_days + " days after it's sent") + "</dd></div>" +
            "<div><dt>Payment status</dt><dd>Unpaid</dd></div>" +
          "</dl>" +
        "</div>" +
        '<div class="inv-amount"><span>Amount due</span><strong>' + (known ? money(total) : "Confirmed after booking") + "</strong></div>" +
        '<p class="inv-note">' + (known ? "Book now and pay later. Your invoice and its PDF are ready as soon as you book, and it's due by " + fmt(due) + "." : "Book now and your time is held. We'll confirm the final price and send your invoice.") + "</p>" +
        '<div class="pay-instructions"><p class="pay-instructions-title">Payment instructions <span class="sample-tag">Sample</span></p>' +
          "<p>How to pay this invoice shows here, for example bank transfer details or a link to pay by card online.</p></div>" +
      "</div>";
  }

  /* the look of Stripe's card form while Stripe isn't connected (it takes no input) */
  function drawCardPreview() {
    if (cardHolder.getAttribute("data-mode") === "preview") return;
    cardHolder.setAttribute("data-mode", "preview");
    cardHolder.innerHTML =
      '<div class="card-mock" aria-hidden="true">' +
        '<div class="mock-row is-card"><div class="field mock-number"><label>Card number</label><span class="mock-input">1234 1234 1234 1234' + cardSvg + "</span></div>" +
        '<div class="field"><label>Expiry date</label><span class="mock-input">MM / YY</span></div>' +
        '<div class="field"><label>Security code</label><span class="mock-input">CVC</span></div></div>' +
        '<div class="mock-row"><div class="field"><label>Country</label><span class="mock-input is-filled">United States</span></div>' +
        '<div class="field"><label>ZIP code</label><span class="mock-input">12345</span></div></div>' +
      "</div>";
  }

  /* Stripe's card fields, styled like the rest of the form */
  var stripeJs = null;
  var stripe = null;
  var elements = null;
  var elementAmount = null;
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
      throw new Error("The card form didn't load. Check your connection and try again, or choose Invoice.");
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
      colorTextPlaceholder: "#7a7a7a",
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

  function mountCard() {
    if (cardHolder.getAttribute("data-mode") === "element") {
      if (elements && elementAmount !== total) { elements.update({ amount: total }); elementAmount = total; }
      return;
    }
    cardHolder.setAttribute("data-mode", "element");
    cardHolder.innerHTML = '<p class="card-loading">Loading the secure card form</p>';
    loadStripe().then(function (Stripe) {
      if (!stripe) stripe = Stripe(catalog.payments.publishable_key);
      elements = stripe.elements({
        mode: "payment", amount: total, currency: "usd", paymentMethodTypes: ["card"], appearance: appearance,
        fonts: [{ cssSrc: "https://fonts.googleapis.com/css2?family=Archivo:wght@400;500;600;700&display=swap" }]
      });
      elementAmount = total;
      // card only, no wallet or Link buttons, so it stays black and white; the business is in the US
      var el = elements.create("payment", {
        layout: "tabs",
        wallets: { applePay: "never", googlePay: "never", link: "never" },
        defaultValues: { billingDetails: { name: cardName.value.trim(), email: val("email"), address: { country: "US" } } }
      });
      cardHolder.innerHTML = "";
      el.mount(cardHolder);
      el.on("change", function () { showError(4, ""); });
      el.on("loaderror", function () {
        elements = null;
        cardHolder.removeAttribute("data-mode");
        cardHolder.innerHTML = '<p class="group-error">The card form didn\'t load. Refresh the page and try again, or choose Invoice.</p>';
      });
    }).catch(function (err) {
      cardHolder.removeAttribute("data-mode");
      cardHolder.innerHTML = '<p class="group-error">' + esc(err.message) + "</p>";
    });
  }

  var submitBtn = $("[data-submit]");
  var arrowSvg = submitBtn.querySelector("svg").outerHTML;
  function updateSubmit() {
    var mode = cardMode();
    if (state.payment === "card" && mode === "checkout") submitBtn.innerHTML = "Continue to secure payment " + arrowSvg;
    else if (state.payment === "card") submitBtn.innerHTML = lockSvg + " Pay " + money(total);
    else if (state.payment === "bank") submitBtn.innerHTML = "Book and pay by transfer " + arrowSvg;
    else submitBtn.innerHTML = "Book now " + arrowSvg;
  }
  function busy(label) {
    submitBtn.disabled = !!label;
    if (label) submitBtn.textContent = label;
    else updateSubmit();
  }

  function finish(ref, token, paid) {
    pending = null;
    history.replaceState(null, "", "order.html?booking=" + encodeURIComponent(ref) + "&t=" + encodeURIComponent(token) + (paid ? "&paid=" + encodeURIComponent(paid) : ""));
    params = new URLSearchParams(window.location.search);
    showDone(ref, token);
  }

  function failed(err) {
    showError(4, err.message || "Something went wrong. Please try again.");
    busy("");
    // a time that was just taken: reload the open times
    if (err.status === 422 && /time/i.test(err.message)) { var m = month; monthCache = {}; month = null; if (m) showMonth(m); }
  }

  function book(inPage) {
    var body = {
      service: state.service, package: state.pkg, size: state.size, addons: state.addons,
      date: state.date, time: state.time, area: state.area, payment: state.payment, agree: true, in_page: inPage,
      name: val("name"), company: val("company"), email: val("email"), phone: val("phone"),
      street: val("street"), unit: val("unit"), city: val("city"), state: val("state"), zip: val("zip"),
      details: val("details"), website: val("website")
    };
    return api("book.php", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  }

  // a card booking left unpaid here: going back to change it frees that booking and its time
  function releasePending() {
    var p = pending;
    pending = null;
    api("pay.php", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ref: p.ref, t: p.token, method: "release" }) })
      .then(function (res) { if (res.paid) finish(p.ref, p.token, p.pi); })
      .catch(function () {});
  }

  function payByCard() {
    busy("Checking your card");
    elements.submit().then(function (r) {
      if (r.error) throw r.error;
      if (pending) return pending;
      busy("Booking your time");
      return book(true).then(function (res) {
        if (res.redirect) { window.location.href = res.redirect; return null; }
        if (!res.client_secret) throw new Error("Online payment isn't available right now. Choose Invoice to book.");
        pending = { ref: res.ref, token: res.token, secret: res.client_secret, pi: res.client_secret.split("_secret_")[0], amount: res.amount };
        if (res.amount && res.amount !== elementAmount) {
          elements.update({ amount: res.amount });
          elementAmount = res.amount;
          return elements.submit().then(function (r2) { if (r2.error) throw r2.error; return pending; });
        }
        return pending;
      });
    }).then(function (p) {
      if (!p) return null;
      busy("Paying " + money(p.amount || total));
      var url = new URL("order.html", window.location.href);
      url.search = "?booking=" + encodeURIComponent(p.ref) + "&t=" + encodeURIComponent(p.token) + "&paid=" + encodeURIComponent(p.pi);
      return stripe.confirmPayment({
        elements: elements,
        clientSecret: p.secret,
        redirect: "if_required",
        confirmParams: {
          return_url: url.href,
          payment_method_data: { billing_details: { name: cardName.value.trim(), email: val("email"), phone: val("phone") } }
        }
      }).then(function (result) {
        if (result.error) throw result.error;
        finish(p.ref, p.token, p.pi);
      });
    }).catch(failed);
  }

  submitBtn.addEventListener("click", function () {
    if (!checkPackage()) return go(1);
    if (!checkTime()) return go(2);
    if (!checkDetails()) return go(3);
    if (!state.payment) return showError(4, "Choose how you'd like to pay.");
    var mode = state.payment === "card" ? cardMode() : "";
    if (mode === "preview") return showError(4, "Card payments open soon. For now, please choose Invoice to book.");
    if (state.payment === "bank" && !payable("bank")) return showError(4, "Bank transfer opens soon. For now, please choose Invoice to book.");
    if (mode === "element") {
      if (!elements) return showError(4, "The card form is still loading. Try again in a moment.");
      fieldError(cardName, cardName.value.trim() ? "" : cardName.getAttribute("data-msg"));
      if (!cardName.value.trim()) { cardName.focus(); return showError(4, "Enter the name on the card."); }
    }
    if (!$("[data-agree]").checked) return showError(4, "Please agree to the Media Services Agreement to book.");
    showError(4, "");

    if (mode === "element") return payByCard();
    if (pending) {
      // the card wasn't charged and they chose an invoice instead: switch that booking
      var p = pending;
      busy("Booking");
      return api("pay.php", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ref: p.ref, t: p.token, method: "invoice" }) })
        .then(function (res) { finish(p.ref, p.token, res.paid ? p.pi : ""); })
        .catch(failed);
    }
    busy(mode === "checkout" ? "Opening secure payment" : "Booking");
    book(false).then(function (res) {
      if (res.redirect) { window.location.href = res.redirect; return; }
      finish(res.ref, res.token, "");
    }).catch(failed);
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

  /* ---------- after booking: the confirmation ---------- */
  function showDone(ref, token) {
    progress.hidden = true;
    root.hidden = true;
    doneEl.hidden = false;
    var title = doneEl.querySelector("[data-done-title]");
    var lede = doneEl.querySelector("[data-done-lede]");
    var box = doneEl.querySelector("[data-done-review]");
    var actions = doneEl.querySelector("[data-done-actions]");
    var paid = params.get("paid") || "";
    var tries = 0;

    function load() {
      api("booking.php?ref=" + encodeURIComponent(ref) + "&t=" + encodeURIComponent(token) + (paid ? "&paid=" + encodeURIComponent(paid) : ""))
        .then(function (d) { draw(d.booking); })
        .catch(function (err) {
          title.textContent = "We couldn't load this booking";
          lede.textContent = err.message;
          box.hidden = true;
          actions.innerHTML = '<a class="btn btn-line" href="order.html">Book a shoot</a>';
        });
    }

    function draw(b) {
      var inv = b.invoice;
      var waiting = b.status === "pending" && b.payment_method === "card" && b.payment_status !== "paid";
      // back from paying an invoice by card: Stripe may need a few seconds to report it
      var invoicePaying = !!(paid && inv && inv.owed && b.status !== "cancelled");
      var checking = (waiting || invoicePaying) && paid && tries < 5;
      doneEl.classList.toggle("is-warn", b.status === "cancelled" || (waiting && !checking) || (!checking && inv && inv.state === "overdue"));
      if (b.status === "cancelled") {
        title.textContent = "This booking was cancelled";
        lede.textContent = "The time has been released. You're welcome to book a new time.";
      } else if (checking) {
        title.textContent = "Confirming your payment";
        lede.textContent = "This takes a few seconds.";
        tries++;
        setTimeout(load, 2000);
      } else if (waiting) {
        title.textContent = "Payment not finished";
        lede.textContent = "Your booking isn't confirmed yet. Your time is held for a short while: " +
          (b.pay_card && b.pay_invoice ? "pay now to confirm it, or choose an invoice instead." : b.pay_card ? "pay now to confirm it." : b.pay_invoice ? "choose an invoice to confirm it." : "contact us to confirm it.");
      } else if (b.payment_status === "paid") {
        title.textContent = "You're booked";
        lede.textContent = "Payment received, thank you. Your confirmation" + (inv ? " and paid invoice were" : " was") + " emailed to " + b.email + ".";
      } else if (b.total == null && !inv) {
        title.textContent = "Request received";
        lede.textContent = "We'll confirm the final price and email your invoice to " + b.email + ". Your time is held for you.";
      } else if (inv && inv.state === "overdue") {
        title.textContent = "Your invoice is overdue";
        lede.textContent = "Invoice " + inv.number + " was due on " + inv.due + ". " + (b.pay_online ? "You can pay it online below." : "Please pay it as soon as you can, or contact us.");
      } else if (inv) {
        title.textContent = "You're booked";
        lede.textContent = (params.get("cancelled") ? "Your payment wasn't finished, and that's fine: " : "") +
          (inv.sent ? "Invoice " + inv.number + " was emailed to " + b.email + ". " : "Your invoice " + inv.number + " is below. ") + (b.pay_online ? "Pay it online now or any time before " + inv.due + "." : "It's due by " + inv.due + ".");
      } else {
        title.textContent = "You're booked";
        lede.textContent = "We emailed your confirmation to " + b.email + ". Your invoice follows shortly.";
      }

      var html = "<dl>";
      [["Booking", b.ref], ["Service", b.service + (b.package ? "\n" + b.package + (b.size ? ", " + b.size : "") : "")],
        ["Date and time", b.date + "\n" + b.time + " Eastern Time"], ["Address", b.address]].forEach(function (r) {
        html += "<div><dt>" + r[0] + "</dt><dd>" + esc(r[1]) + "</dd></div>";
      });
      html += '</dl><h3 class="review-price-title">Price</h3><dl class="review-price">';
      b.items.forEach(function (i) {
        html += "<div><dt>" + esc(i.label) + "</dt><dd>" + (i.amount === "To be confirmed" ? '<span class="tbc">To be confirmed</span>' : esc(i.amount)) + "</dd></div>";
      });
      html += '<div class="review-total"><dt>Total</dt><dd>' + esc(b.total || "To be confirmed") + "</dd></div></dl>";
      if (inv) {
        html += '<h3 class="review-price-title">Invoice</h3><dl class="review-price invoice-facts">' +
          "<div><dt>Number</dt><dd>" + esc(inv.number) + "</dd></div>" +
          "<div><dt>Issued</dt><dd>" + esc(inv.issued) + "</dd></div>" +
          (inv.state === "paid" ? "" : "<div><dt>Due</dt><dd>" + esc(inv.due) + "</dd></div>") +
          "<div><dt>Status</dt><dd>" + esc(inv.state === "open" ? "Waiting for payment" : inv.state_label) + "</dd></div>" +
          (inv.paid !== "$0.00" ? "<div><dt>Paid</dt><dd>" + esc(inv.paid) + "</dd></div>" : "") +
          '<div class="review-total"><dt>' + (inv.owed ? "Amount due" : "Paid in full") + "</dt><dd>" + esc(inv.balance) + "</dd></div></dl>";
        if (b.pay_note) html += '<p class="review-note pay-note">' + esc(b.pay_note) + "</p>";
      }
      box.innerHTML = html;
      box.hidden = false;

      var a = "";
      if (waiting && !checking && b.can_pay) {
        if (b.pay_card) a += '<button type="button" class="btn btn-white" data-pay-again="card">Pay now by card</button>';
        if (b.pay_invoice) a += '<button type="button" class="btn ' + (b.pay_card ? "btn-line" : "btn-white") + '" data-pay-again="invoice">Pay by invoice instead</button>';
      }
      if (b.pay_online && !checking) a += '<button type="button" class="btn btn-white" data-pay-again="card">Pay ' + esc(inv.balance) + " online</button>";
      if (inv && !checking) a += '<a class="btn btn-line" href="' + esc(inv.pdf) + '" target="_blank" rel="noopener">Invoice PDF</a>';
      a += '<a class="btn btn-line" href="order.html">Book another shoot</a>';
      actions.innerHTML = a;
      each(actions.querySelectorAll("[data-pay-again]"), function (btn) {
        btn.addEventListener("click", function () { payAgain(btn.getAttribute("data-pay-again"), btn); });
      });
    }

    function payAgain(method, btn) {
      btn.disabled = true;
      api("pay.php", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ref: ref, t: token, method: method }) })
        .then(function (res) {
          if (res.redirect) { window.location.href = res.redirect; return; }
          paid = "";
          history.replaceState(null, "", "order.html?booking=" + encodeURIComponent(ref) + "&t=" + encodeURIComponent(token));
          load();
        })
        .catch(function (err) { lede.textContent = err.message; btn.disabled = false; });
    }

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
      var pick = webForm.querySelector('input[name="package"]:checked');
      var firstBad = null;
      each(webForm.querySelectorAll("[required]"), function (input) {
        if (!validateField(input) && !firstBad) firstBad = input;
      });
      webError.hidden = true;
      if (!pick) {
        webError.textContent = "Choose a starting package.";
        webError.hidden = false;
        webForm.querySelector('input[name="package"]').focus();
        return;
      }
      if (firstBad) { firstBad.focus(); return; }

      var f = webForm.elements;
      var val = function (name) { return f[name].value.trim(); };
      var lines = ["Package: " + pick.value + " (starting at " + pick.getAttribute("data-price") + ")"];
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
            ". We got your request for the " + pick.value + " package and will email you within one business day to set up a call about your website.";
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
  if (window.location.hash && "scrollRestoration" in history) history.scrollRestoration = "manual";
  drawProgress();
  ready.then(drawAreas);
  fromHash();
  window.addEventListener("hashchange", fromHash);
})();
