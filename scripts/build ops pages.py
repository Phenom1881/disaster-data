#!/usr/bin/env python3
"""
Generate the FEMA Daily Operations Briefing pages from
archive/ops-briefings/history.csv.

Output (all under ops-briefings/, alongside the rest of the site):
  ops-briefings/index.html            The latest issue, the latest 30 and every month
  ops-briefings/YYYY-MM-DD.html       One page per archived issue
  ops-briefings/archive/index.html    Every month on record
  ops-briefings/archive/YYYY-MM.html  Every issue archived in that month
  ops-briefings/ops-briefings.css     Shared stylesheet for all of the above

Each issue leads with its date, the issue time printed on its cover when it
can be read, and the original PDF. Highlights (hazards, incidents and events,
declaration activity, national readiness) appear only for an issue whose own
text briefing_highlights.py could read, with the PDF page beside each one.
Any other issue shows its PDF alone, so a new PDF is on the page the moment
it is archived and nothing carries over from one issue to the next.

Every page is plain HTML: the latest issue, the archive, the month pages and
the links between issues all work without JavaScript. A short script only
adds the "Go to an issue" picker.

The nav (/nav.js), fonts and color tokens are the main site's, so this
section matches the rest of DisasterData.IO.

This script reads history.csv and the PDFs and writes the pages, plus the
highlights cache (archive/ops-briefings/briefing-highlights.json). It never
changes the PDFs or history.csv.

Run this after the fetch script in the same daily Action, so the site
rebuilds whenever a new briefing is archived.

Env vars:
  DD_OUT   Optional. Root data directory (where history.csv lives).
           Defaults to "archive", matching the fetch script.
"""

import csv
import html
import os
import re
from collections import defaultdict
from datetime import datetime
from pathlib import Path

OUT_ROOT = Path(os.environ.get("DD_OUT", "archive"))
HISTORY_CSV = OUT_ROOT / "ops-briefings" / "history.csv"

SITE_DIR = Path("ops-briefings")
ARCHIVE_HUB_DIR = SITE_DIR / "archive"

SITE = "https://disasterdata.io"
PDF_BASE_PATH = "/archive/ops-briefings"  # where the fetch script puts PDFs
SUBSCRIBE_URL = "https://public.govdelivery.com/accounts/USDHSFEMA/subscriber/new"

LAST_N_DAYS_SHOWN = 30
SHOW_FIRST = 10       # rows of the latest 30 shown before "Show more"
HAZARDS_FIRST = 8     # hazards shown before "Show more"

e = html.escape


def load_history() -> list[dict]:
    if not HISTORY_CSV.exists():
        return []
    with HISTORY_CSV.open(newline="", encoding="utf-8") as f:
        rows = [r for r in csv.DictReader(f) if r.get("date") and r.get("filename")]
    rows.sort(key=lambda r: r["date"])
    return rows


def _d(date_str: str) -> datetime:
    return datetime.strptime(date_str, "%Y-%m-%d")


def fmt_date_long(date_str: str) -> str:
    return _d(date_str).strftime("%B %-d, %Y")


def fmt_date_full(date_str: str) -> str:
    return _d(date_str).strftime("%A, %B %-d, %Y")


def fmt_date_short(date_str: str) -> str:
    return _d(date_str).strftime("%b %-d, %Y")


def fmt_weekday(date_str: str) -> str:
    return _d(date_str).strftime("%A")


def fmt_month_long(month_key: str) -> str:
    return datetime.strptime(month_key, "%Y-%m").strftime("%B %Y")


def pdf_url(row: dict) -> str:
    return f'{PDF_BASE_PATH}/{row["filename"]}'


def page_url(row: dict) -> str:
    return f'/ops-briefings/{row["date"]}.html'


def series(items: list[str]) -> str:
    items = [i for i in items if i]
    if len(items) < 2:
        return "".join(items)
    return ", ".join(items[:-1]) + " and " + items[-1]


# ---------------------------------------------------------------- icons
# Stroke icons drawn like the rest of the site's (24 unit box, 1.8 stroke).
_IC = {
    "radio": '<circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8"/>',
    "file": '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',
    "calendar": '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    "arrow": '<path d="M5 12h14M13 6l6 6-6 6"/>',
    "back": '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    "out": '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    "rain": '<path d="M7 15a4 4 0 0 1 .5-8 5.5 5.5 0 0 1 10.4 1.6A3.5 3.5 0 0 1 17.5 15z"/><path d="M9 18l-1 2M13 18l-1 2M17 18l-1 2"/>',
    "storm": '<path d="M7 14a4 4 0 0 1 .5-8 5.5 5.5 0 0 1 10.4 1.6A3.5 3.5 0 0 1 17.5 14"/><path d="M12.5 11l-2.5 4.5h4L11.5 20"/>',
    "snow": '<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5"/>',
    "cyclone": '<path d="M20 9.5c-2-4.5-8-6-12-3M4 14.5c2 4.5 8 6 12 3"/><circle cx="12" cy="12" r="3.2"/>',
    "fire": '<path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.1 2.3-5 3.6-7.1.4 1.6 1.2 2.6 2.3 3.2C11.5 7.4 12.9 5 15 3c.3 3 3.5 5.6 3.5 10.6 0 4.1-2.7 7.4-6.5 7.4z"/>',
    "alert": '<path d="M12 3.5 21 19.5H3z"/><path d="M12 10v4.5M12 17.2v.3"/>',
    "event": '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
    "gavel": '<path d="M4 20h10M14.5 5.5l4 4M9.5 10.5l4 4M12 8l4 4M7 13l3 3"/>',
    "shield": '<path d="M12 3 5 6v6c0 4.2 3 7.6 7 9 4-1.4 7-4.8 7-9V6z"/>',
}


