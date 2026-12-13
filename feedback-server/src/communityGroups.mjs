import { json, limitedJson, ipKey, edgeRate, hash } from './security.mjs';

// feedback-server/src/communityGroups.mjs
// 听屿多交流群配置及管理后台 API：
// 1. 公开下发接口 /api/public/community-groups 使用内存隔离缓存 + ETag 304 + Cache-Control，避免频繁查询 D1。
// 2. 完整保留 QQ 加群链接原始字符串（不经过 URL 重序列化），仅拒绝控制字符与非 https/mqqapi 协议。
// 3. 管理员通过管理台人工维护状态（正常 / 推荐加入 / 即将满员 / 已满员）、排序与显隐。

export const ALLOWED_GROUP_STATUSES = ['normal', 'recommended', 'nearly_full', 'full'];
export const COMMUNITY_FOOTER_HINT = '各交流群交流内容一致，无需重复加入。';
const PUBLIC_CACHE_MS = 180_000;
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/;
const publicGroupsCache = new WeakMap();

function normalizeText(raw, maxLen) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, maxLen);
}

function normalizeGroupNumber(raw) {
  const digits = String(raw || '').replace(/\D+/g, '');
  if (digits.length < 5 || digits.length > 15) return '';
  return digits;
}

function normalizeJoinUrl(raw) {
  if (raw === undefined || raw === null) return '';
  const trimmed = String(raw).trim();
  if (!trimmed) return '';
  if (CONTROL_CHARS_RE.test(trimmed) || /\s/.test(trimmed) || trimmed.length > 2048) {
    throw Error('invalid_join_url');
  }
  if (!trimmed.startsWith('https://') && !trimmed.startsWith('mqqapi://')) {
    throw Error('invalid_join_url_scheme');
  }
  // Never run through new URL().toString() so authKey/busi_data/data parameters stay byte-identical.
  return trimmed;
}

function parseGroupPayload(body, existing = null) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw Error('invalid_payload');
  }
  const has = key => Object.prototype.hasOwnProperty.call(body, key);
  const name = has('name')
    ? normalizeText(body.name, 48)
    : existing?.name || '';
  if (!name) throw Error('group_name_required');

  const groupNumber = has('groupNumber')
    ? normalizeGroupNumber(body.groupNumber)
    : existing?.group_number || '';
  if (!groupNumber) throw Error('invalid_group_number');

  const status = has('status')
    ? String(body.status || '').trim()
    : existing?.status || 'normal';
  if (!ALLOWED_GROUP_STATUSES.includes(status)) throw Error('invalid_group_status');

  const rawSort = has('sortOrder') ? Number(body.sortOrder) : Number(existing?.sort_order ?? 100);
  if (!Number.isInteger(rawSort) || rawSort < 0 || rawSort > 99999) {
    throw Error('invalid_sort_order');
  }

  const visible = has('visible')
    ? Boolean(body.visible)
    : existing
      ? existing.visible === 1
      : true;

  const joinUrl = has('joinUrl')
    ? normalizeJoinUrl(body.joinUrl)
    : existing?.join_url || '';

  const description = has('description')
    ? normalizeText(body.description, 120)
    : existing?.description || '';

  return {
    name,
    groupNumber,
    status,
    sortOrder: rawSort,
    visible: visible ? 1 : 0,
    joinUrl,
    description,
  };
}

function formatGroupRow(row) {
  return {
    id: row.id,
    name: row.name,
    groupNumber: row.group_number,
    status: row.status,
    sortOrder: Number(row.sort_order),
    visible: row.visible === 1,
    joinUrl: row.join_url || '',
    description: row.description || '',
    createdAt: Number(row.created_at || 0),
    updatedAt: Number(row.updated_at || 0),
  };
}

function formatPublicGroupRow(row) {
  return {
    id: row.id,
    name: row.name,
    groupNumber: row.group_number,
    status: row.status,
    sortOrder: Number(row.sort_order),
    joinUrl: row.join_url || '',
    description: row.description || '',
    updatedAt: Number(row.updated_at || 0),
  };
}

