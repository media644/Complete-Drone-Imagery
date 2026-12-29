#!/usr/bin/env python3
"""Mark every script and stylesheet link with a short code made from the file itself.

    python3 tools/stamp.py          (from the website's folder, before every upload)

Browsers keep these files for a year (see vercel.json), so a page opens at once on the
next visit. When a file changes its code changes too, and everyone gets the new one."""
import hashlib, os, re, sys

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
