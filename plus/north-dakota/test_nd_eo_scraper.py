"""
Unit tests for nd_eo_scraper.py against markdown-style fixtures matching the
real rendered text of governor.nd.gov's archive and current EO pages.
"""
import csv
import os
import tempfile
import unittest

import nd_eo_scraper as scraper

ARCHIVE_FIXTURE = """
## **2023**

- **2023-04** - April 10, 2023 - Burgum Declares Statewide Emergency for Spring Flooding
- **2023-03** - March 21, 2023 - Burgum Declares Winter Storm Disaster for January Fog and Ice Event
- **2023-07** - June 13, 2023 - Burgum Declares an Emergency and Authorizes the North Dakota National Guard to Help Texas Secure the U.S.-Mexico Border

## **2020**

- **2020-34** - May 30, 2020 - Burgum Declares State of Emergency in Fargo, West Fargo and Cass County, Activates North Dakota National Guard
- **2020-30** - April 24, 2020 - Burgum Declares Statewide Flood Emergency for Spring Flooding
"""

CURRENT_FIXTURE = """
## **2026**

- **2026-03** - [Armstrong Declares Statewide Disaster for Damage from Severe Storms](https://www.governor.nd.gov/sites/default/files/documents/Executive%20Order%202026-03.pdf)
- **2026-01** - [Armstrong Directs State Resources to Be Ready for America 250](https://www.governor.nd.gov/sites/default/files/documents/Executive%20Order%202026-01.pdf)
"""


# The same entries as served: raw HTML, which is what the scraper actually
# receives. Before Sep 2026 the patterns only matched the markdown form above,
# so every run from GitHub found 0 orders.
CURRENT_HTML = """<html><body><main><div class="field--name-body">
<h2><strong>2026</strong></h2>
<ul>
<li><strong>2026-07.1</strong> - <a href="/sites/default/files/documents/Executive%20Order%202026-07.1%20drought.pdf">Armstrong Expands Drought Relief Program to All Counties</a></li>
<li><strong>2026-07</strong> - <a href="/sites/default/files/documents/Executive%20Order%202026-07%20drought%20disaster%20declaration.pdf">Armstrong Declares Drought Disaster</a></li>
<li><strong>2026-06</strong> &ndash; <a href="/sites/default/files/documents/Executive%20Order%202026-06%20rescinding%20TikTok%20ban.pdf">Armstrong Rescinds Ban on TikTok on State-owned Devices</a></li>
<li><strong>2026-05</strong> - <a href="/sites/default/files/documents/Executive%20Order%202026-05%20statewide%20fire%20emergency.pdf">Armstrong Declares Statewide Fire Emergency</a></li>
</ul>
<h2><strong>2024</strong></h2>
<ul>
<li><strong>2024-02</strong> - <a href="https://www.governor.nd.gov/sites/www/files/documents/Executive%20Order%202024-02.pdf">Burgum Declares Emergency for Burleigh and Morton Counties Amid Threat of Ice Jam Flooding</a></li>
</ul>
</div></main></body></html>"""

ARCHIVE_HTML = """<html><body><main>
<h2><strong>2023</strong></h2>
<ul>
<li><strong>2023-04</strong> - April 10, 2023 - Burgum Declares Statewide Emergency for Spring Flooding</li>
<li><strong>2023-07</strong> - June 13, 2023 - Burgum Declares an Emergency and Authorizes the North Dakota National Guard to Help Texas Secure the U.S.-Mexico Border</li>
</ul>
<p>June 1, 2015 - Dalrymple Declares Flood Emergency</p>
</main></body></html>"""


