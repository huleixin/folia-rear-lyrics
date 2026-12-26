CREATE TABLE IF NOT EXISTS stage_packages(id TEXT NOT NULL,version_code INTEGER NOT NULL,manifest_json TEXT NOT NULL,sha256 TEXT NOT NULL,size_bytes INTEGER NOT NULL,object_key TEXT NOT NULL,PRIMARY KEY(id,version_code));
CREATE TABLE IF NOT EXISTS source_objects(release_id TEXT NOT NULL,apk_sha256 TEXT NOT NULL,source_sha256 TEXT NOT NULL,size_bytes INTEGER NOT NULL,object_key TEXT NOT NULL,PRIMARY KEY(release_id,apk_sha256));
CREATE TABLE IF NOT EXISTS catalogue_state(id INTEGER PRIMARY KEY CHECK(id=1),sequence INTEGER NOT NULL,issued_at INTEGER NOT NULL);
INSERT OR IGNORE INTO catalogue_state VALUES(1,1,0);
