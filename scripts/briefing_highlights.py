#!/usr/bin/env python3
"""
Briefing highlights: what each archived FEMA Daily Operations Briefing says
on its own pages, taken word for word from the PDF's text, so the Daily
Briefing pages can show it beside the original.

For every PDF in archive/ops-briefings/ it reads:
  - the cover: the date printed on the issue and its issue time
    ("8:30 a.m. ET");
  - the "National Current Operations / Monitoring" page: the new incidents,
    operations and events, the hazards FEMA is monitoring (tropical systems
    included), event monitoring and disaster declaration activity, each as
    the briefing lists it, with the page it is on and, when the briefing has
    one, the page that covers it in detail;
  - the "National Readiness" page's notes, when they are in the text: the
    National Watch Center, the NRCC and the national IMATs.

Nothing is reworded or inferred. An issue gets highlights only when the
date printed on its cover is the date it is archived under and its
operations page could be read; otherwise its pages show the PDF alone. Each
entry is keyed to the PDF's SHA-256, so a new or replaced PDF is always read
again and can never carry another issue's highlights.

The results are kept in archive/ops-briefings/briefing-highlights.json so
each PDF is read once. "build ops pages.py" calls highlights_for() before it
writes the pages; it needs pypdf, which the daily job installs. Without
pypdf, or for a PDF that can't be read, the pages simply show the PDF.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path

PARSER_VERSION = 2

OUT_ROOT = Path(os.environ.get("DD_OUT", "archive"))
BRIEF_DIR = OUT_ROOT / "ops-briefings"
CACHE_PATH = BRIEF_DIR / "briefing-highlights.json"

MONTHS = {m: i for i, m in enumerate(
    ["january", "february", "march", "april", "may", "june", "july", "august",
     "september", "october", "november", "december"], 1)}

# Section headings on the operations page, in the forms FEMA has used.
SECTIONS = [
    ("incidents", re.compile(r"^new significant incidents\b", re.I)),
    ("hazards", re.compile(r"^hazard monitoring\b", re.I)),
    ("events", re.compile(r"^event monitoring\b", re.I)),
    ("declarations", re.compile(r"^disaster declaration activity\b", re.I)),
]
OPS_TITLE = re.compile(r"national current operations\s*/\s*monitoring", re.I)
# Page furniture that is not part of any list.
NOISE = re.compile(r"^(national watch center|federal emergency management agency|\d{1,2})$", re.I)
# "No new significant incidents / operations", "No new declaration activity" ...
NONE_ITEM = re.compile(r"^no (new|significant|declaration|current)\b", re.I)
BULLETS = (("▪", 1), ("o ", 2), ("•", 3))  # the briefing's three list levels

DATE_RE = re.compile(r"(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday),?\s+"
                     r"([a-z]+)\s+(\d{1,2}),?\s+(\d{4})", re.I)
TIME_RE = re.compile(r"\b(\d{1,2}:\d{2})\s*([ap])\.?\s*m\.?\s*(E[SD]?T|C[SD]?T|M[SD]?T|P[SD]?T)?\b", re.I)


def sha256_of(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 16), b""):
            h.update(chunk)
    return h.hexdigest()


def clean(text: str) -> str:
    text = text.replace("’", "'").replace("‘", "'").replace(" ", " ")
    text = re.sub(r"\s+", " ", text).strip()
    text = re.sub(r"\s+([,:;)%])", r"\1", text)
    return re.sub(r"\(\s+", "(", text)


def page_lines(page) -> list[tuple[float, float, str]]:
    """The page's text as pypdf reads it, line by line, each with the
    position where the line starts. Fragments that carry no position of
    their own continue the last one that did."""
    frags = []
    last = [0.0, 0.0]

    def visitor(text, cm, tm, font, size):
        x = tm[4] * cm[0] + tm[5] * cm[2] + cm[4]
        y = tm[4] * cm[1] + tm[5] * cm[3] + cm[5]
        if round(x) == 0 and round(y) == 0:
            x, y = last
        else:
            last[:] = [x, y]
        frags.append((x, y, text))

    page.extract_text(visitor_text=visitor)
    lines, buf, anchor = [], [], None
    for x, y, text in frags:
        parts = text.split("\n")
        for i, part in enumerate(parts):
            if i > 0:
                if anchor is not None and "".join(buf).strip():
                    lines.append((anchor[0], anchor[1], "".join(buf)))
                buf, anchor = [], None
            if part:
                if anchor is None and part.strip():
                    anchor = (x, y)
                buf.append(part)
    if anchor is not None and "".join(buf).strip():
        lines.append((anchor[0], anchor[1], "".join(buf)))
    return lines


def section_of(heads, x, y):
    """The section a line belongs to: among the headings above it and to its
    left, the nearest one in the right-most column. The page is laid out in
    boxes (two by two in summer issues, one column in winter ones)."""
    cands = [h for h in heads if h[1] <= x + 4 and h[2] >= y - 2]
    if not cands:
        return None
    col = max(h[1] for h in cands)
    cands = [h for h in cands if h[1] >= col - 30]
    return min(cands, key=lambda h: h[2] - y)[0]


def parse_items(lines: list[str]) -> tuple[list[dict], bool]:
    """Turns one section's lines into entries. Returns (entries, said_none)."""
    tree, said_none = [], False
    for raw in lines:
        s = raw.strip()
        level = 0
        for mark, lv in BULLETS:
            if s.startswith(mark):
                level, s = lv, s[len(mark):].strip()
                break
        if not s:
            continue
        if level == 0:
            # A wrapped line continues the entry above it.
            if tree:
                node = tree[-1]
                while node["kids"]:
                    node = node["kids"][-1]
                node["text"] = node["text"] + " " + s
            continue
        node = {"text": s, "level": level, "kids": []}
        parent = None
        for top in reversed(tree):
            if level == 1:
                break
            parent = top
            if level == 3 and top["kids"]:
                parent = top["kids"][-1] if top["kids"][-1]["level"] == 2 else top
            break
        if parent is None:
            tree.append(node)
        else:
            parent["kids"].append(node)

    entries = []

    def walk(node, path):
        text = clean(node["text"])
        if NONE_ITEM.match(text):
            return False
        label = text.rstrip(":").strip()
        if not node["kids"]:
            entries.append({"text": label, "group": ", ".join(path)} if path else {"text": label})
            return True
        if text.endswith(":"):
            # "Tropical Activity:" / "South Pacific:" label what is under them.
            for kid in node["kids"]:
                walk(kid, path + [label])
            return True
        # An entry with details under it: "2026 FIFA World Cup / America 250"
        # with its venues.
        details = []
        for kid in node["kids"]:
            details.append(clean(kid["text"]).rstrip(":"))
            details.extend(clean(g["text"]).rstrip(":") for g in kid["kids"])
        entry = {"text": label, "details": [d for d in details if d]}
        if path:
            entry["group"] = ", ".join(path)
        entries.append(entry)
        return True

    for top in tree:
        if NONE_ITEM.match(clean(top["text"])):
            said_none = True
            continue
        walk(top, [])
    return entries, said_none


