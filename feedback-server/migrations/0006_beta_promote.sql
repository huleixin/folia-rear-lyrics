-- feedback-server/migrations/0006_beta_promote.sql
-- 听屿开发者管理中心：私有内测一键转正式版任务状态机、R2 待转正保护标记与正式版关联字段。
-- 严格向前兼容：完整保留 0001-0005 所有表结构与历史数据。

ALTER TABLE releases ADD COLUMN source_beta_release_id TEXT NOT NULL DEFAULT '';

ALTER TABLE beta_apk_objects ADD COLUMN protected_for_promote INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS promote_jobs (
    id TEXT PRIMARY KEY,
    source_release_id TEXT NOT NULL,
    target_release_id TEXT NOT NULL,
    target_channel TEXT NOT NULL DEFAULT 'stable',
    version_name TEXT NOT NULL,
    version_code INTEGER NOT NULL,
    apk_sha256 TEXT NOT NULL,
    apk_size_bytes INTEGER NOT NULL,
    git_commit TEXT NOT NULL DEFAULT '',
    release_notes TEXT NOT NULL DEFAULT '',
    force_update INTEGER NOT NULL DEFAULT 1,
    min_supported_version_code INTEGER NOT NULL DEFAULT 1,
    sync_testing INTEGER NOT NULL DEFAULT 0,
    approved_digest TEXT NOT NULL DEFAULT '',
    authorized_by_admin INTEGER NOT NULL DEFAULT 0,
    authorized_at INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'queued',
    current_step TEXT NOT NULL DEFAULT 'queued',
    steps_json TEXT NOT NULL DEFAULT '{}',
    cnb_tag TEXT NOT NULL DEFAULT '',
    cnb_release_id TEXT NOT NULL DEFAULT '',
    download_urls_json TEXT NOT NULL DEFAULT '[]',
    policy_revision INTEGER NOT NULL DEFAULT 0,
    error_code TEXT NOT NULL DEFAULT '',
    error_message TEXT NOT NULL DEFAULT '',
    runner_run_url TEXT NOT NULL DEFAULT '',
    idempotency_key TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    completed_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_promote_jobs_status ON promote_jobs(status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_promote_jobs_source ON promote_jobs(source_release_id, created_at DESC);
