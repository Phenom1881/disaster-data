"""Maine's hand-added declarations (manual_declarations.csv).

Governor Baldacci's weather emergency proclamations (2003-2010) come from
the Maine State Library's yearly archives of his press releases on Digital
Maine; later rows come from official announcements and dated news. Each row
has to reach the storm join and the page the way a collected declaration does.

Run:  python -m unittest test_me_manual_declarations
"""
import csv
import importlib.util
import unittest
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
MANUAL = HERE / "manual_declarations.csv"
OVERRIDES = HERE / "hazard_overrides.csv"
JOIN_FIELDS = ["declaration_id", "governor", "eo_number", "event_description", "date_signed", "archive_record_url"]
HAZARDS = {"fire", "flood", "winter", "severe_storm", "tropical", "storm_general", "wind", "drought", "exclude"}

# Governor -> (first day in office, first day out).
TERMS = {
    "John E. Baldacci": (date(2003, 1, 1), date(2011, 1, 5)),
    "Paul R. LePage": (date(2011, 1, 5), date(2019, 1, 2)),
    "Janet T. Mills": (date(2019, 1, 2), date(2031, 1, 1)),
}
# The State Library's archive item for each year of Governor Baldacci's press releases.
BALDACCI_ARCHIVE = {2003: 18, 2004: 17, 2005: 16, 2006: 15, 2007: 14, 2008: 13, 2009: 12, 2010: 11}

_SPEC = importlib.util.spec_from_file_location("me_storm_join", HERE / "eo_storm_join.py")
join = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(join)


def read(path):
    with open(path, newline="", encoding="utf-8") as handle:
        return list(csv.DictReader(handle))


