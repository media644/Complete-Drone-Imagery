/* Pricing page: shows the prices saved in the admin (api/catalog.php).
   pricing.html carries the prices as plain HTML too, for search engines and in case
   the booking system can't be reached; this redraws the panels from the database in
   the same markup, then pricing.js starts (it waits for window.cdiPricesReady). */
(function () {
  "use strict";

  var root = document.querySelector("[data-pricing]");
  if (!root) return;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function dollars(cents) { return "$" + (cents / 100).toLocaleString("en-US", { maximumFractionDigits: 2 }); }
  function amount(cents) {
    return cents == null ? '<span class="price-soon">Prices coming soon</span>' : '<span class="price-amt">' + dollars(cents) + '</span> <span class="price-cur">USD</span>';
  }
  function rate(name, cents, extra) {
    return '<li' + (extra || "") + '><span class="rate-name">' + name + '</span> <span class="rate-amt"><span>' + (cents == null ? "Ask us</span>" : dollars(cents) + "</span> <small>USD</small>") + "</span></li>";
  }
  var CHECK = '<svg aria-hidden="true"><use href="#i-check"/></svg>';

  function card(p, c) {
    var web = c.service === "web-development"; // starting prices, and optional maintenance
    var sized = c.sizes.length && p.tiers;
    var cls = "price-card" + (sized ? " has-rates" : "");
    var first = sized ? p.tiers[0] : p.price;
    var out = '<article class="' + cls + '" data-package="' + esc(p.name) + '"><h3>' + esc(p.title) + "</h3>";
    out += web
      ? '<div class="price-block"><p class="price">' + (p.starting && first != null ? '<span class="price-from">Starting at</span> ' : "") + amount(first) + "</p>" +
        (p.monthly != null ? '<p class="price-for">Optional monthly maintenance from ' + dollars(p.monthly) + "</p>" : "") + "</div>"
      : sized
      ? '<div class="price-block"><p class="price">' + amount(first) + '</p><p class="price-for">' + esc(c.sizes[0]) + "</p></div>"
      : '<p class="price">' + amount(first) + "</p>";
    if (p.bullets.length) {
      out += '<ul class="price-list">';
      p.bullets.forEach(function (b) { out += "<li>" + CHECK + "<span>" + esc(b) + "</span></li>"; });
      out += "</ul>";
    }
    if (sized) {
      out += '<ul class="rates" aria-label="' + esc(p.name) + ' prices by property size">';
      c.sizes.forEach(function (s, i) { out += rate(esc(s), p.tiers[i], ' data-size="' + i + '"' + (i === 0 ? ' class="is-on"' : "")); });
      out += "</ul>";
    }
    out += '<a class="btn btn-black" href="order.html#' + esc(c.service) + '">' + (web ? "Start a project" : first == null ? "Book online" : "Order now") +
      '<span class="visually-hidden">: ' + esc(p.name) + "</span></a></article>";
    return out;
  }

  // add ons a package already has, in one sentence above the list
  function inside(c) {
    return c.packages.map(function (p) {
      var names = c.addons.filter(function (a) { return (p.included || []).indexOf(a.id) > -1; }).map(function (a) { return esc(a.name); });
      if (!names.length) return "";
      return '<p class="addons-note">' + (names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names[names.length - 1] + " are" : names[0] + " is") + " already included in the " + esc(p.title) + ".</p>";
    }).join("");
  }

  function panel(c) {
    var out = '<section class="price-panel" id="' + esc(c.slug) + '" aria-labelledby="' + esc(c.slug) + '-title"><div class="price-head"><h2 class="h-lg" id="' + esc(c.slug) + '-title">' +
      esc(c.title) + "</h2>" + c.intro.map(function (l) { return "<p>" + esc(l) + "</p>"; }).join("") + "</div>";
    if (c.sizes.length) {
      out += '<fieldset class="size-pick" data-size-pick hidden><legend>Property size</legend><div class="size-options">';
      c.sizes.forEach(function (s, i) {
        out += '<label><input type="radio" name="property-size" value="' + i + '"' + (i === 0 ? " checked" : "") + "><span>" + esc(s) + "</span></label>";
      });
      out += "</div></fieldset>";
    }
    var quoteOnly = c.packages.length && c.packages.every(function (p) { return p.price == null && !p.tiers; });
    out += '<div class="price-grid cols-' + (c.cols === 3 ? 3 : 2) + '">';
    c.packages.forEach(function (p) { out += card(p, c); });
    if (quoteOnly) {
      out += '<article class="price-card" data-package="' + esc(c.title) + ' quote"><h3>Need a quote first?</h3><p class="price"><span class="price-soon">Free quote</span></p>' +
        '<ul class="price-list"><li>' + CHECK + "<span>Tell us about your " + (c.service === "food" ? "menu" : "project") + " and location</span></li><li>" + CHECK + "<span>We reply by email, Monday to Saturday</span></li></ul>" +
        '<a class="btn btn-black" href="contact.html">Ask for a quote<span class="visually-hidden">: ' + esc(c.title) + "</span></a></article>";
    }
    out += "</div>";
    if (c.note) {
      out += '<div class="price-custom"><div><h3>' + esc(c.note.title) + "</h3>" + (c.note.text ? "<p>" + esc(c.note.text) + "</p>" : "") +
        '</div><a class="btn btn-line" href="contact.html">' + (c.note.text ? "Contact us" : "Schedule a discovery call") + "</a></div>";
    }
    if (c.addons.length) {
      var flat = c.addons.filter(function (a) { return !a.tiers; });
      var tiered = c.addons.filter(function (a) { return a.tiers && c.sizes.length; });
      out += '<div class="addons" id="' + (c.slug === "real-estate" ? "add-ons" : esc(c.slug) + "-add-ons") + '"><h3>' + esc(c.title.replace(/ Media$/, "")) + ' Add Ons</h3>' + inside(c) + '<div class="addon-cols">';
      if (flat.length) {
        out += '<ul class="rates">';
        flat.forEach(function (a) { out += rate(esc(a.name) + (a.note ? " <small>" + esc(a.note) + "</small>" : ""), a.price); });
        out += "</ul>";
      }
      if (tiered.length) {
        out += '<ul class="rates">';
        tiered.forEach(function (a) {
          c.sizes.forEach(function (s, i) {
            out += rate(esc(a.name) + " <small>" + esc(s) + "</small>", a.tiers[i], ' data-size="' + i + '"' + (i === 0 ? ' class="is-on"' : ""));
          });
        });
        out += "</ul>";
      }
      out += "</div></div>";
    }
    return out + "</section>";
  }

  function draw(data) {
    var cats = data.categories.filter(function (c) { return c.packages.length; });
    if (!cats.length) return;
    var panels = root.querySelector(".price-panels");
    var list = root.querySelector(".price-nav ul");
    if (!panels || !list) return;
    // extras that aren't prices (data-extra="category") go back under that category's packages
    var extra = Array.prototype.slice.call(root.querySelectorAll("[data-extra]"));
    panels.innerHTML = cats.map(panel).join("");
    extra.reverse().forEach(function (el) { // from the last one, so that they stay in the order of the page
      var home = document.getElementById(el.getAttribute("data-extra"));
      if (home && home.querySelector(".price-grid")) home.querySelector(".price-grid").insertAdjacentElement("afterend", el);
    });
    list.innerHTML = cats.map(function (c) { return '<li><a href="#' + esc(c.slug) + '">' + esc(c.title) + "</a></li>"; }).join("");
  }

  // Wait at most 2.5 seconds; after that the prices already in the page stay.
  window.cdiPricesReady = new Promise(function (resolve) {
    var late = false;
    var timer = setTimeout(function () { late = true; resolve(); }, 2500);
    var base = ((document.querySelector('meta[name="cdi-api"]') || {}).content || "").replace(/\/?$/, "/").replace(/^\/$/, "");
    fetch(base + "api/catalog.php?web=1", { headers: { Accept: "application/json" } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) { if (data && data.ok && !late) draw(data); })
      .catch(function () {})
      .then(function () { clearTimeout(timer); resolve(); });
  });
})();