def icon(name: str, size: int = 18) -> str:
    return (f'<svg class="bt-ic" width="{size}" height="{size}" viewBox="0 0 24 24" aria-hidden="true" '
            f'focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" '
            f'stroke-linejoin="round">{_IC[name]}</svg>')


def hazard_kind(name: str) -> str:
    n = name.lower()
    if re.search(r"hurricane|typhoon|cyclone|tropical|disturbance|invest|depression", n):
        return "cyclone"
    if re.search(r"snow|winter|ice\b|freez|blizzard|mixed precip", n):
        return "snow"
    if re.search(r"thunder|severe|tornado", n):
        return "storm"
    if re.search(r"rain|flood", n):
        return "rain"
    if re.search(r"fire", n):
        return "fire"
    return "alert"


# ---------------------------------------------------------------- highlights
_DASH = re.compile(r"\s*[\u2013\u2014]\s*|\s+-\s+")
_BASIN = re.compile(r"^((?:[A-Z][a-z]+ )*(?:and [A-Z][a-z]+ )?(?:Pacific|Atlantic)):\s*(.+)$")


def split_entry(entry: dict) -> tuple[str, str]:
    """A highlight as a name and where it is: "Heavy Snow - Pacific Northwest"
    becomes ("Heavy Snow", "Pacific Northwest"). The words are the briefing's;
    only its dashes become a line break."""
    parts = [p for p in _DASH.split(entry.get("text", "")) if p]
    name = parts[0] if parts else ""
    area = ", ".join(parts[1:])
    group = entry.get("group", "")
    if group.startswith("Tropical Activity"):
        basin = group[len("Tropical Activity"):].lstrip(", ")
        m = _BASIN.match(name)
        if m and not basin:
            basin, name = m.group(1), m.group(2)
        area = ", ".join(p for p in (basin, area) if p)
    if entry.get("details"):
        area = "; ".join([p for p in [area] if p] + entry["details"])
    return name, area


def entries(hl: dict, *keys: str) -> list[dict]:
    out = []
    for k in keys:
        out.extend((hl.get("sections", {}).get(k) or {}).get("entries", []))
    return out


def page_links(row: dict, entry: dict) -> str:
    pages = [entry.get("page")]
    if entry.get("detail_page") and entry.get("detail_page") != entry.get("page"):
        pages.append(entry["detail_page"])
    links = "".join(
        f'<a class="bt-pg" href="{e(pdf_url(row))}#page={int(p)}">p.&nbsp;{int(p)}'
        f'<span class="bt-sr"> of the {e(fmt_date_short(row["date"]))} PDF</span></a>'
        for p in pages if p
    )
    return f'<span class="bt-pgs">{links}</span>'


def hl_item(row: dict, entry: dict, kind: str) -> str:
    name, area = split_entry(entry)
    return (f'<li class="bt-item"><span class="bt-badge bt-{kind}">{icon(kind)}</span>'
            f'<span class="bt-what"><b>{e(name)}</b>{f"<small>{e(area)}</small>" if area else ""}</span>'
            f'{page_links(row, entry)}</li>')


def banner_line(hl: dict | None) -> str:
    if not hl:
        return ("This issue is shown as FEMA published it. Highlights appear here only when the "
                "issue's own text can be read.")
    hz = [split_entry(x)[0] for x in entries(hl, "hazards")
          if not re.match(r"(disturbance|invest)\b", x.get("text", ""), re.I)]
    new = [split_entry(x)[0] for x in entries(hl, "incidents")]
    parts = []
    if hz:
        more = len(hz) - 4
        parts.append("Monitoring " + series(hz[:4] if more <= 0 else hz[:4] + [f"{more} more"]) + ".")
    if new:
        parts.append("New incidents and operations: " + series(new[:3]) + ".")
    return " ".join(parts) or "The operations page lists no new incidents or hazards."


