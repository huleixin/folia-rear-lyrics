PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS sandbox_meta (singleton INTEGER PRIMARY KEY CHECK(singleton=1), marker TEXT NOT NULL CHECK(marker='tingyu-pro-local-fixtures-v1'));
INSERT OR IGNORE INTO sandbox_meta VALUES (1,'tingyu-pro-local-fixtures-v1');
CREATE TABLE IF NOT EXISTS products(
 sku TEXT PRIMARY KEY, duration_days INTEGER CHECK(duration_days IN (30,365)), price_cents INTEGER NOT NULL CHECK(price_cents>0),
 state TEXT NOT NULL CHECK(state IN ('preview','enabled','disabled')), sort_order INTEGER NOT NULL, mapping_draft TEXT UNIQUE, revision INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS product_history(
 sku TEXT NOT NULL REFERENCES products(sku), revision INTEGER NOT NULL, json TEXT NOT NULL, saved_at INTEGER NOT NULL, PRIMARY KEY(sku,revision)
);
CREATE TABLE IF NOT EXISTS orders(
 id TEXT PRIMARY KEY, subject TEXT NOT NULL, sku TEXT NOT NULL REFERENCES products(sku), cents INTEGER NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('pending','paid','refunded')), created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS order_events(id TEXT PRIMARY KEY, order_id TEXT NOT NULL, fingerprint TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS cards(
 id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, sku TEXT NOT NULL REFERENCES products(sku),
 order_id TEXT UNIQUE REFERENCES orders(id), owner TEXT, note TEXT NOT NULL, issued_at INTEGER NOT NULL,
 used_by TEXT, used_at INTEGER, voided_at INTEGER
);
CREATE TABLE IF NOT EXISTS grant_sources(
 id TEXT PRIMARY KEY, subject TEXT NOT NULL, kind TEXT NOT NULL, capabilities TEXT NOT NULL,
 starts_at INTEGER NOT NULL, duration_ms INTEGER, legacy_expires_at INTEGER, revoked_at INTEGER,
 card_id TEXT UNIQUE REFERENCES cards(id), order_id TEXT UNIQUE REFERENCES orders(id), paid_order_id TEXT UNIQUE, paid_cents INTEGER,
 qualifies INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS grants_for_subject ON grant_sources(subject,starts_at,id);
CREATE TABLE IF NOT EXISTS bindings(subject TEXT PRIMARY KEY, device_id TEXT NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS recoveries(
 id TEXT PRIMARY KEY, subject TEXT NOT NULL, code_hash TEXT NOT NULL UNIQUE, issued_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL, consumed_at INTEGER, invalidated_at INTEGER
);
CREATE TABLE IF NOT EXISTS requests(
 op TEXT NOT NULL, id TEXT NOT NULL, who TEXT NOT NULL, fingerprint TEXT NOT NULL,
 resource_id TEXT, PRIMARY KEY(op,id,who)
);
CREATE TABLE IF NOT EXISTS audit_log(id INTEGER PRIMARY KEY, happened_at INTEGER NOT NULL, actor TEXT NOT NULL, operation TEXT NOT NULL, resource_id TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ai_quota_fixtures(subject TEXT PRIMARY KEY, remaining INTEGER NOT NULL CHECK(remaining>=0));