class RawHtmlTests(unittest.TestCase):
    def test_current_page_html(self):
        orders = scraper.parse_current_markdown(CURRENT_HTML)
        self.assertEqual([o["eo_number"] for o in orders], ["2026-07.1", "2026-07", "2026-06", "2026-05", "2024-02"])
        by = {o["eo_number"]: o for o in orders}
        self.assertEqual(by["2026-07"]["title"], "Declares Drought Disaster")
        self.assertEqual(by["2026-07"]["governor"], "Armstrong")
        self.assertEqual(by["2024-02"]["governor"], "Burgum")
        self.assertEqual(by["2026-07"]["url"],
                         "https://www.governor.nd.gov/sites/default/files/documents/"
                         "Executive%20Order%202026-07%20drought%20disaster%20declaration.pdf")

    def test_archive_page_html(self):
        orders = scraper.parse_archive_markdown(ARCHIVE_HTML)
        self.assertEqual([o["eo_number"] for o in orders], ["2023-04", "2023-07"])   # unnumbered 2015 line skipped
        self.assertEqual(orders[0]["title"], "Declares Statewide Emergency for Spring Flooding")
        self.assertEqual(orders[0]["date_text"], "April 10, 2023")

    def test_undated_archive_entry_uses_confirmed_date(self):
        html = ARCHIVE_HTML.replace(
            "<ul>\n<li><strong>2023-04</strong>",
            "<ul>\n<li><strong>2023-10</strong> - Burgum Declares Statewide Emergency for Impacts of Ice Storm</li>\n"
            "<li><strong>2023-04</strong>")
        orders = scraper.parse_archive_markdown(html)
        by = {o["eo_number"]: o for o in orders}
        self.assertIsNone(by["2023-10"]["date_text"])
        self.assertEqual(by["2023-10"]["title"], "Declares Statewide Emergency for Impacts of Ice Storm")
        with tempfile.TemporaryDirectory() as tmp:
            decls = scraper.write_csv(orders, os.path.join(tmp, "a.csv"), os.path.join(tmp, "r.csv"),
                                      os.path.join(tmp, "j.csv"), confirmed_dates=scraper.CONFIRMED_DATES)
        self.assertIn({"id": "ND-EO-2023-10", "date": "2023-12-29"},
                      [{"id": d["declaration_id"], "date": d["date_signed"]} for d in decls])

    def test_every_current_page_declaration_has_a_confirmed_date(self):
        orders = scraper.parse_current_markdown(CURRENT_HTML)
        with tempfile.TemporaryDirectory() as tmp:
            decls = scraper.write_csv(orders, os.path.join(tmp, "a.csv"), os.path.join(tmp, "r.csv"),
                                      os.path.join(tmp, "j.csv"), confirmed_dates=scraper.CONFIRMED_DATES)
        self.assertEqual({d["declaration_id"]: d["date_signed"] for d in decls},
                         {"ND-EO-2026-07": "2026-08-18", "ND-EO-2026-05": "2026-08-07", "ND-EO-2024-02": "2024-02-29"})

    def test_expansion_order_is_not_a_second_declaration(self):
        self.assertFalse(scraper.is_declaration("2026-07.1", "Expands Drought Relief Program to All Counties"))
        self.assertTrue(scraper.is_declaration("2026-07", "Declares Drought Disaster"))
        self.assertTrue(scraper.is_declaration("2026-05", "Declares Statewide Fire Emergency"))

    def test_pdf_dates_feed_the_join(self):
        orders = scraper.parse_current_markdown(CURRENT_HTML)
        for o in orders:
            o["pdf_date"] = {"2026-07": "2026-08-04", "2026-05": "2026-04-17"}.get(o["eo_number"], "")
        with tempfile.TemporaryDirectory() as tmp:
            decls = scraper.write_csv(orders, os.path.join(tmp, "a.csv"), os.path.join(tmp, "r.csv"),
                                      os.path.join(tmp, "j.csv"))
        self.assertEqual({d["declaration_id"]: d["date_signed"] for d in decls},
                         {"ND-EO-2026-07": "2026-08-04", "ND-EO-2026-05": "2026-04-17"})   # 2024-02 has no date yet