def _norm(s: str) -> str:
    s = clean(s).lower().replace("\u2013", "-").replace("\u2014", "-")
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def detail_pages(page_texts: list[str], skip: set[int]) -> list[tuple[int, str]]:
    """The title lines of the pages that cover one subject (a storm, a
    request, an event): the first lines of each page, normalized."""
    out = []
    for n, text in enumerate(page_texts, 1):
        if n in skip:
            continue
        lines = [l.strip() for l in text.split("\n") if l.strip() and not NOISE.match(l.strip())]
        head = " ".join(lines[:2])
        if head:
            out.append((n, _norm(head)))
    return out


def subject_of(entry: dict) -> str:
    """The name a detail page would carry: "Hurricane Yani (CAT-1)" gives
    "hurricane yani"; "Request: Major Disaster Declaration - Rosebud Sioux
    Tribe" gives "rosebud sioux tribe"."""
    text = entry["text"]
    if ":" in text and re.match(r"^(request|approval|denial|fmag approval|appeal)\b", text, re.I):
        text = text.split(":", 1)[1]
        text = re.split(r"\s+[\u2013-]\s+", text)[-1]
    else:
        text = re.split(r"\s+[\u2013-]\s+|\(", text)[0]
    return _norm(text)


def extract(pdf_path: Path, date: str) -> dict:
    from pypdf import PdfReader  # installed by the daily job

    reader = PdfReader(str(pdf_path))
    pages = reader.pages
    texts = [(p.extract_text() or "") for p in pages]
    out = {"date": date, "pages": len(pages), "parser_version": PARSER_VERSION}

    cover = clean(texts[0]) if texts else ""
    m = DATE_RE.search(cover)
    if m and m.group(1).lower() in MONTHS:
        out["printed_date"] = "%04d-%02d-%02d" % (int(m.group(3)), MONTHS[m.group(1).lower()], int(m.group(2)))
    t = TIME_RE.search(cover)
    if t:
        out["issue_time"] = "%s %s.m.%s" % (t.group(1), t.group(2).lower(), " " + t.group(3).upper() if t.group(3) else "")

    if out.get("printed_date") != date:
        out["verified"] = False
        out["reason"] = "The date on the cover (%s) is not the archive date." % out.get("printed_date", "not found")
        return out

    ops = next((i for i, tx in enumerate(texts) if OPS_TITLE.search(tx)), None)
    sections = {}
    if ops is not None:
        lines = page_lines(pages[ops])
        heads = []
        for x, y, s in lines:
            for key, rx in SECTIONS:
                if rx.match(clean(s)):
                    heads.append((key, x, y))
        grouped = {key: [] for key, _ in SECTIONS}
        for x, y, s in lines:
            c = clean(s)
            if OPS_TITLE.search(c) or NOISE.match(c) or any(rx.match(c) for _, rx in SECTIONS):
                continue
            key = section_of(heads, x, y)
            if key:
                grouped[key].append(s)
        found = {h[0] for h in heads}
        for key, _ in SECTIONS:
            if key not in found:
                continue
            entries, said_none = parse_items(grouped[key])
            for e in entries:
                e["page"] = ops + 1
            sections[key] = {"page": ops + 1, "entries": entries, "none": said_none and not entries}

        titles = detail_pages(texts, {1, ops + 1, len(texts)})
        for sec in sections.values():
            for e in sec["entries"]:
                subj = subject_of(e)
                if len(subj) < 6:
                    continue
                hit = next((n for n, head in titles if subj in head), None)
                if hit:
                    e["detail_page"] = hit
    out["sections"] = sections

    readiness = []
    for n, tx in enumerate(texts, 1):
        if "NRCC:" not in tx:
            continue
        block = tx[tx.find("National Watch Center:"):] if "National Watch Center:" in tx else tx[tx.find("NRCC:"):]
        label, items = None, []
        for line in block.split("\n"):
            s = clean(line)
            if not s:
                continue
            if s in ("National Watch Center:", "NRCC:", "National IMATs:"):
                label = s.rstrip(":")
                continue
            if label and s.startswith("•"):
                items.append([label, s.lstrip("•").strip()])
                continue
            if label and items and items[-1][0] == label and (
                    items[-1][1].count("(") > items[-1][1].count(")") or items[-1][1].endswith(("-", ",", "/"))):
                items[-1][1] = clean(items[-1][1] + " " + s)  # a wrapped line
                continue
            if label:
                break  # the notes end where the next block starts
        for label, item in items:
            if label == "National IMATs" and ":" in item:
                team, status = item.split(":", 1)
                readiness.append({"unit": team.strip(), "status": status.strip(), "page": n})
            elif label != "National IMATs" and item:
                readiness.append({"unit": label, "status": item, "page": n})
        if readiness:
            break
    if readiness:
        out["readiness"] = readiness

    has_any = any(sec["entries"] or sec["none"] for sec in sections.values())
    out["verified"] = bool(has_any)
    if not has_any:
        out["reason"] = "No operations page could be read."
    return out


