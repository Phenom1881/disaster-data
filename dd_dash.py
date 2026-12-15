"""
dd_dash.py - shared building blocks for the Disaster Data dashboards.

The three dashboard levels share one design and one set of parts:

    region  states/<state>.html          gen_state_pages.py
    county  states/<state>/<place>.html  gen-jurisdiction-pages.py
    storm   disaster.html?event=<id>     disaster.html (client side)

The look lives in /dash.css and the live parts in /dash-live.js, both static
files at the site root, so a design fix is one file, not 3,700 pages. This
module writes the HTML those files expect. Standard library only.

Rules every part keeps (Section 508 and the site's own copy rules):
  - no em or en dashes in any text;
  - every control is at least 44px tall and has a visible label;
  - a status is always said in words, never by color alone;
  - a live value says where it came from, and a failed check never reads
    as "all clear";
  - headings run in order: h1 page, h2 section, h3 card, h4 inside a card.
"""
import hashlib
import html
import json
import os
import re

SITE = "https://disasterdata.io"
_ROOT = os.path.dirname(os.path.abspath(__file__))

e = html.escape


def attr(v):
    return html.escape("" if v is None else str(v), quote=True)


# ---------------------------------------------------------------- titles
# Headings read like book titles: every word starts with a capital except
# articles, coordinating conjunctions and prepositions of three letters or
# fewer, which stay lowercase unless they open or close the title or follow
# a colon ("Declarations by State", "Who and What Is at Risk"). storm.js
# carries the same rules for the headings it builds in the browser.
_TC_MINOR = frozenset("a an the and but or nor for as at by in of off on per to via vs vs. v.".split())
_TC_KEEP = {"covid-19": "COVID-19", "covid": "COVID", "czu": "CZU", "u.s.": "U.S.", "fema": "FEMA",
            "ii": "II", "iii": "III", "iv": "IV", "dc": "DC", "d.c.": "D.C."}
_TC_WORD = re.compile(r"^([(\[\"'“‘]*)(.*?)([)\]\"'”’.,;:!?]*)$")
_TC_BREAK = re.compile(r"[:|—?!]$")


def _tc_cap(word):
    for i, ch in enumerate(word):
        if ch.isalpha():
            return word[:i] + ch.upper() + word[i + 1:]
    return word


def title_case(text, from_caps=None):
    """Book-title capitals for a heading. Words that already carry capitals
    past their first letter (FEMA, FY2026, OpenFEMA, DeKalb) are left alone.
    An all-capitals input, like FEMA's declaration titles, is lowered first,
    keeping a few known acronyms: "SEVERE STORMS AND FLOODING" becomes
    "Severe Storms and Flooding"."""
    text = (text or "").strip()
    if not text:
        return text
    if from_caps is None:
        from_caps = text.isupper() and (" " in text or len(text) > 4)
    parts = re.split(r"(\s+)", text)
    words = [i for i, p in enumerate(parts) if p and not p.isspace()]
    start = True
    for n, i in enumerate(words):
        tok = parts[i]
        lead, core, trail = _TC_WORD.match(tok).groups()
        if not core:
            start = start or bool(_TC_BREAK.search(tok))
            continue
        if from_caps:
            core = _TC_KEEP.get(core.lower(), core.lower())
        pieces = re.split(r"([\-/])", core)
        last = n == len(words) - 1
        built = []
        for k, piece in enumerate(pieces):
            if piece in ("-", "/", ""):
                built.append(piece)
            elif piece in _TC_KEEP.values() or any(c.isupper() for c in piece[1:]) or not piece[0].isalpha():
                built.append(piece)
            elif piece.lower() in _TC_MINOR and not ((start and k == 0) or (last and k == len(pieces) - 1)):
                built.append(piece.lower())
            else:
                built.append(_tc_cap(piece))
        parts[i] = lead + "".join(built) + trail
        start = bool(_TC_BREAK.search(trail)) or tok in ("—", "|")
    return "".join(parts)


# ---------------------------------------------------------------- assets
def _asset_version(name):
    """Short content hash for cache busting: /dash.css?v=abc123."""
    try:
        with open(os.path.join(_ROOT, name), "rb") as fh:
            return hashlib.sha1(fh.read()).hexdigest()[:10]
    except OSError:
        return "1"


CSS_HREF = "/dash.css?v=" + _asset_version("dash.css")
LIVE_SRC = "/dash-live.js?v=" + _asset_version("dash-live.js")
STORM_SRC = "/storm.js?v=" + _asset_version("storm.js")

FONTS = (
    '<link rel="preconnect" href="https://fonts.googleapis.com">'
    '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
    '<link href="https://fonts.googleapis.com/css2?'
    'family=Fraunces:opsz,wght@9..144,400;9..144,600'
    '&family=Public+Sans:wght@400;500;600;700'
    '&display=swap" rel="stylesheet">'
)

