"""Transactional private feedback synchronization and issue handoff."""
import base64
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import time

from feedback_credentials import API, BACKUP_API, STORE
from feedback_triage import classify, is_synthetic

# tools/feedback_sync.py
DAY_MS = 86400000
RETENTION = 30 * DAY_MS
BASELINE_VERSION = "1.5.105"
FEEDBACK_ID = re.compile(r"TY-[a-f0-9-]{36}\Z")
WORKFLOW = {"investigating", "verification", "historical", "deferred"}
SCHEMA = """
CREATE TABLE IF NOT EXISTS metadata (name TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS runs (id INTEGER PRIMARY KEY, summary TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS round_notes (
  id INTEGER PRIMARY KEY, run INTEGER NOT NULL REFERENCES runs(id), owner TEXT NOT NULL,
  head TEXT NOT NULL, note TEXT NOT NULL, tests TEXT NOT NULL, next TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS issues (
  id TEXT PRIMARY KEY, disposition TEXT NOT NULL, status TEXT NOT NULL,
  fix_commit TEXT, fix_build INTEGER, owner TEXT, module TEXT, worktree TEXT, head TEXT
);
CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY, created_at INTEGER NOT NULL, issue TEXT NOT NULL REFERENCES issues(id),
  version TEXT NOT NULL, version_code INTEGER NOT NULL, fingerprint TEXT NOT NULL,
  priority TEXT NOT NULL, evidence TEXT NOT NULL, source TEXT NOT NULL, run INTEGER,
  detail TEXT NOT NULL, diagnostic BLOB
);
CREATE INDEX IF NOT EXISTS reports_issue ON reports(issue, created_at);
CREATE TABLE IF NOT EXISTS issue_aliases (
  alias TEXT PRIMARY KEY, issue TEXT NOT NULL REFERENCES issues(id)
);
CREATE TABLE IF NOT EXISTS journal (
  id INTEGER PRIMARY KEY, issue TEXT NOT NULL REFERENCES issues(id), at INTEGER NOT NULL,
  owner TEXT NOT NULL, status TEXT NOT NULL, note TEXT NOT NULL, tests TEXT, commit_hash TEXT
);
"""


def protected_directory(path):
    if path.is_symlink():
        raise RuntimeError("Private feedback directory cannot be a symlink")
    path.mkdir(mode=0o700, parents=True, exist_ok=True)
    if os.name == "nt":
        user = subprocess.check_output(["whoami"], text=True).strip()
        result = subprocess.run(["icacls", str(path), "/inheritance:r", "/grant:r", user + ":(OI)(CI)F"],
                                capture_output=True)
        if result.returncode:
            raise RuntimeError("Cannot restrict permissions on private feedback storage")
    else:
        path.chmod(0o700)


def database_path(origin=API):
    # Both configured production hosts refer to the same D1 dataset. Other origins
    # get a separate index so a fixture or staging run cannot advance production.
    name = "production" if origin in (API, BACKUP_API) else hashlib.sha256(origin.encode()).hexdigest()[:24]
    root = STORE / "feedback-sync-v1" / name
    protected_directory(root.parent)
    protected_directory(root)
    return root / "index.sqlite3"


def open_db(path):
    if path.is_symlink():
        raise RuntimeError("Private feedback index cannot be a symlink")
    db = sqlite3.connect(path, timeout=0, isolation_level=None)
    db.row_factory = sqlite3.Row
    try:
        db.execute("PRAGMA foreign_keys=ON")
        db.execute("PRAGMA synchronous=FULL")
        db.executescript(SCHEMA)
    except sqlite3.Error:
        db.close()
        raise
    return db


@contextmanager
def write(db):
    # SQLite owns the process lock and rollback journal. A killed AI process
    # releases the lock and cannot leave committed reports with a stale cursor.
    try:
        db.execute("BEGIN IMMEDIATE")
    except sqlite3.OperationalError as error:
        if error.sqlite_errorcode in (sqlite3.SQLITE_LOCKED, sqlite3.SQLITE_BUSY):
            raise RuntimeError("Private feedback index is busy; retry after the other AI finishes") from None
        raise
    try:
        yield
        db.commit()
    finally:
        if db.in_transaction:
            db.rollback()


