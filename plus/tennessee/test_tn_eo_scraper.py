import csv
import tempfile
import unittest
from pathlib import Path

import tn_eo_scraper as tn


class TennesseeScraperTests(unittest.TestCase):
    def action(self, governor="Bill Lee", number="105", title="No. 105 An Order to Provide Relief to Victims of Severe Weather and Flooding in Tennessee", date="2024-09-27"):
        return tn.Action(number, title, date, governor, "https://example.test/record", "https://example.test/order.pdf", "https://example.test/notice")

    def test_ids_include_governor_to_prevent_number_collisions(self):
        self.assertEqual(self.action().stable_id, "TN-BILLLEE-EO-105")
        self.assertNotEqual(self.action().stable_id, self.action("Bill Haslam").stable_id)

    def test_officially_corroborated_weather_order_is_declaration(self):
        self.assertEqual(tn.classify(self.action()), "declaration")

    def test_amendment_is_not_a_declaration(self):
        action=self.action(number="106", title="No. 106 An Order Amending Executive Order No. 105")
        self.assertEqual(tn.classify(action), "amendment")

    def test_join_excludes_modifier(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); base=self.action(); amendment=self.action(number="106",title="No. 106 An Order Amending Executive Order No. 105")
            tn.write_outputs([base,amendment],root/"a.csv",root/"r.csv",root/"j.csv")
            with open(root/"j.csv",encoding="utf-8") as handle: rows=list(csv.DictReader(handle))
            self.assertEqual([row["declaration_id"] for row in rows],[base.stable_id])

    def test_hay_transport_reissues_count_as_declarations(self):
        for number, date in (("09", "2012-01-24"), ("44", "2015-02-18"), ("64", "2017-01-26")):
            self.assertEqual(tn.OFFICIAL_DECLARATIONS[("Bill Haslam", number)][0], date)
        here=Path(__file__).parent
        with open(here/"declarations_for_join.csv",encoding="utf-8") as handle:
            joined={row["declaration_id"]: row["date_signed"] for row in csv.DictReader(handle)}
        self.assertEqual(joined["TN-BILLHASLAM-EO-44"], "2015-02-18")
        self.assertEqual(joined["TN-BILLHASLAM-EO-64"], "2017-01-26")
        self.assertNotIn("TN-BILLHASLAM-EO-17", joined)

    def test_hand_added_winter_supply_orders(self):
        with open(Path(__file__).parent/"manual_declarations.csv",encoding="utf-8") as handle:
            rows=list(csv.DictReader(handle))
        ids=[row["declaration_id"] for row in rows]
        self.assertEqual(len(ids), len(set(ids)))
        dates={row["declaration_id"]: row["date_signed"] for row in rows}
        self.assertEqual(dates["TN-BILLHASLAM-EO-36"], "2014-02-19")
        self.assertEqual(dates["TN-SOE-2018-01-19"], "2018-01-19")
        for row in rows:
            self.assertRegex(row["date_signed"], r"^\d{4}-\d{2}-\d{2}$")
            self.assertTrue(tn.HAZARD_RE.search(row["event_description"]), row["declaration_id"])


class OrderNumberTests(unittest.TestCase):
    def test_the_no0_7_typo_is_order_7_and_leading_zeros_are_kept(self):
        self.assertEqual(tn.NUMBER_RE.search("No0.7 An Emergency Order").group(1), "7")
        self.assertEqual(tn.NUMBER_RE.search("No.09 An Emergency Order").group(1), "09")
        self.assertEqual(tn.NUMBER_RE.search("No. 110 An Order").group(1), "110")
        self.assertIn(("Bill Lee", "7"), tn.OFFICIAL_DECLARATIONS)
        self.assertNotIn(("Bill Lee", "0"), tn.OFFICIAL_DECLARATIONS)


