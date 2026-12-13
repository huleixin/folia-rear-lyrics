-- 0008_announcements_and_dual_node.sql
-- 运营公告系统、富文本版本公告、双节点同步状态与私有内测设备端到端加密公钥存储。

ALTER TABLE releases ADD COLUMN rich_notes_json TEXT NOT NULL DEFAULT '';
ALTER TABLE beta_devices ADD COLUMN enc_public_key_spki TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS announcements (
  id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL DEFAULT 1,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'notice', -- 'notice' | 'donation' | 'feature' | 'maintenance'
  status TEXT NOT NULL DEFAULT 'draft', -- 'draft' | 'scheduled' | 'active' | 'ended' | 'withdrawn'
  rich_content_json TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT 'all', -- 'all' | 'stable' | 'private_beta' | 'version_range' | 'specific_beta_devices'
  min_version_code INTEGER NOT NULL DEFAULT 0,
  max_version_code INTEGER NOT NULL DEFAULT 0,
  target_device_ids_json TEXT NOT NULL DEFAULT '[]',
  frequency_cap TEXT NOT NULL DEFAULT 'once_per_device', -- 'once_per_device' | 'once_per_day' | 'center_only'
  notify_again INTEGER NOT NULL DEFAULT 0,
  priority INTEGER NOT NULL DEFAULT 100,
  starts_at INTEGER NOT NULL DEFAULT 0,
  ends_at INTEGER NOT NULL DEFAULT 0,
  primary_button_json TEXT NOT NULL DEFAULT '{}',
  secondary_button_json TEXT NOT NULL DEFAULT '{}',
  cnb_sync_status TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'synced' | 'failed' | 'private_only'
  cnb_synced_at INTEGER NOT NULL DEFAULT 0,
  cnb_sync_error TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  published_at INTEGER NOT NULL DEFAULT 0,
  withdrawn_at INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_announcements_status_priority ON announcements(status, priority DESC, updated_at DESC);

CREATE TABLE IF NOT EXISTS announcement_revisions (
  id TEXT PRIMARY KEY,
  announcement_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  snapshot_json TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_announcement_revisions_aid ON announcement_revisions(announcement_id, revision DESC);

CREATE TABLE IF NOT EXISTS announcement_images (
  id TEXT PRIMARY KEY,
  filename TEXT NOT NULL UNIQUE,
  r2_key TEXT NOT NULL,
  cnb_path TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  width INTEGER NOT NULL DEFAULT 0,
  height INTEGER NOT NULL DEFAULT 0,
  is_qr INTEGER NOT NULL DEFAULT 0,
  cnb_synced INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS announcement_metrics_daily (
  day_utc TEXT NOT NULL,
  announcement_id TEXT NOT NULL,
  impressions INTEGER NOT NULL DEFAULT 0,
  unique_devices INTEGER NOT NULL DEFAULT 0,
  dismiss_count INTEGER NOT NULL DEFAULT 0,
  primary_clicks INTEGER NOT NULL DEFAULT 0,
  secondary_clicks INTEGER NOT NULL DEFAULT 0,
  center_views INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day_utc, announcement_id)
);

CREATE TABLE IF NOT EXISTS announcement_metric_dedup (
  dedup_key TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS announcement_feed_state (
  channel TEXT PRIMARY KEY, -- 'public' | 'private_beta'
  feed_revision INTEGER NOT NULL DEFAULT 1,
  signed_feed_json TEXT NOT NULL DEFAULT '',
  cnb_sync_status TEXT NOT NULL DEFAULT 'pending',
  cnb_synced_at INTEGER NOT NULL DEFAULT 0,
  cnb_sync_error TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);
