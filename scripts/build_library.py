#!/usr/bin/env python3
"""Write the FEMA Policy Guide Library's guide cards from tools/library/catalog.json.

The catalog is the one place guide editions are recorded. This script rewrites
the part of tools/library/index.html between the <!-- catalog:start --> and
<!-- catalog:end --> markers, so the page stays plain HTML that search engines
can read. Run it after editing the catalog:

    python3 scripts/build_library.py

It never fails a build: on any error it prints a note and leaves the page as is.
"""
import html
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CATALOG = os.path.join(ROOT, "tools", "library", "catalog.json")
PAGE = os.path.join(ROOT, "tools", "library", "index.html")
START, END = "<!-- catalog:start -->", "<!-- catalog:end -->"
ORDER = ("PA", "IA", "HM", "FM", "DEC", "PLAN", "PROC")


def e(s):
    return html.escape(str(s or ""), quote=True)


def card(g):
    current = g.get("to") is None and not g.get("superseded")
    tag = ('<span class="tag cur">Current</span>' if current
           else '<span class="tag old">Prior version</span>')
    if g.get("file"):
        href = "/tools/library/%s" % g["file"]
        meta = "%s. %s pages, PDF, %s." % (g["effective"], g["pages"], g["size"])
        get = "Open PDF"
        attrs = ' type="application/pdf"'
    else:
        href = g["url"]
        meta = "%s. Not yet hosted here." % g["effective"]
        get = "Open on FEMA.gov"
        attrs = ' rel="noopener"'
    note = '<span class="meta">%s</span>' % e(g["note"]) if g.get("note") else ""
    return ('<a class="doc" href="%s"%s><h3>%s%s</h3><span class="cov">%s</span>'
            '<span class="meta">%s</span>%s<span class="get">%s</span></a>'
            % (e(href), attrs, e(g["title"]), tag, e(g["covers"]), e(meta), note, get))


def sections(cat):
    out = []
    for code in ORDER:
        p = cat["programs"][code]
        guides = sorted((g for g in cat["guides"] if g["program"] == code),
                        key=lambda g: (g["from"], not g.get("superseded")), reverse=True)
        out.append(
            '    <section class="section" id="%s">\n'
            '      <div class="eyebrow">%s</div>\n'
            '      <h2>%s</h2>\n'
            '      <div class="prose"><p>%s</p></div>\n'
            '      <div class="docs">%s</div>\n'
            '    </section>\n'
            % (p["anchor"], e(p["name"]), e(p["full"]), e(p["rule"]),
               "".join(card(g) for g in guides)))
    return "".join(out)


def main():
    try:
        cat = json.load(open(CATALOG, encoding="utf-8"))
        page = open(PAGE, encoding="utf-8").read()
        a, b = page.index(START) + len(START), page.index(END)
        new = page[:a] + "\n" + sections(cat) + "    " + page[b:]
        if new != page:
            open(PAGE, "w", encoding="utf-8").write(new)
            print("library: wrote %d guide cards" % len(cat["guides"]))
        else:
            print("library: no change")
    except Exception as exc:  # never fail the build over the library page
        print("library: skipped (%s)" % exc, file=sys.stderr)


if __name__ == "__main__":
    main()
