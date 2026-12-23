-- Stage Workshop stable production catalog, packages, previews, and monotonic sequence state.
CREATE TABLE IF NOT EXISTS workshop_stable_packages (
    id TEXT NOT NULL,
    version_code INTEGER NOT NULL,
    manifest_json TEXT NOT NULL,
    sha256 TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    object_key TEXT NOT NULL,
    mirror_url TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'staged',
    created_at INTEGER NOT NULL,
    PRIMARY KEY (id, version_code)
);

CREATE TABLE IF NOT EXISTS workshop_stable_previews (
    id TEXT NOT NULL,
    version_code INTEGER NOT NULL,
    sha256 TEXT NOT NULL,
    base64 TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (id, version_code)
);

CREATE TABLE IF NOT EXISTS workshop_stable_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    enabled INTEGER NOT NULL DEFAULT 0,
    sequence INTEGER NOT NULL DEFAULT 1,
    issued_at INTEGER NOT NULL DEFAULT 0
);

INSERT OR IGNORE INTO workshop_stable_state (id, enabled, sequence, issued_at) VALUES (1, 0, 1, 0);
