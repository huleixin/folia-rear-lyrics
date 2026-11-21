"""Synthetic, local-only regression tests for incremental feedback and AI handoff."""
import base64
from contextlib import closing
import hashlib
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import feedback
import feedback_sync as sync

# tools/test_feedback_sync.py
DAY = sync.DAY_MS
NOW = 100 * DAY
GIT = {"worktree": "test", "head": "abcdef1", "branch": "test", "changes": []}


def report(number, at, *, version="1.5.105", build=321, text="闪退", model="test-device-1", error="NullPointerException", frame="UpdateApi"):
    identifier = f"TY-{number:08x}-1111-4111-a111-000000000000"
    diagnostic = json.dumps({"schema": "tingyu-cloud-diagnostic/1", "events": [], "performance": [],
                             "crashes": [{"type": error, "stack": f" at io.github.huleixin.tingyu.{frame}.execute(File.java:80)"}]}).encode()
    return dict(id=identifier, created_at=at, version=version, version_code=build, git_commit="",
                category="crash", description=text, model=model, issue_id="same-server-fingerprint",
                log_bytes=len(diagnostic), log_hash=hashlib.sha256(diagnostic).hexdigest()), diagnostic


class Server:
    base = "https://fixture.invalid"

    def __init__(self, records=()):
        self.records = {row["id"]: (row, diagnostic) for row, diagnostic in records}
        self.now = NOW
        self.detail_calls = []
        self.failure_on_page = None
        self.corrupt_id = None
        self.list_calls = []

    def server_time(self):
        return self.now

    def pages(self, filters, *, checked):
        assert checked
        self.list_calls.append(filters)
        rows = [row for row, _ in self.records.values() if filters["since"] <= row["created_at"] <= filters["until"]
                and ("version" not in filters or row["version"] == filters["version"])]
        for i, row in enumerate(reversed(rows)):
            if i == self.failure_on_page:
                raise RuntimeError("Pagination stopped")
            yield row

    def json(self, path):
        identifier = path.rsplit("/", 1)[-1]
        self.detail_calls.append(identifier)
        return self.records[identifier][0]

    def request(self, path, **_options):
        identifier = path.split("/")[-2]
        row, body = self.records[identifier]
        if identifier == self.corrupt_id:
            body += b"!"
        return body, {"X-Log-SHA256": row["log_hash"], "X-Log-Bytes": str(row["log_bytes"])}

    def add(self, record):
        self.records[record[0]["id"]] = record


class FeedbackSyncTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.path = Path(self.directory.name) / "test.sqlite3"
        self.db = sync.open_db(self.path)
        self.addCleanup(self.db.close)

    def pull(self, server, **options):
        return sync.sync(self.db, server, feedback.fetch_verified, **options)

    def total(self):
        return self.db.execute("SELECT count(*) FROM reports").fetchone()[0]

    def issue_of(self, record):
        return self.db.execute("SELECT issue FROM reports WHERE id=?", (record[0]["id"],)).fetchone()[0]

    def test_bootstrap_last_real_feedback_and_cross_version_backfill(self):
        late_old = report(4, NOW - 1, version="1.5.98", build=314)
        fixtures = [report(2, NOW - 2), report(3, NOW, model="synthetic"), late_old,
                    report(1, NOW - 3), report(5, NOW - 42, version="1.5.98", build=314)]
        server = Server(fixtures)
        result = self.pull(server)
        self.assertEqual(result["baseline"], list(sync.feedback_key(fixtures[0][0])))
        self.assertEqual(result["baseline_count"], 2)
        self.assertEqual(result["synthetic"], 1)
        self.assertEqual(result["backfill"], 1)
        self.assertEqual(result["checkpoint"], sync.feedback_key(late_old[0]))
        self.assertEqual(result["scanned_since_ms"], NOW - 2)
        server.detail_calls.clear()
        self.assertEqual(self.pull(server)["new"], 0)
        self.assertEqual(server.detail_calls, [])
        self.assertEqual(self.total(), 4)

    def test_timestamp_ties_and_late_visibility_are_deduplicated_by_id(self):
        first = report(5, NOW - 90)
        newest = report(9, NOW - 50, version="1.5.106")
        server = Server([first, newest])
        self.pull(server)
        lower_id_tie = report(1, NOW - 50, version="1.5.107")
        restored = report(2, NOW - 70, version="1.5.106")
        older_baseline = report(3, NOW - 120)
        for row in (lower_id_tie, restored, older_baseline):
            server.add(row)
        result = self.pull(server)
        self.assertEqual(result["new"], 3)
        self.assertEqual(result["checkpoint"], sync.feedback_key(newest[0]))
        self.assertEqual(self.pull(server)["new"], 0)
        self.assertEqual(self.total(), 5)

    def test_future_rows_are_synced_on_the_next_run(self):
        server = Server([report(8, NOW + 1, version="1.5.108")])
        result = self.pull(server)
        self.assertTrue(result["baseline_missing"])
        self.assertIsNone(result["checkpoint"])
        server.now += 1000
        self.assertEqual(self.pull(server)["new"], 1)

    def test_missing_baseline_recovers_retained_history(self):
        old = report(1, NOW - 3 * DAY, version="1.5.98")
        server = Server([old])
        result = self.pull(server)
        self.assertTrue(result["baseline_missing"])
        self.assertEqual(result["backfill"], 1)
        self.assertEqual(result["coverage_start_ms"], NOW - sync.RETENTION)

    def test_fresh_workspace_without_explicit_baseline_recovers_older_versions(self):
        older = report(1, NOW - DAY, version="1.5.98", build=314)
        baseline = report(2, NOW - 3)
        result = self.pull(Server([older, baseline]), bootstrap_version=None)
        self.assertEqual(result["baseline_count"], 1)
        self.assertEqual(result["backfill"], 1)
        self.assertEqual(result["coverage_start_ms"], NOW - sync.RETENTION)

    def test_expired_gap_is_preserved_and_reported(self):
        server = Server([report(6, NOW - DAY)])
        self.pull(server)
        server.now = NOW + 31 * DAY
        result = self.pull(server)
        self.assertEqual(result["possible_gaps_ms"], [[NOW, NOW + DAY]])
        self.assertEqual(self.pull(server)["possible_gaps_ms"], [[NOW, NOW + DAY]])

    def test_bad_pagination_and_partial_download_do_not_move_checkpoint(self):
        server = Server([report(1, NOW - DAY)])
        self.pull(server)
        before = sync.read_state(self.db)
        server.add(report(2, NOW - DAY + 1))
        broken = report(3, NOW - DAY + 2)
        server.add(broken)
        server.failure_on_page = 2
        with self.assertRaisesRegex(RuntimeError, "Pagination"):
            self.pull(server)
        server.failure_on_page = None
        server.corrupt_id = broken[0]["id"]
        with self.assertRaisesRegex(RuntimeError, "checksum"):
            self.pull(server)
        self.assertEqual(sync.read_state(self.db), before)
        self.assertEqual(self.total(), 1)
        server.corrupt_id = None
        self.assertEqual(self.pull(server)["new"], 2)

    def test_atomic_commit_includes_report_issue_and_checkpoint(self):
        server = Server([report(1, NOW - DAY)])
        self.pull(server)
        before = sync.read_state(self.db)
        server.add(report(2, NOW - DAY + 1))
        self.db.execute("CREATE TRIGGER failed_checkpoint BEFORE UPDATE ON runs BEGIN SELECT RAISE(ABORT,'fixture interruption'); END")
        with self.assertRaises(sqlite3.IntegrityError):
            self.pull(server)
        with closing(sync.open_db(self.path)) as reopened:
            self.assertEqual(sync.read_state(reopened), before)
            self.assertEqual(reopened.execute("SELECT count(*) FROM reports").fetchone()[0], 1)
        self.db.execute("DROP TRIGGER failed_checkpoint")
        self.assertEqual(self.pull(server)["new"], 1)

    def test_os_lock_blocks_other_ai_and_recovers_after_process_termination(self):
        child = subprocess.Popen([sys.executable, "-u", "-c",
            "import sqlite3,sys; db=sqlite3.connect(sys.argv[1]); db.execute('BEGIN IMMEDIATE'); print('locked'); sys.stdin.read()",
            str(self.path)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        try:
            self.assertEqual(child.stdout.readline().strip(), "locked")
            with self.assertRaisesRegex(RuntimeError, "busy"):
                self.pull(Server([]))
        finally:
            child.kill()
            child.communicate(timeout=10)
        self.assertTrue(self.pull(Server([]))["first_run"])

    def test_lx_exclusion_is_permanent_and_shared_non_lx_stack_stays_separate(self):
        lx = report(1, NOW - DAY, text="洛雪 LX 自定义音源脚本导入失败")
        public = report(2, NOW - DAY + 1)
        result = self.pull(Server([lx, public]))
        self.assertEqual(result["lx"], 1)
        self.assertNotEqual(self.issue_of(lx), self.issue_of(public))
        with patch.object(sync, "git_facts", return_value=GIT):
            with self.assertRaisesRegex(RuntimeError, "unavailable"):
                sync.claim(self.db, self.issue_of(lx), "WorkBuddy", "src/core", "test")
        with self.assertRaisesRegex(RuntimeError, "confirmed"):
            sync.link(self.db, self.issue_of(lx), self.issue_of(public), "test")

    def test_stack_group_matches_historical_builds_without_merging_other_root(self):
        first = report(1, NOW - DAY)
        other = report(2, NOW - DAY + 1, frame="DifferentModule")
        server = Server([first, other])
        self.pull(server)
        group = self.issue_of(first)
        self.assertNotEqual(group, self.issue_of(other))
        with patch.object(sync, "git_facts", return_value=GIT):
            sync.claim(self.db, group, "Codex", "src/core", "test")
            with self.assertRaisesRegex(RuntimeError, "another active claim"):
                sync.claim(self.db, self.issue_of(other), "WorkBuddy", "src/core/sub", "test")
            with self.assertRaisesRegex(RuntimeError, "owner"):
                sync.record(self.db, group, "WorkBuddy", "deferred", "test")
        with patch.object(sync.subprocess, "run", return_value=subprocess.CompletedProcess([], 0)):
            sync.record(self.db, group, "Codex", "verification", "known fix", "native test", "abcdef1", 323)
        older = report(3, NOW - 20, version="1.5.106", build=322)
        server.add(older)
        self.pull(server)
        self.assertEqual(self.issue_of(older), group)
        self.assertEqual(self.db.execute("SELECT status FROM issues WHERE id=?", (group,)).fetchone()[0], "verification")
        newer = report(4, NOW - 10, version="1.5.107", build=323)
        server.add(newer)
        self.pull(server)
        self.assertEqual(self.db.execute("SELECT status FROM issues WHERE id=?", (group,)).fetchone()[0], "regression")

    def test_handoff_keeps_scope_locked_and_state_visible_to_next_ai(self):
        first = report(1, NOW - DAY)
        self.pull(Server([first]))
        issue = self.issue_of(first)
        with patch.object(sync, "git_facts", return_value=GIT):
            sync.claim(self.db, issue, "Codex", "src/core", "verified")
            with self.assertRaisesRegex(RuntimeError, "does not match"):
                sync.transfer_claim(self.db, issue, "Other", "WorkBuddy", "wrong owner")
            sync.transfer_claim(self.db, issue, "Codex", "WorkBuddy", "continue verified changes")
            with closing(sync.open_db(self.path)) as fresh_session:
                info = sync.handoff(fresh_session)
                self.assertEqual(info["issues"][0]["owner"], "WorkBuddy")
                self.assertEqual(info["issues"][0]["module"], "src/core")
                self.assertEqual(info["checkpoint"], sync.read_state(self.db))
                sync.record(fresh_session, issue, "WorkBuddy", "deferred", "needs device")

    def test_auth_failure_leaves_prior_checkpoint_intact(self):
        server = Server([report(1, NOW - DAY)])
        self.pull(server)
        before = sync.read_state(self.db)
        server.add(report(2, NOW - DAY + 1))
        with patch.object(server, "json", side_effect=RuntimeError("Feedback API returned HTTP 403")):
            with self.assertRaisesRegex(RuntimeError, "403"):
                self.pull(server)
        self.assertEqual(sync.read_state(self.db), before)
        self.assertEqual(self.total(), 1)

    def test_explicit_alias_applies_to_future_without_rewriting_original_detail(self):
        first = report(1, NOW - DAY)
        second = report(2, NOW - DAY + 1, frame="OtherEntry")
        server = Server([first, second])
        self.pull(server)
        a, b = self.issue_of(first), self.issue_of(second)
        sync.link(self.db, b, a, "Both entry points reproduced the same confirmed cause")
        third = report(3, NOW - DAY + 2, frame="OtherEntry")
        server.add(third)
        self.pull(server)
        self.assertEqual(self.issue_of(third), a)
        self.assertEqual(sync.show(self.db, b)["reports"][1], second[0])

    def test_checked_pagination_handles_unsorted_pages_and_ties(self):
        rows = [report(i, NOW - (i < 3))[0] for i in range(1, 5)]
        frontier = min(sync.feedback_key(row) for row in (rows[3], rows[2]))
        cursor = base64.b64encode(json.dumps(frontier).encode()).decode()
        client = object.__new__(feedback.Client)
        pages = iter([{"items": [rows[2], rows[3]], "nextCursor": cursor},
                      {"items": [rows[1], rows[0]], "nextCursor": None}])
        client.json = lambda path: next(pages)
        self.assertEqual({r["id"] for r in client.pages({}, checked=True)}, {r["id"] for r in rows})
        pages = iter([{"items": [rows[2], rows[3]], "nextCursor": cursor},
                      {"items": [rows[2]], "nextCursor": None}])
        with self.assertRaisesRegex(RuntimeError, "boundary"):
            list(client.pages({}, checked=True))


if __name__ == "__main__":
    unittest.main()
