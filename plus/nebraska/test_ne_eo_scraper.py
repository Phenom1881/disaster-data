"""
Unit tests for ne_eo_scraper.py.

The fixture reproduces real rows (EO number, description, date, and PDF
path) from https://govdocs.nebraska.gov/docs/pilot/pubs/eoindex.html,
verified via a direct fetch of the live page during this delivery's
research, in a plain HTML <table> matching the real page's structure
(a simple <tr><td> table, not JS-rendered).
"""
import os
import sys
import unittest
from datetime import datetime

sys.path.insert(0, os.path.dirname(__file__))
import ne_eo_scraper as scraper  # noqa: E402


FIXTURE_HTML = """
<table>
<tr><th>Date Filed</th><th>Description</th><th>Date</th></tr>
<tr>
  <td><a href="https://govdocs.nebraska.gov/docs/pilot/pubs/eofiles/25-06.pdf">25-06</a></td>
  <td><a href="https://govdocs.nebraska.gov/docs/pilot/pubs/eofiles/25-06.pdf">Emergency Relief Due to Power Outages Caused by Winter Storm</a></td>
  <td>03/25/25</td>
</tr>
<tr>
  <td><a href="https://govdocs.nebraska.gov/docs/pilot/pubs/eofiles/25-05.pdf">25-05</a></td>
  <td><a href="https://govdocs.nebraska.gov/docs/pilot/pubs/eofiles/25-05.pdf">Dynamic Pricing</a></td>
  <td>03/21/25</td>
</tr>
<tr>
  <td><a href="https://govdocs.nebraska.gov/docs/pilot/pubs/eofiles/19-02.pdf">19-02</a></td>
  <td><a href="https://govdocs.nebraska.gov/docs/pilot/pubs/eofiles/19-02.pdf">Emergency Relief Due to Weather Events</a></td>
  <td>03/15/19</td>
</tr>
<tr>
  <td><a href="https://govdocs.nebraska.gov/docs/pilot/pubs/eofiles/17-01.pdf">17-01</a></td>
  <td><a href="https://govdocs.nebraska.gov/docs/pilot/pubs/eofiles/17-01.pdf">Emergency Relief for Damage Caused by Kansas Fires</a></td>
  <td>03/13/17</td>
</tr>
<tr>
  <td>March 25, 1987</td>
  <td>A State of emergency exists in eastern Nebraska because of heavy rains</td>
  <td></td>
</tr>
</table>
"""


class TestNebraskaScraper(unittest.TestCase):
    def test_parses_all_rows(self):
        rows = scraper.parse_index_table(FIXTURE_HTML)
        eo_numbers = [r["eo_number"] for r in rows]
        self.assertIn("25-06", eo_numbers)
        self.assertIn("25-05", eo_numbers)
        self.assertIn("19-02", eo_numbers)

    def test_keyword_filter_keeps_weather_drops_administrative(self):
        self.assertTrue(scraper.DECLARATION_KEYWORDS_RE.search("Emergency Relief Due to Power Outages Caused by Winter Storm"))
        self.assertTrue(scraper.DECLARATION_KEYWORDS_RE.search("Emergency Relief Due to Weather Events"))
        self.assertFalse(scraper.DECLARATION_KEYWORDS_RE.search("Dynamic Pricing"))

    def test_unclosed_cell_does_not_swallow_later_rows(self):
        html = """<table>
<tr><td><a href="eofiles/15-03.pdf">15-03</a></td><td>Nebraska Workforce Innovation and Opportunity Act<td>04/01/15
<tr><td><a href="eofiles/15-02.pdf">15-02</a></td><td>Designation of Applicable Elected Representative</td><td>02/17/15</td></tr>
</table>"""
        rows = {r["eo_number"]: r for r in scraper.parse_index_table(html)}
        self.assertEqual(rows["15-03"]["description"], "Nebraska Workforce Innovation and Opportunity Act")
        self.assertEqual(rows["15-03"]["date"], "2015-04-01")
        self.assertEqual(rows["15-02"]["date"], "2015-02-17")
        self.assertTrue(rows["15-03"]["pdf_url"].endswith("/pubs/eofiles/15-03.pdf"))

    def test_date_parsing(self):
        dt = scraper.parse_date("03/25/25")
        self.assertEqual(dt, datetime(2025, 3, 25))

    def test_governor_mapping(self):
        self.assertEqual(scraper.governor_for(datetime(2025, 3, 25)), "Jim Pillen")
        self.assertEqual(scraper.governor_for(datetime(2019, 3, 15)), "Pete Ricketts")
        self.assertEqual(scraper.governor_for(datetime(2017, 3, 13)), "Pete Ricketts")
        self.assertEqual(scraper.governor_for(datetime(2005, 1, 6)), "Dave Heineman")
        self.assertEqual(scraper.governor_for(datetime(2004, 12, 1)), "Mike Johanns")

    def test_undated_pre2000_row_is_not_crashed_on(self):
        # The 1987 narrative row has no href and no parseable Date field -
        # collect() must skip it cleanly rather than error.
        rows = scraper.parse_index_table(FIXTURE_HTML)
        undated = [r for r in rows if r["eo_number"].startswith("March 25")]
        self.assertEqual(len(undated), 1)
        self.assertIsNone(undated[0]["date"])



