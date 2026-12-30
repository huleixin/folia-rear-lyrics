-- Optional APK differences. Never share a row across product or release channels.
CREATE TABLE IF NOT EXISTS release_delta_objects (
  target_release_id TEXT NOT NULL,
  base_release_id TEXT NOT NULL,
  channel TEXT NOT NULL CHECK(channel IN ('stable','private_beta')),
  target_sha256 TEXT NOT NULL,
  target_version_code INTEGER NOT NULL,
  base_sha256 TEXT NOT NULL,
  base_version_code INTEGER NOT NULL,
  base_size_bytes INTEGER NOT NULL,
  patch_sha256 TEXT NOT NULL,
  patch_size_bytes INTEGER NOT NULL,
  r2_key TEXT NOT NULL,
  cnb_url TEXT NOT NULL DEFAULT '',
  uploaded_at INTEGER NOT NULL,
  verified_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(target_release_id,base_release_id)
);
CREATE INDEX IF NOT EXISTS idx_release_delta_targets ON release_delta_objects(channel,target_release_id,target_sha256);
