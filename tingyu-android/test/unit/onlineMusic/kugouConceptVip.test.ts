import { describe, expect, it } from 'vitest';
import { shouldClaimConceptVipOnFailure } from '../../../src/nativeBridge/api/kugou.js';

describe('Kugou Concept VIP claim predicate (vipType 6 / 33)', () => {
    it('allows concept claim when blocked or concept vipType=6/33 lacks vip_token and interval elapsed', () => {
        const base = {
            blocked: true,
            loggedIn: true,
            hasVipToken: false,
            isVip: false,
            lastAttemptAt: 1_000,
            now: 1_000 + 11 * 60 * 1000,
            intervalMs: 10 * 60 * 1000,
        };
        expect(shouldClaimConceptVipOnFailure(base)).toBe(true);
        expect(shouldClaimConceptVipOnFailure({ ...base, now: 1_000 + 60 * 1000 })).toBe(false);
        expect(shouldClaimConceptVipOnFailure({ ...base, hasVipToken: true })).toBe(false);
        expect(shouldClaimConceptVipOnFailure({ ...base, loggedIn: false })).toBe(false);
        expect(shouldClaimConceptVipOnFailure({ ...base, isVip: true })).toBe(false);
        expect(shouldClaimConceptVipOnFailure({ ...base, blocked: false })).toBe(false);
    });
});
