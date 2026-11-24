-- feedback-server/migrations/0010_listening_telemetry.sql
-- 匿名设备每日累计有效听歌秒数统计（仅汇总 installId 不可逆哈希 + day + effective_seconds，绝不存储任何曲目/艺人/歌单/播放明细）。

CREATE TABLE IF NOT EXISTS telemetry_listening_devices (
    device_hash TEXT NOT NULL,
    day TEXT NOT NULL,
    effective_seconds INTEGER NOT NULL DEFAULT 0,
    schema_version INTEGER NOT NULL DEFAULT 1,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (device_hash, day)
);
CREATE INDEX IF NOT EXISTS idx_tld_day ON telemetry_listening_devices(day);