class ManualDeclarationTests(unittest.TestCase):
    def test_columns_match_the_join_file(self):
        with open(MANUAL, newline="", encoding="utf-8") as handle:
            self.assertEqual(next(csv.reader(handle)), JOIN_FIELDS)

    def test_ids_are_unique_and_carry_the_signing_date(self):
        ids = [row["declaration_id"] for row in read(MANUAL)]
        self.assertEqual(len(ids), len(set(ids)))
        for row in read(MANUAL):
            # A declaration entered a second time as still in force for a
            # later storm keeps its own signing date and says so in its id.
            self.assertIn(row["declaration_id"], ("ME-SOE-" + row["date_signed"],
                                                  "ME-SOE-" + row["date_signed"] + "-in-force"))

    def test_every_row_is_signed_in_its_governors_term(self):
        for row in read(MANUAL):
            self.assertIn(row["governor"], TERMS, row["declaration_id"])
            start, end = TERMS[row["governor"]]
            self.assertTrue(start <= date.fromisoformat(row["date_signed"]) < end, row["declaration_id"])

    def test_every_row_names_a_hazard_the_storm_join_reads(self):
        for row in read(MANUAL):
            self.assertTrue(join.compatible_event_types(row["event_description"]), row["declaration_id"])

    def test_archive_rows_link_the_press_release_archive_for_their_year(self):
        for row in read(MANUAL):
            if "digitalmaine.com/ogvn_docs/" not in row["archive_record_url"]:
                continue
            year = int(row["date_signed"][:4])
            self.assertEqual(row["governor"], "John E. Baldacci", row["declaration_id"])
            self.assertEqual(row["archive_record_url"],
                             f"https://digitalmaine.com/ogvn_docs/{BALDACCI_ARCHIVE[year]}", row["declaration_id"])

    def test_archive_rows_have_a_reviewed_override_naming_the_release(self):
        notes = {row["declaration_id"]: row for row in read(OVERRIDES)}
        for row in read(MANUAL):
            if "digitalmaine.com/ogvn_docs/" not in row["archive_record_url"]:
                continue
            note = notes.get(row["declaration_id"])
            self.assertIsNotNone(note, row["declaration_id"])
            self.assertTrue(set(note["hazard_category_override"].split(",")) <= HAZARDS, row["declaration_id"])
            self.assertEqual(note["source_url"], row["archive_record_url"], row["declaration_id"])
            self.assertIn("archive of Governor Baldacci", note["review_note"], row["declaration_id"])
            if note["event_date"] and not row["declaration_id"].endswith("-in-force"):
                self.assertLessEqual(note["event_date"], row["date_signed"], row["declaration_id"])

    def test_the_february_2005_emergency_counts_for_the_march_snowstorms_only_as_still_in_force(self):
        # Per the rulings on it: Baldacci's statewide state of emergency of
        # February 11, 2005 was inside Maine's 30-day limit and not found ended
        # when the March 9 and March 11 to 12 snowstorms struck. It is compared
        # on March 7, 2005, so it does not also match DR-1591 (from March 29),
        # which began after the 30 days had run out.
        url = "https://digitalmaine.com/ogvn_docs/16"
        rows = {row["declaration_id"]: row for row in read(MANUAL)}
        row = rows["ME-SOE-2005-02-11-in-force"]
        self.assertEqual((row["governor"], row["date_signed"], row["archive_record_url"]),
                         ("John E. Baldacci", "2005-02-11", url))
        self.assertEqual(rows["ME-SOE-2005-02-11"]["date_signed"], row["date_signed"])
        self.assertIn("matches EM-3209 and EM-3210 only as a declaration still in force", row["event_description"])
        self.assertIn("It is compared on March 7, 2005", row["event_description"])
        self.assertEqual(sorted(key for key in rows if key.endswith("-in-force")), ["ME-SOE-2005-02-11-in-force"])
        note = {n["declaration_id"]: n for n in read(OVERRIDES)}["ME-SOE-2005-02-11-in-force"]
        self.assertEqual((note["hazard_category_override"], note["source_url"], note["event_date"]),
                         ("winter", url, "2005-03-07"))
        self.assertIn("'No state of emergency may continue for longer than 30 days unless renewed by the Governor'",
                      note["review_note"])
        self.assertIn("'On Friday, February 11, I declared that a State of Emergency existed in the State of Maine",
                      note["review_note"])
        self.assertIn("flagged as a declaration in force with no renewal", note["review_note"])
        self.assertIn("outside that of DR-1591", note["review_note"])
        # The comparison day sits inside both March storms' three-week windows
        # and the emergency's 30 days, and before DR-1591's window opens.
        day = date.fromisoformat(note["event_date"])
        for first_day in (date(2005, 3, 9), date(2005, 3, 11)):
            self.assertLessEqual((first_day - day).days, 21)
        self.assertGreater((date(2005, 3, 29) - day).days, 21)
        self.assertLessEqual((day - date(2005, 2, 11)).days, 30)
        spec = importlib.util.spec_from_file_location("maine_adapter_2005", HERE / "maine.py")
        adapter = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(adapter)
        self.assertIn("EM-3209 and EM-3210 (the March 9 and March 11 to 12, 2005 snowstorms) count as matched only "
                      "because Governor Baldacci's statewide state of emergency of February 11, 2005 was still in force, "
                      "within the 30 days Maine law allows.", adapter.COVERAGE_NOTE)
        unmatched = adapter.COVERAGE_NOTE.split("No state declaration has been found for EM-3174")[1].split(";")[0]
        for number in ("EM-3209", "EM-3210"):
            self.assertNotIn(number, unmatched)
        self.assertIn("DR-1591", unmatched)
        self.assertIn("(ME-SOE-2005-02-11-in-force) as a declaration still in force with no renewal, compared on "
                      "March 7, 2005", adapter.CAPABILITIES["known_gaps"][1])

    def test_rows_dated_by_a_report_say_so(self):
        notes = {row["declaration_id"]: row for row in read(OVERRIDES)}
        dated = [row for row in read(MANUAL) if "the signing day is not given" in row["event_description"]]
        self.assertEqual([row["declaration_id"] for row in dated], ["ME-SOE-2007-07-19"])
        for row in dated:
            note = notes[row["declaration_id"]]
            self.assertEqual(note["source_url"], row["archive_record_url"], row["declaration_id"])
            self.assertIn("so the row carries the date of the report", note["review_note"], row["declaration_id"])
        self.assertEqual(notes["ME-SOE-2007-07-19"]["event_date"], "2007-07-11")

    def test_no_row_is_a_renewal_or_extension(self):
        for row in read(MANUAL):
            self.assertNotRegex(row["event_description"], r"(?i)\b(?:renew|extension of|extends the|amend|rescind|terminat)")

    def test_no_long_dashes(self):
        for path in (MANUAL, OVERRIDES):
            text = path.read_text(encoding="utf-8")
            self.assertNotIn("\u2013", text)
            self.assertNotIn("\u2014", text)


if __name__ == "__main__":
    unittest.main()
