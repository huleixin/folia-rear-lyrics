import consoleWorker from './index.mjs';
import { hash, json } from './security.mjs';

const ADMIN_ASSETS = new Set(['/admin', '/admin/app.js', '/admin/app.css',
  '/admin/manifest.webmanifest', '/admin/icon.svg', '/admin/sw.js']);
const ADMIN_READS = new Set(['/api/admin/session', '/api/admin/overview', '/api/admin/pro/overview',
  '/api/admin/pro/cards', '/api/admin/pro/products', '/api/admin/pro/accounts']);
const ADMIN_CHANGES = new Set(['/api/admin/login', '/api/admin/logout', '/api/admin/pairings',
  '/api/admin/pro/products', '/api/admin/pro/cards/batch', '/api/admin/pro/cards/batch-mutate']);
const PHONE_GET = new Set(['/api/pro/products', '/api/pro/promo/current']);
const PHONE_POST = new Set(['/api/pro/redemptions/redeem', '/api/pro/redemptions', '/api/pro/status',
  '/api/pro/recover', '/api/pro/unbind', '/api/pro/reset-recovery', '/api/pro/promo/status', '/api/ai/tuner/status']);
const PROOF_HEADERS = {
  'X-Beta-Token': 'X-Tingyu-Shop-Token',
  'X-Beta-Timestamp': 'X-Tingyu-Shop-Timestamp',
  'X-Beta-Nonce': 'X-Tingyu-Shop-Nonce',
  'X-Beta-Signature': 'X-Tingyu-Shop-Signature',
};
const VERIFY_URL = 'https://feedback.20262000.xyz/api/beta/verify';

export function createBetaShopWorker(verifyFetch = fetch) {
  return {
    async fetch(req, env, ctx) {
      const { pathname, search } = new URL(req.url);
      const { method } = req;
      if (method === 'GET' && pathname === '/health') return json({ ok: true, environment: 'private_beta_shop' });
      if (method === 'GET' && pathname === '/admin') {
        const page = await consoleWorker.fetch(req, env, ctx);
        const html = (await page.text())
          .replaceAll('听屿开发者管理中心', '听屿画质购买内测')
          .replaceAll('听屿管理中心', '听屿内测后台');
        return new Response(html, { status: page.status, headers: page.headers });
      }
      if ((method === 'GET' && (ADMIN_ASSETS.has(pathname) || ADMIN_READS.has(pathname))) ||
          ((method === 'POST' || method === 'PATCH') && ADMIN_CHANGES.has(pathname))) {
        return consoleWorker.fetch(req, env, ctx);
      }
      if (search || !(method === 'GET' && PHONE_GET.has(pathname) || method === 'POST' && PHONE_POST.has(pathname))) {
        return json({ error: 'not_found' }, 404);
      }
      const proof = req.headers.get('X-Tingyu-Shop-Proof') || '';
      const headers = new Headers({ 'Content-Type': 'application/json' });
      for (const [target, source] of Object.entries(PROOF_HEADERS)) {
        const value = req.headers.get(source);
        if (!value) return json({ error: 'beta_shop_auth_required' }, 401);
        headers.set(target, value);
      }
      let claim;
      try {
        if (proof.length > 1024) return json({ error: 'beta_shop_auth_required' }, 401);
        claim = JSON.parse(proof);
      } catch {
        return json({ error: 'beta_shop_auth_required' }, 401);
      }
      const body = method === 'POST' ? await req.clone().text() : '';
      if (body.length > 8192) return json({ error: 'body_too_large' }, 413);
      if (claim?.scope !== 'tingyu-beta-shop' || claim.method !== method || claim.path !== pathname ||
          claim.bodyHash !== await hash(body)) {
        return json({ error: 'beta_shop_auth_required' }, 401);
      }
      try {
        const response = await verifyFetch(VERIFY_URL, {
          method: 'POST', headers, body: proof, redirect: 'error', signal: AbortSignal.timeout(5000),
        });
        if (response.status >= 500) return json({ error: 'beta_shop_auth_unavailable' }, 503);
        if (!response.ok || (await response.json()).authorized !== true) {
          return json({ error: 'beta_shop_auth_required' }, 401);
        }
      } catch {
        return json({ error: 'beta_shop_auth_unavailable' }, 503);
      }
      return consoleWorker.fetch(req, env, ctx);
    },
  };
}

export default createBetaShopWorker();