def feedback_key(row):
    stamp, identifier = row.get("created_at"), row.get("id")
    if type(stamp) is not int or stamp <= 0 or not isinstance(identifier, str) or not FEEDBACK_ID.fullmatch(identifier):
        raise RuntimeError("Invalid server feedback time or ID")
    return stamp, identifier


def checked_window(client, since, until, version=None):
    if since > until:
        return {}
    filters = {"since": since, "until": until}
    if version:
        filters["version"] = version
    rows = {}
    for row in client.pages(filters, checked=True):
        stamp, identifier = feedback_key(row)
        if not since <= stamp <= until or (version and row.get("version") != version):
            raise RuntimeError("Server feedback lies outside the requested window")
        previous = rows.get(identifier)
        if previous is not None and feedback_key(previous) != (stamp, identifier):
            raise RuntimeError("Inconsistent duplicate server feedback ID")
        rows[identifier] = row
    return rows


def page_boundary(cursor):
    try:
        key = json.loads(base64.b64decode(cursor, validate=True))
        if not isinstance(key, list) or len(key) != 2:
            raise ValueError()
        return feedback_key(dict(zip(("created_at", "id"), key)))
    except (TypeError, ValueError, RuntimeError):
        raise RuntimeError("Invalid server pagination cursor") from None


def verified_record(row, detail, log_bytes):
    if feedback_key(row) != feedback_key(detail) or any(row.get(k) != detail.get(k) for k in
            ("version", "version_code", "category", "issue_id", "log_bytes", "git_commit")):
        raise RuntimeError("Feedback detail does not match its server listing")
    kind, version, fingerprint, code = (detail.get(k) for k in ("category", "version", "issue_id", "version_code"))
    if not isinstance(kind, str) or not isinstance(version, str) or not isinstance(fingerprint, str) or type(code) is not int:
        raise RuntimeError("Invalid server feedback metadata")
    if log_bytes is None:
        if detail.get("log_bytes"):
            raise RuntimeError("Missing verified diagnostic")
        return None
    log = json.loads(log_bytes)
    if not isinstance(log, dict) or any(not isinstance(log.get(k), list) for k in ("events", "crashes")):
        raise RuntimeError("Invalid diagnostic events or crash list")
    if any(not isinstance(row, dict) for k in ("events", "crashes") for row in log[k]):
        raise RuntimeError("Invalid diagnostic row")
    return log


def store_report(db, detail, raw, log, source, run):
    disposition, priority, issue, evidence = classify(detail, log)
    alias = db.execute("SELECT issue FROM issue_aliases WHERE alias=?", (issue,)).fetchone()
    if alias:
        issue = alias["issue"]
    db.execute("INSERT OR IGNORE INTO issues(id,disposition,status) VALUES(?,?,?)",
               (issue, disposition, "pending" if disposition == "bug" else disposition))
    db.execute("""INSERT INTO reports(id,created_at,issue,version,version_code,fingerprint,priority,evidence,source,run,detail,diagnostic)
                  VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""",
               (*feedback_key(detail)[::-1], issue, detail["version"], detail["version_code"], detail["issue_id"],
                priority, evidence, source, run, json.dumps(detail, ensure_ascii=False), raw))
    # A regression requires a known first fixed build and new evidence from that
    # build or later. Report upload time and a version-name string are insufficient.
    db.execute("""UPDATE issues SET status='regression'
                  WHERE id=? AND status IN ('verification','historical') AND fix_build>0 AND fix_build<=?""",
               (issue, detail["version_code"]))
    return disposition


def read_state(db):
    row = db.execute("SELECT value FROM metadata WHERE name='sync'").fetchone()
    if not row:
        return None
    return normalize_run(db, json.loads(row["value"]))


def normalize_run(db, run):
    if "baseline_count" not in run:
        run["baseline_count"] = db.execute("SELECT count(*) FROM reports r JOIN issues i ON i.id=r.issue "
                                           "WHERE r.run=? AND source='baseline' AND i.disposition<>'synthetic'",
                                           (run["run"],)).fetchone()[0]
    return run