class TestNotWeatherCandidates(unittest.TestCase):
    def test_covid_and_plain_fuel_shortages_dropped(self):
        for title in ("Coronavirus - Emergency Unemployment Insurance Benefit Relief",
                      "Emergency Relief Due to COVID-19",
                      "Emergency Relief Due to Fuel Supply Shortages",
                      "Easing Propane Supply Shortages",
                      "Supplemental emergency relief: Hurricane impact on fuel supply"):
            self.assertFalse(scraper.is_weather_candidate(title), title)

    def test_weather_caused_shortage_and_storms_kept(self):
        for title in ("Emergency Relief for Fuel Supply Shortages Due to Extreme Cold Temperatures",
                      "Emergency Relief Due to Power Outages Caused by Winter Storm",
                      "Emergency Relief Due to Weather Events"):
            self.assertTrue(scraper.is_weather_candidate(title), title)

class FetchIndexTests(unittest.TestCase):
    """2026-10-07: one 30-second try with no retry failed the run and its retry."""

    def big_index(self, n=150):
        rows = "".join(f'<tr><td><a href="eofiles/20-{i:02d}.pdf">20-{i:02d}</a></td><td>Order {i}</td><td>01/02/20</td></tr>'
                       for i in range(n))
        return f"<table>{rows}</table>"

    def session(self, answers):
        import requests
        calls = []

        class Response:
            def __init__(self, text="", status=200, payload=None):
                self.text, self.status_code, self.payload = text, status, payload

            def raise_for_status(self):
                if self.status_code >= 400:
                    raise requests.HTTPError(f"{self.status_code}", response=self)

            def json(self):
                return self.payload

        class Session:
            def get(self, url, **kwargs):
                calls.append((url, (kwargs.get("headers") or {}).get("User-Agent", "")))
                answer = answers(url, kwargs, len(calls))
                if isinstance(answer, Exception):
                    raise answer
                return Response(*answer) if isinstance(answer, tuple) else Response(answer)
        return Session(), calls

    def test_second_address_or_agent_is_tried(self):
        import requests
        index = self.big_index()

        def answers(url, kwargs, n):
            return requests.Timeout("slow") if n < 3 else index
        session, calls = self.session(answers)
        rows = scraper.fetch_index(session, sleep=lambda s: None)
        self.assertEqual(len(rows), 150)
        self.assertEqual(len(calls), 3)
        self.assertEqual(calls[1][0], scraper.INDEX_URLS[0])           # same page, browser agent
        self.assertIn("Chrome", calls[1][1])

    def test_block_page_falls_back_to_the_internet_archive(self):
        index = self.big_index()

        def answers(url, kwargs, n):
            if url == scraper.WAYBACK_AVAILABLE:
                return ("", 200, {"archived_snapshots": {"closest": {"available": True, "timestamp": "20261001080000"}}})
            if url.startswith("https://web.archive.org/web/20261001080000id_/"):
                return index
            return "<html>Service Unavailable</html>"
        session, _ = self.session(answers)
        rows = scraper.fetch_index(session, sleep=lambda s: None)
        self.assertEqual(len(rows), 150)
        self.assertIn("2026-10-01", scraper.SOURCE_NOTE)
        scraper.SOURCE_NOTE = ""

    def test_nothing_readable_raises_with_the_reasons(self):
        import requests

        def answers(url, kwargs, n):
            if url == scraper.WAYBACK_AVAILABLE:
                return ("", 200, {"archived_snapshots": {}})
            return requests.ConnectionError("refused")
        session, calls = self.session(answers)
        with self.assertRaises(scraper.IndexUnavailable) as caught:
            scraper.fetch_index(session, sleep=lambda s: None)
        self.assertIn("ConnectionError", str(caught.exception))
        self.assertEqual(len([c for c in calls if c[0] in scraper.INDEX_URLS]), 8)