class SignedDateTests(unittest.TestCase):
    def test_signature_clause(self):
        text = ("WHEREAS, on June 20, 2025, severe storms struck Enderlin ... "
                "Executed at the State Capitol in Bismarck, North Dakota, this 21st day of June, 2025.")
        self.assertEqual(scraper.signed_date_from_text(text, "2025-05"), "2025-06-21")

    def test_executed_on_date(self):
        text = "WHEREAS drought began May 1, 2026 ... Executed on August 4, 2026."
        self.assertEqual(scraper.signed_date_from_text(text, "2026-07"), "2026-08-04")

    def test_event_dates_alone_are_not_a_signing_date(self):
        self.assertEqual(scraper.signed_date_from_text("WHEREAS, on June 20, 2025, storms struck.", "2025-05"), "")

    def test_other_things_issued_on_a_date_are_not_the_signing_date(self):
        text = "WHEREAS, the National Weather Service issued a Red Flag Warning on August 4, 2026 ..."
        self.assertEqual(scraper.signed_date_from_text(text, "2026-05"), "")
        self.assertEqual(scraper.signed_date_from_text("WHEREAS on the 3rd day of August, 2026 fires began", "2026-05"), "")

    def test_order_on_both_pages_is_written_once(self):
        archive = scraper.parse_archive_markdown(
            "<ul><li><strong>2024-02</strong> - Burgum Declares Emergency for Burleigh and Morton Counties Amid "
            "Threat of Ice Jam Flooding</li></ul>")
        current = scraper.parse_current_markdown(CURRENT_HTML)
        with tempfile.TemporaryDirectory() as tmp:
            decls = scraper.write_csv(archive + current, os.path.join(tmp, "a.csv"), os.path.join(tmp, "r.csv"),
                                      os.path.join(tmp, "j.csv"), confirmed_dates=scraper.CONFIRMED_DATES)
        rows = [d for d in decls if d["declaration_id"] == "ND-EO-2024-02"]
        self.assertEqual(len(rows), 1)
        self.assertTrue(rows[0]["archive_record_url"].endswith(".pdf"))

    def test_this_the_nth_day_of(self):
        self.assertEqual(scraper.signed_date_from_text("Executed this the 18th day of August, 2026.", "2026-07"), "2026-08-18")

    def test_year_must_match_the_order_number(self):
        self.assertEqual(scraper.signed_date_from_text("this 3rd day of January, 2024", "2023-09"), "")


class ArchiveParsingTests(unittest.TestCase):
    def test_parses_numbered_dated_entries(self):
        orders = scraper.parse_archive_markdown(ARCHIVE_FIXTURE)
        self.assertEqual(len(orders), 5)
        first = orders[0]
        self.assertEqual(first["eo_number"], "2023-04")
        self.assertEqual(first["date_text"], "April 10, 2023")

    def test_date_conversion(self):
        self.assertEqual(scraper.parse_date_text("April 10, 2023"), "2023-04-10")

    def test_date_followed_by_comma(self):
        # 2017-14 was left out on 2026-09-26 because its date ends in a comma.
        m = scraper.ARCHIVE_ITEM_RE.search(
            "**2017-14** - August 17, 2017, Burgum Declares Summer Storm Disaster for Three Counties")
        self.assertEqual(m.group("date"), "August 17, 2017")
        self.assertEqual(m.group("title"), "Burgum Declares Summer Storm Disaster for Three Counties")

    def test_2025_06_has_a_confirmed_date(self):
        self.assertEqual(scraper.CONFIRMED_DATES["2025-06"], "2025-09-02")


class CurrentPageParsingTests(unittest.TestCase):
    def test_parses_linked_entries(self):
        orders = scraper.parse_current_markdown(CURRENT_FIXTURE)
        self.assertEqual(len(orders), 2)
        self.assertEqual(orders[0]["eo_number"], "2026-03")
        self.assertTrue(orders[0]["url"].endswith(".pdf"))
        self.assertIsNone(orders[0]["date_text"])


