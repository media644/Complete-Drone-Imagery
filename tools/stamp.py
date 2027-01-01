#!/usr/bin/env python3
"""Mark every script and stylesheet link with a short code made from the file itself.

    python3 tools/stamp.py          (from the website's folder, before every upload)

Browsers keep these files for a year (see vercel.json), so a page opens at once on the
next visit. When a file changes its code changes too, and everyone gets the new one."""
import base64, hashlib, os, re, sys

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
changed = 0


def mark(m):
    path = os.path.join(root, m.group(2))
    if not os.path.isfile(path):
        sys.exit("Missing file: " + m.group(2))
    code = hashlib.sha256(open(path, "rb").read()).hexdigest()[:8]
    return '%s="%s?v=%s"' % (m.group(1), m.group(2), code)


for name in sorted(os.listdir(root)):
    if not name.endswith(".html"):
        continue
    page = os.path.join(root, name)
    old = open(page, encoding="utf-8").read()
    new = re.sub(r'(href|src)="(assets/(?:js|css)/[\w.-]+\.(?:js|css))(?:\?v=\w+)?"', mark, old)
    if new != old:
        open(page, "w", encoding="utf-8").write(new)
        changed += 1
print("Pages updated:", changed)

# The security rules in vercel.json name the scripts that are written in the pages (the
# import map and the rules for loading the next page early) by their fingerprints, and the
# booking system's address: both have to match.
marks, apis = set(), set()
for name in os.listdir(root):
    if name.endswith(".html"):
        page = open(os.path.join(root, name), encoding="utf-8").read()
        for text in re.findall(r'<script type="(?:importmap|speculationrules)">(.*?)</script>', page, re.S):
            marks.add("'sha256-" + base64.b64encode(hashlib.sha256(text.encode()).digest()).decode() + "'")
        apis.update(re.findall(r'name="cdi-api" content="(https://[^"/]+)', page))
        if re.search(r"<script>|<script (?!type=|src=)", page):
            sys.exit(name + " has a script written in the page: put it in a file, the security rules block it.")
path = os.path.join(root, "vercel.json")
old = open(path, encoding="utf-8").read()
new = re.sub(r"(script-src 'self')(?: 'sha256-[^']+')*", lambda m: m.group(1) + " " + " ".join(sorted(marks)), old, count=1)
for api in apis:
    if api not in new:
        sys.exit("Add " + api + " to the Content-Security-Policy in vercel.json.")
if new != old:
    open(path, "w", encoding="utf-8").write(new)
    print("Security rules updated: vercel.json")
