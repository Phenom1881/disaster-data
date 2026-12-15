#!/usr/bin/env python3
"""Read-only checks on a DisasterData.IO public build. Exit 0 = pass, 1 = regression, 2 = bad inputs.

Run from the repo root after the page generators: python3 scripts/audit_localities.py .
Checks that every state has places in the search index and that all 100 North
Carolina counties (plus its six tribal entries) have the right page, kind and FIPS.
"""
import argparse
import json
import re
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse

STATES = set("""AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO
MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY""".split())
TRIBES = {"Coharie", "Eastern Band of Cherokee Indians", "Haliwa-Saponi", "Lumbee",
          "Meherrin", "Waccamaw Siouan"}


class Page(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.live, self.links, self.canonical = {}, set(), ""
        self.feed(path.read_text(encoding="utf-8"))

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "link" and a.get("rel") == "canonical":
            self.canonical = urlparse(a.get("href", "")).path
        if a.get("id") == "right-now":
            self.live = a
        if tag == "a" and a.get("href"):
            self.links.add(Path(urlparse(a["href"]).path).name)


def audit(root, snapshot):
    def file(path):
        return root / ("check-" + Path(path).name if snapshot else path)

    def read_js(path, var):
        text = file(path).read_text(encoding="utf-8-sig")
        match = re.search(r"(?:window\.)?" + var + r"\s*=\s*", text)
        if not match:
            raise ValueError(f"Missing {var} assignment in {path}")
        return json.JSONDecoder().raw_decode(text, match.end())[0]

    rows = read_js("locality-index.js", "LOCALITY_INDEX")
    names = read_js("county-names.js", "COUNTY_NAMES")
    # county-names.js has used both "Wake, NC" and "Wake County, NC" (OpenFEMA
    # changed its name format in December 2026); compare on the full name.
    counties = {(v[:-4] if v[:-4].endswith(" County") else v[:-4] + " County"): k
                for k, v in names.items() if v.endswith(", NC")}
    nc = [r for r in rows if r[1] == "NC"]
    states = {r[1] for r in rows}
    print(f"{len(rows)} localities {dict(Counter(r[5] for r in rows))}, "
          f"{len(STATES & states)}/50 states, {len(names)} county reference keys")
    print(f"NC has {len(nc)} entries {dict(Counter(r[5] for r in nc))}, {len(counties)} reference counties")
    errors = []

    def report(label, items):
        if items:
            errors.append(f"{label} ({len(items)}) " + ", ".join(sorted(items)[:12])
                          + (" ..." if len(items) > 12 else ""))

    report("Absent states", STATES - states)
    report("Missing NC FIPS", {f"37{i:03}" for i in range(1, 200, 2)} - set(counties.values()))
    report("Missing NC counties in index", counties.keys() - {r[0] for r in nc})
    report("Missing NC tribal entries", TRIBES - {r[0] for r in nc if r[5] == "tribal"})
    report("Duplicate NC names", [n for n, c in Counter(r[0] for r in nc).items() if c > 1])
    links = Page(file("states/north-carolina.html")).links
    checked, missing = 0, []
    for name, fips in sorted(counties.items()):
        slug = name.lower().replace(" ", "-") + "-nc.html"
        path = "states/north-carolina/" + slug
        for row in nc:
            if row[0] == name and (row[5] != "county" or row[3].lstrip("/") != path):
                errors.append(f"{name} index has kind={row[5]!r}, path={row[3]!r}")
        if not file(path).is_file():
            missing.append(slug)
            continue
        checked += 1
        page = Page(file(path))
        if page.canonical and page.canonical.lstrip("/") != path:
            errors.append(f"{name} points to {page.canonical} instead of /{path}")
        if not page.live:
            errors.append(f"{name} missing #right-now metadata")
            continue
        metadata = page.live
        expected = {"data-kind": "county", "data-fips": fips, "data-state": "NC", "data-name": name}
        for attr, value in expected.items():
            if metadata.get(attr) != value:
                errors.append(f"{name} {attr}={metadata.get(attr)!r}, expected {value!r}")
    print(f"Checked {checked}/100 NC county profiles" + (" (snapshot)" if snapshot else ""))
    if not snapshot:
        report("Missing county profiles", missing)
    report("NC state page missing indexed links", {Path(r[3]).name for r in nc} - links)
    for reason in errors:
        print("ERROR", reason)
    return int(bool(errors))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path, help="Built public directory containing locality-index.js, county-names.js and states/")
    parser.add_argument("--snapshot", action="store_true", help="Read flat check-* captures and skip uncaptured county HTML")
    args = parser.parse_args()
    try:
        raise SystemExit(audit(args.root, args.snapshot))
    except (OSError, ValueError, TypeError, IndexError, KeyError, AttributeError) as exc:
        parser.error(str(exc))
