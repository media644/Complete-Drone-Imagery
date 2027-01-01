/* Complete Drone Imagery: text and documents edited in the admin.
   Pages hold the full text themselves. Anything changed on the admin's "Website text"
   page is put in its place here (elements carry data-edit="page.section.name"), and the
   Resources page's documents are redrawn, under their headings, from the admin's "Documents" page. The Services page's
   package prices follow the admin too. The last answer is kept in the browser, so
   returning visitors see the changes straight away; if the admin can't be reached, the
   page's own text stays. Text is added as text, never as HTML:
   the only markup is [words](address) for a link. Runs before the other scripts. */
(function () {
  "use strict";

  var STORE = "cdi-content-3";
  var base = ((document.querySelector('meta[name="cdi-api"]') || {}).content || "").replace(/\/?$/, "/").replace(/^\/$/, "");
  var items = Array.prototype.map.call(document.querySelectorAll("[data-edit]"), function (el) {
    return { el: el, key: el.getAttribute("data-edit"), own: null, now: null };
  });
  var list = document.querySelector("[data-docs]");
  var ownDocs = list ? list.innerHTML : "";
  var started = false, drawn = null;

  function safe(url) {
    url = String(url || "").trim();
    return /^(https?:\/\/|mailto:|tel:|#|[a-z0-9][\w\-./]*\.html(#[\w-]*)?$|assets\/)/i.test(url) ? url : "";
  }
  function nodes(text) {
    var out = document.createDocumentFragment(), re = /\[([^\]]+)\]\(([^)\s]+)\)/g, at = 0, m;
    while ((m = re.exec(text))) {
      out.appendChild(document.createTextNode(text.slice(at, m.index)));
      var url = safe(m[2]);
      if (url) {
        var a = document.createElement("a");
        a.className = "text-link";
        a.href = url;
        a.textContent = m[1];
        out.appendChild(a);
      } else out.appendChild(document.createTextNode(m[1]));
      at = m.index + m[0].length;
    }
    out.appendChild(document.createTextNode(text.slice(at)));
    return out;
  }

  function putText(map) {
    items.forEach(function (it) {
      var want = map && typeof map[it.key] === "string" && map[it.key] ? map[it.key] : null;
      if (want === it.now) return;
      var split = it.el.closest("[data-split]");
      if (split && started) return; // the headline is in letters by now; it changes on the next visit
      if (!it.own) it.own = Array.prototype.slice.call(it.el.childNodes);
      it.el.textContent = "";
      if (want === null) it.own.forEach(function (n) { it.el.appendChild(n); });
      else it.el.appendChild(nodes(want));
      it.now = want;
      var spoken = split && split.querySelector(".visually-hidden");
      if (spoken) spoken.textContent = Array.prototype.map.call(split.querySelectorAll(".line"), function (l) { return l.textContent.trim(); }).join(" ");
    });
  }

  function make(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    return el;
  }
  function card(d) {
    var href = /^(https?:|assets\/)/.test(d.url) ? d.url : base + d.url;
    var li = make("li", "doc");
    var desk = make("div", "doc-desk"), sheet = make("span", "doc-sheet");
    desk.setAttribute("aria-hidden", "true");
    desk.appendChild(make("span", "doc-under"));
    var img = make("img");
    img.alt = "";
    img.loading = "lazy";
    // the files that came with the site have a picture of their first page
    var own = /^assets\/docs\/([\w-]+)\.pdf$/.exec(d.url);
    if (own) img.src = "assets/docs/preview/" + own[1] + ".jpg?v=2"; // v: these pictures are kept a month by browsers
    else {
      sheet.classList.add("doc-blank");
      img.src = "assets/img/logo.png";
    }
    sheet.appendChild(img);
    if (!own) {
      sheet.appendChild(make("b", "", d.title));
      for (var i = 0; i < 6; i++) sheet.appendChild(make("i"));
    }
    desk.appendChild(sheet);
    var body = make("div", "doc-body");
    body.appendChild(make("h3", "", d.title));
    if (d.description) body.appendChild(make("p", "", d.description));
    var row = make("div", "btn-row"), word = d.type === "word", get = make("a", "btn " + (word ? "btn-black" : "btn-line"), "Download");
    if (!word) { // browsers show a PDF; a Word file can only be downloaded
      var view = make("a", "btn btn-black", "View");
      view.href = own && own[1] === "Privacy-Policy" ? "privacy.html" : href; // the policy has a page of its own
      view.appendChild(make("span", "visually-hidden", " " + d.title));
      row.appendChild(view);
    }
    get.href = own ? href : href + (href.indexOf("?") < 0 ? "?" : "&") + "dl=1";
    if (own) get.setAttribute("download", "");
    get.appendChild(make("span", "visually-hidden", " " + d.title));
    row.appendChild(get);
    body.appendChild(row);
    li.appendChild(desk);
    li.appendChild(body);
    return li;
  }
  function putDocs(docs) {
    if (!list) return;
    var now = JSON.stringify(docs || null);
    if (now === drawn || (drawn === null && !docs)) return;
    drawn = now;
    if (!docs) { list.innerHTML = ownDocs; return; }
    list.textContent = "";
    // only documents that have a file, in the order set in the admin; each heading comes
    // where its first document does
    var groups = {};
    docs.forEach(function (d) {
      if (!d.url) return;
      var name = d.section || "";
      if (!groups["g" + name]) {
        var box = make("section", "doc-group");
        box.appendChild(name ? make("h2", "", name) : make("h2", "visually-hidden", "Documents"));
        box.appendChild(groups["g" + name] = make("ul", "docs"));
        list.appendChild(box);
      }
      groups["g" + name].appendChild(card(d));
    });
    Array.prototype.forEach.call(list.querySelectorAll(".docs"), function (ul) { ul.classList.toggle("docs-many", ul.children.length > 4); });
  }

  function show(data) {
    putText(data.text || {});
    putDocs(data.documents);
  }

  try {
    var kept = JSON.parse(localStorage.getItem(STORE) || "null");
    if (kept && kept.ok) show(kept);
  } catch (e) { /* no storage: the page's own text stays until the answer comes */ }
  document.addEventListener("DOMContentLoaded", function () { started = true; });

  fetch(base + "api/content.php", { headers: { Accept: "application/json" } })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (data) {
      if (!data || !data.ok) return;
      show(data);
      try { localStorage.setItem(STORE, JSON.stringify(data)); } catch (e) { /* full or blocked */ }
    })
    .catch(function () { /* offline or not set up yet */ });

  // Services page: package prices follow the admin's "Services and prices", like the
  // pricing page. A package is matched by its name; a price group shows its lowest price.
  var packs = document.querySelectorAll(".svc-pack");
  if (packs.length) {
    var dollars = function (cents) { return "$" + (cents / 100).toLocaleString("en-US", { maximumFractionDigits: 2 }); };
    fetch(base + "api/catalog.php", { headers: { Accept: "application/json" } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (!data || !data.ok) return;
        Array.prototype.forEach.call(packs, function (li) {
          var name = li.querySelector(".svc-pack-name"), box = li.querySelector(".svc-pack-price");
          if (!name || !box) return; // websites have no prices here
          name = name.textContent.trim();
          var service = li.closest(".svc-panel").id, from = null;
          data.categories.forEach(function (c) {
            if (c.service !== service) return;
            c.packages.forEach(function (p) {
              if (p.title !== name && c.title !== name) return;
              (p.tiers || [p.price]).forEach(function (v) { if (v != null && (from === null || v < from)) from = v; });
            });
          });
          if (from !== null && box.lastChild && box.lastChild.nodeType === 3) box.lastChild.nodeValue = dollars(from);
        });
      })
      .catch(function () { /* the prices in the page stay */ });
  }
})();
