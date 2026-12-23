import defaults from '../../android/app/src/main/assets/pro-products.json' with { type: 'json' };
import { json, limitedJson } from './security.mjs';

const validPrice = n => Number.isSafeInteger(n) && n > 0 && n <= 1000000;
const validCalls = n => Number.isSafeInteger(n) && n > 0 && n <= 10000;
const contact = (value, format) => typeof value === 'string' && format.test(value.trim()) ? value.trim() : '';

const groups = Object.entries(defaults.groups);
const itemLink = /^https:\/\/(?:www\.)?(?:afdian\.com|ifdian\.net)\/item\/[a-f0-9]{32}\/?$/i;
const alternateHost = /^https:\/\/(?:www\.)?ifdian\.net(?=\/)/i;
const validLink = value => typeof value === 'string' && (value === '' || itemLink.test(value));
function purchaseLink(value) {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!trimmed) return '';
    // Strip sharing metadata and keep the item URL Android accepts.
    const canonical = trimmed.split(/[?#]/, 1)[0];
    return itemLink.test(canonical) ? canonical : null;
}
const qqFormat = /^[0-9]{5,16}$/;

export async function readProProducts(env) {
    const result = await env.DB.prepare("SELECT key,value FROM ai_tuner_config WHERE key IN ('pro_shop_catalog','rear_quality_price_cents')").all();
    const config = Object.fromEntries((result.results ?? []).map(row => [row.key, row.value]));
    let values = {};
    try { values = JSON.parse(config.pro_shop_catalog || '{}') || {}; } catch { /* Preserve bundled prices. */ }
    return {
        contacts: { qq: contact(values.contacts?.qq ?? defaults.contacts.qq, qqFormat) },
        groups: Object.fromEntries(groups.map(([key, fallback]) => {
            const row = values.groups?.[key];
            return [key, {
                afdianUrl: validLink(row?.afdianUrl) ? row.afdianUrl : fallback.afdianUrl,
                enabled: typeof row?.enabled === 'boolean' ? row.enabled : fallback.enabled,
            }];
        })),
        products: defaults.products.map(item => {
            const row = values.products?.[item.id];
            const fallbackPrice = item.id === 'rear-life' ? Number(config.rear_quality_price_cents) : 0;
            const priceCents = validPrice(row?.priceCents) ? row.priceCents : validPrice(fallbackPrice) ? fallbackPrice : item.priceCents;
            const aiCalls = item.aiCalls > 0 && validCalls(row?.aiCalls) ? row.aiCalls : item.aiCalls;
            return { ...item, priceCents, aiCalls, ...(item.group === 'ai'
                ? { spec: aiCalls + ' 次', note: '听屿 AI 通用次数 ' + aiCalls + ' 次' } : {}) };
        }),
    };
}

export async function readClientProProducts(env) {
    const catalog = await readProProducts(env);
    // Keep legacy products internally for historical cards, but sell only unified Pro and AI refills.
    catalog.products = catalog.products.filter(p => p.saleEnabled !== false);
    catalog.groups = Object.fromEntries(Object.entries(catalog.groups)
        .filter(([kind]) => catalog.products.some(p => p.group === kind)));
    for (const row of Object.values(catalog.groups)) {
        if (!alternateHost.test(row.afdianUrl)) continue;
        // Old Android builds only accept afdian.com in afdianUrl.
        row.purchaseUrl = row.afdianUrl;
        row.afdianUrl = row.afdianUrl.replace(alternateHost, 'https://afdian.com');
    }
    return catalog;
}

export async function updateProProducts(req, env, role) {
    if (role !== 'admin') return json({ error: 'admin_required' }, 403);
    const body = await limitedJson(req, 8192);
    const qq = contact(body.contacts?.qq, qqFormat);
    if (body.contacts?.qq && !qq) return json({ error: 'invalid_contact' }, 400);
    const existing = await readProProducts(env);
    const products = {};
    for (const item of defaults.products) {
        const row = body.products?.[item.id];
        const previous = existing.products.find(p => p.id === item.id);
        if (item.saleEnabled === false && !row) {
            products[item.id] = { priceCents: previous.priceCents, aiCalls: previous.aiCalls };
            continue;
        }
        if (item.group === 'stage' && (!row || row.priceCents === 0)) continue;
        if (!validPrice(row?.priceCents) || (item.aiCalls > 0 && !validCalls(row?.aiCalls))) return json({ error: 'invalid_product_configuration' }, 400);
        products[item.id] = { priceCents: row.priceCents, ...(item.aiCalls > 0 ? { aiCalls: row.aiCalls } : {}) };
    }
    const purchaseGroups = {};
    const existingGroups = existing.groups;
    for (const [key] of groups) {
        const row = body.groups?.[key];
        if (row === undefined) {
            purchaseGroups[key] = existingGroups[key];
            continue;
        }
        const url = purchaseLink(row?.afdianUrl);
        if (url === null) {
            return json({ error: 'invalid_purchase_group', group: key, field: 'afdianUrl' }, 400);
        }
        if (typeof row?.enabled !== 'boolean') {
            return json({ error: 'invalid_purchase_group', group: key, field: 'enabled' }, 400);
        }
        purchaseGroups[key] = { afdianUrl: url, enabled: row.enabled };
    }
    await env.DB.prepare("INSERT OR REPLACE INTO ai_tuner_config(key,value,updated_at) VALUES('pro_shop_catalog',?,?)")
        .bind(JSON.stringify({ contacts: { qq }, groups: purchaseGroups, products }), Date.now()).run();
    return json(await readProProducts(env));
}