def sync(db, client, fetch, *, bootstrap_version=BASELINE_VERSION, recover_retained=False, legacy=()):
    with write(db):
        previous = read_state(db)
        recover_default = previous is None and bootstrap_version is None
        bootstrap_version = bootstrap_version or (previous["baseline_version"] if previous else BASELINE_VERSION)
        if previous and (recover_retained or bootstrap_version != previous["baseline_version"]):
            raise RuntimeError("This private index already has a baseline")
        until = client.server_time()
        if previous and until < previous["scanned_through_ms"]:
            raise RuntimeError("Server clock moved behind the last successful scan")
        floor = until - RETENTION
        baseline = previous["baseline"] if previous else None
        base_rows = {}
        hydrated = {}
        if previous is None:
            base_rows = checked_window(client, floor, until, bootstrap_version)
            baseline_keys = []
            for identifier, row in base_rows.items():
                detail, raw = fetch(client, row)
                log = verified_record(row, detail, raw)
                hydrated[identifier] = detail, raw, log
                if not is_synthetic(detail):
                    baseline_keys.append(feedback_key(detail))
            baseline = list(max(baseline_keys)) if baseline_keys else None

        coverage_start = (previous["coverage_start_ms"] if previous else
                          floor if recover_default or recover_retained or baseline is None else baseline[0])
        since = max(floor, coverage_start)
        rows = checked_window(client, since, until)
        # The server lists ready records only. A pending record can become visible
        # with an older created_at, so scan the retained overlap by ID every time.
        # The older part of the baseline version must also be checked after bootstrap.
        if previous and baseline and floor < coverage_start:
            base_rows = checked_window(client, floor, coverage_start - 1, bootstrap_version)
        rows.update(base_rows)
        seen = {row["id"] for row in db.execute("SELECT id FROM reports")}
        run = db.execute("INSERT INTO runs(summary) VALUES ('{}')").lastrowid
        counts = {"new": 0, "baseline_count": 0, "backfill": 0, "historical_cache": 0, "synthetic": 0, "lx": 0}
        for detail, raw in legacy if previous is None else ():
            if detail["id"] in seen or detail["id"] in rows or detail["created_at"] >= coverage_start:
                continue
            log = verified_record(detail, detail, raw)
            store_report(db, detail, raw, log, "history_cache", run)
            seen.add(detail["id"])
            counts["historical_cache"] += 1

        checkpoint = tuple(previous["checkpoint"]) if previous and previous["checkpoint"] else None
        for row in sorted(rows.values(), key=feedback_key):
            identifier = row["id"]
            if identifier in seen:
                continue
            if identifier in hydrated:
                detail, raw, log = hydrated[identifier]
            else:
                detail, raw = fetch(client, row)
                log = verified_record(row, detail, raw)
            is_baseline = previous is None and identifier in base_rows
            source = "baseline" if is_baseline else "backfill" if previous is None else "incremental"
            disposition = store_report(db, detail, raw, log, source, run)
            if disposition == "synthetic":
                counts["synthetic"] += 1
                continue
            key = feedback_key(detail)
            checkpoint = max(checkpoint or key, key)
            counts["baseline_count" if is_baseline else "backfill" if previous is None else "new"] += 1
            if disposition == "lx":
                counts["lx"] += 1

        gaps = list(previous["possible_gaps_ms"]) if previous else []
        if previous and previous["scanned_through_ms"] < floor:
            gaps.append([previous["scanned_through_ms"], floor])
        summary = dict(counts, run=run, baseline=baseline, checkpoint=checkpoint,
                       baseline_version=bootstrap_version, scanned_since_ms=since,
                       coverage_start_ms=coverage_start, scanned_through_ms=until,
                       retained_from_ms=floor, possible_gaps_ms=gaps,
                       baseline_missing=baseline is None, first_run=previous is None)
        encoded = json.dumps(summary, ensure_ascii=False)
        db.execute("INSERT INTO metadata(name,value) VALUES('sync',?) ON CONFLICT(name) DO UPDATE SET value=excluded.value", (encoded,))
        db.execute("UPDATE runs SET summary=? WHERE id=?", (encoded, run))
        return summary


