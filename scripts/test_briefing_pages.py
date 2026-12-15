"""Tests for the Daily Operations Briefing pages and their highlights.

Run from the scripts folder: python3 -m pytest -q test_briefing_pages.py
"""
import csv
import hashlib
import importlib.util
import json
import os
import re
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent

import briefing_highlights as bh  # noqa: E402


def load_pages():
    spec = importlib.util.spec_from_file_location("build_ops_pages_t", HERE / "build ops pages.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def entry(date, text="Heavy Snow – Pacific Northwest", **extra):
    out = {"date": date, "verified": True, "printed_date": date, "pages": 8, "issue_time": "8:30 a.m. ET",
           "parser_version": bh.PARSER_VERSION,
           "sections": {"hazards": {"page": 2, "entries": [{"text": text, "page": 2}], "none": False}},
           "readiness": [{"unit": "NRCC", "status": "Steady State", "page": 7}]}
    out.update(extra)
    return out


class Site:
    """A throwaway archive: history.csv, stand-in PDFs and the page output."""

    def __init__(self, dates):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.brief = root / "archive" / "ops-briefings"
        self.brief.mkdir(parents=True)
        self.rows = []
        for d in dates:
            (self.brief / f"{d}.pdf").write_bytes(b"%PDF-1.4 stand-in for " + d.encode())
            self.rows.append({"date": d, "filename": f"{d}.pdf", "source_url": "https://example.gov/" + d,
                              "archived_at": d + "T13:46:00Z"})
        with (self.brief / "history.csv").open("w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=["date", "filename", "source_url", "archived_at"])
            w.writeheader()
            w.writerows(self.rows)
        self.pages = load_pages()
        self.pages.HISTORY_CSV = self.brief / "history.csv"
        self.pages.SITE_DIR = root / "ops-briefings"
        self.pages.ARCHIVE_HUB_DIR = self.pages.SITE_DIR / "archive"
        self.out = self.pages.SITE_DIR

    def build(self, hls):
        rows = self.pages.load_history()
        self.out.mkdir(parents=True, exist_ok=True)
        self.pages.build_index(rows, hls)
        self.pages.build_day_pages(rows, hls)
        self.pages.build_archive_hub(rows, hls)

    def read(self, name):
        return (self.out / name).read_text(encoding="utf-8")

    def close(self):
        self.tmp.cleanup()


class SplitTests(unittest.TestCase):
    def setUp(self):
        self.p = load_pages()

    def test_name_and_area_keep_the_briefing_words_without_dashes(self):
        self.assertEqual(self.p.split_entry({"text": "Heavy Rain / Flash Flooding – Southeastern U.S."}),
                         ("Heavy Rain / Flash Flooding", "Southeastern U.S."))
        self.assertEqual(self.p.split_entry({"text": "Severe Storms - Plains – Midwest"}), ("Severe Storms", "Plains, Midwest"))
        self.assertEqual(self.p.split_entry({"text": "Hurricane Yani (CAT-1)", "group": "Tropical Activity, South Pacific"}),
                         ("Hurricane Yani (CAT-1)", "South Pacific"))
        self.assertEqual(self.p.split_entry({"text": "Western Pacific: Typhoon Saudel", "group": "Tropical Activity"}),
                         ("Typhoon Saudel", "Western Pacific"))
        self.assertEqual(self.p.split_entry({"text": "G20 Leaders' Summit – Miami, FL", "details": ["ESF-13 engaged"]}),
                         ("G20 Leaders' Summit", "Miami, FL; ESF-13 engaged"))

    def test_hyphenated_words_are_not_split(self):
        self.assertEqual(self.p.split_entry({"text": "Straight-line Winds"}), ("Straight-line Winds", ""))


class PageTests(unittest.TestCase):
    def setUp(self):
        self.site = Site(["2026-08-29", "2026-08-31", "2026-12-13", "2026-12-15"])

    def tearDown(self):
        self.site.close()

    def test_a_new_pdf_without_highlights_leads_and_inherits_nothing(self):
        self.site.build({"2026-12-13": entry("2026-12-13", "Hurricane Yani (CAT-1)")})
        idx = self.site.read("index.html")
        self.assertIn("Tuesday, December 15, 2026", idx)
        self.assertIn('href="/archive/ops-briefings/2026-12-15.pdf"', idx)
        for earlier in ("Hurricane Yani", "Hazards to Watch", "8:30 a.m.", "Steady State", "2026-12-13.pdf#page"):
            self.assertNotIn(earlier, idx)
        d13 = self.site.read("2026-12-13.html")
        self.assertIn("Hurricane Yani", d13)
        self.assertIn('href="/archive/ops-briefings/2026-12-13.pdf#page=2"', d13)
        self.assertIn("Archived issue · 8:30 a.m. ET", d13)

    def test_previous_and_next_only_reach_issues_that_exist(self):
        self.site.build({})
        d29 = self.site.read("2026-08-29.html")
        self.assertIn('href="/ops-briefings/2026-08-31.html" rel="next"', d29)
        self.assertNotIn("2026-08-30", d29)
        self.assertNotIn('rel="prev"', d29)
        d31 = self.site.read("2026-08-31.html")
        self.assertIn('href="/ops-briefings/2026-08-29.html" rel="prev"', d31)
        self.assertIn('href="/ops-briefings/2026-12-13.html" rel="next"', d31)
        options = re.findall(r'<option value="([0-9-]+)"', self.site.read("index.html"))
        self.assertEqual(options, ["2026-12-15", "2026-12-13", "2026-08-31", "2026-08-29"])

    def test_the_archive_works_without_javascript(self):
        self.site.build({})
        idx = self.site.read("index.html")
        self.assertIn('<form class="bt-jump" id="bt-jump" hidden>', idx)  # the picker waits for its script
        for d in ("2026-12-15", "2026-12-13", "2026-08-31", "2026-08-29"):
            self.assertIn(f'href="/ops-briefings/{d}.html"', idx)
            self.assertIn(f'href="/archive/ops-briefings/{d}.pdf"', idx)
        self.assertIn('href="/ops-briefings/archive/2026-08.html"', idx)
        self.assertIn("subscriber/new", idx)
        self.assertIn('href="/declaration-tracker.html"', idx)
        self.assertTrue((self.site.out / "archive" / "2026-12.html").exists())

    def test_pdf_text_is_escaped(self):
        self.site.build({"2026-12-15": entry("2026-12-15", '<script>alert(1)</script> – "Area" & more')})
        idx = self.site.read("index.html")
        self.assertNotIn("<script>alert(1)", idx)
        self.assertIn("&lt;script&gt;alert(1)&lt;/script&gt;", idx)

    def test_pages_carry_canonical_urls_and_no_long_dashes(self):
        self.site.build({"2026-12-15": entry("2026-12-15")})
        for name in ("index.html", "2026-12-15.html", "archive/index.html", "archive/2026-12.html"):
            html = self.site.read(name)
            self.assertRegex(html, r'<link rel="canonical" href="https://www\.disasterdata\.io/ops-briefings/')
            self.assertNotIn("–", html)
            self.assertNotIn("—", html)

    def test_regeneration_is_stable(self):
        hls = {"2026-12-13": entry("2026-12-13")}
        self.site.build(hls)
        first = {p: p.read_bytes() for p in self.site.out.rglob("*.html")}
        self.site.build(hls)
        second = {p: p.read_bytes() for p in self.site.out.rglob("*.html")}
        self.assertEqual(first, second)


class HighlightCacheTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        self.saved = (bh.BRIEF_DIR, bh.CACHE_PATH)
        bh.BRIEF_DIR, bh.CACHE_PATH = self.dir, self.dir / "briefing-highlights.json"
        self.pdf = self.dir / "2026-12-13.pdf"
        self.pdf.write_bytes(b"%PDF-1.4 not a real briefing")
        self.sha = hashlib.sha256(self.pdf.read_bytes()).hexdigest()

    def tearDown(self):
        bh.BRIEF_DIR, bh.CACHE_PATH = self.saved
        self.tmp.cleanup()

    def cache(self, issues):
        bh.CACHE_PATH.write_text(json.dumps({"issues": issues}), encoding="utf-8")

    def test_a_verified_entry_for_the_same_pdf_is_used(self):
        self.cache({"2026-12-13": dict(entry("2026-12-13"), sha256=self.sha)})
        got = bh.highlights_for([{"date": "2026-12-13", "filename": "2026-12-13.pdf"}], save=False)
        self.assertEqual(list(got), ["2026-12-13"])

    def test_an_entry_for_a_different_pdf_is_never_used(self):
        self.cache({"2026-12-13": dict(entry("2026-12-13"), sha256="0" * 64)})
        got = bh.highlights_for([{"date": "2026-12-13", "filename": "2026-12-13.pdf"}], save=False)
        self.assertEqual(got, {})

    def test_an_entry_never_moves_to_another_date(self):
        os.symlink(self.pdf, self.dir / "2026-12-15.pdf")
        self.cache({"2026-12-15": dict(entry("2026-12-13"), sha256=self.sha)})
        got = bh.highlights_for([{"date": "2026-12-15", "filename": "2026-12-15.pdf"}], save=False)
        self.assertEqual(got, {})

    def test_unverified_entries_and_missing_pdfs_give_nothing(self):
        self.cache({"2026-12-13": dict(entry("2026-12-13"), sha256=self.sha, verified=False)})
        rows = [{"date": "2026-12-13", "filename": "2026-12-13.pdf"}, {"date": "2026-12-14", "filename": "2026-12-14.pdf"}]
        self.assertEqual(bh.highlights_for(rows, save=False), {})

    def test_the_cover_date_must_be_the_archive_date(self):
        try:
            import pypdf  # noqa: F401
        except ImportError:
            self.skipTest("pypdf is not installed here")
        real = ROOT / "archive" / "ops-briefings" / "2026-12-13.pdf"
        if not real.exists():
            self.skipTest("the Dec 13 briefing is not in this checkout")
        self.assertTrue(bh.extract(real, "2026-12-13")["verified"])
        moved = bh.extract(real, "2026-12-15")
        self.assertFalse(moved["verified"])
        self.assertIn("not the archive date", moved["reason"])
        self.assertNotIn("sections", moved)


if __name__ == "__main__":
    unittest.main()
