/* Pricing page
   1. Tabs: the list of categories shows one category at a time. Each has its own
      address (pricing.html#sports), so any category can be linked to directly.
      The prices themselves are in pricing.html; without this script they all show.
      The arrows under the prices go to the category before or after, and the bar between
      them shows how far along the list you are.
   2. Property size: picking a size shows that price on both real estate packages.
   3. Order buttons carry the chosen package to the order form (order.js reads it).
   The panels may first be redrawn from the admin's prices (prices-live.js).
   4. Counting: each price runs up from $0 as it scrolls into view. */
(function () {
  "use strict";

  // prices-live.js may first redraw the panels with the prices saved in the admin
  (window.cdiPricesReady || Promise.resolve()).then(init, init);

  function init() {
  var root = document.querySelector("[data-pricing]");
  if (!root) return;

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var wide = window.matchMedia("(min-width: 1240px)"); // the list sits beside the prices
  var all = function (sel, scope) { return Array.prototype.slice.call((scope || root).querySelectorAll(sel)); };

  /* 4. Counting up -----------------------------------------------------------
     A price waits, invisible, below the screen. As it scrolls into view it runs up
     from $0 to its full amount, quickly at first and then easing to a stop. Scrolling
     back up past it sets it waiting again, so it counts every time you scroll down to
     it. The space it needs is held while it runs, so nothing around it moves. */
  var counting = (function () {
    var LENGTH = 1300; // ms, from $0 to the full price
    var states = new Map(); // price element -> { text, status: "wait" | "running" | "done", now, frame }
    var off = reduceMotion || !("IntersectionObserver" in window);

    var number = function (text) { return Number(text.replace(/[^0-9.]/g, "")); };
    var dollars = function (n) { return "$" + Math.round(n).toLocaleString("en-US"); };

    all(".price-amt, .rate-amt > span").forEach(function (el) {
      states.set(el, { text: el.textContent, status: "done", now: number(el.textContent), frame: 0 });
    });

    function settle(el, status) {
      var st = states.get(el);
      cancelAnimationFrame(st.frame);
      st.status = status;
      st.now = number(st.text);
      el.classList.remove("is-counting");
      el.style.width = el.style.minWidth = "";
      el.classList.toggle("count-wait", status === "wait");
      el.textContent = st.text;
    }

    function run(el, from, length) {
      var st = states.get(el);
      if (!/\d/.test(st.text)) return settle(el, "done"); // "Ask us" isn't an amount to count to
      settle(el, "running");
      var to = number(st.text);
      el.classList.add("is-counting");
      // hold the space the final price needs; a price coming down from a longer one may start wider
      el.style[from > to ? "minWidth" : "width"] = getComputedStyle(el).width;
      // screen readers get the final price; the running number is only for show
      var spoken = document.createElement("span");
      spoken.className = "visually-hidden";
      spoken.textContent = st.text;
      var shown = document.createElement("span");
      shown.setAttribute("aria-hidden", "true");
      shown.textContent = dollars(from);
      el.textContent = "";
      el.appendChild(spoken);
      el.appendChild(shown);

      var start = performance.now();
      st.now = from;
      st.frame = requestAnimationFrame(function step(time) {
        var p = Math.min(1, Math.max(0, (time - start) / length));
        st.now = from + (to - from) * (1 - Math.pow(1 - p, 3));
        shown.textContent = dollars(st.now);
        if (p < 1) st.frame = requestAnimationFrame(step);
        else settle(el, "done"); // ends on the price exactly as written in the page
      });
    }

    if (!off) {
      var enter = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting && states.get(en.target).status === "wait") run(en.target, 0, LENGTH);
        });
      }, { rootMargin: "0px 0px -8% 0px" });
      // one that has left off the bottom of the screen goes back to waiting
      var leave = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting && en.boundingClientRect.top >= window.innerHeight) settle(en.target, "wait");
        });
      });
      states.forEach(function (st, el) {
        settle(el, "wait");
        enter.observe(el);
        leave.observe(el);
      });
      window.addEventListener("beforeprint", function () { states.forEach(function (st, el) { settle(el, "done"); }); });
    }

    return {
      text: function (el) { return states.get(el).text; },
      // a category that has just been opened counts its prices up
      reset: function (panel) { if (!off) states.forEach(function (st, el) { if (panel.contains(el)) settle(el, "wait"); }); },
      // a new price: runs from the old one to the new one
      set: function (el, text) {
        var st = states.get(el);
        if (st.text === text) return;
        var from = st.now;
        st.text = text;
        if (off || st.status === "wait") settle(el, st.status);
        else run(el, from, LENGTH * 0.6);
      },
    };
  })();

  /* 1. Tabs ------------------------------------------------------------------ */
  var nav = root.querySelector(".price-nav");
  var list = nav.querySelector("ul");
  var tabs = all("a", list);
  var panels = tabs.map(function (tab) { return document.getElementById(tab.hash.slice(1)); });
  var current = -1;
  var timer;

  list.setAttribute("role", "tablist");
  list.setAttribute("aria-label", nav.getAttribute("aria-label"));
  tabs.forEach(function (tab, i) {
    var panel = panels[i];
    tab.parentElement.setAttribute("role", "presentation");
    tab.setAttribute("role", "tab");
    tab.id = "tab-" + panel.id;
    tab.setAttribute("aria-controls", panel.id);
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", tab.id);
    panel.hidden = true;
  });

  // the white marker that slides to the open category
  var mark = document.createElement("li");
  mark.className = "price-nav-mark";
  mark.setAttribute("role", "presentation");
  list.appendChild(mark);
  root.classList.add("is-live");

  // the arrows and the bar under the prices
  var steps = root.querySelector("[data-price-steps]");
  var prevBtn = steps.querySelector("[data-price-prev]");
  var nextBtn = steps.querySelector("[data-price-next]");
  steps.style.setProperty("--n", tabs.length);
  steps.hidden = tabs.length < 2;
  function drawSteps() {
    steps.style.setProperty("--i", current);
    steps.querySelector("[data-price-count]").textContent = current + 1 + " of " + tabs.length;
    [[prevBtn, current - 1, "Previous"], [nextBtn, current + 1, "Next"]].forEach(function (b) {
      var to = tabs[b[1]];
      b[0].setAttribute("aria-disabled", to ? "false" : "true"); // not disabled: it would lose the focus
      b[0].querySelector(".visually-hidden").textContent = b[2] + (to ? ": " + to.textContent : "");
    });
  }
  [[prevBtn, -1], [nextBtn, 1]].forEach(function (b) {
    b[0].addEventListener("click", function () {
      if (tabs[current + b[1]]) open(current + b[1], { address: true, scroll: true });
    });
  });

  function placeMark() {
    var li = tabs[current].parentElement;
    mark.style.width = li.offsetWidth + "px";
    mark.style.height = li.offsetHeight + "px";
    mark.style.transform = "translate(" + li.offsetLeft + "px," + li.offsetTop + "px)";
  }

  function scrollToPrices(instant) {
    var gap = wide.matches ? 100 : 84; // clear of the menu
    var top = root.querySelector(".pricing-layout").getBoundingClientRect().top;
    // already near the top of the prices: stay put
    if (!instant && top > gap - 40) return;
    window.scrollTo({ top: window.scrollY + top - gap, behavior: instant || reduceMotion ? "instant" : "smooth" });
  }

  function open(i, opts) {
    opts = opts || {};
    var from = current;
    if (i !== current) {
      if (from >= 0) panels[from].hidden = true;
      current = i;
      tabs.forEach(function (tab, n) {
        tab.setAttribute("aria-selected", n === i ? "true" : "false");
        tab.tabIndex = n === i ? 0 : -1;
      });
      var panel = panels[i];
      counting.reset(panel);
      panel.hidden = false;
      placeMark();
      drawSteps();
      // on narrow screens the list scrolls sideways: bring the open one into view
      if (!wide.matches) {
        var li = tabs[i].parentElement;
        list.scrollTo({ left: li.offsetLeft - (list.clientWidth - li.offsetWidth) / 2, behavior: from < 0 || reduceMotion ? "instant" : "smooth" });
      }
      if (from >= 0 && !reduceMotion) {
        clearTimeout(timer);
        panels.forEach(function (p) { p.classList.remove("is-entering"); });
        panel.style.setProperty("--from", i > from ? 1 : -1);
        panel.classList.add("is-entering");
        timer = setTimeout(function () { panel.classList.remove("is-entering"); }, 1400);
      }
    }
    if (opts.focus) tabs[i].focus({ preventScroll: true });
    if (opts.address) history.replaceState(null, "", tabs[i].hash);
    if (opts.scroll) scrollToPrices(opts.scroll === "instant");
  }

  tabs.forEach(function (tab, i) {
    tab.addEventListener("click", function (e) {
      e.preventDefault();
      open(i, { address: true, scroll: true });
    });
    tab.addEventListener("keydown", function (e) {
      var n = tabs.length, to;
      if (e.key === "ArrowDown" || e.key === "ArrowRight") to = (i + 1) % n;
      else if (e.key === "ArrowUp" || e.key === "ArrowLeft") to = (i - 1 + n) % n;
      else if (e.key === "Home") to = 0;
      else if (e.key === "End") to = n - 1;
      else if (e.key === " ") to = i;
      else return;
      e.preventDefault();
      // the list sits under the prices on narrow screens: stay with it, the keyboard is there
      open(to, { address: true, focus: true, scroll: wide.matches });
      if (!wide.matches) nav.scrollIntoView({ block: "center", behavior: "instant" });
    });
  });

  // pricing.html#sports, or a link to something inside a category (#add-ons)
  function fromHash(instant) {
    var id = decodeURIComponent(window.location.hash.slice(1));
    var el = id && document.getElementById(id);
    var i = el ? panels.findIndex(function (p) { return p.contains(el); }) : -1;
    if (i < 0) return false;
    open(i, { scroll: instant ? "instant" : true });
    if (el !== panels[i]) el.scrollIntoView({ block: "center" });
    return true;
  }

  // a reload would otherwise put the old scroll position back after we scroll
  if (window.location.hash && "scrollRestoration" in history) history.scrollRestoration = "manual";
  if (!fromHash(true)) open(0);
  window.addEventListener("hashchange", function () { fromHash(false); });

  function layout() {
    list.setAttribute("aria-orientation", wide.matches ? "vertical" : "horizontal");
    placeMark();
  }
  layout();
  window.addEventListener("resize", layout);
  // text widths change once the web font arrives
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
  if (document.readyState === "complete") { if (window.location.hash) fromHash(true); }
  else window.addEventListener("load", function () { if (window.location.hash) fromHash(true); });

  /* 3. Order buttons ------------------------------------------------------------ */
  function setOrderLink(card, size) {
    var link = card.querySelector('a[href^="order.html"]');
    if (!link) return;
    var name = card.getAttribute("data-package") + (size ? ", " + size.charAt(0).toLowerCase() + size.slice(1) : "");
    link.href = "order.html?package=" + encodeURIComponent(name) + link.hash;
  }
  all(".price-card").forEach(function (card) { setOrderLink(card); });

  /* 2. Property size ------------------------------------------------------------- */
  var pick = root.querySelector("[data-size-pick]");
  var radios = all('input[type="radio"]', pick);
  var size = null;

  function setSize(n) {
    if (n === size) return;
    size = n;
    radios.forEach(function (r) { r.checked = r.value === n; });
    all(".rates [data-size]").forEach(function (row) {
      row.classList.toggle("is-on", row.getAttribute("data-size") === n);
    });
    all(".price-card.has-rates").forEach(function (card) {
      var row = card.querySelector('.rates [data-size="' + n + '"]');
      var name = row.querySelector(".rate-name").textContent;
      counting.set(card.querySelector(".price-amt"), counting.text(row.querySelector(".rate-amt > span")));
      card.querySelector(".price-for").textContent = name;
      setOrderLink(card, name);
    });
  }

  radios.forEach(function (r) { r.addEventListener("change", function () { setSize(r.value); }); });
  // clicking a price row picks that size too
  all(".price-card .rates [data-size]").forEach(function (row) {
    row.addEventListener("click", function () { setSize(row.getAttribute("data-size")); });
  });
  pick.hidden = false;
  setSize("0");
  // from here on, screen readers hear the price change when a size is picked
  root.addEventListener("change", function () {
    all(".price-block").forEach(function (b) { b.setAttribute("aria-live", "polite"); });
  }, { capture: true, once: true });
  }
})();