LEAFLET_CSS = '<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">'
LEAFLET_JS = (
    '<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" defer></script>'
    '<script src="https://unpkg.com/topojson-client@3" defer></script>'
)


def head_assets(with_map=True):
    return FONTS + (LEAFLET_CSS if with_map else "") + '<link rel="stylesheet" href="%s">' % CSS_HREF


def live_scripts():
    """Leaflet, the county outlines, the locality index (for map clicks and
    the Nearby list), the Tracker rules and the live layer itself."""
    return (
        LEAFLET_JS
        + '<script src="/county-names.js" defer></script>'
        + '<script src="/locality-index.js" defer></script>'
        + '<script src="/tracker-requests.js" defer></script>'
        + '<script src="%s" defer></script>' % LIVE_SRC
    )


def footer_html():
    return (
        '<footer class="d-foot-site"><div class="d-wrap">'
        'Disaster Data &middot; built from FEMA OpenFEMA and other public records, '
        'refreshed weekly &middot; '
        '<a href="https://forms.gle/NZ6bSadoXrKYHjjH8" target="_blank" rel="noopener">'
        'Report a data issue</a> &middot; <a href="/about.html">About and contact</a>'
        '</div></footer>'
        '<!-- Cloudflare Web Analytics -->'
        '<script defer src="https://static.cloudflareinsights.com/beacon.min.js" '
        'data-cf-beacon=\'{"token": "ceea2416f66a424981ba37fcb9440d68"}\'></script>'
        '<!-- End Cloudflare Web Analytics -->'
    )


def storm_shell():
    """disaster.html: the storm level. A small static page; /storm.js builds
    each storm's dashboard from the site's own weekly files. Written by
    gen_state_pages.py on every build, so its asset links stay current."""
    return (
        '<!doctype html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        '<title>Disaster Data | Storm Dashboards</title>'
        '<meta name="description" content="Every federally declared disaster since 2000, state by state: '
        'declarations, the dates from incident to first federal money, and Public Assistance, Individual '
        'Assistance and mitigation money county by county.">'
        '<link rel="canonical" href="%s/disaster.html">'
        '<meta property="og:title" content="Disaster Data: Storm Dashboards">'
        '<meta property="og:type" content="website">'
        '%s</head><body><a class="d-skip" href="#main">Skip to main content</a>'
        '<script src="/nav.js"></script>'
        '<main id="main" class="d-wrap d-main"><p class="d-sr" role="status" id="storm-status"></p>'
        '<div id="app" style="display:flex;flex-direction:column;gap:32px">'
        '<noscript><p class="d-empty">This page needs JavaScript to build each storm\'s dashboard. Every county '
        'dashboard lists the same declarations and money: <a href="/states/">browse by state</a>.</p></noscript>'
        '<p class="d-empty">Loading the storm record.</p></div></main>%s%s'
        '<script src="/county-names.js" defer></script><script src="/locality-index.js" defer></script>'
        '<script src="%s" defer></script></body></html>'
        % (SITE, head_assets(), footer_html(), LEAFLET_JS, STORM_SRC)
    )


# ---------------------------------------------------------------- icons
def icon(name, size=20, color="currentColor", sw=2):
    paths = {
        "grid": '<rect x="4" y="4" width="7" height="7" rx="1.5"></rect><rect x="13" y="4" width="7" height="7" rx="1.5"></rect><rect x="4" y="13" width="7" height="7" rx="1.5"></rect><rect x="13" y="13" width="7" height="7" rx="1.5"></rect>',
        "pin": '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"></path><circle cx="12" cy="9.5" r="2.5"></circle>',
        "waves": '<path d="M3 9c2 0 2-2 4.5-2S10 9 12 9s2-2 4.5-2S19 9 21 9M3 15c2 0 2-2 4.5-2s2.5 2 4.5 2 2-2 4.5-2 2.5 2 4.5 2"></path>',
        "print": '<path d="M7 9V4h10v5M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2"></path><rect x="7" y="14" width="10" height="6" rx="1"></rect>',
        "chev": '<path d="M6 9l6 6 6-6"></path>',
        "gov": '<path d="M4 20h16M6 17V10M10 17V10M14 17V10M18 17V10M3 8l9-5 9 5"></path>',
        "shield": '<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"></path>',
        "flag": '<path d="M5 21V4M5 4h11l-2 4 2 4H5"></path>',
        "money": '<rect x="3" y="6" width="18" height="12" rx="2"></rect><circle cx="12" cy="12" r="2.5"></circle>',
        "clock": '<circle cx="12" cy="12" r="9"></circle><path d="M12 7.5V12l3 2"></path>',
        "cal": '<rect x="4" y="5" width="16" height="15" rx="2"></rect><path d="M8 3v4M16 3v4M4 10h16"></path>',
        "house": '<path d="M4 11l8-7 8 7v9H4z"></path><path d="M10 20v-5h4v5"></path>',
        "wrench": '<path d="M14.5 5.5a4 4 0 0 0-5 5L4 16l4 4 5.5-5.5a4 4 0 0 0 5-5l-2.5 2.5-3-1-1-3z"></path>',
        "check": '<path d="M5 12l4 4 10-10"></path>',
    }
    return ('<svg width="%d" height="%d" viewBox="0 0 24 24" fill="none" stroke="%s" stroke-width="%s" '
            'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">%s</svg>'
            % (size, size, color, sw, paths[name]))