class ClassificationTests(unittest.TestCase):
    def test_flood_emergency_is_declaration(self):
        self.assertTrue(scraper.is_declaration("2023-04", "Declares Statewide Emergency for Spring Flooding"))

    def test_civil_disturbance_excluded_despite_emergency_wording(self):
        # Regression: this is the exact case Claude's own verification pass
        # caught during research - a "state of emergency" title that is
        # actually a civil-disturbance order (May 2020 Fargo protests), not
        # weather. It must never reach declarations_for_join.csv.
        self.assertFalse(scraper.is_declaration(
            "2020-34",
            "Burgum Declares State of Emergency in Fargo, West Fargo and Cass County, "
            "Activates North Dakota National Guard",
        ))

    def test_texas_border_deployment_excluded(self):
        self.assertFalse(scraper.is_declaration(
            "2023-07",
            "Burgum Declares an Emergency and Authorizes the North Dakota National Guard "
            "to Help Texas Secure the U.S.-Mexico Border",
        ))

    def test_governor_lookup(self):
        self.assertEqual(scraper.governor_for("2020-30"), "Burgum")
        self.assertEqual(scraper.governor_for("2026-03"), "Armstrong")
        self.assertEqual(scraper.governor_for("2011-05"), "Dalrymple")


class WriteCsvTests(unittest.TestCase):
    def test_undated_current_page_entry_needs_confirmed_date(self):
        orders = scraper.parse_current_markdown(CURRENT_FIXTURE)
        with tempfile.TemporaryDirectory() as tmp:
            actions_out = os.path.join(tmp, "a.csv")
            rel_out = os.path.join(tmp, "r.csv")
            join_out = os.path.join(tmp, "j.csv")

            # Without a confirmed date, the storm EO must be dropped from
            # the join CSV rather than guessed.
            declarations = scraper.write_csv(orders, actions_out, rel_out, join_out)
            self.assertEqual(len(declarations), 0)

            # With a confirmed date supplied, it is included.
            declarations = scraper.write_csv(
                orders, actions_out, rel_out, join_out,
                confirmed_dates={"2026-03": "2026-06-30"},
            )
            ids = {d["declaration_id"] for d in declarations}
            self.assertIn("ND-EO-2026-03", ids)

    def test_archive_entries_with_parsed_dates_included(self):
        orders = scraper.parse_archive_markdown(ARCHIVE_FIXTURE)
        with tempfile.TemporaryDirectory() as tmp:
            join_out = os.path.join(tmp, "j.csv")
            declarations = scraper.write_csv(
                orders,
                os.path.join(tmp, "a.csv"),
                os.path.join(tmp, "r.csv"),
                join_out,
            )
            ids = {d["declaration_id"] for d in declarations}
            self.assertIn("ND-EO-2023-04", ids)
            self.assertIn("ND-EO-2023-03", ids)
            self.assertIn("ND-EO-2020-30", ids)
            self.assertNotIn("ND-EO-2020-34", ids)
            self.assertNotIn("ND-EO-2023-07", ids)

            with open(join_out, newline="", encoding="utf-8") as f:
                rows = list(csv.DictReader(f))
            self.assertEqual(len(rows), 3)


