-- Isolated new-host private-beta stage package rows. Legacy stable tables are not modified.
CREATE TABLE IF NOT EXISTS workshop_mobile_preview_packages (
    id TEXT NOT NULL, version_code INTEGER NOT NULL,
    manifest_json TEXT NOT NULL, sha256 TEXT NOT NULL, size_bytes INTEGER NOT NULL,
    object_key TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'staged',
    created_at INTEGER NOT NULL, PRIMARY KEY(id,version_code)
);
CREATE TABLE IF NOT EXISTS workshop_mobile_preview_previews (
    id TEXT NOT NULL, version_code INTEGER NOT NULL,
    sha256 TEXT NOT NULL, base64 TEXT NOT NULL, created_at INTEGER NOT NULL,
    PRIMARY KEY(id,version_code)
);
CREATE TABLE IF NOT EXISTS workshop_mobile_preview_state (
    id INTEGER PRIMARY KEY CHECK(id=1), sequence INTEGER NOT NULL DEFAULT 1,
    enabled INTEGER NOT NULL DEFAULT 0, issued_at INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO workshop_mobile_preview_state (id,sequence,enabled,issued_at) VALUES(1,1,0,0);