def highlights_html(row: dict, hl: dict | None) -> str:
    """The highlights grid for one issue, or nothing when the issue has none."""
    if not hl:
        return ""
    short = fmt_date_short(row["date"])
    left = ""
    hz_sec = hl.get("sections", {}).get("hazards")
    if hz_sec is not None:
        hz = hz_sec.get("entries", [])
        if hz:
            first = "".join(hl_item(row, x, hazard_kind(split_entry(x)[0])) for x in hz[:HAZARDS_FIRST])
            rest = hz[HAZARDS_FIRST:]
            more = ""
            if rest:
                more = (f'<details class="bt-more"><summary>Show {len(rest)} more</summary>'
                        f'<ul class="bt-items">{"".join(hl_item(row, x, hazard_kind(split_entry(x)[0])) for x in rest)}</ul></details>')
            body = f'<ul class="bt-items">{first}</ul>{more}'
        else:
            body = '<p class="bt-none">No hazards listed in this issue.</p>'
        left = (f'<section class="bt-panel" aria-labelledby="hz-h"><div class="bt-bar bt-phead">'
                f'<h2 id="hz-h">Hazards to Watch</h2><span class="bt-small">From the {e(short)} issue</span></div>'
                f'{body}</section>')

    blocks = []
    inc = entries(hl, "incidents", "events")
    secs = hl.get("sections", {})
    if inc or "incidents" in secs or "events" in secs:
        body = ('<ul class="bt-items">' + "".join(hl_item(row, x, "event") for x in inc) + "</ul>") if inc \
            else '<p class="bt-none">No new incidents, operations or events listed.</p>'
        blocks.append(f'<div class="bt-block"><h3>New Incidents and Events</h3>{body}</div>')
    if "declarations" in secs:
        dec = entries(hl, "declarations")
        body = ('<ul class="bt-items">' + "".join(hl_item(row, x, "gavel") for x in dec) + "</ul>") if dec \
            else '<p class="bt-none">No new declaration activity listed.</p>'
        blocks.append(f'<div class="bt-block"><h3>Declaration Activity</h3>{body}'
                      f'<a class="bt-link" href="/declaration-tracker.html">Track declaration requests {icon("arrow", 16)}</a></div>')
    ready = hl.get("readiness") or []
    if ready:
        pg = ready[0].get("page")
        rows = "".join(f'<div><dt>{e(r["unit"])}</dt><dd>{e(r["status"])}</dd></div>' for r in ready)
        link = (f'<a class="bt-pg" href="{e(pdf_url(row))}#page={int(pg)}">p.&nbsp;{int(pg)}'
                f'<span class="bt-sr"> of the {e(short)} PDF</span></a>') if pg else ""
        blocks.append(f'<div class="bt-block"><div class="bt-bar"><h3>National Readiness</h3>'
                      f'<span class="bt-pgs">{link}</span></div><dl class="bt-ready">{rows}</dl></div>')
    right = ""
    if blocks:
        right = (f'<section class="bt-panel" aria-labelledby="ops-h"><div class="bt-bar bt-phead">'
                 f'<h2 id="ops-h">Operations</h2><span class="bt-small">From the {e(short)} issue</span></div>'
                 f'{"".join(blocks)}</section>')
    if not left and not right:
        return ""
    return (f'<div class="bt-grid{"" if left and right else " bt-one"}">{left}{right}</div>'
            f'<p class="bt-note">Highlights are copied from the text of the {e(fmt_date_long(row["date"]))} issue. '
            f'Each page number opens the PDF at that page.</p>')