ROW_ICON = {
    "alert": '<svg class="d-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="3" y="3" width="18" height="18" rx="3" fill="#fce9dd" stroke="#9a4119" stroke-width="1.5"></rect><path d="M3 15L15 3M7 21L21 7M3 9L9 3M13 21L21 13" stroke="#c85c2e" stroke-width="2"></path></svg>',
    "river": '<svg class="d-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 4L20 19H4Z" fill="#004c53"></path></svg>',
    "power": '<svg class="d-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M13 2L5 13h6l-1 9 8-12h-6l1-8z" fill="#1d1813"></path></svg>',
    "road": '<svg class="d-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9" fill="#ffffff" stroke="#9a4119" stroke-width="1.5"></circle><path d="M8 8l8 8M16 8l-8 8" stroke="#9a4119" stroke-width="2.5" stroke-linecap="round"></path></svg>',
    "shelter": '<svg class="d-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3l9 8h-3v9H6v-9H3z" fill="#004c53"></path></svg>',
    "decl": '<svg class="d-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="6" y="6" width="12" height="12" transform="rotate(45 12 12)" fill="#c85c2e"></rect></svg>',
    "drought": '<svg class="d-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="5" fill="#c85c2e"></circle><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" stroke="#9a4119" stroke-width="1.8" stroke-linecap="round"></path></svg>',
    "gov": '<svg class="d-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 20h16M6 17v-6M10 17v-6M14 17v-6M18 17v-6M3 9l9-5 9 5z" fill="none" stroke="#004c53" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path></svg>',
    "clock": '<svg class="d-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9" fill="#ffffff" stroke="#004c53" stroke-width="2"></circle><path d="M12 7.5V12l3 2" stroke="#004c53" stroke-width="2" stroke-linecap="round" fill="none"></path></svg>',
    "money": '<svg class="d-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="3" y="3" width="18" height="18" rx="4" fill="#004c53"></rect><path d="M14.6 9.2c-.4-.8-1.4-1.4-2.6-1.4-1.5 0-2.5.8-2.5 1.9s1 1.7 2.5 2 2.5.9 2.5 2-1 2-2.5 2c-1.2 0-2.2-.6-2.6-1.5M12 6.5v11" fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round"></path></svg>',
    "people": '<svg class="d-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="9" cy="8" r="3.5" fill="#2f6f9f"></circle><path d="M2.5 20c.6-3.6 3.2-6 6.5-6s5.9 2.4 6.5 6z" fill="#2f6f9f"></path><circle cx="17" cy="9" r="2.6" fill="#8cc3bc"></circle><path d="M15.5 13.6c3 .2 5.3 2.6 5.8 6.4h-4.6" fill="#8cc3bc"></path></svg>',
    "wait": '<svg class="d-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9" fill="none" stroke="#9a4119" stroke-width="2" stroke-dasharray="3 3"></circle><path d="M12 8v5" stroke="#9a4119" stroke-width="2.2" stroke-linecap="round"></path><circle cx="12" cy="16.5" r="1.3" fill="#9a4119"></circle></svg>',
    "mitig": '<svg class="d-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z" fill="#e3efee" stroke="#004c53" stroke-width="1.8"></path><path d="M8.5 12l2.5 2.5 4.5-5" fill="none" stroke="#004c53" stroke-width="2" stroke-linecap="round"></path></svg>',
}


def row(kind, key, label, source, value, text="", why=""):
    """One line of the Conditions list. dash-live.js finds it by data-row."""
    return (
        '<li class="d-row" data-row="%s">%s<div class="d-rb">'
        '<div class="d-rt"><span class="d-lab">%s</span><span class="d-meta d-src">%s</span></div>'
        '<p class="d-val">%s</p><p class="d-txt">%s</p>%s</div></li>'
        % (key, ROW_ICON[kind], label, source, value, text,
           ('<p class="d-why">%s</p>' % why) if why else "")
    )


# ---------------------------------------------------------------- top of page
LEVEL_ICON = {"region": "grid", "county": "pin", "storm": "waves"}


