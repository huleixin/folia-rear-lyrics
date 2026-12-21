import http from 'node:http';
import { randomBytes, createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync, lstatSync, realpathSync, existsSync } from 'node:fs';
import { basename, dirname, isAbsolute, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { openLedger, LedgerError } from './ledger.mjs';
import { createFixtureLeaseIssuer } from './fixture-lease.mjs';

const HOST = '127.0.0.1';
const MAX_BODY = 16_384;
const SESSION_MS = 30 * 60_000;
const SAFE_ROLE = new Set(['admin', 'tester']);
const digest = x => createHash('sha256').update(x).digest();
const token = () => randomBytes(32).toString('base64url');
const safeToken = x => typeof x === 'string' && /^[A-Za-z0-9_-]{32,120}$/.test(x);
const pages = new Map([
    ['/admin', ['admin.html', 'text/html; charset=utf-8']],
    ['/admin.mjs', ['admin.mjs', 'text/javascript; charset=utf-8']],
    ['/preview', ['preview.html', 'text/html; charset=utf-8']],
    ['/preview.mjs', ['preview.mjs', 'text/javascript; charset=utf-8']],
]);
const knownRoutes = new Map([
    ['GET /api/admin/catalog', ['admin', x => x.ledger.listProducts()]],
    ['POST /api/admin/catalog', ['admin', x => x.ledger.saveProduct(x.body, 'fixture-admin')]],
    ['GET /api/admin/catalog/history', ['admin', x => x.ledger.productHistory(x.q.get('sku') ?? '')]],
    ['POST /api/admin/catalog/restore', ['admin', x => x.ledger.restoreProduct(x.body, 'fixture-admin')]],
    ['GET /api/admin/cards', ['admin', x => x.ledger.listCards(query(x.q, 'sku', 'status'))]],
    ['POST /api/admin/cards', ['admin', x => x.ledger.issueCard(x.body, 'fixture-admin')]],
    ['POST /api/admin/cards/void', ['admin', x => x.ledger.voidCard(x.body, 'fixture-admin')]],
    ['GET /api/admin/orders', ['admin', x => x.ledger.listOrders()]],
    ['POST /api/admin/orders/simulate', ['admin', x => x.simulate(x.body)]],
    ['POST /api/admin/orders/fixture-callback', ['admin', x => x.callback(x.body)]],
    ['POST /api/admin/history', ['admin', x => x.ledger.addHistoricalFixture(x.body, 'fixture-admin')]],
    ['GET /api/admin/entitlement', ['admin', x => x.ledger.entitlements(x.q.get('subject') ?? '')]],
    ['GET /api/admin/quote', ['admin', x => x.ledger.differenceQuote(x.q.get('subject') ?? '')]],
    ['GET /api/admin/audit', ['admin', x => x.ledger.audit()]],
    ['GET /api/admin/flags', ['admin', x => x.flags]],
    ['POST /api/admin/flags', ['admin', x => x.setFlags(x.body)]],
    ['GET /api/test/flags', ['tester', x => x.flags]],
    ['GET /api/test/catalog', ['tester', x => x.flags.showNew && !x.flags.legacyView ? x.ledger.listProducts().filter(p => p.state !== 'disabled')
        .map(({sku, durationDays, priceCents, state, sortOrder}) => ({sku, durationDays, priceCents, state, sortOrder})) : []]],
    ['GET /api/test/entitlement', ['tester', x => x.ledger.entitlements(x.q.get('subject') ?? '')]],
    ['POST /api/test/lease', ['tester', x => x.lease(x.body)]],
    ['GET /api/test/quote', ['tester', x => x.ledger.differenceQuote(x.q.get('subject') ?? '')]],
    ['POST /api/test/redeem', ['tester', x => gated(x, 'redeem')]],
    ['POST /api/test/unbind', ['tester', x => gated(x, 'unbind')]],
    ['POST /api/test/recover', ['tester', x => gated(x, 'recover')]],
    ['GET /api/health', [null, () => ({environment:'local-fixture-only', productionConnected:false})]],
]);
const writeKeys = new Map([
    ['/api/admin/catalog', ['sku','priceCents','state','sortOrder','mappingDraft']],
    ['/api/admin/catalog/restore', ['sku','revision']],
    ['/api/admin/cards', ['sku','note']],
    ['/api/admin/cards/void', ['cardId']],
    ['/api/admin/orders/simulate', ['eventId','orderId','subject','platform','sku','amountCents','status','createdAt','invalidSignature']],
    ['/api/admin/orders/fixture-callback', ['payload','signature']],
    ['/api/admin/history', ['id','subject','kind','expiresAt','startsAt','paidOrderId','paidCents','paid','refunded','verifiedSameBuyer','product','gift','fixtureTest']],
    ['/api/admin/flags', ['showNew','testRedeem','legacyView']],
    ['/api/test/lease', ['subject','deviceId']],
    ['/api/test/redeem', ['subject','deviceId','requestId','card']],
    ['/api/test/unbind', ['subject','deviceId','requestId']],
    ['/api/test/recover', ['code','deviceId','requestId']],
]);
const fixedStatus = new Map([['bad_request',400],['fixture_signature_invalid',403],['test_redemption_disabled',409],['rate_limited',429],['forbidden',403],['unauthorized',401],['payload_too_large',413],['unsupported_media_type',415],['not_found',404],['host_forbidden',421]]);
class ServiceError extends Error {
    constructor(code) { super(code); this.code = code; }
}
for (const code of ['already_permanent','detach_previous_device','card_already_redeemed','idempotency_conflict','order_conflict','event_conflict']) fixedStatus.set(code,409);
for (const code of ['recovery_unavailable','not_bound','card_unavailable']) fixedStatus.set(code,404);
function gated(x, name) {
    if (!x.flags.testRedeem) throw new ServiceError('test_redemption_disabled');
    return x.ledger[name](x.body);
}
function query(q, ...keys) {
    return Object.fromEntries(keys.filter(key => q.has(key)).map(key => [key,q.get(key)]));
}
function safeHeader(res) {
    res.setHeader('Cache-Control','no-store, max-age=0');
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
}
function json(res, value, status = 200) {
    res.writeHead(status, {'Content-Type':'application/json; charset=utf-8'});
    res.end(JSON.stringify(value ?? {}));
}
async function readJson(req) {
    if ((req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase() !== 'application/json')
        throw new ServiceError('unsupported_media_type');
    if (Number(req.headers['content-length']) > MAX_BODY) {
        req.resume();
        throw new ServiceError('payload_too_large');
    }
    const chunks = [];
    let size = 0;
    for await (const piece of req) {
        size += piece.length;
        if (size <= MAX_BODY) chunks.push(piece);
    }
    if (size > MAX_BODY) throw new ServiceError('payload_too_large');
    try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') throw new Error();
        for (const key of Object.keys(parsed)) if (['__proto__','constructor','prototype'].includes(key)) throw new Error();
        return parsed;
    } catch { throw new ServiceError('bad_request'); }
}
function validated(body, keys) {
    if (!keys || Object.keys(body).some(key => !keys.includes(key))) throw new ServiceError('bad_request');
    return body;
}

function recoveryKey(dbPath) {
    if (dbPath === ':memory:') return randomBytes(32);
    if (!isAbsolute(dbPath) || dbPath.startsWith('\\\\') || basename(dbPath) !== 'tingyu-pro-sandbox.sqlite')
        throw new ServiceError('invalid_sandbox_binding');
    const dir = dirname(dbPath);
    if (basename(dir) !== 'tingyu-pro-sandbox-state' || !lstatSync(dir).isDirectory() || lstatSync(dir).isSymbolicLink())
        throw new ServiceError('invalid_sandbox_binding');
    const real = realpathSync(dir);
    if ((process.platform === 'win32' ? real.toLowerCase() !== dir.toLowerCase() : real !== dir))
        throw new ServiceError('invalid_sandbox_binding');
    const file = join(real,'fixture-recovery-key.bin');
    if (!existsSync(file)) {
        // Existing data without its key cannot promise the original recovery receipt.
        if (existsSync(dbPath)) throw new ServiceError('sandbox_recovery_key_missing');
        try { writeFileSync(file,randomBytes(32),{mode:0o600,flag:'wx'}); }
        catch(error) { if(error.code !== 'EEXIST') throw error; }
    }
    const info = lstatSync(file);
    if (!info.isFile() || info.nlink !== 1 || info.size !== 32 ||
        (process.platform !== 'win32' && (info.mode & 0o077) !== 0))
        throw new ServiceError('invalid_sandbox_binding');
    return readFileSync(file);
}

/** A closed loopback QA service. Its callback schema is explicitly not an Afdian schema. */
export async function startSandbox({confirmLocal = false, port = 8786, dbPath, adminKey, testerKey, now = Date.now}={}) {
    if (confirmLocal !== true || typeof dbPath !== 'string' || !dbPath || !safeToken(adminKey) || !safeToken(testerKey) ||
        timingSafeEqual(digest(adminKey),digest(testerKey)) || !Number.isInteger(port) || port < 0 || port > 65535)
        throw new ServiceError('invalid_sandbox_binding');
    const roles = new Map([['admin',digest(adminKey)],['tester',digest(testerKey)]]);
    const ledger = openLedger({dbPath,now,recoverySecret:recoveryKey(dbPath)});
    const signingKey = randomBytes(32);
    const sessions = new Map();
    const issuer = createFixtureLeaseIssuer();
    function lease({subject,deviceId}) {
        if (!flags.testRedeem) throw new ServiceError('test_redemption_disabled');
        return issuer.issue(ledger.boundEntitlements(subject,deviceId),deviceId,now());
    }
    let failedLogins = [];
    let flags = {showNew:true,testRedeem:false,legacyView:false};
    const sessionCookie = (id = '') => 'ty_qa_session='+id+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+(id ? SESSION_MS/1000 : 0);
    function setFlags(body) {
        if (Object.values(body).some(x => typeof x !== 'boolean')) throw new ServiceError('bad_request');
        flags = {...flags,...body};
        return flags;
    }
    function callback(body) {
        const payload = body.payload, signature = body.signature;
        if (!payload || typeof payload !== 'object' || Array.isArray(payload) || typeof signature !== 'string' || !/^[0-9a-f]{64}$/.test(signature))
            throw new ServiceError('fixture_signature_invalid');
        const expected = createHmac('sha256',signingKey).update(JSON.stringify(payload)).digest();
        if (!timingSafeEqual(expected,Buffer.from(signature,'hex'))) throw new ServiceError('fixture_signature_invalid');
        return ledger.simulateOrder(validated(payload,writeKeys.get('/api/admin/orders/simulate').filter(k=>k !== 'invalidSignature')));
    }
    function simulate(body) {
        const {invalidSignature,...payload} = body;
        const signature = invalidSignature === true ? '0'.repeat(64) :
            createHmac('sha256',signingKey).update(JSON.stringify(payload)).digest('hex');
        return callback({payload,signature});
    }

    let origin;
    const server = http.createServer({maxHeaderSize:8192,requestTimeout:15000,headersTimeout:7000},async (req,res)=>{
        safeHeader(res);
        try {
            if (req.socket.remoteAddress !== HOST || req.headers.host !== origin.slice(7) ||
                ['forwarded','x-forwarded-host','x-forwarded-for','x-forwarded-proto','x-real-ip'].some(k=>req.headers[k] !== undefined))
                throw new ServiceError('host_forbidden');
            if (typeof req.url !== 'string' || !req.url.startsWith('/') || req.url.startsWith('//') || req.url.includes('\\'))
                throw new ServiceError('bad_request');
            const url = new URL(req.url,origin);
            if (url.origin !== origin) throw new ServiceError('bad_request');
            if (req.headers.origin !== undefined && req.headers.origin !== origin) throw new ServiceError('forbidden');
            if (req.headers['sec-fetch-site'] && !['same-origin','none'].includes(req.headers['sec-fetch-site']))
                throw new ServiceError('forbidden');
            const method = req.method;
            if (method !== 'GET' && method !== 'POST') throw new ServiceError('bad_request');
            if (method === 'POST' && req.headers.origin !== origin) throw new ServiceError('forbidden');
            if (method === 'GET' && url.pathname === '/') {
                res.writeHead(302,{'Location':'/admin'});
                res.end();
                return;
            }
            if (method === 'GET' && pages.has(url.pathname)) {
                const [file,mime] = pages.get(url.pathname);
                let data;
                try { data = readFileSync(new URL(file,import.meta.url)); }
                catch { throw new ServiceError('not_found'); }
                res.writeHead(200,{'Content-Type':mime});
                res.end(data);
                return;
            }
            const cookieId = req.headers.cookie?.match(/(?:^|;[ ]*)ty_qa_session=([a-zA-Z0-9_-]{43})(?:$|;)/)?.[1];
            for (const [id,s] of sessions) if (now() >= s.expiry) sessions.delete(id);
            const session = sessions.get(cookieId);
            if (method === 'POST' && url.pathname === '/api/session/login') {
                failedLogins = failedLogins.filter(at => now() - at < 60_000);
                if (failedLogins.length >= 12) throw new ServiceError('rate_limited');
                const {role,key} = validated(await readJson(req),['role','key']);
                if (!SAFE_ROLE.has(role) || !safeToken(key) || !timingSafeEqual(digest(key),roles.get(role))) {
                    failedLogins.push(now());
                    throw new ServiceError('unauthorized');
                }
                if (sessions.size >= 24) sessions.delete(sessions.keys().next().value);
                if (cookieId) sessions.delete(cookieId);
                const id = token(), csrf = token();
                sessions.set(id,{role,csrf,expiry:now()+SESSION_MS});
                res.setHeader('Set-Cookie',sessionCookie(id));
                return json(res,{role,csrf});
            }
            if (method === 'GET' && url.pathname === '/api/session') {
                if (!session) throw new ServiceError('unauthorized');
                return json(res,{role:session.role,csrf:session.csrf});
            }
            const route = knownRoutes.get(method+' '+url.pathname);
            const logout = method === 'POST' && url.pathname === '/api/session/logout';
            if (!route && !logout) throw new ServiceError('not_found');
            const role = route?.[0];
            if ((role || logout) && !session) throw new ServiceError('unauthorized');
            if (role && session.role !== role) throw new ServiceError('forbidden');
            if (method === 'POST' && (!safeToken(req.headers['x-csrf-token']) ||
                !timingSafeEqual(digest(req.headers['x-csrf-token']),digest(session.csrf)))) throw new ServiceError('forbidden');
            if (logout) {
                sessions.delete(cookieId);
                res.setHeader('Set-Cookie',sessionCookie());
                return json(res,{ok:true});
            }
            const body = method === 'POST' ? validated(await readJson(req),writeKeys.get(url.pathname)) : {};
            return json(res,await route[1]({body,q:url.searchParams,ledger,role,flags,setFlags,simulate,callback,lease}));
        } catch (error) {
            if (res.headersSent || res.destroyed) return;
            const safeError = error instanceof ServiceError || error instanceof LedgerError;
            const code = safeError && typeof error.code === 'string' && /^[a-z0-9_]{1,50}$/i.test(error.code) ? error.code : 'internal_error';
            json(res,{error:code},fixedStatus.get(code) ?? (error instanceof LedgerError ? 400 : 500));
        }
    });
    const ready = new Promise((ok,fail)=>{
        server.on('error',fail);
        server.listen({host:HOST,port,exclusive:true},()=>{
            origin = 'http://'+HOST+':'+server.address().port;
            ok();
        });
    });
    try { await ready; }
    catch (error) { ledger.close(); throw error; }
    return {origin,server,close:async()=>{
        server.closeIdleConnections();
        await new Promise((ok,fail)=>server.close(error=>error ? fail(error) : ok()));
        ledger.close();
    }};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const env = process.env;
    try {
        const local = await startSandbox({
            confirmLocal:env.TINGYU_PRO_FIXTURE_MODE === 'loopback-only',
            port:env.TINGYU_PRO_FIXTURE_PORT ? Number(env.TINGYU_PRO_FIXTURE_PORT) : 8786,
            dbPath:env.TINGYU_PRO_FIXTURE_DB,
            adminKey:env.TINGYU_PRO_FIXTURE_ADMIN_KEY,
            testerKey:env.TINGYU_PRO_FIXTURE_TESTER_KEY,
        });
        console.log('Test-only local service: '+local.origin+'/admin | '+local.origin+'/preview');
    } catch { console.error('Sandbox did not start. Verify explicit loopback mode, isolated database and distinct test access keys.'); process.exitCode = 1; }
}
