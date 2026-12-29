/* Complete Drone Imagery — portfolio gallery: filtering + full-screen viewer.
   To add photos, add their upload path to the matching list in DATA below. */
(function () {
  "use strict";

  // Photos live in assets/photos, under the same year/month/name they had on the old
  // site, as WebP copies 640, 1080 and 1920 pixels wide. tools/photos.sh makes the
  // three from a new photo.
  var PHOTOS = "assets/photos/";
  var SIZES = [640, 1080, 1920];
  // the few photos narrower than 1920 pixels: their widest copy
  var WIDEST = { "2026/11/CDI00759.jpg": 1080, "2026/11/CDI00768.jpg": 833 };

  var CATS = [
    { id: "residential", label: "Residential", alt: "Residential real estate photo" },
    { id: "commercial", label: "Commercial", alt: "Commercial real estate photo" },
    { id: "construction", label: "Construction", alt: "Construction progress aerial" },
    { id: "events", label: "Events", alt: "Event photo" },
    { id: "sports", label: "Sports", alt: "Sports action photo" },
    { id: "food", label: "Food", alt: "Food photo" },
    { id: "headshots", label: "Headshots", alt: "Professional headshot" },
    { id: "websites", label: "Websites", alt: "Website we built" }
  ];

  // Website screenshots are single files in assets/img/web (path starts with "web/"),
  // not the three photo sizes: [path, width, height]
  var WEB = [
    ["web/showcase/restaurant-02.webp", 1280, 960, "Restaurant website with a dinner table photo and menu sections"],
    ["web/showcase/store-06.webp", 1280, 960, "Online jewelry store website with earrings and rings"],
    ["web/showcase/business-05.webp", 1280, 960, "Home builder website with a modern house"],
    ["web/showcase/agency-01.jpg", 1280, 960, "Video editing agency website, home page and website development page"],
    ["web/showcase/restaurant-03.webp", 1280, 960, "Noodle bar website with bold food photos"],
    ["web/showcase/store-03.webp", 1280, 960, "Sunglasses store website"],
    ["web/showcase/business-01.webp", 1280, 960, "Business consulting website"],
    ["web/showcase/restaurant-04.webp", 1280, 960, "Restaurant website with a menu and opening hours"],
    ["web/showcase/store-04.webp", 1280, 960, "Skincare store website"],
    ["web/showcase/business-04.webp", 1280, 960, "Real estate developer website"],
    ["web/showcase/restaurant-06.webp", 1280, 868, "Fine dining restaurant website"],
    ["web/showcase/store-05.webp", 1280, 960, "Handbag store website"],
    ["web/showcase/business-02.webp", 1280, 960, "Software company website"],
    ["web/showcase/restaurant-01.webp", 1280, 960, "Burger restaurant website"],
    ["web/showcase/business-03.webp", 1280, 960, "Furniture and interiors website"],
    ["web/showcase/restaurant-05.webp", 1280, 960, "Cafe website with a photo menu"]
  ];

  var DATA = {
    "websites": WEB.map(function (w) { return w[0]; }),
    "residential": [
      "2026/06/1-1.jpg",
      "2026/06/7.jpg",
      "2026/06/28.jpg",
      "2026/06/32.jpg",
      "2026/06/34.jpg",
      "2026/06/DJI_20260110025840_0863_D-WHITE-VAN-REMOVED.jpg",
      "2026/11/Sitting-Room-1.jpg",
      "2026/11/Sitting-Room-Detail.jpg",
      "2026/11/Kitchen-Detail-1.jpg",
      "2026/11/Kitchen-Detail-2-1.jpg",
      "2026/11/Great-Room-Detail-1.jpg",
      "2026/11/Great-Room-Detail-2.jpg",
      "2026/11/Primary-Bedroom.jpg",
      "2026/11/Primary-Bedroom-Detail-1.jpg",
      "2026/11/Free-standing-Tub-Detail.jpg",
      "2026/11/Foyer.jpg",
      "2026/11/Foyer-Detail.jpg",
      "2025/07/33.jpg",
      "2025/07/11.jpg",
      "2025/07/32.jpg",
      "2025/07/30.jpg",
      "2025/07/26.jpg",
      "2025/07/31-WITH-PICTURE.jpg",
      "2025/07/47.jpg",
      "2025/07/56.jpg",
      "2025/07/13-1.jpg",
      "2025/07/14.jpg",
      "2025/07/16.jpg",
      "2025/07/40.jpg",
      "2025/07/41.jpg",
      "2025/07/Extra-Exterior-3.jpg",
      "2026/06/Front-Left-Adjusted.jpg",
      "2026/06/Drone-4.jpg",
      "2026/06/11.jpg",
      "2026/06/15.jpg",
      "2026/11/CDI02313_twilight_f06bf0a8.jpg",
      "2026/11/CDI02403.jpg",
      "2026/11/CDI02473.jpg",
      "2026/11/CDI02518.jpg",
      "2026/11/DJI_20261029022702_0969_D_autoremove_71050185.jpg",
      "2026/11/PV-Blvd-2.jpg"
    ],
    "commercial": [
      "2026/11/Drone-2.jpeg",
      "2026/11/Drone-3.jpeg",
      "2026/11/Interior-1.jpeg",
      "2026/11/Interior-2.jpeg",
      "2026/11/Interior-3.jpeg",
      "2026/06/ZMX02991-1.jpg",
      "2026/06/ZMX02831.jpg",
      "2026/06/ZMX02841.jpg",
      "2026/06/ZMX02951.jpg",
      "2026/06/BLDG-2-1-NEW.jpg",
      "2026/06/BLDG-2-2-NEW.jpg",
      "2026/06/CDI07006.jpg",
      "2026/06/BLDG-1-5-NEW.jpg",
      "2026/06/BLDG-1-1-NEW.jpg",
      "2026/06/ZMX01961.jpg",
      "2026/06/ZMX03321.jpg",
      "2026/06/ZMX03341.jpg",
      "2026/06/ZMX03351.jpg",
      "2026/06/ZMX03316.jpg",
      "2025/05/Front.jpg",
      "2025/05/Photo_003_WARMER.jpg",
      "2025/05/Photo_005_WARMER.jpg",
      "2025/05/Photo_007_WARMER-1.jpg",
      "2025/05/Photo_017_WARMER-1.jpg"
    ],
    "construction": [
      "2026/06/Birchmeier-Day-1-1.jpg",
      "2026/06/Birchmeier-Recent-1.jpg",
      "2026/06/Holey-Ballz-Day-1-1.jpg",
      "2026/06/Holey-Ballz-Recent-1.jpg"
    ],
    "events": [
      "2026/11/CDI01159-1.jpg",
      "2026/11/Foam-7.jpg",
      "2026/11/Mini-Golf-2.jpg",
      "2026/11/Mr.-Beachwalk-1.jpg",
      "2026/11/Slip-Dip-5.jpg",
      "2026/11/Slip-Dip-11.jpg",
      "2026/11/Afternoon-3.jpg",
      "2026/11/Drone-1-EDIT-3.png",
      "2026/11/CDI02167.jpg",
      "2026/11/CDI02195.jpg",
      "2026/11/CDI02280.jpg",
      "2026/11/CDI02361.jpg",
      "2026/11/CDI02424.jpg",
      "2026/11/CDI02479.jpg",
      "2026/11/CDI02516.jpg",
      "2026/11/CDI02762.jpg",
      "2026/11/CDI02720.jpg",
      "2026/11/CDI02657.jpg",
      "2026/11/CDI05151.jpg",
      "2026/11/CDI05177.jpg",
      "2026/11/CDI05214.jpg",
      "2026/11/CDI05114.jpg",
      "2026/11/CDI05122.jpg",
      "2026/11/CDI05131.jpg",
      "2026/11/CDI00759.jpg",
      "2026/11/CDI00768.jpg",
      "2026/11/CDI04983.jpg",
      "2026/11/CDI05003.jpg",
      "2026/11/CDI05054.jpg",
      "2026/11/DJI_20260822225217_0045_D.jpg",
      "2026/11/CDI00334.jpg",
      "2026/11/CDI00369.jpg",
      "2026/11/CDI00441.jpg",
      "2026/11/CDI00449.jpg",
      "2026/11/CDI00461.jpg",
      "2026/11/CDI00470.jpg",
      "2026/11/CDI00501.jpg",
      "2026/11/CDI00507.jpg",
      "2026/11/CDI01777.jpg",
      "2026/11/CDI01783.jpg",
      "2026/11/CDI01789.jpg",
      "2026/11/CDI01790.jpg",
      "2026/11/CDI01799.jpg",
      "2026/11/CDI01824.jpg",
      "2026/11/CDI01865.jpg",
      "2026/11/CDI01872.jpg",
      "2026/11/CDI01883.jpg",
      "2026/11/CDI01885.jpg",
      "2026/11/CDI01899.jpg",
      "2026/11/CDI01967.jpg"
    ],
    "sports": [
      "2026/11/CDI01291.jpg",
      "2026/11/CDI01314.jpg",
      "2026/11/CDI01368.jpg",
      "2026/11/CDI01437.jpg",
      "2026/11/CDI01670.jpg",
      "2026/11/CDI07456.jpg",
      "2026/11/1-copy.jpg",
      "2026/11/2.jpg",
      "2026/11/3.jpg",
      "2026/11/4.jpg",
      "2026/11/5.jpg",
      "2026/11/6.jpg",
      "2026/11/7.jpg",
      "2026/11/8.jpg",
      "2026/11/9.jpg",
      "2026/11/10.jpg",
      "2026/11/11.jpg",
      "2026/11/12.jpg",
      "2026/11/13.jpg",
      "2026/11/14.jpg",
      "2026/11/15.jpg",
      "2026/11/16.jpg",
      "2026/11/17.jpg",
      "2026/11/18.jpg",
      "2026/11/19.jpg",
      "2026/11/20.jpg",
      "2026/11/CDI01270.jpg",
      "2026/11/CDI01297.jpg",
      "2026/11/CDI01372.jpg",
      "2026/11/CDI01590.jpg",
      "2026/11/CDI01076.jpg",
      "2026/11/CDI01090.jpg",
      "2026/11/CDI01099.jpg",
      "2026/11/CDI01100.jpg",
      "2026/11/CDI01107.jpg",
      "2026/11/CDI01159.jpg",
      "2026/11/CDI01162.jpg",
      "2026/11/CDI01163.jpg"
    ],
    "food": [
      "2026/11/CDI03232.jpg",
      "2026/11/CDI01006.jpg",
      "2026/11/CDI03207.jpg",
      "2026/11/CDI00998-NEW.jpg",
      "2026/11/CDI03180-NEW.jpg",
      "2026/11/CDI01011.jpg",
      "2026/11/CDI01022-NEW.jpg",
      "2026/11/CDI03287.jpg",
      "2026/11/CDI01037-NEW.jpg",
      "2026/11/CDI01050-NEW.jpg",
      "2026/11/CDI03478.jpg",
      "2026/11/CDI01065.jpg",
      "2026/11/CDI03529.jpg",
      "2026/11/CDI01078.jpg",
      "2026/11/CDI03562.jpg",
      "2026/11/CDI03571.jpg",
      "2026/11/CDI03585.jpg",
      "2026/11/CDI03601.jpg",
      "2026/11/CDI03614.jpg",
      "2026/11/CDI01100-NEW.jpg",
      "2026/11/CDI03635-NEW.jpg",
      "2026/11/2.-Cheese-Pizza-Angled.jpg",
      "2026/11/4.-Butcher-Shop-Pizza-Angled.jpg",
      "2026/11/6.-Bianco-Pizza-Angled.jpg",
      "2026/11/8.-Drunken-Nonna-Angled.jpg",
      "2026/11/10.-Sicilian-Pizza-Angled.jpg",
      "2026/11/12.-Calzone-Angled.jpg",
      "2026/11/14.-Roll-wWhite-Sauce-Angled.jpg",
      "2026/11/16.-Roll-wWhite-Sauce-Angled.jpg",
      "2026/11/18.-Garlic-Knots-Angled.jpg",
      "2026/11/20.-Chicken-Parm-Angled.jpg",
      "2026/11/22.-Fettuccine-Alfredo-Angled.jpg",
      "2026/11/26.-Tony-Soprano-Angled.jpg",
      "2026/11/28.-The-Parm-Angled.jpg",
      "2026/11/30.-The-Rocky-Balboa-Angled.jpg",
      "2026/11/32.-Meatballs-Angled.jpg",
      "2026/11/36.-Mozzarella-Sticks-Angled.jpg",
      "2026/11/42.-Chicken-Tenders-Fries-Angled.jpg",
      "2026/11/44.-Zeppolis-Angled.jpg"
    ],
    "headshots": [
      "2026/11/CDI07695.jpg",
      "2026/11/Emmy-Caskin-Vertical-1.jpg",
      "2026/11/Emmy-Caskin-Vertical-2.jpg",
      "2026/11/Erin-Morgan-Vertical-1.jpg",
      "2026/11/Erin-Morgan-Vertical-2.jpg",
      "2026/11/Kelli-Barbour-Vertical-1.jpg",
      "2026/11/Kelli-Barbour-Vertical-2.jpg",
      "2026/11/Kyle-Maulbetsch-Vertical-1.jpg",
      "2026/11/Kyle-Maulbetsch-Vertical-2.jpg",
      "2026/11/Lacole-Rudin-Vertical-1.jpg",
      "2026/11/Sarah-Doughty-Vertical-1.jpg",
      "2026/11/Sarah-Doughty-Vertical-2.jpg",
      "2026/11/Tamara-Lauridsen-Vertical-1.jpg",
      "2026/11/Tamara-Lauridsen-Vertical-3.jpg",
      "2026/11/CDI01755.jpg",
      "2026/11/CDI01764.jpg",
      "2026/11/CDI01812.jpg",
      "2026/11/CDI01816.jpg",
      "2026/11/Caroline-1-Vertical.jpg",
      "2026/11/Caroline-2-Vertical.jpg",
      "2026/11/Melanie-1-Vertical.jpg",
      "2026/11/Melanie-2-Vertical.jpg",
      "2026/11/CDI07720.jpg",
      "2026/11/CDI07652.jpg",
      "2026/11/CDI07769.jpg",
      "2026/11/CDI07808.jpg",
      "2026/11/CDI07835.jpg",
      "2026/11/CDI07839.jpg",
      "2026/11/CDI07900.jpg",
      "2026/11/CDI07908.jpg",
      "2026/11/CDI07954.jpg"
    ]
  };

  /* Each photo's shape (width divided by height), so the columns can be evened out before
     the photos load. Only photos that aren't the usual 3:2 are listed. A new photo that's
     missing here still works: its shape is picked up when it loads. */
  var SHAPES = {
    "1.79": [
      "2025/07/56.jpg",
      "2026/11/Drone-1-EDIT-3.png"
    ],
    "1.4": [
      "2026/11/10.jpg",
      "2026/11/11.jpg",
      "2026/11/12.jpg",
      "2026/11/13.jpg",
      "2026/11/14.jpg",
      "2026/11/15.jpg",
      "2026/11/16.jpg",
      "2026/11/17.jpg",
      "2026/11/18.jpg",
      "2026/11/19.jpg",
      "2026/11/20.jpg",
      "2026/11/CDI01076.jpg",
      "2026/11/CDI01090.jpg",
      "2026/11/CDI01099.jpg",
      "2026/11/CDI01100.jpg",
      "2026/11/CDI01107.jpg",
      "2026/11/CDI01159.jpg",
      "2026/11/CDI01162.jpg",
      "2026/11/CDI01163.jpg"
    ],
    "1.34": [
      "2026/06/DJI_20260110025840_0863_D-WHITE-VAN-REMOVED.jpg",
      "2025/07/Extra-Exterior-3.jpg",
      "2026/06/Drone-4.jpg",
      "2026/11/DJI_20261029022702_0969_D_autoremove_71050185.jpg",
      "2026/11/PV-Blvd-2.jpg",
      "2026/11/Drone-2.jpeg",
      "2026/11/Drone-3.jpeg",
      "2026/06/Birchmeier-Day-1-1.jpg",
      "2026/06/Birchmeier-Recent-1.jpg",
      "2026/06/Holey-Ballz-Day-1-1.jpg",
      "2026/06/Holey-Ballz-Recent-1.jpg",
      "2026/11/Afternoon-3.jpg",
      "2026/11/DJI_20260822225217_0045_D.jpg"
    ],
    "0.8": [
      "2026/11/CDI07695.jpg",
      "2026/11/CDI07720.jpg",
      "2026/11/CDI07652.jpg",
      "2026/11/CDI07769.jpg",
      "2026/11/CDI07808.jpg",
      "2026/11/CDI07835.jpg",
      "2026/11/CDI07839.jpg",
      "2026/11/CDI07900.jpg",
      "2026/11/CDI07908.jpg",
      "2026/11/CDI07954.jpg"
    ],
    "0.71": [
      "2026/11/Emmy-Caskin-Vertical-1.jpg",
      "2026/11/Emmy-Caskin-Vertical-2.jpg",
      "2026/11/Erin-Morgan-Vertical-1.jpg",
      "2026/11/Erin-Morgan-Vertical-2.jpg",
      "2026/11/Kelli-Barbour-Vertical-1.jpg",
      "2026/11/Kelli-Barbour-Vertical-2.jpg",
      "2026/11/Kyle-Maulbetsch-Vertical-1.jpg",
      "2026/11/Kyle-Maulbetsch-Vertical-2.jpg",
      "2026/11/Lacole-Rudin-Vertical-1.jpg",
      "2026/11/Sarah-Doughty-Vertical-1.jpg",
      "2026/11/Sarah-Doughty-Vertical-2.jpg",
      "2026/11/Tamara-Lauridsen-Vertical-1.jpg",
      "2026/11/Tamara-Lauridsen-Vertical-3.jpg"
    ],
    "0.67": [
      "2026/11/Great-Room-Detail-2.jpg",
      "2026/11/CDI01159-1.jpg",
      "2026/11/Slip-Dip-11.jpg",
      "2026/11/CDI02762.jpg",
      "2026/11/CDI02720.jpg",
      "2026/11/CDI02657.jpg",
      "2026/11/CDI00759.jpg",
      "2026/11/CDI00768.jpg",
      "2026/11/CDI05003.jpg",
      "2026/11/CDI05054.jpg",
      "2026/11/CDI00501.jpg",
      "2026/11/CDI01777.jpg",
      "2026/11/CDI01789.jpg",
      "2026/11/CDI01790.jpg",
      "2026/11/CDI01799.jpg",
      "2026/11/CDI01291.jpg",
      "2026/11/CDI01314.jpg",
      "2026/11/CDI01437.jpg",
      "2026/11/CDI01270.jpg",
      "2026/11/CDI01297.jpg",
      "2026/11/CDI01755.jpg",
      "2026/11/CDI01764.jpg",
      "2026/11/CDI01812.jpg",
      "2026/11/CDI01816.jpg",
      "2026/11/Caroline-1-Vertical.jpg",
      "2026/11/Caroline-2-Vertical.jpg",
      "2026/11/Melanie-1-Vertical.jpg",
      "2026/11/Melanie-2-Vertical.jpg"
    ]
  };
  var shapeOf = {};
  Object.keys(SHAPES).forEach(function (k) {
    SHAPES[k].forEach(function (p) { shapeOf[p] = Number(k); });
  });

  var webAlt = {}, webW = {};
  WEB.forEach(function (w) { shapeOf[w[0]] = w[1] / w[2]; webW[w[0]] = w[1]; webAlt[w[0]] = w[3]; });
  function isWeb(path) { return path.indexOf("web/") === 0; }

  var catById = {};
  CATS.forEach(function (c) { catById[c.id] = c; });

  function stem(path) { return PHOTOS + path.replace(/\.[^.\/]+$/, ""); }
  function widths(path) {
    var top = WIDEST[path] || 1920;
    return SIZES.filter(function (w) { return w < top; }).concat(top);
  }
  function srcset(path) {
    if (isWeb(path)) return "assets/img/" + path + " " + webW[path] + "w";
    return widths(path).map(function (w) { return stem(path) + "-" + w + ".webp " + w + "w"; }).join(", ");
  }
  function src(path) {
    if (isWeb(path)) return "assets/img/" + path;
    var ws = widths(path);
    return stem(path) + "-" + (ws.indexOf(1080) >= 0 ? 1080 : ws[ws.length - 1]) + ".webp";
  }

  function describe(cat, path) {
    if (webAlt[path]) return webAlt[path];
    var name = path.split("/").pop().replace(/\.[a-z]+$/i, "");
    if (cat === "food" && !/^CDI/.test(name)) {
      return "Food photo: " + name.replace(/^\d+\.-/, "").replace(/-Angled$/, "")
        .replace(/wWhite/, "with White").replace(/-/g, " ");
    }
    if (cat === "residential" && /^(Sitting|Kitchen|Great|Primary|Free|Foyer)/.test(name)) {
      var room = name.replace(/(-\d+)+$/, "").replace(/-/g, " ").toLowerCase();
      return "Residential interior: " + room;
    }
    if (cat === "construction") {
      return /Day-1/.test(name) ? "Construction site aerial, day one" : "Construction site aerial, recent progress";
    }
    return catById[cat].alt;
  }

  /* Interleave categories for the "All" view so the first screen shows range */
  var all = [];
  var byCat = {};
  CATS.forEach(function (c) {
    byCat[c.id] = DATA[c.id].map(function (p) {
      return { cat: c.id, path: p, alt: describe(c.id, p) };
    });
  });
  var longest = Math.max.apply(null, CATS.map(function (c) { return byCat[c.id].length; }));
  for (var i = 0; i < longest; i++) {
    CATS.forEach(function (c) { if (byCat[c.id][i]) all.push(byCat[c.id][i]); });
  }

  var filtersEl = document.querySelector("[data-filters]");
  var galleryEl = document.querySelector("[data-gallery]");
  var statusEl = document.querySelector("[data-gallery-status]");
  if (!filtersEl || !galleryEl) return;

  var current = "all";
  var visible = all;

  /* Filters ---------------------------------------------------------------- */
  function filterButton(id, label, count) {
    var li = document.createElement("li");
    var b = document.createElement("button");
    b.type = "button";
    b.className = "filter-btn";
    b.dataset.filter = id;
    b.setAttribute("aria-pressed", "false");
    b.innerHTML = label + ' <span class="count">' + count + "</span>";
    li.appendChild(b);
    filtersEl.appendChild(li);
  }
  filterButton("all", "All work", all.length);
  CATS.forEach(function (c) { filterButton(c.id, c.label, byCat[c.id].length); });

  filtersEl.addEventListener("click", function (e) {
    var b = e.target.closest("[data-filter]");
    if (!b) return;
    setFilter(b.dataset.filter, true);
    if (bar && bar.classList.contains("is-stuck")) scrollToPhotos();
  });

  function setFilter(id, updateHash) {
    if (id !== "all" && !byCat[id]) id = "all";
    current = id;
    visible = id === "all" ? all : byCat[id];
    filtersEl.querySelectorAll("[data-filter]").forEach(function (b) {
      var on = b.dataset.filter === id;
      b.setAttribute("aria-pressed", String(on));
      if (on) b.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
    render();
    if (statusEl) {
      statusEl.textContent = "Showing " + visible.length + " " +
        (id === "all" ? "photos" : catById[id].label.toLowerCase() + " photos") + ".";
    }
    if (updateHash) {
      history.replaceState(null, "", id === "all" ? location.pathname : "#" + id);
    }
  }

  /* Gallery ----------------------------------------------------------------
     Four photos to a row (two on tablets, one on phones). Each photo goes into whichever
     column is shortest so far, then every column is nudged to the same height, so the
     rows stay full right down to the last one. */
  var GAP = 12; // px between photos, same as the CSS

  function columnCount() {
    var w = galleryEl.clientWidth;
    if (w < 640) return 1;
    return w < 900 ? 2 : 4;
  }

  function render() {
    var n = columnCount();
    var colWidth = (galleryEl.clientWidth - GAP * (n - 1)) / n;
    var cols = [];
    for (var c = 0; c < n; c++) {
      var col = document.createElement("div");
      col.className = "gallery-col";
      cols.push({ el: col, items: [], height: 0 }); // height: of the photos, without the gaps
    }

    visible.forEach(function (item, idx) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "gallery-item";
      b.dataset.index = String(idx);
      b.setAttribute("aria-label", item.alt + ". Open full size");
      var shape = shapeOf[item.path] || 1.5;
      b.style.aspectRatio = String(shape);
      var im = document.createElement("img");
      im.alt = "";
      // the first rows load straight away, the rest as they come near the screen
      if (idx >= (n === 1 ? 3 : 8)) im.loading = "lazy";
      im.decoding = "async";
      // very sharp phones take the 1080 pixel copy: the next one up is three times the download
      im.sizes = "(max-width: 640px) and (-webkit-min-device-pixel-ratio: 2.5) 80vw, (max-width: 640px) 100vw, (max-width: 980px) 50vw, 25vw";
      var tiny = (window.cdiPreviews || {})[item.path.replace(/\.\w+$/, "")];
      if (tiny) im.style.background = "url(data:image/webp;base64," + tiny + ") 50%/cover";
      im.srcset = srcset(item.path);
      im.src = src(item.path);
      if (!shapeOf[item.path]) {
        im.addEventListener("load", function () {
          var real = im.naturalWidth / im.naturalHeight;
          if (real && Math.abs(real - 1.5) > 0.05) b.style.aspectRatio = real.toFixed(3);
        }, { once: true });
      }
      b.appendChild(im);
      if (im.loading === "lazy" && window.cdiAhead) window.cdiAhead(im);

      var shortest = cols[0];
      cols.forEach(function (col) {
        if (col.height + col.items.length * GAP < shortest.height + shortest.items.length * GAP - 1) shortest = col;
      });
      shortest.items.push({ el: b, shape: shape });
      shortest.height += colWidth / shape;
      shortest.el.appendChild(b);
    });

    // bring the columns to a common height by making their photos a few pixels taller or
    // shorter; skipped if it would take more than a sliver off any of them
    var totals = cols.map(function (col) { return col.height + GAP * Math.max(0, col.items.length - 1); });
    var target = totals.reduce(function (a, b) { return a + b; }, 0) / n;
    var scales = cols.map(function (col, i) { return col.height ? (target - (totals[i] - col.height)) / col.height : 0; });
    var flush = n > 1 && scales.every(function (k) { return k > 0.88 && k < 1.14; });
    if (flush) {
      cols.forEach(function (col, i) {
        col.items.forEach(function (it) { it.el.style.aspectRatio = (it.shape / scales[i]).toFixed(4); });
      });
    }
    galleryEl.classList.toggle("is-flush", flush);
    galleryEl.replaceChildren.apply(galleryEl, cols.map(function (col) { return col.el; }));
    galleryEl.dataset.cols = String(n);
  }

  var resizeTimer;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      if (String(columnCount()) !== galleryEl.dataset.cols) render();
    }, 150);
  });

  galleryEl.addEventListener("click", function (e) {
    var b = e.target.closest(".gallery-item");
    if (b) openViewer(Number(b.dataset.index), b);
  });

  /* Viewer ------------------------------------------------------------------ */
  var dlg = document.querySelector("[data-lightbox]");
  var lbImg = dlg.querySelector("[data-lb-img]");
  var lbCount = dlg.querySelector("[data-lb-count]");
  var pos = 0;
  var opener = null;

  function show(n) {
    pos = (n + visible.length) % visible.length;
    var item = visible[pos];
    lbImg.srcset = srcset(item.path);
    lbImg.src = src(item.path);
    lbImg.alt = item.alt;
    lbCount.textContent = (pos + 1) + " of " + visible.length;
    var next = visible[(pos + 1) % visible.length];
    if (next) {
      // fetch the next photo now, at the size the viewer will want, so it shows at once
      var pre = new Image();
      pre.sizes = "100vw";
      pre.srcset = srcset(next.path);
    }
  }

  function openViewer(n, trigger) {
    opener = trigger;
    show(n);
    dlg.showModal();
    document.body.style.overflow = "hidden";
  }

  dlg.addEventListener("close", function () {
    document.body.style.overflow = "";
    lbImg.removeAttribute("src");
    if (opener) opener.focus();
  });

  dlg.querySelector("[data-lb-close]").addEventListener("click", function () { dlg.close(); });
  dlg.querySelector("[data-lb-prev]").addEventListener("click", function () { show(pos - 1); });
  dlg.querySelector("[data-lb-next]").addEventListener("click", function () { show(pos + 1); });

  dlg.addEventListener("keydown", function (e) {
    if (e.key === "ArrowRight") { e.preventDefault(); show(pos + 1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); show(pos - 1); }
  });

  /* click on the dark area around the photo closes the viewer */
  dlg.querySelector(".lb-stage").addEventListener("click", function (e) {
    if (e.target === e.currentTarget) dlg.close();
  });

  /* swipe left/right on touch screens */
  var startX = null;
  dlg.addEventListener("touchstart", function (e) { startX = e.touches[0].clientX; }, { passive: true });
  dlg.addEventListener("touchend", function (e) {
    if (startX === null) return;
    var dx = e.changedTouches[0].clientX - startX;
    if (Math.abs(dx) > 50) show(pos + (dx < 0 ? 1 : -1));
    startX = null;
  });

  /* Filter bar: mark it once it sticks under the menu (see .filters.is-stuck in the CSS) */
  var bar = document.querySelector(".filters");
  if (bar) {
    var stuckAt = parseFloat(getComputedStyle(bar).top) || 0;
    var checkStuck = function () {
      bar.classList.toggle("is-stuck", bar.getBoundingClientRect().top <= stuckAt + 0.5);
    };
    window.addEventListener("scroll", checkStuck, { passive: true });
    window.addEventListener("resize", checkStuck);
    checkStuck();
  }

  /* Start on the category in the URL (e.g. portfolio.html#food), with its photos in view */
  function hashCategory() {
    var id = location.hash.slice(1);
    return byCat[id] ? id : "";
  }
  function scrollToPhotos() {
    if (!bar) return;
    // where the filter bar meets the menu; the bar itself can't be measured once it's stuck
    var top = bar.previousElementSibling.getBoundingClientRect().bottom + window.scrollY;
    window.scrollTo({ top: Math.ceil(top - stuckAt), behavior: "instant" });
  }

  setFilter(hashCategory() || "all", false);
  var nav = performance.getEntriesByType ? performance.getEntriesByType("navigation")[0] : null;
  // on a reload or Back, the browser returns to where the visitor was instead
  if (hashCategory() && (!nav || nav.type === "navigate")) {
    scrollToPhotos();
    // the heading can change height once its font arrives, so line it up again,
    // unless the visitor has started to scroll
    var touched = false;
    ["wheel", "touchstart", "keydown", "pointerdown"].forEach(function (type) {
      window.addEventListener(type, function () { touched = true; }, { passive: true, once: true });
    });
    var realign = function () { if (!touched) scrollToPhotos(); };
    window.addEventListener("load", realign);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(realign);
  }
  window.addEventListener("hashchange", function () {
    setFilter(hashCategory() || "all", false);
    if (hashCategory()) scrollToPhotos();
  });
})();
