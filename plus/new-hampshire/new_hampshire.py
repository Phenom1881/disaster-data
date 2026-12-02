"""New Hampshire adapter for the DisasterData Plus pipeline."""
from __future__ import annotations
import subprocess
import sys
from pathlib import Path

STATE = "NH"

# Shown on the page after a refresh; scripts/plus/state-manifest.json carries the
# same text for builds without collection.
COVERAGE_NOTE = (
    "1990-present official Secretary of State registry; older non-ADA PDFs may require OCR. Weather emerg"
    "encies declared without an executive order are added by hand from news coverage (NH-PROC ids). The D"
    "epartment of Safety's emergency notices for fuel deliveries and utility repairs, signed by the Commi"
    "ssioner of Safety as the Governor's designee, come from FMCSA's copies (fmcsa_declarations.csv); its"
    " notice of March 14, 2017 for the heavy snow storm matches DR-4316. The October 29 to 30, 2011 snows"
    "torm (DR-4049, EM-3344) counts as matched only by the Department of Safety's waiver of IRP and IFTA "
    "requirements of October 28, 2011, in force through November 5, a lesser declaration that extends the"
    " Commissioner of Safety's regional emergency for Hurricane Irene and was made for Irene, not the sno"
    "wstorm (the IFTA Clearinghouse's copy, added by hand as NH-DOS-2011-10-28). Governor Lynch's state o"
    "f emergency for Hurricane Irene (EM-3333, DR-4026) is dated by CNN's report of August 27, 2011, whic"
    "h gives no signing day. The August 19, 1991 state of emergency for Hurricane Bob (DR-917), called wh"
    "ile State Senator Edward Dupont was acting for Governor Gregg, is dated by the Hampton Union of Augu"
    "st 23, 1991, whose sentence does not say who called it. Seven federal declarations that the Governor"
    "'s own request letter says had no state declaration (Governor Sununu's for DR-4622, DR-4624, DR-4693"
    ", DR-4740, DR-4761 and DR-4771, Governor Ayotte's for DR-4947) are shown with that statement instead"
    " of as gaps (no_state_declaration.csv). No dated state declaration has been found for the 2001 to 20"
    "05 snowstorms (EM-3166, EM-3177, EM-3193, EM-3207, EM-3208, EM-3211), the September 2008 floods (DR-"
    "1799), the May 2011 storms (DR-4006), the May 2012 Cheshire County floods (DR-4065) or the 2017 to 2"
    "024 storms (DR-4329, DR-4370, DR-4371, DR-4457, DR-4812); FERC's report on the October 2011 snowstor"
    "m lists New Hampshire among the states that declared, but its source for that is Governor Lynch's re"
    "quest to FEMA, not a state order, and the 1990 to 1999 gaps have been searched only in part."
)
CAPABILITIES = {
    "state": STATE, "structured_archive_available": True,
    "structured_archive_source": "New Hampshire Secretary of State Executive Order Registry (https://www.sos.nh.gov/executive-orders)",
    "structured_archive_coverage_start": "1990-01-01", "structured_archive_coverage_end": None,
    "pdf_text_available": True, "ocr_required": True,
    "current_governor_source_available": True, "current_governor_source": "https://www.sos.nh.gov/executive-orders",
    "current_governor_source_start": "2025-01-09", "manual_only": False,
    "known_gaps": ["The historical Governor registry is now maintained by the Secretary of State; some clients are blocked by the registry's edge security.", "Many older PDFs are marked non-ADA archival documents and may require manual or OCR review when they contain no extractable text.", "The registry notes that EO 1990-06 was never received from the Governor's Office; 1990-05 and 1990-02 were not used.", "Most New Hampshire weather emergencies were declared without an executive order, so they are not in the registry. Those with a confirmed date were added by hand from news coverage (NH-PROC ids) and are written back on every run.", "Governor Lynch declared a state of emergency for Hurricane Irene without an executive order. CNN's state-by-state report of August 27, 2011 quotes his news release ('Governor John Lynch said New Hampshire was in a state of emergency'), and the U.S. Fire Administration's Executive Fire Officer paper on Bedford's damage assessment guideline cites the release, 'Governor Lynch Declares State of Emergency', at an address dated August 26, 2011. The row carries the date of the CNN report and matches EM-3333 and DR-4026.", "Hurricane Bob (DR-917, August 18 to 20, 1991) was declared without an executive order while Governor Gregg was in Seattle and State Senator Edward Dupont was acting for him. The Hampton Union of August 23, 1991 says 'A state of emergency was called Monday at 1 p.m. and was lifted early Tuesday morning' (Monday, August 19) without saying who called it; the row carries that day and is flagged for the passive wording.", "The Department of Safety's emergency notices under 49 CFR 390.23 (fuel deliveries, utility repairs) are signed by the Commissioner of Safety as the Governor's designee and are not in the registry. FMCSA keeps copies from 2013 on; its 2013 to 2017 archive page, which the yearly FMCSA harvest does not read, lists the March 14, 2017 notice for the heavy snow storm (in effect through March 28, 2017), added to the saved FMCSA entries by hand. It matches DR-4316.", "The Department of Safety's waiver of IRP and IFTA requirements, effective 3:00 pm on October 28, 2011 and expiring November 5, 2011 at midnight, says the Commissioner of Safety has declared a regional emergency for Hurricane/Tropical Storm Irene and covers crews restoring utilities to severe weather impacted areas. It does not name its authority or say the Commissioner acted for the Governor. The IFTA Clearinghouse's copy is added by hand (NH-DOS-2011-10-28) and counts for the October 29 to 30, 2011 snowstorm (DR-4049, EM-3344) as a lesser declaration made for Irene.", "The registry refuses requests from GitHub's runners. When it cannot be read, the Internet Archive's latest copy of the registry page and of each order's PDF is read instead; the copy's date is shown in the coverage note. If neither can be read the adapter exits with an error, so the health report shows the source as failed."],
}

def collect(workdir=".", scripts_dir=None):
    workdir = Path(workdir); scripts_dir = Path(scripts_dir) if scripts_dir else Path(__file__).resolve().parents[2]; workdir.mkdir(parents=True, exist_ok=True)
    cmd = [sys.executable, str(scripts_dir / "nh_eo_scraper.py"), "--actions-out", str(workdir / "nh_emergency_actions_all.csv"), "--relationships-out", str(workdir / "nh_order_relationships.csv"), "--join-out", str(workdir / "declarations_for_join.csv")]
    result = subprocess.run(cmd, cwd=str(workdir), capture_output=True, text=True)
    if result.stdout: print(result.stdout)
    # Always pass the scraper's warnings through (a page it could not fetch, a
    # block page). They go to stderr, which used to be printed only when the
    # scraper failed outright, so an empty week looked like a quiet one.
    if result.stderr: print(result.stderr, file=sys.stderr)
    if result.returncode:
        reason = (result.stderr or "").strip().splitlines()
        raise RuntimeError("New Hampshire adapter: " + (reason[-1] if reason else "scrape failed"))
    note = COVERAGE_NOTE
    archived = next((line for line in (result.stdout or "").splitlines() if "Internet Archive copy from" in line), "")
    if archived:
        note += "; this run read the " + archived.split("read from the ", 1)[-1]
    return workdir / "declarations_for_join.csv", note
