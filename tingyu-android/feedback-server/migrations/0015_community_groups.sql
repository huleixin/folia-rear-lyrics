-- 0015_community_groups.sql
-- 听屿多 QQ 交流群配置及状态动态管理（由开发者后台手工维护状态与排序，禁止接入第三方实时人数探测）。

CREATE TABLE IF NOT EXISTS community_groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  group_number TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'normal' CHECK(status IN ('normal', 'recommended', 'nearly_full', 'full')),
  sort_order INTEGER NOT NULL DEFAULT 100,
  visible INTEGER NOT NULL DEFAULT 1,
  join_url TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_community_groups_order ON community_groups(visible, sort_order ASC, updated_at DESC);

INSERT OR IGNORE INTO settings (key, value) VALUES ('community_groups_revision', '1');

INSERT OR IGNORE INTO community_groups (id, name, group_number, status, sort_order, visible, join_url, description, created_at, updated_at) VALUES
  (
    'tingyu-partner-2',
    '听屿合伙人 2 群',
    '1053984987',
    'recommended',
    1,
    1,
    'https://qun.qq.com/universal-share/share?ac=1&authKey=Nf17lO2cjTsWoq83J43ob3RCJNipHxntV8GKkFd3gOjWFoqdvDPQdcx9HKPwuxST&busi_data=eyJncm91cENvZGUiOiIxMDUzOTg0OTg3IiwidG9rZW4iOiJTTVBBS3FCSVVocEROamxwNkNqTGU1eGZnZUtURzJHMDhxTnR2cWhtVkJKYU5lZk4zUnRuenhQWnl2a3hsWGt3IiwidWluIjoiMjQ3MzI5NzA1MyJ9&data=7VYXLnC3VGmfWYwWrV0GNd0yMLOX4xluHOibFyZA-ava7KPffp8aruaQv1glPPeBBTK7PGygf3eN11bR3WXbNA&svctype=4&tempid=h5_group_info',
    '',
    1795720000000,
    1795720000000
  ),
  (
    'tingyu-partner-1',
    '听屿合伙人 1 群',
    '991539402',
    'nearly_full',
    2,
    1,
    'https://qm.qq.com/q/F8DX8ixdD2',
    '',
    1795720000000,
    1795720000000
  );
