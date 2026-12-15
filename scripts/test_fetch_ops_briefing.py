"""Tests for the manual PDF link and missing-issue flag. No network."""
import contextlib
import importlib.util
import io
import sys
import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from unittest import mock
from zoneinfo import ZoneInfo

spec = importlib.util.spec_from_file_location(
    "fetch_ops", Path(__file__).with_name("fetch ops briefing.py"))
fetch = importlib.util.module_from_spec(spec)
sys.modules["fetch_ops"] = fetch
spec.loader.exec_module(fetch)

PDF = "https://content.govdelivery.com/attachments/x/brief.pdf"


def at(hour):
    return datetime(2026, 12, 15, hour, tzinfo=ZoneInfo("America/New_York"))


class Tests(unittest.TestCase):
    def setUp(self):
        d = Path(tempfile.mkdtemp())
        for name, value in [("ARCHIVE_DIR", d), ("HISTORY_CSV", d / "history.csv"),
                            ("eastern_now", lambda: at(17))]:
            p = mock.patch.object(fetch, name, value)
            p.start(); self.addCleanup(p.stop)
        self.dir = d

    def link(self, url=PDF, final=PDF, date="2026-12-15", history=None):
        resp = mock.Mock(url=final, content=b"pdf")
        with mock.patch.object(fetch.requests, "get", return_value=resp), \
             mock.patch.object(fetch, "extract_briefing_date", return_value=date), \
             contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            return fetch.process_manual_link(url, {} if history is None else history)

    def test_direct_link(self):
        self.assertEqual(self.link(), 0)
        self.assertTrue((self.dir / "2026-12-15.pdf").exists())

    def test_email_redirect(self):
        self.assertEqual(self.link(url="https://lnks.gd/l/abc"), 0)

    def test_wrong_host(self):
        self.assertEqual(self.link(url="https://evilgovdelivery.com/a.pdf"), 2)

    def test_bad_redirect(self):
        self.assertEqual(self.link(final="https://example.com/a.pdf"), 2)

    def test_not_a_briefing(self):
        self.assertEqual(self.link(date=None), 2)

    def test_future_date(self):
        self.assertEqual(self.link(date="2026-12-16"), 2)

    def test_does_not_overwrite(self):
        (self.dir / "2026-12-15.pdf").write_bytes(b"original")
        self.assertEqual(self.link(), 0)
        self.assertEqual((self.dir / "2026-12-15.pdf").read_bytes(), b"original")

    def flagged(self, hour, have):
        out = io.StringIO()
        with mock.patch.object(fetch, "eastern_now", lambda: at(hour)), \
             mock.patch.dict(fetch.os.environ, {"GITHUB_STEP_SUMMARY": ""}), \
             contextlib.redirect_stdout(out):
            fetch.flag_missing_issue({d: {} for d in have})
        return out.getvalue()

    def test_afternoon_expects_today(self):
        self.assertIn("2026-12-15", self.flagged(17, ["2026-12-14"]))

    def test_morning_expects_yesterday(self):
        self.assertEqual(self.flagged(6, ["2026-12-14"]), "")

    def test_fallback_tried_when_today_missing(self):
        with mock.patch.object(fetch, "process_rss_source", return_value=(0, "2026-12-13", True)), \
             mock.patch.object(fetch, "is_stale", return_value=False), \
             mock.patch.object(fetch, "KTN_FEED_URL", ""), \
             mock.patch.object(fetch, "process_disaster_center", return_value=(0, None, True)) as dc, \
             contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(fetch.main(), 0)
        dc.assert_called_once()


if __name__ == "__main__":
    unittest.main()
