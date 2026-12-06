"""
North Dakota adapter wrapper for scripts/build-plus.py.

Exposes STATE, CAPABILITIES, and collect() per the Plus adapter contract.
"""
import subprocess
import sys
from pathlib import Path

STATE = "ND"

CAPABILITIES = {
    "structured_archive_coverage_start": "2017-02-15",
    "structured_archive_coverage_end": None,
    "pdf_text_available": True,
    "ocr_required": False,
    "current_governor_source_available": True,
    "current_governor_source": "https://www.governor.nd.gov/executive-orders",
    "current_governor_source_start": "2024-01-11",
    "manual_only": False,
    "known_gaps": [
        "governor.nd.gov's Executive Order Archive gives order numbers "
        "alongside dates only from 2017 (Burgum) forward; 2000-2016 entries "
        "are listed as date+title only. Those are read too: an entry whose "
        "title declares or proclaims an emergency or disaster for a hazard "
        "becomes ND-ARCHIVE-<date>. The archive lists Dalrymple's disaster "
        "orders from December 2010; Schafer's (2000) and Hoeven's "
        "(2000-2010) are not on it. Seven of Hoeven's are in "
        "manual_declarations.csv, dated from news reports, FEMA's daily "
        "situation reports and the Governor's release (March 29, 2004 "
        "flood emergency, June 9, 2005 statewide storm emergency, the "
        "November 2005 snow emergency for the southeast, March 30, 2006 "
        "flood emergency, August 27, 2007 Northwood tornado emergency, "
        "March 16, 2009 statewide flood emergency, January 2010 snow "
        "emergency order); his other orders are not yet found, so most "
        "2000-2010 federal declarations still show no state match.",
        "The live /executive-orders page (2024-present) lists order number, "
        "title, and a PDF link, but NO filed date - only the archive page "
        "(which stops covering current-administration orders after 2023) "
        "carries dates directly. Dates for 2024-2026 orders were confirmed "
        "one at a time against governor's-office news releases where found "
        "(2025-05, 2026-03 confirmed this pass); undated entries are "
        "deliberately excluded from declarations_for_join.csv rather than "
        "guessed - see REVIEW_NOTES.md for the full excluded list.",
        "ND uses 'declares a state of emergency' language for both weather "
        "disasters and non-weather orders (civil disturbance, interstate "
        "Guard deployments) - EXCLUDE_IDS in nd_eo_scraper.py hard-excludes "
        "confirmed non-weather IDs found during this pass (2020-34, 2023-07); "
        "any newly-scraped 'emergency' title should be spot-checked against "
        "its news release before being trusted, not assumed weather-related.",
    ],
}


# The page's coverage text. A refresh (build-plus.py --collect) uses this
# note, not the manifest's, so the two must say the same thing; the
# state's tests check that they do.
COVERAGE_NOTE = (
    "2000-present: the Governor's executive order archive, with Dalrymple"
    "'s orders read by date and title from December 2010 and numbered ord"
    "ers from 2017, plus the current-EOs page (dates confirmed per order "
    "against news releases); Schafer's and Hoeven's 2000-2010 orders are "
    "not on the archive, so Hoeven's March 2004, March 2006 and March 200"
    "9 flood emergencies, June 2005 storm emergency, November 2005 snow e"
    "mergency for the southeast, August 2007 Northwood tornado emergency "
    "and January 2010 snow emergency order, and Executive Order 2010-05 o"
    "f February 26, 2010 for the spring flooding (dated only by a sample "
    "letter in the Department of Transportation's 2015 Emergency Relief M"
    "anual), are added by hand from dated news reports, FEMA's daily situ"
    "ation reports and the Governor's release, and his other orders and u"
    "ndated 2024-2026 orders are still to be backfilled. Orders signed we"
    "eks after the storm they declare (2020-41, 2021-14, 2022-09, 2025-06"
    ") are compared on the storm's first day, as the Governor's release f"
    "or each states. Federal declarations since 2000 with no state record"
    " yet: DR-1334, DR-1353, DR-1376, DR-1431, DR-1483, EM-3196, DR-1616,"
    " DR-1713, DR-1725, DR-1901."
)


def collect(workdir=".", scripts_dir=None):
    workdir = Path(workdir)
    scripts_dir = Path(scripts_dir) if scripts_dir else Path(__file__).resolve().parent
    workdir.mkdir(parents=True, exist_ok=True)

    cmd = [
        sys.executable,
        str(scripts_dir / "nd_eo_scraper.py"),
        "--actions-out", str(workdir / "nd_emergency_actions_all.csv"),
        "--relationships-out", str(workdir / "nd_order_relationships.csv"),
        "--join-out", str(workdir / "declarations_for_join.csv"),
    ]
    result = subprocess.run(cmd, cwd=str(workdir), capture_output=True, text=True)
    if result.stdout:
        print(result.stdout)
    # Always pass the scraper's warnings through (a page it could not fetch, a
    # block page). They go to stderr, which used to be printed only when the
    # scraper failed outright, so an empty week looked like a quiet one.
    if result.stderr: print(result.stderr, file=sys.stderr)
    if result.returncode: raise RuntimeError("North Dakota adapter: scrape failed")

    return workdir / "declarations_for_join.csv", COVERAGE_NOTE
