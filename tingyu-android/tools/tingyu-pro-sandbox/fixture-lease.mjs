import { generateKeyPairSync, sign, verify, createPublicKey } from 'node:crypto';

const PREFIX = 'tyq-sbx.v1.';
const ENVIRONMENT = 'tingyu-pro-local-fixture';
const AUDIENCE = 'sandbox-preview-only';
const MAX_LEASE_MS = 10 * 60_000;
const scopedId = /^(fixture|test)-[a-z0-9][a-z0-9_-]{0,87}$/i;
const BASE64 = /^[A-Za-z0-9_-]+$/;

export function createFixtureLeaseIssuer() {
    const {publicKey,privateKey}=generateKeyPairSync('ed25519');
    const publicKeyDer=publicKey.export({type:'spki',format:'der'}).toString('base64url');
    return {
        issue(entitlement,deviceId,serverNow) {
            if (!scopedId.test(entitlement.subject) || !scopedId.test(deviceId) || !Number.isSafeInteger(serverNow))
                throw new Error('fixture_identity_required');
            const capabilities=entitlement.capabilities.filter(c=>c.permanent||c.expiresAt>serverNow);
            if(!capabilities.length)return null;
            const payload={
                environment:ENVIRONMENT,audience:AUDIENCE,subject:entitlement.subject,deviceId,
                issuedAt:serverNow,expiresAt:serverNow+MAX_LEASE_MS,capabilities,
            };
            const encoded=Buffer.from(JSON.stringify(payload),'utf8').toString('base64url');
            const signed=PREFIX+encoded;
            return {receipt:signed+'.'+sign(null,Buffer.from(signed),privateKey).toString('base64url'),publicKey:publicKeyDer};
        },
    };
}

/** Offline scope/expiry verification exercise only. Never imported by the app or production service.
 * expected.verifiedServerFloor must come from the last successful sandbox response, not a client-supplied entitlement.
 * Test process restart intentionally retires prior short-lived keys. */
export function verifyFixtureLease(receipt,publicKey,expected) {
    try {
        if (typeof receipt !== 'string' || typeof publicKey !== 'string' || receipt.length>8192 ||
            !receipt.startsWith(PREFIX) || !BASE64.test(publicKey)) return null;
        const [encoded,signature,...other]=receipt.slice(PREFIX.length).split('.');
        if(other.length||!encoded||!signature||!BASE64.test(encoded)||!BASE64.test(signature))return null;
        const key=createPublicKey({key:Buffer.from(publicKey,'base64url'),type:'spki',format:'der'});
        if (key.asymmetricKeyType!=='ed25519' || !verify(null,Buffer.from(PREFIX+encoded),key,Buffer.from(signature,'base64url')))return null;
        const p=JSON.parse(Buffer.from(encoded,'base64url').toString('utf8'));
        const time=expected.now;
        if (!Number.isSafeInteger(time) || p.environment!==ENVIRONMENT || p.audience!==AUDIENCE ||
            expected.audience!==AUDIENCE || !scopedId.test(expected.subject) || !scopedId.test(expected.deviceId) ||
            p.subject!==expected.subject || p.deviceId!==expected.deviceId ||
            !Number.isSafeInteger(p.issuedAt) || !Number.isSafeInteger(p.expiresAt) ||
            time<Math.max(expected.verifiedServerFloor??0,p.issuedAt) || time>=p.expiresAt ||
            p.expiresAt-p.issuedAt>MAX_LEASE_MS || !Array.isArray(p.capabilities))return null;
        const capabilities=p.capabilities.filter(c=>c.permanent===true||Number.isSafeInteger(c.expiresAt)&&c.expiresAt>time);
        return capabilities.length ? {...p,capabilities} : null;
    } catch {return null;}
}