def levels(items, current):
    """items: [(key, label, detail, href or None)]. The current level is a
    plain marked item; one with no link reads as text, never a dead link."""
    out = []
    for key, label, detail, href in items:
        inner = '%s<b>%s</b><span>%s</span>' % (icon(LEVEL_ICON[key], 18), e(label), e(detail))
        if key == current:
            out.append('<li><span class="d-lv" aria-current="page">%s</span></li>' % inner)
        elif href:
            out.append('<li><a class="d-lv" href="%s">%s</a></li>' % (attr(href), inner))
        else:
            out.append('<li><span class="d-lv d-none">%s</span></li>' % inner)
    return '<nav aria-label="Dashboard level"><ul class="d-levels">%s</ul></nav>' % "".join(out)


def crumbs(parts):
    """parts: [(label, href or None)], the last one is the current page."""
    li = []
    for i, (label, href) in enumerate(parts):
        if i:
            li.append('<li aria-hidden="true">/</li>')
        if i == len(parts) - 1 or not href:
            li.append('<li aria-current="page">%s</li>' % e(label) if i == len(parts) - 1 else '<li>%s</li>' % e(label))
        else:
            li.append('<li><a href="%s">%s</a></li>' % (attr(href), e(label)))
    return '<nav class="d-crumbs" aria-label="Breadcrumb"><ol>%s</ol></nav>' % "".join(li)


def title_row(h1, lede_html, kind_label="", download_href="#every-declaration"):
    kind = '<span class="d-kind">%s</span>' % e(kind_label) if kind_label else ""
    return (
        '<div class="d-title"><div class="d-title-main">%s<h1 class="d-h1">%s</h1>'
        '<p class="d-lede">%s</p></div>'
        '<div class="d-actions">'
        '<button type="button" class="d-btn" data-print>%sPrint a briefing</button>'
        '<a class="d-btn2" href="#cite">Cite</a>'
        '<a class="d-btn2" href="%s">Download data</a>'
        '<a class="d-btn2" href="/about.html#api">API</a>'
        '</div></div>'
        % (kind, e(h1), lede_html, icon("print", 18), attr(download_href))
    )


def details(sid, title, sub, body, open_=True, phone_closed=True):
    """A collapsible dashboard section with an h2 in its summary. Open by
    default so nothing is hidden without JavaScript; dash-live.js closes the
    ones marked data-pc on narrow screens."""
    return (
        '<details class="d-sx" id="%s"%s%s><summary class="d-sum"><h2 class="d-h2">%s</h2>'
        '<span class="d-sub">%s</span><span class="d-chev">%s</span></summary>'
        '<div class="d-sxb">%s</div></details>'
        % (sid, " open" if open_ else "", ' data-pc="1"' if phone_closed else "", e(title_case(title)), sub,
           icon("chev", 24, "#1d1813"), body)
    )


# ---------------------------------------------------------------- reusing older panels
_H = re.compile(r"<(/?)h([2-5])\b")
_STYLE = re.compile(r"<style>(.*?)</style>", re.S)


def demote(fragment):
    """Push every heading in an older panel down one level (h2 to h3 and so
    on), and the matching selectors in its own <style>, so the panel sits
    under a dashboard section's h2 with headings still in order."""
    def sel(m):
        css = re.sub(r"\bh([2-5])\b", lambda x: "h%d" % (int(x.group(1)) + 1), m.group(1))
        return "<style>%s</style>" % css
    fragment = _STYLE.sub(sel, fragment)
    return _H.sub(lambda m: "<%sh%d" % (m.group(1), int(m.group(2)) + 1), fragment)


def legacy(fragment):
    """An older panel, demoted and scoped so its own styles (the .dx rules in
    dash.css) apply only inside it."""
    return '<div class="dx">%s</div>' % demote(fragment) if fragment else ""


# ---------------------------------------------------------------- small parts
def money(n, short=True):
    n = float(n or 0)
    if not short:
        return "${:,.0f}".format(n)
    if n >= 1e9:
        return "$%.1fB" % (n / 1e9)
    if n >= 1e6:
        return "$%.1fM" % (n / 1e6)
    if n >= 1e4:
        return "$%.0fK" % (n / 1e3)
    return "${:,.0f}".format(n)


def plural(n, one, many=None):
    return "%s %s" % ("{:,}".format(n), one if n == 1 else (many or one + "s"))


def bars(items, aria, color=None, hot=None):
    """items: [(label, value_text, pct)] as a labeled list of bars."""
    if not items:
        return ""
    def fill(i):
        if hot is not None and i == hot:
            return "background:#c85c2e"
        return ("background:%s" % color) if color else ""
    li = "".join(
        '<li><span class="d-bl"><span>%s</span><strong class="d-num">%s</strong></span>'
        '<span class="d-bb" aria-hidden="true" style="width:%s%%;%s"></span></li>'
        % (e(lab), e(val), max(1, min(100, int(round(pct)))), fill(i))
        for i, (lab, val, pct) in enumerate(items)
    )
    return '<ul class="d-bars" aria-label="%s">%s</ul>' % (attr(aria), li)