# ---------------------------------------------------------------- page parts
CSS = """
:root{
  color-scheme:light;
  --paper:#f6f1e7;--panel:#fffdf7;--panel-2:#f9f5ec;
  --ink:#1d1813;--ink-2:#5b5346;--ink-3:#6b6357;
  --rule:#e0d8c5;--rule-2:#cfc6b0;
  --accent:#004c53;--accent-2:#0a6b73;--accent-soft:#dcece7;
  --rust:#ae4928;
  --serif:'Fraunces',Georgia,serif;--sans:'Public Sans',-apple-system,BlinkMacSystemFont,sans-serif;
  --radius:13px;
}
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0;}
body{background:var(--paper);color:var(--ink);font-family:var(--sans);font-size:16px;line-height:1.55;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility;font-variant-numeric:tabular-nums;}
::selection{background:var(--accent);color:#fff;}
a{color:var(--accent);}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px;}
.bt-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;}
[hidden]{display:none!important;}
.bt-ic{flex:none;}

.bt-wrap{max-width:1288px;margin:0 auto;padding:28px 24px 36px;}
.bt-bar{display:flex;align-items:center;justify-content:space-between;gap:8px 16px;flex-wrap:wrap;}
.bt-label{display:flex;align-items:center;gap:8px;font-size:12px;font-weight:700;letter-spacing:.11em;text-transform:uppercase;color:var(--accent);}
.bt-title{margin-bottom:18px;}
.bt-title h1{font-family:var(--serif);font-weight:500;font-size:clamp(30px,3.2vw,44px);line-height:1.1;letter-spacing:-.03em;margin-top:6px;}
.bt-link{display:inline-flex;align-items:center;gap:6px;min-height:44px;font-size:14px;font-weight:600;color:var(--accent);text-decoration:none;}
.bt-link:hover{text-decoration:underline;text-underline-offset:3px;}
.bt-small{font-size:13px;color:var(--ink-3);}

.bt-banner{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:20px 28px;align-items:center;background:var(--accent);color:#fffdf4;border-radius:var(--radius);padding:24px 28px;}
.bt-banner .bt-label{color:#cae8dc;}
.bt-banner h2{font-family:var(--serif);font-weight:500;font-size:clamp(26px,2.6vw,36px);line-height:1.15;letter-spacing:-.03em;margin:6px 0 8px;color:#fffdf4;}
.bt-banner p{color:#e3f0e9;max-width:72ch;font-size:15px;}
.bt-banner .bt-meta{margin-top:8px;font-size:13px;color:#cae8dc;}
.bt-banner :focus-visible{outline-color:#fffdf7;}
.bt-actions{display:flex;flex-direction:column;align-items:stretch;gap:8px;}
.bt-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:46px;padding:10px 18px;border-radius:8px;font-weight:600;font-size:15px;text-decoration:none;border:1px solid transparent;cursor:pointer;font-family:inherit;}
.bt-btn.primary{background:#fffaf0;color:var(--accent);}
.bt-btn.primary:hover{background:#fff;}
.bt-btn.ghost{background:transparent;color:#fffdf4;border-color:rgba(255,253,244,.5);}
.bt-btn.ghost:hover{border-color:#fffdf4;}
.bt-btn.plain{background:var(--panel);color:var(--accent);border-color:var(--rule-2);min-height:44px;font-size:14px;}
.bt-btn.plain:hover{border-color:var(--accent);}
.bt-issuenav{display:flex;justify-content:space-between;gap:12px;margin:8px 0 0;}
.bt-issuenav a{display:inline-flex;align-items:center;gap:6px;min-height:44px;font-size:14px;font-weight:600;color:var(--accent);text-decoration:none;}
.bt-issuenav a:hover{text-decoration:underline;text-underline-offset:3px;}

.bt-grid{display:grid;grid-template-columns:minmax(0,1.55fr) minmax(0,1fr);gap:16px;margin-top:16px;}
.bt-grid.bt-one{grid-template-columns:minmax(0,1fr);}
.bt-panel{background:var(--panel);border:1px solid var(--rule);border-radius:var(--radius);padding:20px 22px;min-width:0;}
.bt-panel h2{font-family:var(--serif);font-weight:500;font-size:23px;line-height:1.2;letter-spacing:-.02em;}
.bt-phead{margin-bottom:6px;}
.bt-block+.bt-block{margin-top:16px;padding-top:14px;border-top:1px solid var(--rule);}
.bt-block h3{font-size:14px;font-weight:700;letter-spacing:.02em;color:var(--ink-2);}
.bt-items{list-style:none;}
.bt-item{display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--rule);}
.bt-item:last-child{border-bottom:0;}
.bt-what{flex:1;min-width:0;}
.bt-what b{display:block;font-weight:600;font-size:15px;line-height:1.35;}
.bt-what small{display:block;font-size:13px;color:var(--ink-3);line-height:1.4;margin-top:2px;}
.bt-badge{width:38px;height:38px;flex:none;display:grid;place-items:center;border-radius:10px;background:#e0ecea;color:#005962;}
.bt-storm,.bt-fire{background:#faebc9;color:#7a4a02;}
.bt-rain{background:#e3eef9;color:#234f72;}
.bt-cyclone{background:#efe9fb;color:#52397a;}
.bt-snow{background:#e8f0f4;color:#2d4f62;}
.bt-gavel,.bt-event{background:#efe8dc;color:#5b4a2e;}
.bt-pgs{display:flex;gap:4px;flex:none;}
.bt-pg{display:inline-flex;align-items:center;justify-content:center;min-width:44px;min-height:44px;padding:0 6px;border-radius:8px;font-size:13px;font-weight:600;color:var(--accent);text-decoration:underline;text-underline-offset:3px;}
.bt-pg:hover{background:var(--accent-soft);}
.bt-none{font-size:14px;color:var(--ink-3);padding:8px 0;}
.bt-ready{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:4px 14px;font-size:14px;margin-top:6px;}
.bt-ready div{display:contents;}
.bt-ready dt{font-weight:600;}
.bt-ready dd{color:var(--ink-2);}
.bt-more{margin-top:4px;}
.bt-more summary{display:inline-flex;align-items:center;min-height:44px;cursor:pointer;font-size:14px;font-weight:600;color:var(--accent);}
.bt-note{margin:10px 2px 0;font-size:13px;color:var(--ink-3);}

.bt-archive{margin-top:18px;}
.bt-jump{display:flex;align-items:center;gap:8px;font-size:14px;}
.bt-jump label{font-weight:600;color:var(--ink-2);}
.bt-jump select{-webkit-appearance:none;appearance:none;min-height:44px;padding:0 36px 0 12px;border:1px solid var(--rule-2);border-radius:8px;background:#fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23004c53' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") no-repeat right 11px center/16px 16px;color:var(--ink);font:inherit;font-size:15px;max-width:100%;cursor:pointer;}
.bt-jump select:hover{border-color:var(--accent);}
.bt-rows{list-style:none;margin-top:8px;border-top:1px solid var(--rule);}
.bt-row{display:flex;align-items:center;gap:6px 14px;border-bottom:1px solid var(--rule);}
.bt-rowlink{flex:1;display:flex;align-items:center;flex-wrap:wrap;gap:2px 14px;min-height:48px;padding:6px 4px;text-decoration:none;color:var(--ink);min-width:0;}
.bt-rowlink:hover b{text-decoration:underline;text-underline-offset:3px;}
.bt-rowlink b{font-weight:600;min-width:118px;}
.bt-dow{color:var(--ink-3);font-size:14px;min-width:90px;}
.bt-tag{font-size:12px;font-weight:600;color:var(--accent);}
.bt-tag.pdf{color:var(--ink-3);}
.bt-row[aria-current] .bt-rowlink b{color:var(--accent);}
.bt-row .bt-pdf{display:inline-flex;align-items:center;gap:5px;min-height:44px;padding:0 8px;font-size:14px;font-weight:600;color:var(--accent);text-decoration:underline;text-underline-offset:3px;}
.bt-months{margin-top:14px;}
.bt-months h3{font-size:14px;font-weight:700;color:var(--ink-2);margin-bottom:6px;}
.bt-months ul{list-style:none;display:flex;flex-wrap:wrap;gap:8px;}
.bt-months a{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 14px;border:1px solid var(--rule-2);border-radius:999px;background:var(--panel);font-size:14px;font-weight:600;color:var(--accent);text-decoration:none;}
.bt-months a:hover{border-color:var(--accent);}
.bt-months a span{color:var(--ink-3);font-weight:500;}

.bt-bottom{margin-top:18px;font-size:13px;color:var(--ink-3);}

footer{border-top:1px solid var(--rule);padding:32px 0 48px;}
.foot{max-width:1288px;margin:0 auto;padding:0 24px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:18px;font-size:12px;color:var(--ink-3);line-height:1.7;}
.foot a{color:var(--accent);text-decoration:underline;text-underline-offset:2px;display:inline-block;min-height:24px;line-height:24px;}
.foot a:hover{text-decoration-thickness:2px;}
.foot .disc{max-width:62ch;}

@media(max-width:760px){
  .bt-banner{grid-template-columns:minmax(0,1fr);padding:20px;}
  .bt-actions{flex-direction:row;flex-wrap:wrap;}
  .bt-grid{grid-template-columns:minmax(0,1fr);}
  .bt-dow{display:none;}
  .bt-archive>.bt-bar{display:block;}
  .bt-jump{display:grid;grid-template-columns:minmax(0,1fr) auto;margin:10px 0 4px;}
  .bt-jump label{grid-column:1/-1;}
  .bt-jump select{width:100%;}
}
@media(max-width:600px){
  .bt-wrap{padding:20px 16px 28px;}
  .foot{padding:0 16px;}
  .bt-panel{padding:16px;}
  .bt-banner h2{font-size:27px;}
  .bt-rowlink b{min-width:0;}
  .bt-item{gap:10px;}
  .bt-badge{width:32px;height:32px;}
  .bt-actions .bt-btn{flex:1 1 auto;}
}
@media print{
  .bt-jump,.bt-issuenav{display:none!important;}
  .bt-banner{background:none;color:var(--ink);border:1px solid var(--rule);}
  .bt-banner h2,.bt-banner p,.bt-banner .bt-label,.bt-banner .bt-meta{color:var(--ink);}
}
"""