class UnnumberedArchiveTests(unittest.TestCase):
    """The archive's 2016-and-earlier entries have a date and a title but no
    order number (Oct 2026 wording)."""
    PAGE = """<html><body><main>
<ul><li><strong>2017-01</strong> - February 15, 2017 - Burgum Declares Flood Emergency</li></ul>
<p>April 30, 2015 - Dalrymple Extends Fire Emergency Until May 8</p>
<p>April 1, 2015 - Dalrymple Declares a Fire Emergency Exists</p>
<p>August 19, 2016 - Dalrymple Declares an Emergency exists in Southwest and South Central North Dakota</p>
<p>November 26, 2012 - Dalrymple Declares Circumstances Throughout the State Have Improved to the Extent that Emergency Fire Conditions No Longer Exist.</p>
<p>June 15, 2012 - Dalrymple Declares Flood Emergency for Ward County</p>
<p>June 15, 2012 - Dalrymple Declares State Emergency in Devils Lake Basin</p>
<p>June 15, 2012 - Dalrymple Proclaims a Second Flood Emergency</p>
<p>June 22, 2011 - Revised: Mandatory Evacuation Along the Souris (Mouse) River Due to Flood Emergency</p>
<p>May 27, 2011 - Dalrymple Waives Weight Restriction for Flood Emergency</p>
<p>May 3, 2011 - Dalrymple Declares Winter Storm Emergency and Waives Hours of Service, Weight Restrictions for Power Crews</p>
<p>April 29, 2011 - Dalrymples Declared a State of Emergency to Provide Flood Protection to the Devils Lake Basin</p>
<p>July 3, 2014 - Dalrymple Issues Emergency Declaration to Assist Counties Hard Hit by Overland and Riverine Flooding</p>
<p>July 21, 2011 - Dalrymple Declares Severe Summer Weather Emergency for Dickey and LaMoure Counties</p>
<p>July 29, 2011 - Dalrymple Extends the Flood Emergency Declared April 8</p>
<p>December 30, 2010 - Dalrymple Proclaims a Statewide Winter Storm Emergency</p>
<p>December 28, 2000 - Executive Order 2000-11 Instituting State Emergency Operations Plan</p>
<p>June 1, 1997 - Schafer Declares Flood Disaster</p>
<p>March 1, 2017 - Burgum Declares Flood Emergency</p>
</main></body></html>"""

    def declarations(self):
        orders = scraper.parse_archive_dated(self.PAGE)
        with tempfile.TemporaryDirectory() as tmp:
            out = scraper.write_csv(orders, os.path.join(tmp, "a.csv"), os.path.join(tmp, "r.csv"),
                                    os.path.join(tmp, "j.csv"))
        return {d["declaration_id"]: d for d in out}

    def test_reads_dated_entries_from_2000_through_2016_only(self):
        orders = scraper.parse_archive_dated(self.PAGE)
        days = [scraper.parse_date_text(o["date_text"]) for o in orders]
        self.assertNotIn("1997-06-01", days)
        self.assertNotIn("2017-02-15", days)   # numbered entries stay with parse_archive_markdown
        self.assertNotIn("2017-03-01", days)   # from 2017 the archive numbers its orders
        self.assertIn("2000-12-28", days)
        self.assertEqual(len(orders), 16)

    def test_only_declarations_and_proclamations_for_a_hazard_count(self):
        self.assertEqual(sorted(self.declarations()), [
            "ND-ARCHIVE-2010-12-30", "ND-ARCHIVE-2011-04-29", "ND-ARCHIVE-2011-05-03", "ND-ARCHIVE-2011-07-21",
            "ND-ARCHIVE-2012-06-15",
            "ND-ARCHIVE-2012-06-15-2", "ND-ARCHIVE-2014-07-03", "ND-ARCHIVE-2015-04-01"])

    def test_record_fields(self):
        row = self.declarations()["ND-ARCHIVE-2012-06-15"]
        self.assertEqual(row["event_description"], "Declares Flood Emergency for Ward County")
        self.assertEqual((row["governor"], row["eo_number"], row["date_signed"]), ("Dalrymple", "", "2012-06-15"))
        self.assertEqual(self.declarations()["ND-ARCHIVE-2012-06-15-2"]["event_description"],
                         "Proclaims a Second Flood Emergency")
        # "Dalrymples Declared" has no name prefix to read; the date gives the governor.
        self.assertEqual(self.declarations()["ND-ARCHIVE-2011-04-29"]["governor"], "Dalrymple")

    def test_collect_orders_reads_the_unnumbered_entries(self):
        from unittest import mock

        class Page:
            def __init__(self, text):
                self.text, self.content = text, b""

        pages = {scraper.ARCHIVE_URL: self.PAGE, scraper.CURRENT_URL: CURRENT_HTML}
        with mock.patch.object(scraper, "fetch", side_effect=lambda url: Page(pages.get(url, ""))):
            orders = scraper.collect_orders()
        self.assertIn("April 1, 2015", [o.get("date_text") for o in orders])

    def test_governor_on(self):
        self.assertEqual(scraper.governor_on("2010-12-06"), "Hoeven")
        self.assertEqual(scraper.governor_on("2010-12-07"), "Dalrymple")
        self.assertEqual(scraper.governor_on("2000-12-14"), "Schafer")