def git_facts():
    def git(*args):
        result = subprocess.run(["git", *args], text=True, capture_output=True)
        if result.returncode:
            raise RuntimeError("Cannot read Git workspace identity")
        return result.stdout.strip()
    return {"worktree": git("rev-parse", "--show-toplevel"), "head": git("rev-parse", "HEAD"),
            "branch": git("rev-parse", "--abbrev-ref", "HEAD"),
            "changes": git("status", "--porcelain", "--untracked-files=normal").splitlines()}


def handoff(db):
    facts = git_facts()
    db.execute("BEGIN")
    try:
        state = read_state(db)
        return handoff_snapshot(db, facts, state)
    finally:
        db.rollback()


def handoff_snapshot(db, facts, state):
    groups = [dict(r) for r in db.execute("""
        SELECT i.*,count(*) reports, min(priority) priority, min(created_at) first_seen,
               max(created_at) last_seen, sum(run=?) latest_run_reports,
               sum(evidence NOT IN ('insufficient_evidence','lx_signal_unconfirmed')) supported_reports
        FROM issues i JOIN reports r ON i.id=r.issue
        GROUP BY i.id ORDER BY priority, supported_reports DESC, reports DESC, last_seen DESC
        """, (state["run"] if state else -1,))]
    for group in groups:
        group["affected_devices"] = None
        group["feedback_ids"] = [r["id"] for r in db.execute(
            "SELECT id FROM reports WHERE issue=? ORDER BY created_at,id", (group["id"],))]
        history = db.execute("SELECT status,note,tests,commit_hash FROM journal WHERE issue=? ORDER BY id DESC LIMIT 1",
                             (group["id"],)).fetchone()
        group["last_review"] = dict(history) if history else None
    recent = [normalize_run(db, json.loads(r["summary"]))
              for r in db.execute("SELECT summary FROM runs ORDER BY id DESC LIMIT 5")]
    notes = [dict(r) for r in db.execute("SELECT * FROM round_notes ORDER BY id DESC LIMIT 5")]
    review = [g["id"] for g in groups if not g["owner"] and g["supported_reports"]
              and (g["status"] in ("pending", "investigate", "regression")
                   or g["status"] == "deferred" and g["latest_run_reports"])
              and g["disposition"] in ("bug", "investigate")]
    categories = {}
    for group in groups:
        key = group["disposition"]
        categories[key] = categories.get(key, 0) + group["reports"]
    return {"checkpoint": state, "git": facts, "recent_runs": recent, "round_notes": notes,
            "counts_by_disposition": categories, "review_candidates": review[:5], "issues": groups}


def show(db, issue, include_logs=False):
    alias = db.execute("SELECT issue FROM issue_aliases WHERE alias=?", (issue,)).fetchone()
    if alias:
        issue = alias["issue"]
    rows = []
    for r in db.execute("SELECT * FROM reports WHERE issue=? ORDER BY created_at,id", (issue,)):
        row = json.loads(r["detail"])
        if include_logs and r["diagnostic"] is not None:
            row["diagnostic"] = json.loads(r["diagnostic"])
        rows.append(row)
    return {"untrusted_data": True, "reports": rows}


def record_round(db, owner, note, tests, next_work):
    if not all(value.strip() for value in (owner, note, tests, next_work)):
        raise RuntimeError("Round note, tests and next work are required")
    head = git_facts()["head"]
    with write(db):
        state = read_state(db)
        if not state:
            raise RuntimeError("Synchronize feedback before recording a round")
        db.execute("INSERT INTO round_notes(run,owner,head,note,tests,next) VALUES(?,?,?,?,?,?)",
                   (state["run"], owner, head, note, tests, next_work))


def scope_name(module):
    normalized = module.replace("\\", "/").strip("/")
    if not normalized or any(part in ("", ".", "..") for part in normalized.split("/")) or ":" in normalized:
        raise RuntimeError("Use a repository-relative source module path")
    return normalized.casefold()


