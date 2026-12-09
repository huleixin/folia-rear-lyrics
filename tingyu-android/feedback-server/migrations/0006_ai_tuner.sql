-- feedback-server/migrations/0006_ai_tuner.sql
-- 听屿音效 Pro 第三阶段 AI 调音师隔离数据表：
-- 独立记录用户额度、请求幂等状态、每日全局预算熔断及运行开关，绝不影响 0001-0005 反馈/更新/内测表。

-- 1. 用户级 AI 调音额度表（关联可信服务端设备 ID，不信任客户端 isPro）
CREATE TABLE IF NOT EXISTS ai_tuner_users (
    device_id TEXT PRIMARY KEY,
    entitlement_source TEXT NOT NULL DEFAULT 'beta_tester', -- 第三阶段: beta_tester | 第四阶段可扩展: card_key
    daily_used INTEGER NOT NULL DEFAULT 0,
    daily_reset_day TEXT NOT NULL,
    monthly_used INTEGER NOT NULL DEFAULT 0,
    monthly_reset_month TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);

-- 2. 请求幂等与原子预留/结算/退款表
CREATE TABLE IF NOT EXISTS ai_tuner_requests (
    idempotency_key TEXT PRIMARY KEY,
    device_id TEXT NOT NULL,
    status TEXT NOT NULL, -- 'reserved' | 'completed' | 'failed_refunded'
    estimated_cost_usd REAL NOT NULL DEFAULT 0,
    response_json TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_tuner_requests_device ON ai_tuner_requests(device_id, created_at DESC);

-- 3. 每日全局预算与异常熔断表
CREATE TABLE IF NOT EXISTS ai_tuner_daily_budget (
    day TEXT PRIMARY KEY,
    total_requests INTEGER NOT NULL DEFAULT 0,
    total_tokens INTEGER NOT NULL DEFAULT 0,
    estimated_cost_usd REAL NOT NULL DEFAULT 0,
    circuit_open INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL
);

-- 4. AI 调音师服务端开关与风控参数表（默认关闭真实豆包调用）
CREATE TABLE IF NOT EXISTS ai_tuner_config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);

INSERT OR IGNORE INTO ai_tuner_config(key, value, updated_at) VALUES
    ('ai_enabled', 'false', 0),
    ('daily_budget_usd', '5.0', 0),
    ('per_user_daily_limit', '20', 0),
    ('per_user_monthly_limit', '200', 0),
    ('per_request_max_tokens', '1200', 0);
