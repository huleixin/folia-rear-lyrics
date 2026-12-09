// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import React, { act, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NativePageModel, PageActions } from '../../src/types/nativePages';
import type { SongResult } from '../../src/types';

if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
    } as unknown as typeof ResizeObserver;
}
if (typeof window.matchMedia !== 'function') {
    window.matchMedia = (() => ({
        matches: false,
        media: '',
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
}

const captured = {
    active: true,
    model: null as NativePageModel | null,
    actions: {} as PageActions,
};

vi.mock('../../src/hooks/useNativePage', () => ({
    useNativePage: (
        _ref: unknown,
        _id: string,
        active: boolean,
        model: NativePageModel | null,
        actions: PageActions,
    ) => {
        captured.active = active;
        captured.model = model;
        captured.actions = actions;
        return true;
    },
    useNativePagesAvailable: () => true,
}));

import { appDatabase } from '../../src/services/appDatabase';
import { storeListeningSession } from '../../src/services/listeningStatistics';
import { nativeShellHasWebOverlay } from '../../src/utils/nativeShellState';
import { runTopModalBack, resetModalBackStack } from '../../src/services/modalBackStack';
import { useLibraryOrganization } from '../../src/library/core/state/useLibraryOrganization';
import { useDiscoverySettingsStore } from '../../src/stores/useDiscoverySettingsStore';
import { useOnlineProviderAccountStore } from '../../src/stores/useOnlineProviderAccountStore';
import NativeUnifiedLibrary from '../../src/library/suites/mobile/native/NativeUnifiedLibrary';

function makeSong(id: string, name: string, artist: string): SongResult {
    return {
        id,
        name,
        artists: [{ id: `art-${id}`, name: artist }],
        album: { id: `alb-${id}`, name: `Album ${id}` },
        durationMs: 240_000,
    };
}

describe('ListeningFootprint end-to-end UI flow', () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(async () => {
        (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
        resetModalBackStack();
        await appDatabase.listening_sessions.clear();
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        useLibraryOrganization.setState({ hydration: 'ready', source: 'all' } as never);
        useDiscoverySettingsStore.setState({ hydration: 'ready', includeLocal: true, enabled: { local: true } } as never);
        useOnlineProviderAccountStore.setState({ accounts: {} } as never);

        const now = Date.now();
        const s1 = makeSong('s1', '晴天', '周杰伦');
        const s2 = makeSong('s2', '稻香', '周杰伦');
        await storeListeningSession({
            id: 'sess-1',
            songKey: 'local:s1',
            providerId: 'local',
            accountKey: 'device',
            startedAt: now - 300_000,
            endedAt: now - 120_000,
            seconds: 180,
            completed: true,
            song: s1,
        });
        await storeListeningSession({
            id: 'sess-2',
            songKey: 'local:s2',
            providerId: 'local',
            accountKey: 'device',
            startedAt: now - 100_000,
            endedAt: now - 40_000,
            seconds: 60,
            completed: false,
            song: s2,
        });
    });

    afterEach(async () => {
        await act(async () => {
            root.unmount();
        });
        container.remove();
        resetModalBackStack();
        await appDatabase.listening_sessions.clear();
    });

    it('emits overview card below shortcuts, opens footprint overlay cleanly with webOverlay flag, removes old manage menu item, and preserves consistency', async () => {
        const playSpy = vi.fn();

        function Harness() {
            const pageRef = useRef<HTMLDivElement>(null);
            const [onlineOpen] = useState(false);
            return React.createElement(
                'div',
                { ref: pageRef },
                React.createElement(NativeUnifiedLibrary, {
                    root: pageRef,
                    sources: {
                        tab: 'online',
                        tabs: [{ id: 'online', label: '在线' }],
                        onTab: () => {},
                        online: {
                            accountView: 'ready',
                            providers: [],
                            onSelectProvider: () => {},
                            onOpenAccountSettings: () => {},
                        },
                        hasNavidrome: false,
                    } as never,
                    onSources: () => {},
                    onReady: () => {},
                    props: {
                        isInteractive: !onlineOpen,
                        localSongs: [],
                        localPlaylists: [],
                        localAlbums: [],
                        localLibraryCatalog: { playlists: [], albums: [] },
                        homeResources: { actions: {} } as never,
                        onPlaySong: playSpy,
                        onOpenGridView: () => {},
                    } as never,
                }),
            );
        }

        await act(async () => {
            root.render(React.createElement(Harness));
        });
        await act(async () => {
            await new Promise(r => setTimeout(r, 80));
        });

        // 1. Overview card exists right after personal-shortcuts with exact aggregated stats (240s = 4分钟, 2首, month = 4分钟)
        expect(captured.model).not.toBeNull();
        const sectionIds = captured.model!.sections.map(s => s.id);
        const scIdx = sectionIds.indexOf('personal-shortcuts');
        const fpIdx = sectionIds.indexOf('footprint-overview');
        expect(scIdx).toBeGreaterThanOrEqual(0);
        expect(fpIdx).toBe(scIdx + 1);

        const fpSection = captured.model!.sections[fpIdx];
        expect(fpSection.layout).toBe('footprintCard');
        expect(fpSection.title).toBe('听歌足迹');
        expect(fpSection.items).toEqual([
            { id: 'today-duration', title: '今日时长', subtitle: '4分钟' },
            { id: 'today-songs', title: '今日歌曲', subtitle: '2 首' },
            { id: 'month-duration', title: '本月时长', subtitle: '4分钟' },
        ]);

        // 2. Manage sheet no longer has wrong 「音乐足迹」 menu item
        await act(async () => {
            captured.actions.manage?.({});
        });
        await act(async () => {
            await new Promise(r => setTimeout(r, 40));
        });
        expect(document.body.textContent).toContain('资料库管理');
        expect(document.body.textContent).not.toContain('音乐足迹');
        // Close manage sheet via Back
        await act(async () => {
            expect(runTopModalBack()).toBe(true);
            await new Promise(r => setTimeout(r, 250));
        });

        // 3. Tapping overview card opens ListeningFootprintPage with data-folia-keyboard-window="true" (Compose yields!)
        //    AND useNativePage remains active so Compose Library scroll & state stay preserved!
        await act(async () => {
            captured.actions.footprint?.({});
        });
        await act(async () => {
            await new Promise(r => setTimeout(r, 80));
        });

        expect(captured.active).toBe(true);
        const pageEl = document.querySelector('[data-testid="listening-footprint-page"]') as HTMLElement | null;
        expect(pageEl).not.toBeNull();
        expect(pageEl!.dataset.foliaKeyboardWindow).toBe('true');
        expect(nativeShellHasWebOverlay([pageEl!])).toBe(true);

        // Verify Month view defaults active & matches overview metric ("4分钟")
        expect(pageEl!.textContent).toContain('听歌足迹');
        expect(pageEl!.textContent).toContain('月度回响');
        expect(pageEl!.textContent).toContain('4分钟');

        // 4. Switch to 今日回响 -> verify exact match with overview card ("4分钟", "2 首")
        const todayBtn = Array.from(pageEl!.querySelectorAll('button')).find(b => b.textContent === '今日回响');
        expect(todayBtn).toBeDefined();
        await act(async () => {
            todayBtn!.click();
        });
        await act(async () => {
            await new Promise(r => setTimeout(r, 80));
        });
        expect(pageEl!.textContent).toContain('今日听歌时长');
        expect(pageEl!.textContent).toContain('4分钟');
        expect(pageEl!.textContent).toContain('2 首');

        // 5. Open History Calendar -> close via Android Back -> close Footprint page via Android Back
        const calBtn = Array.from(pageEl!.querySelectorAll('button')).find(b => b.getAttribute('aria-label') === '历史日历');
        expect(calBtn).toBeDefined();
        await act(async () => {
            calBtn!.click();
        });
        expect(document.body.textContent).toContain('选择历史日期');
        await act(async () => {
            expect(runTopModalBack()).toBe(true);
        });
        expect(document.body.textContent).not.toContain('选择历史日期');
        expect(document.querySelector('[data-testid="listening-footprint-page"]')).not.toBeNull();

        // Next Back closes ListeningFootprintPage cleanly
        await act(async () => {
            expect(runTopModalBack()).toBe(true);
        });
        expect(document.querySelector('[data-testid="listening-footprint-page"]')).toBeNull();
        expect(playSpy).not.toHaveBeenCalled();
    });
});
