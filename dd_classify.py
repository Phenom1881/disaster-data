"""
dd_classify.py  -- shared jurisdiction classifier for Disaster Data.

One source of truth for "what kind of place is this, and do we build a page for it."
Used by gen_jurisdiction_pages.py (to decide which localities get pages) and by
gen_state_pages.py (to decide which declarations are NOT attributed to any locality,
so they can be listed on the statewide page).

classify(state_ab, raw_name) -> dict:
    kind   : "county" | "city" | "tribal"  (page-worthy)  OR
             "statewide" | "minor"          (no page)
    keep   : bool  (True for county/city/tribal)
    display: cleaned display name (e.g. "Tazewell County", "Orleans Parish",
             "Pamunkey Indian Reservation", "Alexandria (city)")
    noun   : the locality-type word ("County","Parish","Borough","Municipio",...)
    base   : name with the type token stripped (used to build slugs)
"""
import re

# county-equivalents: token in the (...) -> display noun. All map to kind "county".
COUNTY_NOUN = {
    "County": "County",
    "Parish": "Parish",
    "Borough": "Borough",
    "Census Area": "Census Area",
    "Municipality": "Municipality",
    "City and Borough": "City and Borough",
    "County-equivalent": "County",
    "Municipio": "Municipio",
    "Island": "Island",
    "District": "District",
}

# explicit tribal type tokens
TRIBAL_TOKENS = {
    "Indian Reservation", "Reservation", "ANV/ANVSA", "OTSA", "TDSA",
    "TJSA", "SAIR", "Joint Area", "Native Regional Corporation",
}

# untyped tribal names (no parenthetical type) -- keyword detector
TRIBAL_RE = re.compile(
    r"reservation|tribe|tribes|pueblo|\bnation\b|\bband\b|rancheria|colony|"
    r"\bindian\b|sioux|mohawk|potawatomi|shoshon|paiute|chippewa|cherokee|"
    r"choctaw|creek|wampanoag|\bute\b|navajo|hopi|yakama|tulalip|catawba|"
    r"menominee|coushatta|chitimacha|kickapoo|winnebago|\bomaha\b|ponca|osage|"
    r"kiowa|comanche|apache|caddo|wichita|seminole|passamaquoddy|penobscot|"
    r"maliseet|micmac|quechan|mohegan|narragansett|schaghticoke|aquinnah|"
    r"chickahominy|mattaponi|pamunkey|nansemond|monacan|rappahannock|"
    r"\bTDSA\b|\bOTSA\b|\bANVSA\b|\bTJSA\b|\bSAIR\b",
    re.I,
)

# things we never build a page for (unorganized / sub-county survey / education areas)
DROP_RE = re.compile(
    r"Regional Educational Attendance Area|School District|\(Township of\)|"
    r"\(Plantation of\)|\bGore\b|\bGrant\b|Surplus|\bTract\b|\bStrip\b|"
    r"Unorganized Territory|\(Village of\)|\(Town of\)",
    re.I,
)

# states whose untyped, non-tribal names are genuine independent cities
CITY_STATES = {"VA", "MD", "MO", "NV"}

# qualifiers that are NOT type tokens (multi-state markers, metro-area notes)
_QUAL = re.compile(r"^\s*(also|in|&)\b", re.I)
# strip those qualifiers from display
_STRIP_QUAL = re.compile(r"\s*\((?:also|in|&)\b[^)]*\)", re.I)


# ---------------------------------------------------------------- FEMA name formats
# Until December 2026 OpenFEMA wrote county-type areas as "Anson (County)".
# On December 12, 2026 it switched to "Anson County" (and "Orleans Parish",
# "Kenai Peninsula Borough", "Adjuntas Municipio", ...) and began tagging
# retired areas "[OBSOLETE]". Everything downstream (page slugs, the locality
# index, the PA/IA/HMA joins, the Connecticut planning-region handling) was
# built on the parenthetical form, so canonical_area() turns the new form back
# into it. It is idempotent: a name already in the old form comes back as is.
_AREA_WORDS = ("City and Borough", "Census Area", "County", "Parish", "Borough",
               "Municipality", "Municipio", "Island", "District")

# Areas FEMA renamed in the same change. Mapped to their previous names so the
# public page URLs built from those names stay the same.
_AREA_ALIASES = {
    ("AK", "Anchorage Municipality"): "Anchorage (Borough)",
    ("AK", "Juneau City and Borough"): "Juneau (Borough)",
    ("AK", "Sitka City and Borough"): "Sitka (Borough)",
    ("AK", "Yakutat City and Borough"): "Yakutat (Borough)",
    ("AK", "Hoonah-Angoon Census Area"): "Hoonah Angoon (Census Area)",
    ("AK", "Pr. of Wales-Outer Ketchikan Census Area"): "Prince of Wales-Outer Ketchikan (Census Area)",
    ("AK", "Kusilvak Census Area"): "Kusilvak Census Area",
    ("GA", "Quitman County"): "Georgetown - Quitman (County)",
    ("AS", "Rose Island (County-equivalent)"): "Rose Island (Island) (County-equivalent)",
    ("AS", "Swains Island (County-equivalent)"): "Swains Island (Island) (County-equivalent)",
    ("MP", "Northern Mariana Isl. (County-equivalent)"): "Northern Mariana Islands (County-equivalent)",
}


