-- Isolate the approved public v2 resource set from legacy stable and private-preview inventories.
CREATE TABLE IF NOT EXISTS workshop_stable_v2_packages (
 id TEXT NOT NULL, version_code INTEGER NOT NULL CHECK(version_code=2),
 manifest_json TEXT NOT NULL, sha256 TEXT NOT NULL, size_bytes INTEGER NOT NULL,
 object_key TEXT NOT NULL, preview_sha TEXT NOT NULL, base64 TEXT NOT NULL,
 created_at INTEGER NOT NULL, PRIMARY KEY(id,version_code)
);
CREATE TABLE IF NOT EXISTS workshop_stable_v2_state (
 id INTEGER PRIMARY KEY CHECK(id=1), sequence INTEGER NOT NULL DEFAULT 1,
 enabled INTEGER NOT NULL DEFAULT 0, retired INTEGER NOT NULL DEFAULT 0, issued_at INTEGER NOT NULL DEFAULT 0,
 CHECK(enabled IN (0,1)), CHECK(retired IN(0,1)), CHECK(NOT(enabled=1 AND retired=1))
);
INSERT OR IGNORE INTO workshop_stable_v2_state(id,sequence,enabled,retired,issued_at) VALUES(1,1,0,0,0);

CREATE TABLE IF NOT EXISTS workshop_stable_v2_scenes (
 id TEXT NOT NULL, version_code INTEGER NOT NULL, manifest_json TEXT NOT NULL,
 sha256 TEXT NOT NULL, size_bytes INTEGER NOT NULL, object_key TEXT NOT NULL,
 preview_sha TEXT, base64 TEXT, status TEXT NOT NULL CHECK(status IN ('staged','live','retired')),
 created_at INTEGER NOT NULL, PRIMARY KEY(id,version_code)
);