FOOTER = """<footer>
  <div class="foot">
    <div class="disc">FEMA distributes the Daily Operations Briefing through GovDelivery. This archive preserves each captured PDF as-is. The unofficial <a href="/declaration-tracker.html">Declaration Tracker</a> reads the declaration requests table out of these PDFs.</div>
    <div style="text-align:right;">DisasterData.IO is part of <a href="https://www.compliaid.com" target="_blank" rel="noopener">CompliAid</a><br><a href="/">Back to Disaster Data</a></div>
  </div>
</footer>"""


JUMP_SCRIPT = """<script>
(function () {
  var form = document.getElementById("bt-jump");
  if (!form) { return; }
  var pick = document.getElementById("bt-jump-date");
  form.hidden = false;
  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    if (/^\\d{4}-\\d{2}-\\d{2}$/.test(pick.value)) { location.href = "/ops-briefings/" + pick.value + ".html"; }
  });
})();
</script>"""


def page_shell(title: str, body: str, description: str = "", path: str = "/ops-briefings/", script: str = "") -> str:
    url = SITE + path
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="color-scheme" content="light">
<title>Disaster Data | {e(title)}</title>
<meta name="description" content="{e(description)}">
<link rel="canonical" href="{e(url)}">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(description)}">
<meta property="og:type" content="website">
<meta property="og:url" content="{e(url)}">
<meta name="twitter:card" content="summary">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,300;9..144,400;9..144,500;9..144,600;9..144,700&family=Public+Sans:wght@300;400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/ops-briefings/ops-briefings.css">
</head>
<body>
<script src="/nav.js"></script>
<main class="bt-wrap" id="main">
{body}
</main>
{FOOTER}
{script}
</body>
</html>
"""


def title_block(h1: str, label: str = "FEMA National Watch Center") -> str:
    return (f'<header class="bt-title"><div class="bt-bar"><p class="bt-label">{icon("radio")}{e(label)}</p>'
            f'<a class="bt-link" href="{SUBSCRIBE_URL}" target="_blank" rel="noopener">Subscribe via FEMA {icon("out", 15)}'
            f'<span class="bt-sr">(opens FEMA\'s sign-up page)</span></a></div><h1>{e(h1)}</h1></header>')


def issue_section(row: dict, hl: dict | None, latest: bool, prev_row: dict | None, next_row: dict | None) -> str:
    """The banner for one issue: its date, issue time, what it covers and the
    PDF. Then its highlights, when it has any."""
    label = "Latest issue" if latest else "Archived issue"
    if hl and hl.get("issue_time"):
        label += " · " + hl["issue_time"]
    meta = []
    captured = (row.get("archived_at") or "")[:10]
    if re.match(r"\d{4}-\d{2}-\d{2}$", captured):
        meta.append("Captured " + fmt_date_short(captured))
    if hl and hl.get("pages"):
        meta.append(f'{hl["pages"]} pages')
    nav = []
    if prev_row:
        nav.append(f'<a href="{page_url(prev_row)}" rel="prev">{icon("back", 16)}'
                   f'<span class="bt-sr">Previous issue, </span>{e(fmt_date_short(prev_row["date"]))}</a>')
    else:
        nav.append("<span></span>")
    if next_row:
        nav.append(f'<a href="{page_url(next_row)}" rel="next"><span class="bt-sr">Next issue, </span>'
                   f'{e(fmt_date_short(next_row["date"]))}{icon("arrow", 16)}</a>')
    return f"""<section class="bt-banner" aria-labelledby="issue-h">
  <div>
    <p class="bt-label">{e(label)}</p>
    <h2 id="issue-h">{e(fmt_date_full(row["date"]))}</h2>
    <p>{e(banner_line(hl))}</p>
    {f'<p class="bt-meta">{e(" · ".join(meta))}</p>' if meta else ""}
  </div>
  <div class="bt-actions">
    <a class="bt-btn primary" href="{e(pdf_url(row))}">{icon("file")}Open the FEMA PDF</a>
  </div>