def canonical_area(state_ab, raw):
    """FEMA designated-area name in the parenthetical form the site is built on.
    "Anson County" -> "Anson (County)"; "Valdez-Cordova Census Area [OBSOLETE]"
    -> "Valdez-Cordova (Census Area)"; tribal areas, independent cities, school
    districts and names already in the old form are returned unchanged."""
    s = re.sub(r"\s+", " ", str(raw or "")).strip()
    s = re.sub(r"\s*\[OBSOLETE\]\s*$", "", s, flags=re.I)
    st = (state_ab or "").upper()
    if (st, s) in _AREA_ALIASES:
        return _AREA_ALIASES[(st, s)]
    if "School District" in s:
        return s
    tail = ""
    m = re.search(r"\s*\(County-equivalent\)$", s)
    if m:
        tail, s = " (County-equivalent)", s[:m.start()]
    if "(" not in s:
        for w in _AREA_WORDS:
            if s.endswith(" " + w) and len(s) > len(w) + 1:
                s = s[: -len(w) - 1] + " (" + w + ")"
                break
    return s + tail


def canonical_locality_data(loc):
    """LOCALITY_DATA with every name in canonical form. Entries that land on the
    same canonical name are merged, so one place never gets two pages."""
    out = {}
    for st, entries in (loc or {}).items():
        merged, order = {}, []
        for en in entries or []:
            en = dict(en)
            en["n"] = canonical_area(st, en.get("n", ""))
            k = en["n"]
            if k not in merged:
                merged[k] = en
                order.append(k)
                continue
            a = merged[k]
            ids = list(dict.fromkeys(list(a.get("ids") or []) + list(en.get("ids") or [])))
            a["ids"] = ids
            a["c"] = len(ids)
            if (en.get("l") or "") > (a.get("l") or ""):
                a["l"], a["t"] = en.get("l"), en.get("t", a.get("t"))
        out[st] = [merged[k] for k in order]
    return out


def _type_token(raw):
    """First parenthetical that is a real type token (skip name/metro qualifiers)."""
    for m in re.findall(r"\(([^)]*)\)", raw):
        if _QUAL.match(m):
            continue
        return m.strip()
    return None


def _strip_all_parens(s):
    return re.sub(r"\s*\([^)]*\)", "", s).strip()


def classify(state_ab, raw):
    raw = canonical_area(state_ab, raw)
    name = _STRIP_QUAL.sub("", raw).strip()   # display-clean (qualifiers removed)

    if re.match(r"^statewide$", name, re.I):
        return {"kind": "statewide", "keep": False, "display": name, "noun": "", "base": name}

    tok = _type_token(raw)

    # county-equivalents
    if tok in COUNTY_NOUN:
        base = _strip_all_parens(name)
        noun = COUNTY_NOUN[tok]
        disp = base if base.endswith(noun) else (base + " " + noun)
        return {"kind": "county", "keep": True, "display": disp, "noun": noun, "base": base}

    # Alaska untyped census areas / city-and-borough written without parens
    m = re.search(r"\b(Census Area|City and Borough)\b", name)
    if m and tok not in TRIBAL_TOKENS:
        noun = m.group(1)
        base = name[: m.start()].strip()
        return {"kind": "county", "keep": True, "display": name, "noun": noun, "base": base or name}

    # tribal (typed or untyped)
    if tok in TRIBAL_TOKENS or TRIBAL_RE.search(name):
        base = re.sub(r"\s*\((?:TDSA|OTSA|ANV/ANVSA|TJSA|SAIR)\)", "", name, flags=re.I).strip()
        base = re.sub(r"\s+(?:TDSA|OTSA|ANVSA|TJSA|SAIR)$", "", base, flags=re.I).strip()
        if base.isupper():
            base = base.title()
        return {"kind": "tribal", "keep": True, "display": base, "noun": "", "base": base}

    # explicit drop list (townships, gores, grants, REAAs, surplus, ...)
    if DROP_RE.search(raw):
        return {"kind": "minor", "keep": False, "display": name, "noun": "", "base": name}

    # untyped, non-tribal in an independent-city state -> independent city
    if "(" not in raw and state_ab in CITY_STATES:
        return {"kind": "city", "keep": True, "display": name + " (city)", "noun": "city", "base": name}

    # everything else: not page-worthy (minor / unorganized / territorial parcel)
    return {"kind": "minor", "keep": False, "display": name, "noun": "", "base": name}
