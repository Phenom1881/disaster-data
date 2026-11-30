"""Tennessee adapter for the DisasterData Plus pipeline."""
from __future__ import annotations
import subprocess
import sys
from pathlib import Path

STATE = "TN"

# Shown on the page after a refresh; scripts/plus/state-manifest.json carries the
# same text for builds without collection.
COVERAGE_NOTE = (
    "2000-present: the Governor's executive orders from the Secretary of State "
    "catalog (through the University of Memphis mirror), the Governor's state of "
    "emergency proclamations from 2012, and declarations added by hand from TEMA "
    "reports, FEMA's daily situation reports, official announcements, order text and "
    "dated news coverage; most emergencies TEMA declared by activating the state "
    "emergency plan, without an order or proclamation, have no dated record yet. "
    "Under the Tennessee Emergency Management Plan, a signed executive order of the "
    "Governor, a state of emergency occurs automatically when TEMA activates at Level "
    "3 or above; such an emergency is listed when a dated TEMA release, or FEMA's "
    "daily situation report of TEMA's activation, shows Level 3 or a state of "
    "emergency for that event. Federal declarations since 2000 with no dated state "
    "record yet: DR-1331, DR-1387, DR-1408, DR-1441, DR-1456, DR-1464, DR-1482, "
    "DR-1568, DR-1851, DR-1856, DR-1937, DR-1965, DR-1978, DR-4189, DR-4712, DR-4701, "
    "DR-4729, DR-4735, DR-4742. DR-4005 (June 18 to 24, 2011 storms) counts as matched only "
    "because Governor Haslam's state of emergency of April 26, 2011 for severe weather and "
    "Mississippi River flooding was still in force, with no renewal, within the 60 days state "
    "law allows. DR-4541 (April 12 to 13, 2020 tornadoes) and "
    "DR-4601 (March 25 to April 3, 2021 storms and flooding) count as matched only "
    "because the Level 3 state of emergency already running for COVID-19 was still in "
    "force: TEMA's release of April 24, 2020 says Tennessee remained in a State of "
    "Emergency, with the State Emergency Operations Center operating for COVID-19 and "
    "the Easter Sunday tornadoes, and its Flash Report #2 of March 29, 2021 gives the "
    "activation as Level 3, State of Emergency (COVID-19); DR-4550 (May 3 to 4, 2020 "
    "storms) counts only because that April 24, 2020 release falls within three weeks "
    "of it. FEMA's daily operations briefings of March 4 and April 3, 2023 show "
    "Tennessee's EOC only at Monitoring for the March 2023 storms (DR-4712, DR-4701)."
)
CAPABILITIES = {
    "state": STATE, "structured_archive_available": True,
    "structured_archive_source": "Tennessee Secretary of State Executive Orders (https://sos.tn.gov/products/division-publications/executive-orders)",
    "structured_archive_coverage_start": "2000-01-01", "structured_archive_coverage_end": None,
    "pdf_text_available": True, "ocr_required": False,
    "current_governor_source_available": True, "current_governor_source": "https://sos.tn.gov/products/division-publications/executive-orders-governor-bill-lee",
    "current_governor_source_start": "2019-01-19", "manual_only": False,
    "known_gaps": ["The Secretary of State catalog blocks unattended retrieval, so collection uses the University of Memphis government-publications mirror; legacy mirror records expose only a year and require manual PDF review for exact signed dates."],
}

def collect(workdir=".", scripts_dir=None):
    workdir = Path(workdir); scripts_dir = Path(scripts_dir) if scripts_dir else Path(__file__).resolve().parents[2]; workdir.mkdir(parents=True, exist_ok=True)
    cmd = [sys.executable, str(scripts_dir / "tn_eo_scraper.py"), "--actions-out", str(workdir / "tn_emergency_actions_all.csv"), "--relationships-out", str(workdir / "tn_order_relationships.csv"), "--join-out", str(workdir / "declarations_for_join.csv")]
    result = subprocess.run(cmd, cwd=str(workdir), capture_output=True, text=True)
    if result.stdout: print(result.stdout)
    if result.returncode: print(result.stderr, file=sys.stderr); raise RuntimeError("Tennessee adapter: scrape failed")
    return workdir / "declarations_for_join.csv", COVERAGE_NOTE
