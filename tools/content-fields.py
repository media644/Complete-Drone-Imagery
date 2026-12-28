#!/usr/bin/env python3
"""Lists the website text that can be edited in the admin (Website text page).

    python3 tools/content-fields.py

Run it after adding or removing text in the pages. It gives every editable piece of text
in the pages a data-edit="page.section.name" key (keys already there never change) and
writes the list, with the text as it is in the pages, to
../Admin Dashboard/app/content-fields.json, which the admin page reads.

A piece of text is editable when it holds only words and links. Left out on purpose:
buttons, forms, menus, prices (edited under Services and prices), documents (edited under
Documents) and parts drawn by scripts. Add data-noedit to a block to leave it out too."""
import html, json, os, re
from html.parser import HTMLParser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(os.path.dirname(ROOT), "Admin Dashboard", "app", "content-fields.json")
PAGES = [("index", "Home"), ("services", "Services"), ("pricing", "Pricing"), ("about", "About"),
         ("order", "Order"), ("portfolio", "Portfolio"), ("resources", "Resources"), ("contact", "Contact")]
TEXT = {"h1", "h2", "h3", "h4", "p", "li", "summary", "span", "strong", "figcaption", "dt", "dd"}
KIND = {"h1": "Main heading", "h2": "Heading", "h3": "Heading", "h4": "Heading", "p": "Text", "li": "List item",
        "summary": "Question", "span": "Label", "strong": "Label", "figcaption": "Caption", "dt": "Label", "dd": "Text"}
SKIP_TAGS = {"script", "style", "svg", "form", "button", "nav", "fieldset", "dialog", "template", "label", "noscript"}
SKIP_CLASS = {"price-panels", "price-nav", "wizard", "wizard-step", "order-card", "order-summary", "hub", "hub-field", "svc-view", "svc-thumbs", "svc-pack-list",
              "svc-panel-foot", "docs", "doc-groups", "ticker", "gallery", "walk-view", "walk-rooms", "walk-pin", "work-stage", "visually-hidden",
              "svc-index", "filters", "contact-methods", "socials", "svc-made", "rates"}
VOID = {"img", "br", "input", "meta", "link", "hr", "source", "path", "circle", "rect", "use"}


class Page(HTMLParser):
    def __init__(self, src):
        super().__init__(convert_charrefs=False)
        self.src, self.stack, self.found = src, [], []
        self.lines = [0]
        for m in re.finditer("\n", src): self.lines.append(m.end())
        self.feed(src)

    def at(self):
        l, c = self.getpos()
        return self.lines[l - 1] + c

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        cls = set((a.get("class") or "").split())
        up = self.stack[-1] if self.stack else None
        skip = bool(up and up["skip"]) or tag in SKIP_TAGS or bool(cls & SKIP_CLASS) or "data-noedit" in a \
            or (a.get("aria-hidden") == "true" and "line" not in cls) or "btn" in cls
        start = self.at()
        if tag in VOID:
            for e in self.stack: e["plain"] = False
            return
        # links are the only markup kept inside a piece of text
        if not (tag == "a" and cls <= {"text-link"}):
            for e in self.stack: e["plain"] = False
        self.stack.append({"tag": tag, "a": a, "cls": cls, "skip": skip, "plain": True, "start": start,
                           "inner": start + len(self.get_starttag_text()), "main": tag == "main" or bool(up and up["main"])})

    def handle_startendtag(self, tag, attrs):
        for e in self.stack: e["plain"] = False

    def handle_endtag(self, tag):
        while self.stack:
            e = self.stack.pop()
            if e["tag"] == tag: break
        else:
            return
        if tag not in TEXT or e["skip"] or not e["plain"] or not e["main"]: return
        inner = self.src[e["inner"]:self.at()]
        if not re.search("[A-Za-z]{2}", re.sub("<[^>]+>", "", inner)): return
        if re.fullmatch(r"\s*<a\b[^>]*>[^<]*</a>\s*", inner): return  # a menu link, not text
        sect = next((p for p in reversed(self.stack) if p["tag"] in ("article", "section")), None)
        e["text"] = plain(inner)
        e["in"] = self.stack[-1]["tag"] if self.stack else ""
        e["sect"] = sect["start"] if sect else 0
        e["sect_a"] = sect["a"] if sect else {}
        self.found.append(e)


def plain(inner):
    """HTML inside a text element to the way it is typed in the admin: [words](address) is a link."""
    t = re.sub(r'<a\b[^>]*href="([^"]*)"[^>]*>(.*?)</a>', lambda m: "[%s](%s)" % (m.group(2), m.group(1)), inner, flags=re.S)
    return re.sub(r"\s+", " ", html.unescape(re.sub("<[^>]+>", "", t))).strip()


def slug(s, words=4):
    return "-".join(re.findall("[a-z0-9]+", s.lower())[:words])


pages, seen = [], set()
for name, _ in PAGES:
    seen |= set(re.findall(r'data-edit="([^"]+)"', open(os.path.join(ROOT, name + ".html"), encoding="utf-8").read()))
for name, title in PAGES:
    path = os.path.join(ROOT, name + ".html")
    src = open(path, encoding="utf-8").read()
    page = Page(src)
    found = sorted(page.found, key=lambda e: e["start"])
    adds, groups = [], []
    for e in found:
        a = e["sect_a"]
        head = next((x["text"] for x in found if x["sect"] == e["sect"] and x["tag"] in ("h1", "h2", "h3")), "") or "Top of the page"
        sect = slug(re.sub("-title$", "", a.get("id") or a.get("aria-labelledby") or head or "page"))
        key = e["a"].get("data-edit")
        if not key:
            base = "%s.%s.%s" % (name, sect, {"p": "text", "li": "item", "summary": "question", "span": "label", "strong": "label"}.get(e["tag"], "heading"))
            n = 1
            while "%s%d" % (base, n) in seen: n += 1
            key = "%s%d" % (base, n)
            seen.add(key)
            adds.append((e["inner"] - 1, ' data-edit="%s"' % key))
        if not groups or groups[-1]["at"] != e["sect"]:
            old = next((g for g in groups if g["at"] == e["sect"]), None)
            if old is None: groups.append({"at": e["sect"], "title": re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", head), "fields": []}); old = groups[-1]
        else:
            old = groups[-1]
        old["fields"].append({"key": key, "kind": "List item" if e["in"] == "li" and e["tag"] == "span" else KIND[e["tag"]], "text": e["text"]})
    for at, text in sorted(adds, reverse=True): src = src[:at] + text + src[at:]
    if adds: open(path, "w", encoding="utf-8").write(src)
    for g in groups: del g["at"]
    pages.append({"page": name, "title": title, "groups": groups})
    print("%-10s %3d pieces of text, %d new" % (name, len(found), len(adds)))
if os.path.isdir(os.path.dirname(OUT)):
    with open(OUT, "w", encoding="utf-8") as f: json.dump(pages, f, ensure_ascii=False, indent=1)
    print("wrote", OUT)
else:
    print("Admin Dashboard folder not found next to this one; the list was not written")
