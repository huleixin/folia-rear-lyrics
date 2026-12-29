import {describe,it,expect} from 'vitest';
import {normalizeQualityProfiles,qualityForProvider,getDefaultQualityOptionsForProvider} from '@/services/qualityProfiles';
import {resolvePlatformTargetQuality} from '@/services/onlineMusic/qualityCapabilities';

describe('network/source quality profiles',()=>{
    it('migrates a previous universal choice losslessly to both network defaults',()=>{
        const p=normalizeQualityProfiles(null,'hires');
        expect(p).toEqual({wifi:{default:'hires',providers:{}},mobile:{default:'hires',providers:{}}});
        expect(normalizeQualityProfiles(null,'exhigh').mobile.default).toBe('high');
    });
    it('chooses sensible defaults for a fresh installation',()=>{
        const p=normalizeQualityProfiles(null,null);
        expect(p.wifi.default).toBe('lossless');
        expect(p.mobile.default).toBe('high');
    });
    it('uses independent provider overrides and falls back to the active universal preference',()=>{
        const p=normalizeQualityProfiles({wifi:{default:'lossless',providers:{qq:'master',netease:'hires'}},
            mobile:{default:'standard',providers:{qq:'high',kugou:'lossless'}}},null);
        expect(qualityForProvider(p,'wifi','qq')).toBe('master');
        expect(qualityForProvider(p,'wifi','netease')).toBe('hires');
        expect(qualityForProvider(p,'wifi','kugou')).toBe('lossless');
        expect(qualityForProvider(p,'mobile','qq')).toBe('high');
        expect(qualityForProvider(p,'mobile','netease')).toBe('standard');
        expect(qualityForProvider(p,'mobile','kugou')).toBe('lossless');
        expect(qualityForProvider(p,'mobile','other')).toBe('standard');
    });
    it('does not offer fictional or integration-blocked platform options',()=>{
        const qq=getDefaultQualityOptionsForProvider('qq').map(o=>o.id);
        const netease=getDefaultQualityOptionsForProvider('netease').map(o=>o.id);
        const kugou=getDefaultQualityOptionsForProvider('kugou').map(o=>o.id);
        expect(qq).toEqual(['standard','high','lossless','hires','master','qq_premium','atmos_master','dolby']);
        expect(netease).toContain('jyeffect');expect(netease).toContain('vivid');
        expect(kugou).toContain('jyeffect');expect(kugou).not.toContain('master');
        expect(getDefaultQualityOptionsForProvider('appleMusic')).toEqual([]);
    });
    it('rejects persisted incompatible settings and keeps provider fallback behavior',()=>{
        const p=normalizeQualityProfiles({wifi:{default:'master',providers:{kugou:'master',qq:'qq_premium',other:'fake'}}},'high');
        expect(p.wifi.providers).toEqual({qq:'qq_premium'});
        expect(resolvePlatformTargetQuality('kugou',qualityForProvider(p,'wifi','kugou'))).toBe('hires');
        expect(qualityForProvider(p,'mobile','qq')).toBe('high');
    });
});