class CommittedArchiveRowsTests(unittest.TestCase):
    def test_committed_join_has_the_dalrymple_archive_declarations(self):
        here = os.path.dirname(os.path.abspath(__file__))
        with open(os.path.join(here, "declarations_for_join.csv"), encoding="utf-8") as f:
            rows = list(csv.DictReader(f))
        archive = [r for r in rows if r["declaration_id"].startswith("ND-ARCHIVE-")]
        self.assertEqual(len(archive), 24)
        self.assertEqual(min(r["date_signed"] for r in archive), "2010-12-30")
        self.assertEqual(len({r["declaration_id"] for r in rows}), len(rows))


class CoverageNoteTests(unittest.TestCase):
    def test_refresh_note_matches_the_manifest(self):
        """A refresh (build-plus.py --collect) shows the note collect()
        returns, and a build without collection shows the manifest's."""
        import importlib.util
        import json
        import subprocess
        from pathlib import Path
        from unittest import mock
        here = Path(__file__).resolve().parent
        spec = importlib.util.spec_from_file_location("north_dakota_adapter", here / "north_dakota.py")
        adapter = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(adapter)
        done = subprocess.CompletedProcess(args=[], returncode=0, stdout="", stderr="")
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(adapter.subprocess, "run", return_value=done):
            _, note = adapter.collect(workdir=tmp, scripts_dir=tmp)
        manifest = json.loads((here.parents[1] / "scripts" / "plus" / "state-manifest.json").read_text())
        states = manifest["states"] if isinstance(manifest, dict) else manifest
        self.assertEqual(note, next(st["coverage_note"] for st in states if st["abbreviation"] == "ND"))
        self.assertTrue(note.startswith("2000-present"))