</section>
<nav class="bt-issuenav" aria-label="Other issues">{"".join(nav)}</nav>
{highlights_html(row, hl)}"""


def row_item(row: dict, hl: dict | None, current: str | None) -> str:
    on = row["date"] == current
    tag = '<span class="bt-tag">Highlights</span>' if hl else '<span class="bt-tag pdf">PDF only</span>'
    viewing = '<span class="bt-tag">Viewing</span>' if on else ""
    cur = ' aria-current="page"' if on else ""
    return (f'<li class="bt-row"{cur}>'
            f'<a class="bt-rowlink" href="{page_url(row)}"><b>{e(fmt_date_short(row["date"]))}</b>'
            f'<span class="bt-dow">{e(fmt_weekday(row["date"]))}</span>{viewing or tag}</a>'
            f'<a class="bt-pdf" href="{e(pdf_url(row))}">PDF<span class="bt-sr"> for {e(fmt_date_short(row["date"]))}</span></a></li>')


def jump_form(rows_desc: list[dict], current: str | None) -> str:
    groups = defaultdict(list)
    for r in rows_desc:
        groups[r["date"][:7]].append(r)
    opts = []
    for mk in sorted(groups, reverse=True):
        inner = "".join(
            f'<option value="{e(r["date"])}"{" selected" if r["date"] == current else ""}>{e(fmt_date_short(r["date"]))}</option>'
            for r in groups[mk])
        opts.append(f'<optgroup label="{e(fmt_month_long(mk))}">{inner}</optgroup>')
    return (f'<form class="bt-jump" id="bt-jump" hidden><label for="bt-jump-date">Go to an issue</label>'
            f'<select id="bt-jump-date">{"".join(opts)}</select>'
            f'<button class="bt-btn plain" type="submit">Open</button></form>')


def month_links(by_month: dict) -> str:
    items = "".join(
        f'<li><a href="/ops-briefings/archive/{mk}.html">{e(fmt_month_long(mk))} <span>{len(by_month[mk])}</span></a></li>'
        for mk in sorted(by_month, reverse=True))
    return (f'<div class="bt-months"><h3>By Month</h3><ul>{items}</ul>'
            f'<a class="bt-link" href="/ops-briefings/archive/">Full archive {icon("arrow", 16)}</a></div>')


def archive_panel(rows: list[dict], hls: dict, current: str | None) -> str:
    rows_desc = list(reversed(rows))
    latest = rows_desc[:LAST_N_DAYS_SHOWN]
    first = "".join(row_item(r, hls.get(r["date"]), current) for r in latest[:SHOW_FIRST])
    rest = latest[SHOW_FIRST:]
    more = ""
    if rest:
        more = (f'<details class="bt-more"><summary>Show {len(rest)} more issues</summary>'
                f'<ol class="bt-rows">{"".join(row_item(r, hls.get(r["date"]), current) for r in rest)}</ol></details>')
    by_month = defaultdict(list)
    for r in rows:
        by_month[r["date"][:7]].append(r)
    return f"""<section class="bt-panel bt-archive" id="archive" aria-labelledby="archive-h">
  <div class="bt-bar"><h2 id="archive-h">Briefing Archive</h2>{jump_form(rows_desc, current)}</div>
  <p class="bt-small">The latest {len(latest)} issues, newest first.</p>
  <ol class="bt-rows">{first}</ol>
  {more}
  {month_links(by_month)}
