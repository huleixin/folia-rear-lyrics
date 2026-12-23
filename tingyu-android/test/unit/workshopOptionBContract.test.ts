import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
    eligibleFrontWorkshopIds,
    readFrontWorkshopPool,
    WORKSHOP_FRONT_RANDOM_POOL_KEY,
} from '../../src/utils/workshopRandomPool';

const ROOT = resolve(__dirname, '../..');
const read = (rel: string) => readFileSync(resolve(ROOT, rel), 'utf8');

describe('Option B client UI & random pool contracts', () => {
    test('workshop random pool respects native canUse availability and retains selection preference', () => {
        const storageData = new Map<string, string>();
        const mockStorage = {
            getItem: (k: string) => storageData.get(k) ?? null,
            setItem: (k: string, v: string) => { storageData.set(k, v); },
        };
        storageData.set('builtin_pool', '1');
        storageData.set(WORKSHOP_FRONT_RANDOM_POOL_KEY, JSON.stringify({
            builtinFingerprint: JSON.stringify(['classic', 'fume'].sort()),
            extensionIds: ['ext:cloudy.huanjing', 'ext:folium.moonfall'],
        }));

        const unentitledEntries = [
            {
                available: false,
                manifest: { id: 'ext:cloudy.huanjing', targets: ['front', 'rear'] },
                availability: { front: { canUse: false }, rear: { canUse: false } },
            },
            {
                available: false,
                manifest: { id: 'ext:folium.moonfall', targets: ['front'] },
                availability: { front: { canUse: false } },
            },
        ];
        expect(eligibleFrontWorkshopIds(unentitledEntries)).toEqual([]);
        expect(readFrontWorkshopPool(mockStorage, 'builtin_pool', ['classic', 'fume'], [])).toEqual([]);

        // Once Pro is renewed, saved pool preference immediately picks them back up cleanly
        const entitledEntries = unentitledEntries.map(e => ({
            ...e,
            available: true,
            availability: { front: { canUse: true }, rear: { canUse: true } },
        }));
        const eligible = eligibleFrontWorkshopIds(entitledEntries);
        expect(eligible).toEqual(['ext:cloudy.huanjing', 'ext:folium.moonfall']);
        expect(readFrontWorkshopPool(mockStorage, 'builtin_pool', ['classic', 'fume'], eligible)).toEqual([
            'ext:cloudy.huanjing',
            'ext:folium.moonfall',
        ]);
    });

    test('workshop UI never displays free labels and separates product terms from upstream license', () => {
        const workshopUi = read('android/app/src/main/java/io/github/huleixin/tingyu/chrome/StageWorkshopContent.kt');
        const uiState = read('android/app/src/main/java/io/github/huleixin/tingyu/chrome/WorkshopUiState.kt');
        expect(workshopUi).not.toContain('· 免费');
        expect(workshopUi).toContain('· 听屿 Pro');
        expect(workshopUi).toContain('使用条件：舞台工坊舞台统一归属听屿 Pro 会员权益');
        expect(workshopUi).toContain('来源与开源许可');
        expect(uiState).toContain('需要听屿 Pro');
    });

    test('beta corresponding source panel lives under 开源许可与源码 instead of release changelog modal', () => {
        const dialogKt = read('android/app/src/main/java/io/github/huleixin/tingyu/update/UpdateDialog.kt');
        const licensesKt = read('android/app/src/main/java/io/github/huleixin/tingyu/chrome/ThirdPartyLicensesPage.kt');
        const updateCardTsx = read('src/components/modal/AndroidAppUpdateCard.tsx');
        expect(dialogKt).not.toContain('BetaSourcePanel(');
        expect(licensesKt).toContain('开源许可与源码');
        expect(licensesKt).toContain('BetaSourcePanel(');
        expect(updateCardTsx).toContain('开源许可与源码');
    });
});