def tile(big, text, src=""):
    return ('<div class="d-card d-tile"><span class="d-big">%s</span><p class="d-txt">%s</p>%s</div>'
            % (big, text, ('<p class="d-meta">%s</p>' % src) if src else ""))


def risk_card(label, big, text, src, hot=False):
    return ('<div class="d-card d-risk"><span class="d-lab" style="font-weight:600;color:#1d1813">%s</span>'
            '<span class="d-big"%s>%s</span><p class="d-txt">%s</p><p class="d-meta">%s</p></div>'
            % (e(label), ' style="color:#9a4119"' if hot else "", e(big), text, src))


MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August",
               "September", "October", "November", "December"]


def season_chart(counts, label, now_month=None):
    """counts: 12 numbers, January first. A labeled figure, with every number
    in its accessible name so the bars never carry meaning alone."""
    mx = max(counts) or 1
    name = label + " " + ", ".join("%s %d" % (MONTHS_LONG[i], n) for i, n in enumerate(counts)) + "."
    if now_month is not None:
        name += " %s is this month." % MONTHS_LONG[now_month]
    cells = []
    for i, n in enumerate(counts):
        cls = "d-now" if i == now_month else ("d-zero" if not n else "")
        h = max(int(round(n / mx * 72)), 2)
        cells.append('<span aria-hidden="true"%s><b>%d</b><i class="%s" style="height:%dpx"></i><em>%s</em></span>'
                     % (' class="d-nowm"' if i == now_month else "", n, cls, h, MONTHS[i]))
    return '<figure class="d-season" role="img" aria-label="%s">%s</figure>' % (attr(name), "".join(cells))


def kv(rows):
    return '<dl class="d-kv">' + "".join("<div><dt>%s</dt><dd>%s</dd></div>" % (a, b) for a, b in rows) + "</dl>"


def sources_table(rows):
    tr = "".join('<tr><th scope="row">%s</th><td>%s</td><td>%s</td></tr>' % (a, b, c) for a, b, c in rows)
    return (
        '<div class="d-tscroll"><table class="d-t" style="min-width:560px"><caption class="d-sr">Data Sources for This Page</caption>'
        '<thead><tr><th scope="col" style="width:38%">Source</th><th scope="col" style="width:38%">What it adds</th>'
        '<th scope="col" style="width:24%">How often</th></tr></thead><tbody>' + tr + "</tbody></table></div>"
    )


