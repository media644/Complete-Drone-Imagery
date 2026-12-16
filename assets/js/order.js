/* Order page: a four-step form, all on this page.
   1. Service  2. Details  3. Contact  4. Time
   One step shows at a time. Moving on slides the current step out and the next
   one in, and the progress line on top fills. Back goes the other way.
   The request is posted to data-endpoint if one is set (e.g. a Formspree URL);
   without one, the visitor's email app opens with the order filled in.
   order.html#residential (any service slug) opens with that service chosen, and
   order.html?package=Team+Highlight+Reel#sports adds that package to the notes. */
(function () {
  "use strict";

  var form = document.querySelector("[data-order-form]");
  if (!form) return;

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var behavior = reduceMotion ? "auto" : "smooth";
  var wizard = document.querySelector("[data-wizard]");
  var progress = wizard.querySelector("[data-progress]");
  var progressItems = progress.querySelectorAll("li");
  var viewport = form.querySelector(".wizard-viewport");
  var stepEls = form.querySelectorAll(".wizard-step");
  var tiles = Array.prototype.slice.call(form.querySelectorAll(".mission-btn"));
  var missions = form.querySelector(".missions");
  var serviceInput = form.querySelector('input[name="service"]');
  var serviceError = form.querySelector("[data-service-error]");
  var status = form.querySelector(".form-status");
  var last = stepEls.length - 1;
  var step = 0;      // the step on screen
  var reached = 0;   // the furthest step opened so far
  var moving = false;
  var chosen = null;

  function each(list, fn) { Array.prototype.forEach.call(list, fn); }

  /* ---- progress line ---- */
  function drawProgress(complete) {
    progress.style.setProperty("--p", complete ? 1 : step / last);
    each(progressItems, function (li, i) {
      var btn = li.querySelector("button");
      li.classList.toggle("is-active", !complete && i === step);
      li.classList.toggle("is-done", complete || (i !== step && i < reached) || i < step);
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

  function go(to, done) {
    if (to === step || to < 0 || to > last) return;
    if (moving) {
      setTimeout(function () { go(to, done); }, 120);
      return;
    }
    var dir = to > step ? 1 : -1;
    var from = stepEls[step];
    var next = stepEls[to];
    step = to;
    reached = Math.max(reached, to);
    status.hidden = true;
    drawProgress(false);
    scrollToTop();

    if (reduceMotion || !from.animate) {
      from.hidden = true;
      next.hidden = false;
      focusStep(next);
      if (done) done();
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
        if (done) done();
      };
    };
  }

  /* ---- step 1: choose a service ---- */
  function choose(tile, delay) {
    chosen = tile;
    tiles.forEach(function (t) { t.setAttribute("aria-pressed", t === tile ? "true" : "false"); });
    missions.classList.add("has-choice");
    serviceError.hidden = true;

    var slug = tile.getAttribute("data-service");
    var name = tile.getAttribute("data-name");
    serviceInput.value = name;
    form.querySelector("[data-picked-img]").src = tile.getAttribute("data-thumb");
    form.querySelector("[data-picked-name]").textContent = name;

    // only the chosen service's "what would you like included" options show and are sent
    each(form.querySelectorAll(".chip-set"), function (set) {
      var on = set.getAttribute("data-for") === slug;
      set.hidden = !on;
      each(set.querySelectorAll("input"), function (i) {
        i.disabled = !on;
        if (!on) i.checked = false;
      });
    });
    updateReview();

    // a moment to see it highlighted, then on to the details
    setTimeout(function () { go(1); }, delay || (reduceMotion ? 150 : 520));
  }

  tiles.forEach(function (tile) {
    tile.addEventListener("click", function () { choose(tile); });
  });

  /* ---- field checks ---- */
  function fieldMessage(field) {
    var v = field.value.trim();
    if (!v) return field.getAttribute("data-required-msg") || "Fill in this field.";
    if (field.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return "Enter an email address like name@example.com.";
    return "";
  }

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

  function stepIsComplete(el) {
    return Array.prototype.every.call(el.querySelectorAll("[required]"), function (f) { return !fieldMessage(f); });
  }

  function checkStep(el) {
    var firstBad = null;
    each(el.querySelectorAll("[required]"), function (field) {
      clearError(field);
      var msg = fieldMessage(field);
      if (msg) {
        showError(field, msg);
        if (!firstBad) firstBad = field;
      }
    });
    if (firstBad) {
      firstBad.closest(".field").scrollIntoView({ behavior: behavior, block: "center" });
      firstBad.focus({ preventScroll: true });
    }
    return !firstBad;
  }

  function groupError(group, msg) {
    var err = group.querySelector(".group-error");
    if (!msg) {
      if (err) err.remove();
      return;
    }
    if (!err) {
      err = document.createElement("p");
      err.className = "group-error";
      err.setAttribute("role", "alert");
      group.appendChild(err);
    }
    err.textContent = msg;
  }

  each(form.querySelectorAll("input, textarea"), function (field) {
    field.addEventListener("input", function () {
      if (field.getAttribute("aria-invalid")) clearError(field);
      updateReview();
    });
    field.addEventListener("change", function () {
      if (field.type === "radio") groupError(field.closest(".group"), "");
      updateReview();
    });
  });

  /* ---- buttons: next, back, progress dots, "Change" ---- */
  each(form.querySelectorAll("[data-next]"), function (btn) {
    btn.addEventListener("click", function () {
      if (checkStep(stepEls[step])) go(step + 1);
    });
  });

  each(form.querySelectorAll("[data-back]"), function (btn) {
    btn.addEventListener("click", function () { go(step - 1); });
  });

  each(document.querySelectorAll("[data-step-to]"), function (btn) {
    btn.addEventListener("click", function () {
      var to = Number(btn.getAttribute("data-step-to"));
      if (to <= reached) go(to);
    });
  });

  /* ---- step 4: a strip of the next 60 days, starting tomorrow ---- */
  var strip = form.querySelector("[data-date-strip]");
  var monthLabel = form.querySelector("[data-month-label]");
  var longFmt = { weekday: "long", month: "long", day: "numeric", year: "numeric" };
  var start = new Date();
  start.setHours(12, 0, 0, 0);

  function el(tag, text) {
    var e = document.createElement(tag);
    if (text !== undefined) e.textContent = text;
    return e;
  }

  for (var d = 1; d <= 60; d++) {
    var day = new Date(start);
    day.setDate(start.getDate() + d);
    var iso = day.getFullYear() + "-" + String(day.getMonth() + 1).padStart(2, "0") + "-" + String(day.getDate()).padStart(2, "0");
    var label = el("label");
    label.className = "date-pill";
    label.setAttribute("data-month", day.toLocaleDateString("en-US", { month: "long", year: "numeric" }));
    var input = el("input");
    input.type = "radio";
    input.name = "date";
    input.value = iso;
    input.setAttribute("data-label", day.toLocaleDateString("en-US", longFmt));
    var face = el("span");
    face.appendChild(el("small", day.toLocaleDateString("en-US", { weekday: "short" })));
    face.appendChild(el("b", String(day.getDate())));
    face.appendChild(el("small", day.toLocaleDateString("en-US", { month: "short" })));
    label.appendChild(input);
    label.appendChild(face);
    strip.appendChild(label);
    input.addEventListener("change", function () {
      groupError(this.closest(".group"), "");
      updateReview();
    });
  }

  function updateMonth() {
    var left = strip.getBoundingClientRect().left;
    var pills = strip.querySelectorAll(".date-pill");
    for (var i = 0; i < pills.length; i++) {
      if (pills[i].getBoundingClientRect().right > left + 20) {
        monthLabel.textContent = pills[i].getAttribute("data-month");
        return;
      }
    }
  }
  var ticking = false;
  strip.addEventListener("scroll", function () {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () { ticking = false; updateMonth(); });
  });
  monthLabel.textContent = strip.querySelector(".date-pill").getAttribute("data-month");

  each(form.querySelectorAll("[data-strip]"), function (btn) {
    btn.addEventListener("click", function () {
      strip.scrollBy({ left: Number(btn.getAttribute("data-strip")) * strip.clientWidth * 0.8, behavior: behavior });
    });
  });

  /* ---- order summary ---- */
  function val(name) {
    var f = form.elements[name];
    return f ? String(f.value || "").trim() : "";
  }

  function picked(name) {
    return form.querySelector('input[name="' + name + '"]:checked');
  }

  function includes() {
    return Array.prototype.map.call(form.querySelectorAll('input[name="include"]:checked'), function (i) { return i.value; });
  }

  function address() {
    var line1 = [val("street"), val("unit")].filter(Boolean).join(", ");
    var line2 = [val("city"), [val("state"), val("zip")].filter(Boolean).join(" ")].filter(Boolean).join(", ");
    return [line1, line2].filter(Boolean).join("\n");
  }

  function setReview(key, text, empty) {
    var dd = form.querySelector('[data-review="' + key + '"]');
    dd.textContent = text || empty;
    dd.classList.toggle("is-empty", !text);
  }

  function updateReview() {
    var inc = includes();
    setReview("service", serviceInput.value ? serviceInput.value + (inc.length ? "\n" + inc.join(", ") : "") : "", "Not chosen yet");
    setReview("location", address(), "Not added yet");
    setReview("contact", [val("name"), val("email"), val("phone"), val("company")].filter(Boolean).join("\n"), "Not added yet");
    var date = picked("date");
    setReview("date", date ? date.getAttribute("data-label") : "", "Not picked yet");
    var time = picked("time");
    setReview("time", time ? time.value : "", "Not picked yet");
  }
  updateReview();

  /* ---- send ---- */
  function say(msg) {
    status.textContent = msg;
    status.hidden = false;
  }

  function summary() {
    var date = picked("date");
    var time = picked("time");
    var inc = includes();
    var lines = [
      "Service: " + serviceInput.value,
      inc.length ? "Include: " + inc.join(", ") : "",
      "",
      "Location:",
      address(),
      "",
      "Preferred date: " + (date ? date.getAttribute("data-label") : ""),
      "Preferred time of day: " + (time ? time.value : ""),
      "",
      "Name: " + val("name"),
      "Email: " + val("email"),
      "Phone: " + val("phone"),
      val("company") ? "Company: " + val("company") : "",
      val("notes") ? "\nNotes:\n" + val("notes") : ""
    ];
    return lines.filter(function (l, i) { return l !== "" || lines[i - 1] !== ""; }).join("\n").trim();
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    status.hidden = true;

    // anything missing from an earlier step: go back there and point to it
    if (!chosen) {
      go(0, function () { serviceError.hidden = false; });
      return;
    }
    for (var i = 1; i < last; i++) {
      if (!stepIsComplete(stepEls[i])) {
        var target = stepEls[i];
        go(i, function () { checkStep(target); });
        return;
      }
    }

    var bad = null;
    if (!picked("date")) { groupError(form.querySelector('[data-group="date"]'), "Pick a preferred date."); bad = bad || form.querySelector('[data-group="date"]'); }
    if (!picked("time")) { groupError(form.querySelector('[data-group="time"]'), "Pick a preferred time of day."); bad = bad || form.querySelector('[data-group="time"]'); }
    if (bad) {
      bad.scrollIntoView({ behavior: behavior, block: "center" });
      return;
    }

    var endpoint = form.getAttribute("data-endpoint");
    var to = form.getAttribute("data-mailto");
    var button = form.querySelector('button[type="submit"]');
    var label = button.textContent;

    if (endpoint) {
      var data = new FormData(form);
      data.append("_subject", "Order request: " + serviceInput.value);
      data.append("summary", summary());
      button.disabled = true;
      button.textContent = "Sending…";
      fetch(endpoint, { method: "POST", body: data, headers: { Accept: "application/json" } })
        .then(function (res) {
          if (!res.ok) throw new Error(String(res.status));
          say("Order request sent. We'll email you to confirm the details and the time.");
          drawProgress(true);
        })
        .catch(function () {
          say("The order request didn't go through. Try again, or email it to " + to + ".");
        })
        .then(function () {
          button.disabled = false;
          button.textContent = label;
        });
    } else {
      window.location.href = "mailto:" + to + "?subject=" + encodeURIComponent("Order request: " + serviceInput.value) + "&body=" + encodeURIComponent(summary());
      say("Your email app should open with your order filled in. Send that email to finish your order. If nothing opened, email us at " + to + ".");
      drawProgress(true);
    }
  });

  /* ---- arriving from "Order residential" etc. ---- */
  function fromHash() {
    var slug = window.location.hash.replace("#", "").replace(/[^a-z-]/g, "");
    if (!slug) return;
    var tile = form.querySelector('.mission-btn[data-service="' + slug + '"]');
    if (tile) choose(tile, 700);
  }
  // a package picked on the pricing page goes into the notes, so it's sent with the order
  var pack = new URLSearchParams(window.location.search).get("package");
  var notes = form.elements.notes;
  if (pack && notes && !notes.value) notes.value = "Package: " + pack.slice(0, 120) + "\n";

  // a reload would otherwise put the old scroll position back after we scroll
  if (window.location.hash && "scrollRestoration" in history) history.scrollRestoration = "manual";
  drawProgress(false);
  fromHash();
  window.addEventListener("hashchange", fromHash);
})();
