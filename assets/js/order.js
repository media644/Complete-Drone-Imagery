/* Order page: book a shoot in five steps, all on this page.
   1. Service   the photo tiles
   2. Package   packages, property size and add ons, from the booking system (api/)
   3. Time      open dates and start times, worked out from business hours and the
                bookings already made
   4. Details   contact, shoot address and where the shoot is (for any travel fee)
   5. Review    the price, then pay by card (Stripe Checkout) or by invoice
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
  var tiles = Array.prototype.slice.call(root.querySelectorAll(".mission-btn"));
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
  var ready = api("catalog.php").then(function (data) {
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

  /* ---------- step 5: review and pay ---------- */
  var reviewEl = $("[data-review]");
  var payEl = $("[data-pay]");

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
    var total = 0;
    lines.forEach(function (l) { total += l[1] || 0; });
    return { lines: lines, total: unknown ? null : total };
  }

  function val(name) { return (form.elements[name] && form.elements[name].value.trim()) || ""; }

  function drawReview() {
    var pr = priceLines();
    var found = state.pkg ? findPackage(state.pkg) : null;
    var address = [val("street") + (val("unit") ? ", " + val("unit") : ""), val("city"), val("state") + " " + val("zip")].join(", ");
    var rows = [
      ["Service", state.name, 0],
      ["Package", found ? found.pkg.name + (found.cat.sizes.length && state.size != null ? "\n" + found.cat.sizes[state.size] : "") : "Price confirmed after booking", 1],
      ["Date and time", state.date && state.time ? niceDate(state.date) + "\n" + niceTime(state.time) + " Eastern Time" : "", 2],
      ["Address", address, 3],
      ["Contact", [val("name"), val("company"), val("email"), val("phone")].filter(Boolean).join("\n"), 3]
    ];
    var html = "<h3>Your booking</h3><dl>";
    rows.forEach(function (r) {
      html += "<div><dt>" + r[0] + "</dt><dd>" + esc(r[1]) + '</dd><button type="button" class="review-edit" data-step-to="' + r[2] + '">Edit<span class="visually-hidden"> ' + r[0].toLowerCase() + "</span></button></div>";
    });
    html += '</dl><h3 class="review-price-title">Price</h3><dl class="review-price">';
    pr.lines.forEach(function (l) {
      html += "<div><dt>" + esc(l[0]) + "</dt><dd>" + (l[1] == null ? '<span class="tbc">To be confirmed</span>' : money(l[1])) + "</dd></div>";
    });
    html += '<div class="review-total"><dt>Total</dt><dd>' + (pr.total == null ? "Confirmed after booking" : money(pr.total)) + "</dd></div></dl>";
    if (pr.total == null) html += '<p class="review-note">Part of this price needs our confirmation. We\'ll email you the final price and an invoice, and your time is held for you.</p>';
    reviewEl.innerHTML = html;
    bindStepLinks(reviewEl);
    drawPay(pr.total);
  }

  function drawPay(total) {
    var p = catalog.payments;
    var opts = [];
    if (total != null && total > 0 && p.card) opts.push(["card", "Pay now by card", "Secure checkout by Stripe. Your shoot is confirmed as soon as it's paid."]);
    if (p.invoice || total == null) opts.push(["invoice", total == null ? "Invoice after we confirm the price" : "Pay by invoice", "We email an invoice you can pay online, due " + p.invoice_days + " days after it's sent."]);
    if (state.payment && !opts.some(function (o) { return o[0] === state.payment; })) state.payment = null;
    if (opts.length === 1) state.payment = opts[0][0];
    var html = "";
    opts.forEach(function (o) {
      html += '<label class="pack-card pay-card"><input type="radio" name="payment" value="' + o[0] + '"' + (state.payment === o[0] ? " checked" : "") + '><span class="pack-body"><span class="pack-top"><span class="pack-title">' + o[1] +
        '</span><span class="pack-tick" aria-hidden="true">' + check + '</span></span><span class="pack-sub">' + o[2] + "</span></span></label>";
    });
    if (p.test_mode) html += '<p class="review-note">Test mode: no real payment is taken.</p>';
    payEl.innerHTML = html;
    updateSubmit();
  }

  payEl.addEventListener("change", function (e) {
    if (e.target.name !== "payment") return;
    state.payment = e.target.value;
    showError(4, "");
    updateSubmit();
  });

  var submitBtn = $("[data-submit]");
  var arrowSvg = submitBtn.querySelector("svg").outerHTML;
  function updateSubmit() {
    submitBtn.innerHTML = (state.payment === "card" ? "Continue to payment " : "Book now ") + arrowSvg;
  }

  submitBtn.addEventListener("click", function () {
    if (!checkPackage()) return go(1);
    if (!checkTime()) return go(2);
    if (!checkDetails()) return go(3);
    if (!state.payment) return showError(4, "Choose how you'd like to pay.");
    if (!$("[data-agree]").checked) return showError(4, "Please agree to the Media Services Agreement to book.");
    showError(4, "");
    submitBtn.disabled = true;
    submitBtn.textContent = state.payment === "card" ? "Opening secure checkout" : "Booking";
    var body = {
      service: state.service, package: state.pkg, size: state.size, addons: state.addons,
      date: state.date, time: state.time, area: state.area, payment: state.payment, agree: true,
      name: val("name"), company: val("company"), email: val("email"), phone: val("phone"),
      street: val("street"), unit: val("unit"), city: val("city"), state: val("state"), zip: val("zip"),
      details: val("details"), website: val("website")
    };
    api("book.php", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function (res) {
        if (res.redirect) {
          window.location.href = res.redirect;
          return;
        }
        history.replaceState(null, "", "order.html?booking=" + encodeURIComponent(res.ref) + "&t=" + encodeURIComponent(res.token));
        params = new URLSearchParams(window.location.search);
        showDone(res.ref, res.token);
      })
      .catch(function (err) {
        showError(4, err.message);
        submitBtn.disabled = false;
        updateSubmit();
        // a time that was just taken: reload the open times
        if (err.status === 422 && /time/i.test(err.message)) { var m = month; monthCache = {}; month = null; if (m) showMonth(m); }
      });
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

  /* ---------- arriving with a service, a package or a booking ---------- */
  function fromHash() {
    var slug = window.location.hash.replace("#", "").replace(/[^a-z-]/g, "");
    var tile = tiles.filter(function (t) { return t.getAttribute("data-service") === slug; })[0];
    if (tile) choose(tile, 1);
  }

  if (params.get("booking") && params.get("t")) {
    showDone(params.get("booking"), params.get("t"));
    return;
  }
  if (window.location.hash && "scrollRestoration" in history) history.scrollRestoration = "manual";
  drawProgress();
  ready.then(drawAreas);
  fromHash();
  window.addEventListener("hashchange", fromHash);
})();