# ---------------------------------------------------------------- roads and power, linked not pulled in
# Each state's own road conditions service, checked by hand in December 2026.
# Maine, New Hampshire and Vermont share New England 511.
_NE511 = ("New England 511", "https://newengland511.org/")
STATE_ROADS = {
    "AL": ("ALGO Traffic", "https://algotraffic.com/"),
    "AK": ("Alaska 511", "https://511.alaska.gov/"),
    "AZ": ("AZ511", "https://www.az511.gov/"),
    "AR": ("IDrive Arkansas", "https://www.idrivearkansas.com/"),
    "CA": ("Caltrans QuickMap", "https://quickmap.dot.ca.gov/"),
    "CO": ("COtrip", "https://www.cotrip.org/"),
    "CT": ("CTroads", "https://www.ctroads.org/"),
    "DE": ("DelDOT traffic map", "https://deldot.gov/map/"),
    "FL": ("FL511", "https://fl511.com/"),
    "GA": ("511GA", "https://511ga.org/"),
    "HI": ("GoAkamai", "https://www.goakamai.org/"),
    "ID": ("Idaho 511", "https://511.idaho.gov/"),
    "IL": ("Getting Around Illinois", "https://www.gettingaroundillinois.com/"),
    "IN": ("INDOT Trafficwise", "https://511in.org/"),
    "IA": ("Iowa 511", "https://511ia.org/"),
    "KS": ("KanDrive", "https://www.kandrive.gov/"),
    "KY": ("GoKY", "https://goky.ky.gov/"),
    "LA": ("511LA", "https://www.511la.org/"),
    "ME": _NE511,
    "MD": ("Maryland CHART", "https://chart.maryland.gov/"),
    "MA": ("Mass511", "https://mass511.com/"),
    "MI": ("Mi Drive", "https://mdotjboss.state.mi.us/MiDrive/map"),
    "MN": ("511MN", "https://511mn.org/"),
    "MS": ("MDOTtraffic", "https://www.mdottraffic.com/"),
    "MO": ("MoDOT Traveler Information", "https://traveler.modot.org/map/"),
    "MT": ("511MT", "https://www.511mt.net/"),
    "NE": ("Nebraska 511", "https://new.511.nebraska.gov/"),
    "NV": ("Nevada 511", "https://www.nvroads.com/"),
    "NH": _NE511,
    "NJ": ("511NJ", "https://511nj.org/"),
    "NM": ("NMRoads", "https://nmroads.com/"),
    "NY": ("511NY", "https://511ny.org/"),
    "NC": ("DriveNC", "https://drivenc.gov/"),
    "ND": ("ND Roads", "https://travel.dot.nd.gov/"),
    "OH": ("OHGO", "https://www.ohgo.com/"),
    "OK": ("OKTraffic", "https://oktraffic.org/"),
    "OR": ("TripCheck", "https://www.tripcheck.com/"),
    "PA": ("511PA", "https://www.511pa.com/"),
    "RI": ("RIDOT Traveler Information", "https://www.dot.ri.gov/travel/"),
    "SC": ("511SC", "https://www.511sc.org/"),
    "SD": ("SD511", "https://www.sd511.org/"),
    "TN": ("SmartWay", "https://smartway.tn.gov/"),
    "TX": ("DriveTexas", "https://drivetexas.org/"),
    "UT": ("UDOT Traffic", "https://udottraffic.utah.gov/"),
    "VT": _NE511,
    "VA": ("511 Virginia", "https://511.vdot.virginia.gov/"),
    "WA": ("WSDOT travel map", "https://wsdot.com/travel/real-time/map/"),
    "WV": ("511WV", "https://wv511.org/"),
    "WI": ("511WI", "https://511wi.gov/"),
    "WY": ("WYDOT 511", "https://www.wyoroad.info/"),
}
# No statewide 511 service: the Federal Highway Administration's list of local
# traffic links for the place, or its national list.
ROADS_FALLBACK = {
    "DC": "https://highways.dot.gov/traffic-info/district-columbia",
    "PR": "https://highways.dot.gov/traffic-info/puerto-rico-and-us-virgin-islands",
    "VI": "https://highways.dot.gov/traffic-info/puerto-rico-and-us-virgin-islands",
}
ROADS_NATIONAL = "https://highways.dot.gov/traffic-info"

# PowerOutage.us has a live page for each state and DC. Its Puerto Rico page
# is empty because LUMA Energy asked it to stop publishing, so Puerto Rico and
# the other territories are treated as not tracked.
POWER_HOME = "https://poweroutage.us/"
POWER_PLACES = set(STATE_ROADS) | {"DC"}
POWER_NAMES = {"DC": "District of Columbia"}


def roads_link(st):
    """(site name or None, url) for a state's road conditions."""
    st = (st or "").upper()
    if st in STATE_ROADS:
        return STATE_ROADS[st]
    return None, ROADS_FALLBACK.get(st, ROADS_NATIONAL)


def power_link(st, state_name):
    """PowerOutage.us page for the state, or its national map."""
    from urllib.parse import quote
    st = (st or "").upper()
    if st in POWER_PLACES and state_name:
        return POWER_HOME + "area/state/" + quote(POWER_NAMES.get(st, state_name))
    return POWER_HOME


def needs_and_official(place, state_name, extra_links=(), st=""):
    """Where the official word comes from. The
    National Weather Service office link is filled in live from the county's
    location; without JavaScript it falls back to weather.gov. st is the
    two-letter code that picks the state's road and power links."""
    road_name, road_url = roads_link(st)
    links = [
        ('<a href="https://www.weather.gov/" data-nws-office>National Weather Service</a>'),
        ('<a href="https://www.ready.gov/">Ready.gov, preparedness basics</a>'),
        ('<a href="/declaration-tracker.html">Federal declaration requests, Declaration Tracker</a>'),
        ('<a href="%s">Road conditions, %s</a>'
         % (attr(road_url), e(road_name or "Federal Highway Administration traffic links"))),
        ('<a href="%s">Power outages, PowerOutage.us</a>' % attr(power_link(st, state_name))),
    ] + list(extra_links)
    return (
        '<section class="d-card d-official" aria-labelledby="off-h" style="display:flex;flex-direction:column;gap:6px">'
        '<h2 id="off-h" class="d-h3" style="font-size:19px">Official Word</h2>'
        '<ul class="d-links">%s</ul>'
        '<p class="d-meta">Disaster Data is not a warning system. For warnings and orders in %s, follow the '
        'National Weather Service and local emergency officials.</p></section>'
        % ("".join("<li>%s</li>" % l for l in links), e(place or state_name))
    )