def claim(db, issue, owner, module, evidence):
    facts = git_facts()
    module = scope_name(module)
    if not owner.strip() or not evidence.strip():
        raise RuntimeError("Owner and verified evidence are required")
    with write(db):
        current = db.execute("SELECT * FROM issues WHERE id=?", (issue,)).fetchone()
        if current is None or current["disposition"] in ("lx", "synthetic", "suggestion"):
            raise RuntimeError("Issue is unavailable for automatic repair")
        if current["owner"] or current["status"] in ("historical", "verification"):
            raise RuntimeError("Issue is already claimed or already has a recorded fix")
        for other in db.execute("SELECT module FROM issues WHERE owner IS NOT NULL"):
            path = other["module"]
            if module == path or module.startswith(path + "/") or path.startswith(module + "/"):
                raise RuntimeError("Source module has another active claim")
        db.execute("UPDATE issues SET status='investigating',owner=?,module=?,worktree=?,head=? WHERE id=?",
                   (owner, module, facts["worktree"], facts["head"], issue))
        db.execute("INSERT INTO journal(issue,at,owner,status,note) VALUES(?,?,?,?,?)",
                   (issue, int(time.time()*1000), owner, "investigating", evidence))


def record(db, issue, owner, status, note, tests="", commit="", fix_build=0):
    if status not in WORKFLOW or not note.strip():
        raise RuntimeError("Issue outcome and technical note are required")
    if status in ("verification", "historical"):
        if not re.fullmatch(r"[a-f0-9]{7,40}", commit) or not tests.strip() or fix_build < 0:
            raise RuntimeError("Recorded fixes require a Git commit and test evidence")
        check = subprocess.run(["git", "merge-base", "--is-ancestor", commit, "HEAD"], capture_output=True)
        if check.returncode:
            raise RuntimeError("Recorded fix commit is not in the current Git history")
    with write(db):
        current = db.execute("SELECT owner FROM issues WHERE id=?", (issue,)).fetchone()
        if current is None or current["owner"] != owner or not owner.strip():
            raise RuntimeError("Only the recorded issue owner can complete or release this claim")
        db.execute("UPDATE issues SET status=?,fix_commit=?,fix_build=?,owner=NULL,module=NULL,worktree=NULL,head=NULL WHERE id=?",
                   (status, commit or None, fix_build or None, issue))
        db.execute("INSERT INTO journal(issue,at,owner,status,note,tests,commit_hash) VALUES(?,?,?,?,?,?,?)",
                   (issue, int(time.time()*1000), owner, status, note, tests, commit))


def link(db, source, target, evidence):
    # Confirmed issue aliases apply to future equivalent evidence without rewriting
    # the original report, attachment, server fingerprint or prior handoff history.
    if source == target or not evidence.strip():
        raise RuntimeError("Two distinct issue IDs and shared root-cause evidence are required")
    with write(db):
        a, b = (db.execute("SELECT * FROM issues WHERE id=?", (identifier,)).fetchone()
                for identifier in (source, target))
        if a is None or b is None or a["owner"] or b["owner"] or a["status"] in ("verification", "historical"):
            raise RuntimeError("Cannot merge an unknown, actively claimed or already fixed source")
        if a["disposition"] not in ("bug", "investigate") or b["disposition"] not in ("bug", "investigate"):
            raise RuntimeError("Only confirmed common Bug evidence can be merged")
        if db.execute("SELECT 1 FROM issue_aliases WHERE alias IN (?,?)", (source, target)).fetchone():
            raise RuntimeError("Use canonical issue IDs")
        db.execute("UPDATE reports SET issue=? WHERE issue=?", (target, source))
        db.execute("UPDATE issue_aliases SET issue=? WHERE issue=?", (target, source))
        db.execute("INSERT INTO issue_aliases(alias,issue) VALUES(?,?)", (source, target))
        db.execute("INSERT INTO journal(issue,at,owner,status,note) VALUES(?,?,?,?,?)",
                   (target, int(time.time()*1000), "local-review", "linked", evidence))

def transfer_claim(db, issue, previous_owner, next_owner, note):
    if not all(value.strip() for value in (previous_owner, next_owner, note)) or previous_owner == next_owner:
        raise RuntimeError("Distinct current and next owners and a handoff note are required")
    with write(db):
        result = db.execute("UPDATE issues SET owner=? WHERE id=? AND owner=?", (next_owner, issue, previous_owner))
        if result.rowcount != 1:
            raise RuntimeError("Current issue owner does not match")
        db.execute("INSERT INTO journal(issue,at,owner,status,note) VALUES(?,?,?,?,?)",
                   (issue, int(time.time()*1000), next_owner, "handoff", note))