class HandAddedDeclarationTests(unittest.TestCase):
    """manual_declarations.csv carries Hoeven's 2000-2010 weather
    declarations, which the archive does not list. Each is dated from a
    dated news report or the Governor's own release."""

    @staticmethod
    def rows(name="manual_declarations.csv"):
        here = os.path.dirname(os.path.abspath(__file__))
        with open(os.path.join(here, name), newline="", encoding="utf-8") as f:
            return list(csv.DictReader(f))

    def test_dates_read_from_the_sources(self):
        self.assertEqual({r["declaration_id"]: r["date_signed"] for r in self.rows()},
                         {"ND-SOE-2004-03-29": "2004-03-29",
                          "ND-SOE-2005-06-09": "2005-06-09",
                          "ND-SOE-2005-11-30": "2005-11-30",
                          "ND-SOE-2006-03-30": "2006-03-30",
                          "ND-SOE-2007-08-27": "2007-08-27",
                          "ND-SOE-2009-03-16": "2009-03-16",
                          "ND-SOE-2010-01-26": "2010-01-26",
                          "ND-SOE-2010-02-26": "2010-02-26"})

    def test_executive_order_2010_05_is_dated_by_the_ddot_sample_letter(self):
        # Per the ruling on it: the only source for the order's date is a
        # sample letter in the Department of Transportation's 2015 Emergency
        # Relief Manual, and the row and its note say so.
        url = "https://www.dot.nd.gov/divisions/localgov/docs/ddir/ER-Manual.pdf"
        row = next(r for r in self.rows() if r["declaration_id"] == "ND-SOE-2010-02-26")
        note = next(r for r in self.rows("hazard_overrides.csv") if r["declaration_id"] == "ND-SOE-2010-02-26")
        self.assertEqual((row["governor"], row["eo_number"], row["archive_record_url"]), ("Hoeven", "2010-05", url))
        self.assertIn("cited in a sample letter in the Department of Transportation's 2015 Emergency Relief Manual",
                      row["event_description"])
        self.assertEqual((note["hazard_category_override"], note["source_url"], note["event_date"]), ("flood", url, ""))
        self.assertIn("'EXECUTIVE ORDER 2010-05, issued by Governor Hoeven's office on February 26, 2010.'", note["review_note"])
        self.assertIn("The letter is labeled a sample", note["review_note"])
        self.assertIn("flagged as dated by a sample letter", note["review_note"])
        import importlib.util
        spec = importlib.util.spec_from_file_location("north_dakota_adapter_2010",
                                                      os.path.join(os.path.dirname(os.path.abspath(__file__)), "north_dakota.py"))
        north_dakota = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(north_dakota)
        self.assertNotIn("DR-1907", north_dakota.COVERAGE_NOTE.split("no state record yet:")[1])
        self.assertNotIn("EM-3309", north_dakota.COVERAGE_NOTE.split("no state record yet:")[1])
        self.assertIn("Executive Order 2010-05 of February 26, 2010 for the spring flooding (dated only by a sample "
                      "letter in the Department of Transportation's 2015 Emergency Relief Manual)", north_dakota.COVERAGE_NOTE)

    def test_the_november_2005_snow_emergency_carries_the_date_of_the_ap_report(self):
        # The AP's November 30, 2005 blizzard story says Hoeven declared a
        # snow emergency for the southeast (DR-1621: Cass, Ransom, Richland
        # and Sargent counties) but not the day he did it.
        row = next(r for r in self.rows() if r["declaration_id"] == "ND-SOE-2005-11-30")
        self.assertEqual(row["governor"], "Hoeven")
        self.assertEqual(row["archive_record_url"],
                         "https://vindyarchives.com/news/2005/nov/30/utilities-being-restored-after-plains-blizzard")
        self.assertIn("Snow emergency declared for the southeast part of the state", row["event_description"])
        self.assertIn("(AP report of November 30, 2005; the signing day is not given, so the row carries the date of the report)",
                      row["event_description"])

    def test_ids_carry_the_date_and_the_governor_in_office(self):
        for row in self.rows():
            self.assertEqual(row["declaration_id"], "ND-SOE-" + row["date_signed"])
            self.assertEqual(row["governor"], scraper.governor_on(row["date_signed"]), row["declaration_id"])
            self.assertTrue(row["archive_record_url"].startswith("https://"), row["declaration_id"])

    def test_each_names_its_weather_hazard(self):
        for row in self.rows():
            self.assertRegex(row["event_description"].lower(), r"\bflood|\btornado|\bthunderstorm|\bsnow", row["declaration_id"])

    def test_late_orders_are_compared_on_the_storm_they_declare(self):
        # Each order was signed weeks after the storm; the Governor's release
        # of the signing day names the storm's dates.
        dates = {r["declaration_id"]: r.get("event_date") for r in self.rows("hazard_overrides.csv")}
        self.assertEqual({k: dates.get(k) for k in ("ND-EO-2020-41", "ND-EO-2021-14", "ND-EO-2022-09", "ND-EO-2025-06")},
                         {"ND-EO-2020-41": "2020-06-29", "ND-EO-2021-14": "2021-06-07",
                          "ND-EO-2022-09": "2022-11-09", "ND-EO-2025-06": "2025-08-07"})
        signed = {r["declaration_id"]: r["date_signed"] for r in self.rows("declarations_for_join.csv")}
        for key, day in dates.items():
            if day:
                self.assertLess(day, signed[key], key)

    def test_they_only_fill_the_years_before_the_archive(self):
        archive = self.rows("declarations_for_join.csv")
        self.assertFalse({r["declaration_id"] for r in archive} & {r["declaration_id"] for r in self.rows()})
        self.assertLess(max(r["date_signed"] for r in self.rows()),
                        min(r["date_signed"] for r in archive))


if __name__ == "__main__":
    unittest.main()