# ---------------------------------------------------------------- the live layer's markup
def live_section(scope, data, place_label, decl_note):
    """The "Right Now" section. scope is "county" or "state". data holds the
    data-* attributes dash-live.js reads. Every value starts as "Not checked"
    so a reader without JavaScript never sees a false all-clear. data-nosnippet
    keeps those placeholders out of Google's search snippets and AI answers,
    which quote the county's own summary and history instead."""
    data = dict(data)
    st, st_name = data.get("state", ""), data.get("state-name", "")
    power_url = power_link(st, st_name)
    if power_url != POWER_HOME:
        power_value = '<a href="%s">Outages in %s</a>' % (attr(power_url), e(st_name))
        power_text = "Live outage counts by county and utility. To report an outage, call your utility."
    else:
        power_value = "Not tracked here"
        power_text = ('<a href="%s">PowerOutage.us</a> covers the 50 states and DC. '
                      "For outages here, check with your local power utility." % attr(POWER_HOME))
    road_name, road_url = roads_link(st)
    if road_name:
        road_label = "Open %s" % road_name
        road_text = "Closures, crashes and conditions from the state's transportation department."
    else:
        road_label = "Find road conditions"
        road_text = "No statewide 511 service here. This list from the Federal Highway Administration has local traffic links."
    last_value = data.pop("last-value", "None yet")
    last_text = data.pop("last-text", "")
    gov_value = data.pop("gov-value", "")
    gov_text = data.pop("gov-text", "")
    attrs = " ".join('data-%s="%s"' % (k, attr(v)) for k, v in data.items())
    chips = (
        '<input type="checkbox" class="d-lyr" id="ly-warn" checked><label class="d-chip" for="ly-warn">Warnings</label>'
        '<input type="checkbox" class="d-lyr" id="ly-gauge"><label class="d-chip" for="ly-gauge">River Gauges</label>'
        '<input type="checkbox" class="d-lyr" id="ly-shel"><label class="d-chip" for="ly-shel">Open Shelters</label>'
    )
    key = (
        '<li><span class="d-sw" style="background:#f3c9b2;border-color:#9a4119"></span>Warning in effect</li>'
        '<li><span class="d-sw" style="background:#f6e2b8;border-color:#7a5410"></span>Watch or advisory</li>'
        '<li><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4L20 19H4Z" fill="#c85c2e" stroke="#1d1813" stroke-width="1.5"></path></svg>Gauge at or above action stage</li>'
        '<li><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4L20 19H4Z" fill="#004c53"></path></svg>Other gauge</li>'
        '<li><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l9 8h-3v9H6v-9H3z" fill="#004c53"></path></svg>Open shelter</li>'
    )
    rows = (
        row("alert", "alerts", "Weather Alerts", "National Weather Service", "Not checked")
        + row("river", "rivers", "Rivers", "NOAA river gauges", "Not checked")
        + row("shelter", "shelters", "Open Shelters", "FEMA shelter system", "Not checked")
        + row("drought", "drought", "Drought", "U.S. Drought Monitor", "Not checked")
        + row("decl", "requests", "Federal Requests", "Declaration Tracker", "Not checked")
        + row("clock", "last", "Last Federal Declaration", "OpenFEMA", last_value, last_text)
        + (row("gov", "govorder", "Latest Governor's Order", "State order archive", gov_value, gov_text)
           if gov_value else "")
        + row("power", "power", "Power", "PowerOutage.us",
              power_value, power_text)
        + row("road", "roads", "Roads", e(road_name or "Federal Highway Administration"),
              '<a href="%s">%s</a>' % (attr(road_url), e(road_label)), road_text)
    )
    snap_cards = "".join(
        '<li class="d-snapc" data-snap="%s"><span class="d-snapl">%s</span>'
        '<span class="d-snapn"></span><span class="d-snaps">Not checked</span></li>' % (k, lab)
        for k, lab in (("alerts", "Weather Alerts in Effect"), ("rivers", "Elevated Rivers"),
                       ("shelters", "Open Shelters"), ("requests", "Federal Requests")))
    return (
        '<section class="d-sec d-live" id="right-now" aria-labelledby="now-h" data-nosnippet data-scope="%s" %s>'
        '<div class="d-shead"><div class="d-hrow"><h2 id="now-h" class="d-h2">Right Now</h2>'
        '<span class="d-pill" hidden><span class="d-dot" aria-hidden="true"></span>Live</span></div>'
        '<p class="d-meta"><span class="d-time">Live conditions load when the page opens.</span>'
        '<button type="button" class="d-again" hidden>Check again</button></p></div>'
        '<div class="d-banner"><span class="d-flag" hidden>Warning</span>'
        '<p class="d-status" role="status">For current warnings, go to <a href="https://www.weather.gov/">weather.gov</a>.</p></div>'
        '<h3 class="d-sr" id="snap-h">%s</h3>'
        '<ul class="d-snap" aria-labelledby="snap-h">%s</ul>'
        '<div class="d-gnow">'
        '<div class="d-card d-mapcard"><div class="d-shead"><h3 class="d-h3">Live Map</h3>'
        '<span class="d-meta">%s</span></div>'
        '<fieldset class="d-layers"><legend>Map Layers</legend><div class="d-chips">%s</div></fieldset>'
        '<div class="d-map" id="d-map" role="region" aria-label="Map of %s. The same information is in the list below the map."></div>'
        '<ul class="d-key" aria-label="Map key">%s</ul>'
        '<details class="d-maplist"><summary class="d-lsum">Show the map as a list</summary>'
        '<div class="d-maplist-body"><p class="d-empty">The list fills in when live conditions load.</p></div></details>'
        '<p class="d-mapcap">County lines: U.S. Census Bureau. Base map: OpenStreetMap contributors and CARTO.</p></div>'
        '<div class="d-card"><div class="d-shead"><h3 class="d-h3">Conditions</h3><span class="d-meta d-checked">Checked when the page opens</span></div>'
        '<ul class="d-rows">%s</ul></div>'
        '</div>'
        '<ul class="d-alerts" hidden aria-label="Weather alerts"></ul>'
        '<p class="d-txt d-season-line" hidden></p>'
        '<p class="d-meta">Not a warning system. For warnings, follow the National Weather Service and your local emergency manager. %s</p>'
        '</section>'
        % (scope, attrs, "Statewide Snapshot" if scope == "state" else "Snapshot", snap_cards,
           "Click a county to open it" if scope == "state" else "Click a neighbor to open it",
           chips, e(place_label), key, rows, decl_note)
    )


