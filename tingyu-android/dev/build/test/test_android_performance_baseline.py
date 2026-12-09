import argparse
import contextlib
import io
import json
from pathlib import Path
import runpy
import tempfile
import unittest

baseline = runpy.run_path(str(Path(__file__).resolve().parents[1] / "androidPerformanceBaseline.py"))


class AndroidPerformanceBaselineTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.old = Path(self.temp.name) / "before.json"
        self.new = Path(self.temp.name) / "after.json"
        self.args = argparse.Namespace(baseline=self.old, current=self.new, paths=["search"], strict=True)
        self.report = {
            "device": {"sdk": "35"},
            "scenario": "search-fixture",
            "fixture": "glacier-paused-two-songs-no-diagnostics",
            "runtime": {"webViewProvider": "google, 124", "batterySaver": "0"},
            "revision": "archived-artifact",
            "samplingProtocol": baseline["PROTOCOL"],
            "versionCode": 519,
            "iterations": [{"search": {"p95Ms": value}} for value in [85, 89, 93, 96, 99]],
        }
        self.old.write_text(json.dumps(self.report), encoding="utf-8")

    def compare(self):
        self.new.write_text(json.dumps(self.report), encoding="utf-8")
        with contextlib.redirect_stdout(io.StringIO()) as output:
            result = baseline["compare"](self.args)
        return result, json.loads(output.getvalue())

    def test_real_regression_trips_selected_gate(self):
        self.report["iterations"] = [{"search": {"p95Ms": 130}}] * 5
        status, items = self.compare()
        self.assertEqual(status, 1)
        self.assertEqual(items[0]["state"], "regressed")

    def test_missing_route_is_unverified(self):
        self.report["iterations"] = [{"search": {"skip": "destination missing"}}] * 5
        status, items = self.compare()
        self.assertEqual(status, 2)
        self.assertEqual(items[0]["after"], 0)

    def test_changed_fixture_is_incomparable(self):
        self.report["fixture"] = "different-theme"
        with self.assertRaisesRegex(RuntimeError, "same explicit fixture"):
            self.compare()

    def test_core_bridge_changes_include_appearance(self):
        paths = baseline["paths_for_changes"](["src/hooks/useNativePage.ts"])
        self.assertIn("appearance", paths)
        self.assertIn("search", paths)
        self.assertEqual(baseline["paths_for_changes"](["docs/guide.md"]), [])


if __name__ == "__main__":
    unittest.main()
