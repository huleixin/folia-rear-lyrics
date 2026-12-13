-- feedback-server/migrations/0012_listening_plays_and_rollups.sql
-- 听歌统计增强：增加单曲有效播放次数（连续/累计有效收听 >= 30 秒计 1 次）及日度听歌聚合列。
-- 严格向前兼容：保留已有 0010 telemetry_listening_devices 历史记录（默认 valid_plays = 0）。

ALTER TABLE telemetry_listening_devices ADD COLUMN valid_plays INTEGER NOT NULL DEFAULT 0;

ALTER TABLE telemetry_daily_rollups ADD COLUMN listening_seconds INTEGER NOT NULL DEFAULT 0;
ALTER TABLE telemetry_daily_rollups ADD COLUMN listening_devices INTEGER NOT NULL DEFAULT 0;
ALTER TABLE telemetry_daily_rollups ADD COLUMN valid_plays INTEGER NOT NULL DEFAULT 0;

INSERT OR IGNORE INTO settings(key, value)
SELECT 'listening_started_day', COALESCE(MIN(day), '') FROM telemetry_listening_devices;

INSERT OR IGNORE INTO settings(key, value) VALUES('listening_plays_started_day', '');
INSERT OR IGNORE INTO settings(key, value) VALUES('listening_min_version_code', '361');
INSERT OR IGNORE INTO settings(key, value) VALUES('listening_min_version_name', '1.5.145');