def next3_section(scope):
    where = "the county" if scope == "county" else "the state"
    day = lambda n, label: (
        '<div class="d-day" data-day="%d"><h4>%s</h4><span class="d-meta d-daydate">&nbsp;</span>'
        '<dl class="d-dl"><div><dt>Severe Storms</dt><dd data-k="spc">Not checked</dd></div>'
        '<div><dt>Heavy Rain</dt><dd data-k="ero">Not checked</dd></div></dl></div>' % (n, label)
    )
    return (
        '<section class="d-sec" id="next-3-days" aria-labelledby="next-h" data-nosnippet>'
        '<div class="d-shead"><h2 id="next-h" class="d-h2">Next 3 Days</h2>'
        '<p class="d-meta">Storm Prediction Center, Weather Prediction Center and NOAA river forecasts</p></div>'
        '<div class="d-g2">'
        '<div class="d-card" style="display:flex;flex-direction:column;gap:12px"><h3 class="d-h3">Hazard Outlooks</h3>'
        '<div class="d-days">%s%s%s</div>'
        '<p class="d-meta">The highest level touching %s. Severe storms run on a 5-step scale '
        '(marginal, slight, enhanced, moderate, high) and heavy rain on a 4-step scale (marginal, slight, moderate, high).</p></div>'
        '<div class="d-card" style="display:flex;flex-direction:column;gap:4px"><div class="d-shead"><h3 class="d-h3">Rivers to Watch</h3>'
        '<span class="d-meta">NOAA forecast points</span></div>'
        '<ul class="d-rivers"><li><span class="d-empty">Not checked yet.</span></li></ul>'
        '<p class="d-meta">Forecast category is the highest NOAA forecasts in its current forecast period.</p></div>'
        '</div></section>'
        % (day(1, "Today"), day(2, "Tomorrow"), day(3, "Day 3"), where)
    )


# ---------------------------------------------------------------- events
_EVENTS = None


def event_names(src_root=_ROOT):
    """{eventId: (name, year)} from events.json, the same file the storm page
    reads. Missing or unreadable means no names, never a guess."""
    global _EVENTS
    if _EVENTS is None:
        _EVENTS = {}
        try:
            with open(os.path.join(src_root, "events.json"), encoding="utf-8") as fh:
                for ev in json.load(fh) or []:
                    if isinstance(ev, dict) and ev.get("id"):
                        _EVENTS[str(ev["id"])] = (str(ev.get("n") or ""), ev.get("y"))
        except Exception:
            _EVENTS = {}
    return _EVENTS


_TITLE_WORDS = re.compile(r"\b(hurricane|tropical storm|post-tropical cyclone|typhoon|tropical depression)\s+([a-z]+)", re.I)


def short_event_label(name, year):
    """"Hurricane Helene" -> "Helene"; anything else -> "Winter storm, 2026"."""
    m = _TITLE_WORDS.search(name or "")
    if m:
        return m.group(2).title()
    base = re.sub(r"\s*\(.*?\)\s*", " ", name or "").strip() or "Disaster"
    base = base[:1].upper() + base[1:].lower()
    return "%s, %s" % (base, year) if year and str(year) not in base else base
