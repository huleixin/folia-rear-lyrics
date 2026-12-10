import { verified } from './security.mjs';

// Only the independent console-owner login issues a both-products browser session.
export async function hasDriveAccess(req,env) {
  if (env.TINGYU_BETA_SHOP === 'true' || req.headers.has('Authorization')) return false;
  const cookie = /(?:^|;\s*)ty_session=([^;]+)/.exec(req.headers.get('Cookie') || '');
  if (!cookie) return false;
  const claims = await verified(cookie[1],env.FEEDBACK_ADMIN_TOKEN);
  return claims?.kind === 'session' && claims.role === 'admin' && claims.scope === 'android+drive';
}

export async function forwardDrive(req,env) {
  const deny = (error,status) => Response.json({error},{status,headers:{'Cache-Control':'no-store'}});
  if (!await hasDriveAccess(req,env)) return deny('drive_scope_required',403);
  const src = new URL(req.url);
  const write = req.method !== 'GET';
  if (!src.pathname.startsWith('/api/admin/drive/') || (write && (
        req.headers.get('Origin') !== src.origin || req.headers.get('X-Tingyu-Product') !== 'drive'))) {
    return deny('product_or_origin_mismatch',403);
  }
  if (write && /^\/api\/admin\/drive\/releases\/[a-zA-Z0-9._-]+\/publish$/.test(src.pathname)) {
    return deny('local_apk_verification_required',409);
  }
  if (!env.DRIVE_CONSOLE) return deny('drive_service_unavailable',503);
  const upstream = new URL('https://tingyu-drive-api.2473297053.workers.dev');
  upstream.pathname = src.pathname;
  upstream.search = src.search;
  const headers = new Headers({'X-Tingyu-Product':'drive', Origin:upstream.origin});
  if (req.headers.has('Content-Type')) headers.set('Content-Type',req.headers.get('Content-Type'));
  const unifiedRead = !write && src.pathname.startsWith('/api/admin/drive/unified-read/');
  const controller = unifiedRead ? new AbortController() : null;
  let timeout;
  let result;
  try {
    const pending = env.DRIVE_CONSOLE.fetch(new Request(upstream,{method:req.method,headers,
      body:write ? req.body : undefined,duplex:'half',redirect:'manual',signal:controller?.signal}));
    result = unifiedRead ? await Promise.race([pending,new Promise((_,reject)=>{
      timeout=setTimeout(()=>{controller.abort();reject(new Error('source_timeout'));},8000);
    })]) : await pending;
  } catch (error) {
    if (unifiedRead) return deny('drive_service_unavailable',503);
    throw error;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
  const output = new Headers({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  for (const key of ['Content-Type','Content-Disposition']) if (result.headers.has(key)) output.set(key,result.headers.get(key));
  return new Response(result.body,{status:result.status,headers:output});
}