</section>"""


def bottom_bar() -> str:
    return (f'<div class="bt-bar bt-bottom"><span>An independent archive by DisasterData.IO. '
            f'Not affiliated with FEMA.</span>'
            f'<a class="bt-link" href="/declaration-tracker.html">Declaration Tracker {icon("arrow", 16)}</a></div>')


# ---------------------------------------------------------------- pages
def _highlights(rows: list[dict]) -> dict:
    """Highlights for each issue that has them. Any failure here leaves the
    pages with their PDFs alone; it never stops the pages."""
    if not rows:
        return {}
    try:
        import briefing_highlights

        briefing_highlights.BRIEF_DIR = HISTORY_CSV.parent
        briefing_highlights.CACHE_PATH = HISTORY_CSV.parent / "briefing-highlights.json"
        return briefing_highlights.highlights_for(rows)
    except Exception as exc:  # noqa: BLE001
        print(f"WARNING: briefing highlights not read: {type(exc).__name__}: {exc}")
        return {}


def build_index(rows: list[dict], hls: dict | None = None) -> None:
    hls = hls or {}
    if not rows:
        body = (title_block("Daily Operations Briefing") +
                '<section class="bt-panel"><p>No briefings archived yet.</p></section>' + bottom_bar())
        (SITE_DIR / "index.html").write_text(
            page_shell("FEMA Daily Operations Briefing", body,
                       "FEMA's Daily Operations Briefing, archived by DisasterData.IO."),
            encoding="utf-8")
        return
    latest = rows[-1]
    prev_row = rows[-2] if len(rows) > 1 else None
    body = (title_block("Daily Operations Briefing")
            + issue_section(latest, hls.get(latest["date"]), True, prev_row, None)
            + archive_panel(rows, hls, None)
            + bottom_bar())
    (SITE_DIR / "index.html").write_text(
        page_shell(
            "FEMA Daily Operations Briefing",
            body,
            "The latest FEMA Daily Operations Briefing and every captured issue since July 2026, "
            "archived by DisasterData.IO, with highlights taken from each issue's own text.",
            "/ops-briefings/",
            JUMP_SCRIPT,
        ),
        encoding="utf-8",
    )


def build_day_pages(rows: list[dict], hls: dict | None = None) -> None:
    hls = hls or {}
    for i, row in enumerate(rows):
        prev_row = rows[i - 1] if i > 0 else None
        next_row = rows[i + 1] if i < len(rows) - 1 else None
        body = (title_block("Daily Operations Briefing")
                + issue_section(row, hls.get(row["date"]), next_row is None, prev_row, next_row)
                + archive_panel(rows, hls, row["date"])
                + bottom_bar())
        (SITE_DIR / f'{row["date"]}.html').write_text(
            page_shell(
                f'FEMA Daily Ops Briefing, {fmt_date_long(row["date"])}',
                body,
                f'FEMA\'s Daily Operations Briefing for {fmt_date_long(row["date"])}, archived by DisasterData.IO.',
                page_url(row),
                JUMP_SCRIPT,
            ),
            encoding="utf-8",
        )


def build_archive_hub(rows: list[dict], hls: dict | None = None) -> None:
    hls = hls or {}
    by_month = defaultdict(list)
    for row in rows:
        by_month[row["date"][:7]].append(row)
    month_keys_desc = sorted(by_month.keys(), reverse=True)

    items = "".join(
        f'<li class="bt-row"><a class="bt-rowlink" href="/ops-briefings/archive/{mk}.html"><b>{e(fmt_month_long(mk))}</b>'
        f'<span class="bt-tag pdf">{len(by_month[mk])} issue{"" if len(by_month[mk]) == 1 else "s"}</span></a></li>'
        for mk in month_keys_desc)
    body = (title_block("Briefing Archive")
            + f'<section class="bt-panel" aria-labelledby="months-h"><div class="bt-bar"><h2 id="months-h">Every Month on Record</h2>'
            + (f'<a class="bt-link" href="/ops-briefings/">{icon("back", 16)}Latest issue</a>' if rows else "")
            + f'</div><ol class="bt-rows">{items}</ol>'
            + ("" if rows else '<p class="bt-none">No briefings archived yet.</p>')
            + "</section>" + bottom_bar())
    ARCHIVE_HUB_DIR.mkdir(parents=True, exist_ok=True)
    (ARCHIVE_HUB_DIR / "index.html").write_text(
        page_shell("Full FEMA Ops Briefing Archive", body,
                   "Every FEMA Daily Operations Briefing captured by DisasterData.IO, by month.",
                   "/ops-briefings/archive/"),
        encoding="utf-8",
    )

    for k, mk in enumerate(month_keys_desc):
        month_rows = sorted(by_month[mk], key=lambda r: r["date"], reverse=True)
        newer = month_keys_desc[k - 1] if k > 0 else None
        older = month_keys_desc[k + 1] if k + 1 < len(month_keys_desc) else None
        nav = (
            (f'<a href="/ops-briefings/archive/{older}.html" rel="prev">{icon("back", 16)}'
             f'{e(fmt_month_long(older))}</a>' if older else "<span></span>")
            + (f'<a href="/ops-briefings/archive/{newer}.html" rel="next">{e(fmt_month_long(newer))}'
               f'{icon("arrow", 16)}</a>' if newer else "")
        )
        items = "".join(row_item(r, hls.get(r["date"]), None) for r in month_rows)
        body = (title_block(fmt_month_long(mk), "Briefing Archive")
                + f'<section class="bt-panel" aria-labelledby="month-h"><div class="bt-bar">'
                + f'<h2 id="month-h">{len(month_rows)} Issue{"" if len(month_rows) == 1 else "s"}</h2>'
                + f'<a class="bt-link" href="/ops-briefings/archive/">Every month {icon("arrow", 16)}</a></div>'
                + f'<ol class="bt-rows">{items}</ol></section>'
                + f'<nav class="bt-issuenav" aria-label="Other months">{nav}</nav>'
                + bottom_bar())
        (ARCHIVE_HUB_DIR / f"{mk}.html").write_text(
            page_shell(f"FEMA Ops Briefings, {fmt_month_long(mk)}", body,
                       f"Every FEMA Daily Operations Briefing captured in {fmt_month_long(mk)}.",
                       f"/ops-briefings/archive/{mk}.html"),
            encoding="utf-8",
        )


def build_sitemap(rows: list[dict]) -> None:
    """ops-briefings/sitemap.xml: the briefing pages and the Declaration
    Tracker. These change every morning, so they get their own sitemap from
    this daily job; robots.txt points search engines at it alongside the
    weekly sitemap.xml. A day page's lastmod is its briefing date, since an
    archived issue does not change after it is captured."""
    latest = max((r["date"] for r in rows), default=datetime.now().strftime("%Y-%m-%d"))
    tracker_date = latest
    try:
        import json
        led = json.loads((OUT_ROOT / "ops-briefings" / "declaration-tracker.json").read_text(encoding="utf-8"))
        if re.match(r"^\d{4}-\d{2}-\d{2}$", str(led.get("as_of", ""))):
            tracker_date = led["as_of"]
    except Exception:  # noqa: BLE001
        pass
    months = sorted({r["date"][:7] for r in rows})
    urls = [("/ops-briefings/", latest), ("/declaration-tracker.html", tracker_date),
            ("/ops-briefings/archive/", latest)]
    urls += [(f"/ops-briefings/archive/{mk}.html",
              max(r["date"] for r in rows if r["date"].startswith(mk))) for mk in months]
    urls += [(page_url(r), r["date"]) for r in sorted(rows, key=lambda r: r["date"], reverse=True)]
    body = "".join(f"<url><loc>{e(SITE + u)}</loc><lastmod>{lm}</lastmod></url>" for u, lm in urls)
    (SITE_DIR / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>'
        f'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{body}</urlset>\n',
        encoding="utf-8",
    )


def build_tracker_static() -> None:
    """Writes the Tracker's corrected request file and puts its figures and
    waiting list into declaration-tracker.html, so the page reads the same
    with or without JavaScript and matches the file it offers for download.
    The work is in scripts/build_tracker_static.js, which applies the same
    tracker-requests.js corrections the page applies in the browser."""
    import shutil
    import subprocess

    node = shutil.which("node")
    if not node:
        print("WARNING: node not found; Tracker static figures not updated.")
        return
    script = Path(__file__).with_name("build_tracker_static.js")
    res = subprocess.run([node, str(script)], capture_output=True, text=True, timeout=120)
    print(res.stdout.strip())
    if res.returncode != 0:
        print(f"WARNING: Tracker static figures not updated: {res.stderr.strip()}")


def main() -> int:
    rows = load_history()

    SITE_DIR.mkdir(parents=True, exist_ok=True)
    (SITE_DIR / "ops-briefings.css").write_text(CSS, encoding="utf-8")

    hls = _highlights(rows)
    build_index(rows, hls)
    build_day_pages(rows, hls)
    build_archive_hub(rows, hls)

    print(f"Built {len(rows)} day page(s), index, and archive hub ({len(hls)} with highlights).")

    # The Declaration Tracker rides along in this daily job. A failure there
    # must never stop a briefing from being archived, so it is reported and
    # the job carries on.
    try:
        import declaration_tracker

        declaration_tracker.main()
    except Exception as exc:  # noqa: BLE001
        print(f"WARNING: Declaration Tracker not updated: {type(exc).__name__}: {exc}")
    try:
        build_tracker_static()
    except Exception as exc:  # noqa: BLE001
        print(f"WARNING: Tracker static figures not updated: {type(exc).__name__}: {exc}")
    try:
        build_sitemap(rows)
    except Exception as exc:  # noqa: BLE001
        print(f"WARNING: briefing sitemap not updated: {type(exc).__name__}: {exc}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
