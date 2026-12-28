CREATE TABLE IF NOT EXISTS workshop_v4_sets(
 release_id TEXT NOT NULL,apk_sha256 TEXT NOT NULL,sequence INTEGER NOT NULL,issued_at INTEGER NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('live','retired')),PRIMARY KEY(release_id,apk_sha256)
);
CREATE TABLE IF NOT EXISTS workshop_v4_packages(
 release_id TEXT NOT NULL,apk_sha256 TEXT NOT NULL,id TEXT NOT NULL,version_code INTEGER NOT NULL,
 manifest_json TEXT NOT NULL,sha256 TEXT NOT NULL,size_bytes INTEGER NOT NULL,object_key TEXT NOT NULL,
 preview_sha TEXT,base64 TEXT,
 PRIMARY KEY(release_id,apk_sha256,id,version_code)
);
