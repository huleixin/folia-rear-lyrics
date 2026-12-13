-- feedback-server/migrations/0007_pro_cards_and_ai.sql
-- 听屿音效 Pro 第四阶段：卡密系统、Pro 权益账户、设备绑定（独立于内测设备）、AI Token 预算与运营统计缓存。

-- 1. Pro 权益账户（轻量匿名身份：不绑定手机号或音乐账号，支持恢复码换机/重装恢复）
CREATE TABLE IF NOT EXISTS pro_accounts (
    id TEXT PRIMARY KEY,
    recovery_code_hash TEXT NOT NULL,
    tier TEXT NOT NULL DEFAULT 'pro', -- 'free' | 'pro'
    pro_expires_at INTEGER NOT NULL DEFAULT 0, -- 0 表示永久卡，>0 表示毫秒时间戳
    ai_calls_remaining INTEGER NOT NULL DEFAULT 0,
    ai_tokens_remaining INTEGER NOT NULL DEFAULT 0,
    max_devices INTEGER NOT NULL DEFAULT 2,
    is_internal_tester INTEGER NOT NULL DEFAULT 0, -- 1 表示内部真实 AI 测试白名单
    status TEXT NOT NULL DEFAULT 'active', -- 'active' | 'suspended' | 'revoked'
    note TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pro_accounts_status ON pro_accounts(status, pro_expires_at);

-- 2. Pro 绑定设备表（复用 Keystore ECDSA-P256 PoP 公钥验签，完全独立于 beta_devices）
CREATE TABLE IF NOT EXISTS pro_devices (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    install_id_hash TEXT NOT NULL UNIQUE,
    token_hash TEXT NOT NULL,
    public_key_spki TEXT NOT NULL,
    device_label TEXT NOT NULL DEFAULT '',
    app_version_name TEXT NOT NULL DEFAULT '',
    app_version_code INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active', -- 'active' | 'unbound' | 'revoked'
    bound_at INTEGER NOT NULL,
    last_verified_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pro_devices_account ON pro_devices(account_id, status);

-- 3. 卡密批次表（记录后台生成批次与配置，绝不存储明文卡密）
CREATE TABLE IF NOT EXISTS pro_card_batches (
    id TEXT PRIMARY KEY,
    card_type TEXT NOT NULL, -- 'trial' | 'monthly' | 'yearly' | 'lifetime' | 'ai_topup'
    quantity INTEGER NOT NULL,
    duration_days INTEGER NOT NULL DEFAULT 0, -- 0 表示永久（lifetime）或不改有效期（ai_topup）
    ai_calls_grant INTEGER NOT NULL DEFAULT 0,
    ai_tokens_grant INTEGER NOT NULL DEFAULT 0,
    max_devices INTEGER NOT NULL DEFAULT 2,
    note TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
);

-- 4. 卡密表（仅存加盐 SHA-256 散列与末 4 位脱敏提示）
CREATE TABLE IF NOT EXISTS pro_cards (
    id TEXT PRIMARY KEY,
    batch_id TEXT NOT NULL,
    code_hash TEXT NOT NULL UNIQUE,
    code_hint TEXT NOT NULL,
    card_type TEXT NOT NULL, -- 'trial' | 'monthly' | 'yearly' | 'lifetime' | 'ai_topup'
    duration_days INTEGER NOT NULL DEFAULT 0,
    ai_calls_grant INTEGER NOT NULL DEFAULT 0,
    ai_tokens_grant INTEGER NOT NULL DEFAULT 0,
    max_devices INTEGER NOT NULL DEFAULT 2,
    status TEXT NOT NULL DEFAULT 'active', -- 'active' | 'redeemed' | 'disabled' | 'revoked'
    redeemed_account_id TEXT NOT NULL DEFAULT '',
    redeemed_at INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER NOT NULL DEFAULT 0, -- 卡密本身可兑换截止时间，0 表示长期有效
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pro_cards_status ON pro_cards(status, card_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pro_cards_batch ON pro_cards(batch_id);

-- 5. 升级 AI 调音预算与监控指标表（精确追踪 Token 与调用统计，支持初期 50 万参考/2 万首轮/5 千日上限）
ALTER TABLE ai_tuner_requests ADD COLUMN prompt_tokens INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ai_tuner_requests ADD COLUMN completion_tokens INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ai_tuner_requests ADD COLUMN total_tokens INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ai_tuner_requests ADD COLUMN latency_ms INTEGER NOT NULL DEFAULT 0;

ALTER TABLE ai_tuner_daily_budget ADD COLUMN input_tokens INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ai_tuner_daily_budget ADD COLUMN output_tokens INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ai_tuner_daily_budget ADD COLUMN failed_requests INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ai_tuner_daily_budget ADD COLUMN rate_limited_requests INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ai_tuner_daily_budget ADD COLUMN internal_test_requests INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ai_tuner_daily_budget ADD COLUMN internal_test_tokens INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ai_tuner_daily_budget ADD COLUMN pro_requests INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ai_tuner_daily_budget ADD COLUMN pro_tokens INTEGER NOT NULL DEFAULT 0;

-- 6. 更新/补充保守的初期 AI 测试与正式 Pro 默认配置（默认关闭真实豆包与公开 Pro 服务）
INSERT OR IGNORE INTO ai_tuner_config(key, value, updated_at) VALUES
    ('ai_service_mode', 'internal_test', 0), -- 'local_only' | 'internal_test' | 'public_pro'
    ('public_pro_ai_enabled', 'false', 0),
    ('doubao_api_url', 'https://ark.cn-beijing.volces.com/api/v3/chat/completions', 0),
    ('doubao_model_id', 'doubao-seed-2-1-lite-260915', 0),
    ('free_pool_reference_tokens', '500000', 0),
    ('round_test_token_cap', '20000', 0),
    ('daily_test_token_cap', '5000', 0),
    ('monthly_token_cap', '100000', 0),
    ('per_tester_daily_calls', '10', 0),
    ('per_pro_daily_calls', '30', 0),
    ('per_request_reserved_tokens', '900', 0),
    ('estimated_cost_per_1k_tokens_usd', '0.0008', 0);

-- 7. Pro 与 AI 运营统计缓存表（避免频繁全表扫描 D1）
CREATE TABLE IF NOT EXISTS pro_stats_cache (
    key TEXT PRIMARY KEY,
    payload_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);