def load_cache() -> dict:
    try:
        data = json.loads(CACHE_PATH.read_text(encoding="utf-8"))
        if isinstance(data, dict) and isinstance(data.get("issues"), dict):
            return data
    except (OSError, ValueError):
        pass
    return {"issues": {}}


def highlights_for(rows: list[dict], pdf_dir: Path | None = None, save: bool = True) -> dict[str, dict]:
    """Highlights for every archived issue that has them, keyed by date. Only
    an entry that was read from the PDF now on disk (same SHA-256), whose
    cover date is the archive date, is returned."""
    pdf_dir = pdf_dir or BRIEF_DIR
    cache = load_cache()
    issues = cache["issues"]
    out, changed = {}, False
    for row in rows:
        date, name = row.get("date", ""), row.get("filename", "")
        path = pdf_dir / name
        if not date or not name or not path.exists():
            continue
        digest = sha256_of(path)
        entry = issues.get(date)
        if not entry or entry.get("sha256") != digest or entry.get("parser_version") != PARSER_VERSION:
            try:
                entry = extract(path, date)
            except ImportError:
                return out  # no pypdf here: every issue shows its PDF only
            except Exception as exc:  # noqa: BLE001  a damaged PDF must not stop the pages
                entry = {"date": date, "verified": False, "reason": "Could not read: %s" % type(exc).__name__,
                         "parser_version": PARSER_VERSION}
            entry["sha256"] = digest
            issues[date] = entry
            changed = True
        if entry.get("verified") and entry.get("date") == date and entry.get("sha256") == digest:
            out[date] = entry
    if changed and save:
        cache["parser_version"] = PARSER_VERSION
        cache["generated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        CACHE_PATH.write_text(json.dumps(cache, indent=1, ensure_ascii=False, sort_keys=True) + "\n", encoding="utf-8")
    return out


if __name__ == "__main__":
    import csv
    import sys
    hist = BRIEF_DIR / "history.csv"
    rows = list(csv.DictReader(hist.open(encoding="utf-8"))) if hist.exists() else []
    found = highlights_for(rows)
    print("%d of %d issues have highlights." % (len(found), len(rows)))
    for date in sys.argv[1:]:
        print(json.dumps(load_cache()["issues"].get(date), indent=1, ensure_ascii=False))