class HandAddedDeclarationTests(unittest.TestCase):
    """manual_declarations.csv: Governor declarations announced by NEMA, outside the executive order index."""

    def rows(self, name):
        import csv
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), name), encoding="utf-8") as handle:
            return list(csv.DictReader(handle))

    def test_each_row_is_dated_sourced_and_announced_by_nema_or_quoted(self):
        # NEMA announcements say so in the description. Rows from other sources
        # (dated news reports, the Governor's proclamations as kept by FMCSA)
        # need a reviewed override that quotes the source it links.
        rows = self.rows("manual_declarations.csv")
        collected = {row["declaration_id"] for row in self.rows("declarations_for_join.csv")}
        overrides = {row["declaration_id"]: row for row in self.rows("hazard_overrides.csv")}
        self.assertTrue(rows)
        self.assertEqual(len({row["declaration_id"] for row in rows}), len(rows))
        for row in rows:
            datetime.strptime(row["date_signed"], "%Y-%m-%d")
            self.assertTrue(row["declaration_id"].startswith("NE-SOE-" + row["date_signed"]), row["declaration_id"])
            self.assertNotIn(row["declaration_id"], collected)
            if row["archive_record_url"].startswith("https://nema.nebraska.gov/"):
                self.assertIn("announced by NEMA", row["event_description"])
                continue
            note = overrides.get(row["declaration_id"])
            self.assertIsNotNone(note, row["declaration_id"])
            self.assertEqual(note["source_url"], row["archive_record_url"], row["declaration_id"])
            self.assertRegex(note["review_note"], r"'[^']*(declar|proclamation)[^']*'", row["declaration_id"])
            self.assertEqual(row["governor"], scraper.governor_for(datetime.strptime(row["date_signed"], "%Y-%m-%d")),
                             row["declaration_id"])

    def test_the_february_2010_ice_jam_emergency_is_compared_on_the_first_day_of_dr_1902(self):
        # An anticipatory declaration that names the hazard, made 29 days before
        # the federal incident period began. Its reviewed event_date compares it
        # on March 6, 2010, and the row, its note and the coverage note flag it.
        import importlib.util
        url = "https://cropwatch.unl.edu/cropwatch-feb-5-2010-ice-jam-emergency-lead-ash-dusting-mid-february"
        row = next(r for r in self.rows("manual_declarations.csv") if r["declaration_id"] == "NE-SOE-2010-02-05")
        note = next(r for r in self.rows("hazard_overrides.csv") if r["declaration_id"] == "NE-SOE-2010-02-05")
        self.assertEqual(row["governor"], "Dave Heineman")
        self.assertEqual(row["date_signed"], "2010-02-05")
        self.assertEqual(row["archive_record_url"], url)
        self.assertIn("ice jam flooding along the lower Platte River", row["event_description"])
        self.assertIn("compared with federal declarations on March 6, 2010", row["event_description"])
        self.assertEqual(note["hazard_category_override"], "flood")
        self.assertEqual(note["event_date"], "2010-03-06")
        gap = datetime.strptime(note["event_date"], "%Y-%m-%d") - datetime.strptime(row["date_signed"], "%Y-%m-%d")
        self.assertEqual(gap.days, 29)
        self.assertIn("'Gov. Dave Heineman has declared a state of emergency due to the potential for ice jam-related "
                      "flooding along the lower Platte River and its tributaries.'", note["review_note"])
        self.assertIn("begins 29 days after the declaration, outside the three-week window", note["review_note"])
        self.assertIn("the 29-day gap is flagged", note["review_note"])
        spec = importlib.util.spec_from_file_location(
            "ne_adapter_note", os.path.join(os.path.dirname(os.path.abspath(__file__)), "nebraska.py"))
        adapter = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(adapter)
        self.assertIn("is compared on March 6, 2010, the first day of DR-1902 (severe storms, ice jams and flooding), "
                      "which begins 29 days after it, outside the three-week window", adapter.COVERAGE_NOTE)
        unmatched = adapter.COVERAGE_NOTE.split("no state declaration has been found yet for")[1].split(";")[0]
        self.assertNotIn("DR-1902", unmatched)

    def test_the_may_2011_flood_emergency_is_dated_by_the_roads_damage_report(self):
        url = "https://govdocs.nebraska.gov/epubs/R6000/B296-2011.pdf"
        row = next(r for r in self.rows("manual_declarations.csv") if r["declaration_id"] == "NE-SOE-2011-05-24")
        note = next(r for r in self.rows("hazard_overrides.csv") if r["declaration_id"] == "NE-SOE-2011-05-24")
        self.assertEqual((row["governor"], row["date_signed"], row["archive_record_url"]), ("Dave Heineman", "2011-05-24", url))
        self.assertEqual((note["hazard_category_override"], note["source_url"], note["event_date"]), ("flood", url, ""))
        self.assertIn("'On May 24, 2011, Nebraska Governor Dave Heineman declared a state of emergency as a preemptive measure "
                      "to ready state resources for flooding along the Platte and Missouri Rivers", note["review_note"])
        self.assertIn("EM-3323 (from June 17) and DR-4014 (June 19 to 21) begin more than three weeks later and stay open",
                      note["review_note"])
        import importlib.util
        spec = importlib.util.spec_from_file_location("nebraska_adapter_2011",
                                                      os.path.join(os.path.dirname(os.path.abspath(__file__)), "nebraska.py"))
        adapter = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(adapter)
        unmatched = adapter.COVERAGE_NOTE.split("no state declaration has been found yet for")[1]
        self.assertNotIn("DR-4013", unmatched)
        for number in ("DR-4014", "EM-3323"):
            self.assertIn(number, unmatched)
        self.assertIn("Governor Heineman's May 24, 2011 state of emergency for flooding along the Platte and Missouri Rivers "
                      "is dated by the Department of Roads' November 2011 Emergency Relief damage report (NE11-1)",
                      adapter.COVERAGE_NOTE)

    def test_every_override_names_a_declaration_the_page_can_hold(self):
        ids = {row["declaration_id"] for row in self.rows("manual_declarations.csv")}
        ids |= {row["declaration_id"] for row in self.rows("declarations_for_join.csv")}
        for row in self.rows("hazard_overrides.csv"):
            if row["declaration_id"].startswith("NE-SOE-"):
                self.assertIn(row["declaration_id"], ids)


if __name__ == "__main__":
    unittest.main()