class StateOfEmergencyRowTests(unittest.TestCase):
    """Hand-added states of emergency TEMA declared by activating the
    state plan, each dated by a TEMA flash report or the proclamation
    that ended it."""

    def rows(self):
        import csv, os
        here = os.path.dirname(os.path.abspath(__file__))
        with open(os.path.join(here, "manual_declarations.csv"), newline="", encoding="utf-8") as handle:
            return {r["declaration_id"]: r for r in csv.DictReader(handle)}

    def test_dates_and_sources(self):
        rows = self.rows()
        expected = {"TN-SOE-2012-02-29": ("2012-02-29", "Bill Haslam", "104.pdf"),
                    "TN-SOE-2019-10-26": ("2019-10-26", "Bill Lee", "2019/11/12/tema-seeks-joint-damage-assessment"),
                    "TN-SOE-2022-01-06": ("2022-01-06", "Bill Lee", "2022/1/6/"),
                    "TN-SOE-2022-02-03": ("2022-02-03", "Bill Lee", "2022/2/3/"),
                    "TN-SOE-2022-12-23": ("2022-12-23", "Bill Lee", "2022/12/23/"),
                    # The Level 3 emergency running for COVID-19, still in force.
                    "TN-SOE-2020-04-24": ("2020-04-24", "Bill Lee", "2020/4/24/federal-disaster-declaration-will-provide"),
                    "TN-SOE-2021-03-29": ("2021-03-29", "Bill Lee", "2021/3/29/flash-report--2---severe-weather"),
                    # FEMA's daily situation reports of TEMA's activation.
                    "TN-SOE-2006-04-04": ("2006-04-04", "Phil Bredesen", "reports/2006/nat040406.shtm"),
                    "TN-SOE-2009-04-11": ("2009-04-11", "Phil Bredesen", "reports/2009/nat041109.shtm")}
        for key, (day, governor, source) in expected.items():
            self.assertEqual((rows[key]["date_signed"], rows[key]["governor"]), (day, governor), key)
            self.assertIn(source, rows[key]["archive_record_url"], key)
            self.assertTrue(rows[key]["archive_record_url"].startswith("https://"), key)

    def test_the_april_2011_emergency_counts_for_dr_4005_only_as_still_in_force(self):
        # Per the ruling on it: Haslam's April 26, 2011 state of emergency was
        # within Tennessee's 60-day limit and not found terminated when the
        # June 18 to 24, 2011 storms struck. It is compared on June 18 and
        # flagged as in force with no renewal.
        import csv, importlib.util, os
        from pathlib import Path
        url = ("https://tn.gov/former-governor-haslam/news/2011/4/26/"
               "haslam-declares-state-of-emergency-in-advance-of-flooding-storms.html")
        rows = self.rows()
        row = rows["TN-SOE-2011-04-26-in-force"]
        self.assertEqual((row["governor"], row["date_signed"], row["archive_record_url"]), ("Bill Haslam", "2011-04-26", url))
        self.assertEqual(rows["TN-SOE-2011-04-26"]["date_signed"], row["date_signed"])
        self.assertIn('"because of the severe weather and forecast of Mississippi River flooding"', row["event_description"])
        self.assertIn("matches DR-4005 only as a declaration still in force, with no renewal", row["event_description"])
        self.assertTrue(tn.HAZARD_RE.search(row["event_description"]))
        here = Path(os.path.dirname(os.path.abspath(__file__)))
        with open(here / "hazard_overrides.csv", newline="", encoding="utf-8") as handle:
            notes = {r["declaration_id"]: r for r in csv.DictReader(handle)}
        self.assertEqual(list(notes), ["TN-SOE-2011-04-26-in-force"])
        note = notes["TN-SOE-2011-04-26-in-force"]
        self.assertEqual((note["hazard_category_override"], note["source_url"], note["event_date"]),
                         ("severe_storm,flood", url, "2011-06-18"))
        self.assertIn("'no state of emergency may continue for longer than sixty (60) days unless renewed by the "
                      "governor.'", note["review_note"])
        self.assertIn("on June 18, 2011, 53 days later", note["review_note"])
        self.assertIn("flagged as a declaration in force with no renewal", note["review_note"])
        spec = importlib.util.spec_from_file_location("tennessee_adapter_2011", here / "tennessee.py")
        adapter = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(adapter)
        unmatched = adapter.COVERAGE_NOTE.split("with no dated state record yet:")[1].split(".")[0]
        self.assertNotIn("DR-4005", unmatched)
        self.assertIn("DR-4005 (June 18 to 24, 2011 storms) counts as matched only because Governor Haslam's state of "
                      "emergency of April 26, 2011 for severe weather and Mississippi River flooding was still in force, "
                      "with no renewal, within the 60 days state law allows.", adapter.COVERAGE_NOTE)

    def test_the_covid_19_emergency_rows_match_only_by_date(self):
        # The Level 3 state of emergency that began for COVID-19 was still in
        # force during the April 2020 tornadoes and the March 2021 storms. Each
        # row carries the date of the TEMA report that says so and is flagged
        # as a match by date only.
        import importlib.util, os
        from pathlib import Path
        rows = self.rows()
        easter = rows["TN-SOE-2020-04-24"]["event_description"]
        self.assertIn("Tennessee remains in a State of Emergency", easter)
        self.assertIn("the COVID-19 outbreak and the Easter Sunday tornadoes", easter)
        self.assertIn("matches DR-4541, and DR-4550 (May 3 to 4, 2020), only by date", easter)
        march = rows["TN-SOE-2021-03-29"]["event_description"]
        self.assertIn("Level 3, State of Emergency (COVID-19)", march)
        self.assertIn("matches DR-4601 only by date", march)
        for key in ("TN-SOE-2020-04-24", "TN-SOE-2021-03-29"):
            self.assertTrue(tn.HAZARD_RE.search(rows[key]["event_description"]), key)
        here = Path(os.path.dirname(os.path.abspath(__file__)))
        spec = importlib.util.spec_from_file_location("tennessee_adapter_note", here / "tennessee.py")
        adapter = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(adapter)
        unmatched = adapter.COVERAGE_NOTE.split("with no dated state record yet:")[1].split(".")[0]
        for number in ("DR-4541", "DR-4550", "DR-4601"):
            self.assertNotIn(number, unmatched, number)
        self.assertIn("count as matched only because the Level 3 state of emergency already running for "
                      "COVID-19 was still in force", adapter.COVERAGE_NOTE)
        self.assertIn("DR-4550 (May 3 to 4, 2020 storms) counts only because that April 24, 2020 release "
                      "falls within three weeks of it", adapter.COVERAGE_NOTE)

    def test_coverage_note_matches_the_manifest(self):
        import importlib.util, json, os, subprocess, tempfile
        from pathlib import Path
        from unittest import mock
        here = Path(os.path.dirname(os.path.abspath(__file__)))
        spec = importlib.util.spec_from_file_location("tennessee_adapter", here / "tennessee.py")
        adapter = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(adapter)
        done = subprocess.CompletedProcess(args=[], returncode=0, stdout="", stderr="")
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(adapter.subprocess, "run", return_value=done):
            _, note = adapter.collect(workdir=tmp, scripts_dir=tmp)
        manifest = json.loads((here.parents[1] / "scripts" / "plus" / "state-manifest.json").read_text())
        self.assertEqual(note, next(st["coverage_note"] for st in manifest["states"] if st["abbreviation"] == "TN"))
        self.assertTrue(note.startswith("2000-present"))


if __name__ == "__main__": unittest.main()