async function readGroupsRevision(env) {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key='community_groups_revision'").first();
  const parsed = Number(row?.value || 1);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

async function bumpGroupsRevision(env, now) {
  const cur = await readGroupsRevision(env);
  const next = Math.max(cur + 1, now);
  await env.DB.prepare(
    "INSERT INTO settings(key, value) VALUES('community_groups_revision', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
  ).bind(String(next)).run();
  publicGroupsCache.delete(env.DB);
  return next;
}

function etagMatches(headerVal, etag) {
  if (!headerVal || !etag) return false;
  return headerVal.split(',').some(part => part.trim().replace(/^W\//, '') === etag);
}

/** GET /api/public/community-groups — 轻量公开交流群列表（进程内存缓存 + ETag + Cache-Control） */
export async function publicCommunityGroups(req, env) {
  const ip = await ipKey(req, env);
  if (!(await edgeRate(env, 'pubcg', ip, 120))) {
    return json({ error: 'rate_limit' }, 429);
  }
  const now = Date.now();
  let cached = publicGroupsCache.get(env.DB);
  const hit = Boolean(cached && cached.until > now);
  if (!hit) {
    const [revision, rowsRes] = await Promise.all([
      readGroupsRevision(env),
      env.DB.prepare(
        'SELECT id, name, group_number, status, sort_order, join_url, description, updated_at FROM community_groups WHERE visible=1 ORDER BY sort_order ASC, id ASC LIMIT 50',
      ).all(),
    ]);
    const rows = rowsRes?.results || [];
    const payload = {
      schemaVersion: 1,
      revision,
      footerHint: COMMUNITY_FOOTER_HINT,
      updatedAt: rows.reduce((max, r) => Math.max(max, Number(r.updated_at || 0)), 0),
      groups: rows.map(formatPublicGroupRow),
    };
    const raw = JSON.stringify(payload);
    const digest = (await hash(raw)).slice(0, 16);
    const etag = `"cg-${revision}-${digest}"`;
    cached = { raw, etag, revision, until: now + PUBLIC_CACHE_MS };
    publicGroupsCache.set(env.DB, cached);
  }

  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'public, max-age=300, stale-while-revalidate=600',
    ETag: cached.etag,
    'X-Tingyu-Community-Cache': hit ? 'hit' : 'miss',
    'X-Content-Type-Options': 'nosniff',
  };
  if (etagMatches(req.headers.get('If-None-Match'), cached.etag)) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(cached.raw, { status: 200, headers });
}

/** GET /api/admin/community-groups — 管理台列表（含隐藏项） */
export async function listAdminCommunityGroups(env) {
  const [revision, rowsRes] = await Promise.all([
    readGroupsRevision(env),
    env.DB.prepare(
      'SELECT * FROM community_groups ORDER BY sort_order ASC, updated_at DESC, id ASC LIMIT 100',
    ).all(),
  ]);
  return json({
    ok: true,
    revision,
    footerHint: COMMUNITY_FOOTER_HINT,
    items: (rowsRes?.results || []).map(formatGroupRow),
  });
}

/** POST /api/admin/community-groups — 新增交流群 */
export async function createAdminCommunityGroup(req, env, role) {
  if (role !== 'admin') return json({ error: 'admin_required' }, 403);
  let data;
  try {
    const body = await limitedJson(req, 8192);
    data = parseGroupPayload(body, null);
  } catch (err) {
    return json({ error: err?.message || 'invalid_payload' }, 400);
  }
  const now = Date.now();
  const id = 'cg-' + crypto.randomUUID().slice(0, 12);
  await env.DB.prepare(
    'INSERT INTO community_groups(id, name, group_number, status, sort_order, visible, join_url, description, created_at, updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
  ).bind(id, data.name, data.groupNumber, data.status, data.sortOrder, data.visible, data.joinUrl, data.description, now, now).run();
  const revision = await bumpGroupsRevision(env, now);
  const row = await env.DB.prepare('SELECT * FROM community_groups WHERE id=?').bind(id).first();
  return json({ ok: true, revision, item: formatGroupRow(row) }, 201);
}

/** PATCH /api/admin/community-groups/:id — 编辑群信息 / 状态 / 排序 / 显隐 */
export async function updateAdminCommunityGroup(req, env, id, role) {
  if (role !== 'admin') return json({ error: 'admin_required' }, 403);
  const existing = await env.DB.prepare('SELECT * FROM community_groups WHERE id=?').bind(id).first();
  if (!existing) return json({ error: 'community_group_not_found' }, 404);
  let data;
  try {
    const body = await limitedJson(req, 8192);
    data = parseGroupPayload(body, existing);
  } catch (err) {
    return json({ error: err?.message || 'invalid_payload' }, 400);
  }
  const now = Date.now();
  await env.DB.prepare(
    'UPDATE community_groups SET name=?, group_number=?, status=?, sort_order=?, visible=?, join_url=?, description=?, updated_at=? WHERE id=?',
  ).bind(data.name, data.groupNumber, data.status, data.sortOrder, data.visible, data.joinUrl, data.description, now, id).run();
  const revision = await bumpGroupsRevision(env, now);
  const updated = await env.DB.prepare('SELECT * FROM community_groups WHERE id=?').bind(id).first();
  return json({ ok: true, revision, item: formatGroupRow(updated) });
}

/** POST /api/admin/community-groups/reorder — 批量更新排序 */
export async function reorderAdminCommunityGroups(req, env, role) {
  if (role !== 'admin') return json({ error: 'admin_required' }, 403);
  let body;
  try {
    body = await limitedJson(req, 8192);
  } catch (err) {
    return json({ error: err?.message || 'invalid_payload' }, 400);
  }
  const orders = Array.isArray(body?.orders) ? body.orders : null;
  if (!orders || !orders.length || orders.length > 100) {
    return json({ error: 'invalid_orders' }, 400);
  }
  const now = Date.now();
  const stmts = [];
  for (const entry of orders) {
    const id = typeof entry?.id === 'string' ? entry.id.trim() : '';
    const sortOrder = Number(entry?.sortOrder);
    if (!/^[a-zA-Z0-9_-]{2,64}$/.test(id) || !Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 99999) {
      return json({ error: 'invalid_order_entry' }, 400);
    }
    stmts.push(
      env.DB.prepare('UPDATE community_groups SET sort_order=?, updated_at=? WHERE id=?')
        .bind(sortOrder, now, id),
    );
  }
  await env.DB.batch(stmts);
  const revision = await bumpGroupsRevision(env, now);
  const rows = (await env.DB.prepare(
    'SELECT * FROM community_groups ORDER BY sort_order ASC, updated_at DESC, id ASC LIMIT 100',
  ).all())?.results || [];
  return json({ ok: true, revision, items: rows.map(formatGroupRow) });
}

/** DELETE /api/admin/community-groups/:id — 删除交流群 */
export async function deleteAdminCommunityGroup(env, id, role) {
  if (role !== 'admin') return json({ error: 'admin_required' }, 403);
  const res = await env.DB.prepare('DELETE FROM community_groups WHERE id=?').bind(id).run();
  if (!res?.meta?.changes) return json({ error: 'community_group_not_found' }, 404);
  const revision = await bumpGroupsRevision(env, Date.now());
  return json({ ok: true, revision, deletedId: id });
}
