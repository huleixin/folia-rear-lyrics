// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, createElement as h } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NativePanelModel } from '@/types/nativePanels';
import type { SongResult } from '@/types';
import { appDatabase } from '@/services/appDatabase';
import { createOwnedPlaylist, deleteOwnedPlaylist, ownedPlaybackSong, readOwnedPlaylistEntries, readOwnedPlaylists, useOwnedPlaylistSettings } from '@/services/ownedPlaylistService';
import { EMPTY_COLLECTION_MUTATION_SNAPSHOT } from '@/library/core/model/collectionMutationCapabilities';
import { useLibraryOrganization } from '@/library/core/state/useLibraryOrganization';
import MobileCollectionMenu from '@/library/suites/mobile/MobileCollectionMenu';
import OwnedPlaylistImportPanel from '@/library/suites/mobile/native/OwnedPlaylistImportPanel';
import OwnedPlaylistManagePanel from '@/library/suites/mobile/native/OwnedPlaylistManagePanel';
import { LibraryDisplayGroupRows } from '@/library/suites/mobile/native/LibraryDisplaySettingsSheet';
import zhCN from '@/i18n/locales/zh-CN';
import { webcrypto } from 'node:crypto';

Object.defineProperty(globalThis, 'crypto', { configurable: true, value: webcrypto });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { capturedPanels } = vi.hoisted(() => ({
    capturedPanels: new Map<string, { panel: NativePanelModel | null; onAction: (id: string, payload?: { text?: string }) => void }>(),
}));

vi.mock('@/components/shared/OperationPanel', () => ({
    default: ({ id = 'overlay', panel, onAction }: { id?: string; panel: NativePanelModel | null; onAction: (id: string, payload?: { text?: string }) => void }) => {
        capturedPanels.set(id, { panel, onAction });
        return null;
    },
}));

vi.mock('@/services/onlineMusic/omni', () => ({
    omni: {
        canLikeSong: () => false,
        getProviderSummaries: () => [
            { providerId: 'qq', displayName: 'QQ音乐', requiresAccount: true, user: { id: 'u1' }, status: 'authenticated', availability: { configured: true } },
            { providerId: 'netease', displayName: '网易云音乐', requiresAccount: true, user: { id: 'u2' }, status: 'authenticated', availability: { configured: true } },
            { providerId: 'kugou', displayName: '酷狗音乐', requiresAccount: true, user: null, status: 'anonymous', availability: { configured: true } },
        ],
        supportsPlaylistImport: (id: string) => id !== 'lxmusic',
        getProviderLabel: (id: string) => (id === 'qq' ? 'QQ音乐' : id === 'netease' ? '网易云音乐' : id),
        getProviderUserPlaylists: vi.fn(async (providerId: string) => ({
            items: [{
                id: `${providerId}-pl-1`,
                name: `${providerId} 精选集`,
                providerId,
                type: 'playlist',
                trackCount: 12,
                coverUrl: 'https://cover.example/p.jpg',
            }],
            hasMore: false,
            nextOffset: 1,
            total: 1,
        })),
        getCollectionDetail: async () => null,
        getCollectionTracks: async () => ({
            items: [{
                id: 't1',
                name: '测试歌曲',
                artists: [{ id: 1, name: '歌手' }],
                album: { id: 1, name: '专辑', coverUrl: 'https://cover.example/a.jpg' },
                durationMs: 180000,
                sourceRef: { kind: 'online', providerId: 'qq', mediaId: 't1' },
            }],
            hasMore: false,
            nextOffset: 1,
            total: 1,
        }),
    },
}));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
    capturedPanels.clear();
    useOwnedPlaylistSettings.getState().setEnabled(true);
    useOwnedPlaylistSettings.getState().setSmart(true);
    useLibraryOrganization.getState().patch({ showOwnedGroup: true, showSmartGroup: true });
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
});

afterEach(async () => {
    act(() => root.unmount());
    host.remove();
    await appDatabase.owned_playlist_entries.clear();
    await appDatabase.owned_playlists.clear();
});

describe('owned playlists UI overhaul', () => {
    it('preserves multi-platform selections across tab switches, supports search, and renders 2x2 result cards', async () => {
        const onOpenPlaylist = vi.fn();
        await act(async () => {
            root.render(h(OwnedPlaylistImportPanel, {
                target: { name: '跨平台新歌单', description: '双端同步' },
                extra: [],
                onClose: vi.fn(),
                onOpenPlaylist,
            }));
            await new Promise(resolve => setTimeout(resolve, 20));
        });

        expect(document.body.textContent).toContain('导入歌单');
        expect(document.body.textContent).toContain('跨平台新歌单');

        // Select QQ playlist
        const qqBtn = [...document.body.querySelectorAll('button')].find(btn => btn.textContent?.includes('qq 精选集'));
        expect(qqBtn).toBeDefined();
        await act(async () => { qqBtn!.click(); });

        // Switch to Netease tab and select Netease playlist — QQ selection must remain in count
        const neteaseTab = [...document.body.querySelectorAll('[role="tab"]')].find(btn => btn.textContent?.includes('网易云音乐')) as HTMLButtonElement | undefined;
        expect(neteaseTab).toBeDefined();
        await act(async () => {
            neteaseTab!.click();
            await new Promise(resolve => setTimeout(resolve, 20));
        });
        const neBtn = [...document.body.querySelectorAll('button')].find(btn => btn.textContent?.includes('netease 精选集'));
        expect(neBtn).toBeDefined();
        await act(async () => { neBtn!.click(); });

        expect(document.body.textContent).toContain('已选 2 个歌单');
        expect(document.body.textContent).toContain('预计 24 首（去重前）');

        // Filter search locally
        const searchInput = document.body.querySelector<HTMLInputElement>('input[placeholder*="搜索"]')!;
        await act(async () => {
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
            setter.call(searchInput, '不存在');
            searchInput.dispatchEvent(new Event('input', { bubbles: true }));
        });
        expect(document.body.textContent).toContain('未找到匹配的歌单');

        // Clear search and start import
        const clearBtn = document.body.querySelector<HTMLButtonElement>('button[aria-label="清空搜索"]');
        await act(async () => { clearBtn?.click(); });
        const startBtn = [...document.body.querySelectorAll('button')].find(btn => btn.textContent?.trim() === '开始导入')!;
        expect(startBtn.disabled).toBe(false);
        await act(async () => {
            startBtn.click();
            await new Promise(resolve => setTimeout(resolve, 40));
        });

        expect(document.body.textContent).toContain('导入完成');
        expect(document.body.textContent).toContain('读取歌曲');
        expect(document.body.textContent).toContain('新增歌曲');
        expect(document.body.textContent).toContain('重复处理');
        expect(document.body.textContent).toContain('导入失败');
        expect(document.body.textContent).toContain('查看详细结果');

        // Expand detailed breakdown
        const detailsBtn = [...document.body.querySelectorAll('button')].find(btn => btn.textContent?.includes('查看详细结果'))!;
        await act(async () => { detailsBtn.click(); });
        expect(document.body.textContent).toContain('同来源精确重复跳过');
        expect(document.body.textContent).toContain('高置信度自动合并');
        expect(document.body.textContent).toContain('用户确认合并');
        expect(document.body.textContent).toContain('新增关联来源');

        // Click 查看歌单
        const viewBtn = [...document.body.querySelectorAll('button')].find(btn => btn.textContent?.trim() === '查看歌单')!;
        await act(async () => { viewBtn.click(); });
        expect(onOpenPlaylist).toHaveBeenCalledTimes(1);
    });

    it('renders the exact 6 manage actions with valid native icon names and single-save edit form', async () => {
        const { id } = await createOwnedPlaylist({ name: '测试菜单歌单', coverUrl: 'https://cover.example/initial.jpg' });
        await act(async () => {
            root.render(h(OwnedPlaylistManagePanel, { id, onClose: vi.fn(), onImport: vi.fn(), onDeleted: vi.fn() }));
        });
        await vi.waitFor(() => {
            expect(capturedPanels.get('owned-playlist-manage')?.panel?.blocks.length).toBeGreaterThan(0);
        });
        const mainPanel = capturedPanels.get('owned-playlist-manage')?.panel;
        expect(mainPanel?.dragHandle).toBe(true);
        const block = { kind: 'actions', items: mainPanel?.blocks.flatMap(b => b.kind === 'actions' ? b.items : []) ?? [] };
        expect(mainPanel?.blocks[1]).toMatchObject({ kind: 'actions', separated: true, items: [{ id: 'delete', tone: 'danger' }] });
        expect(block?.kind).toBe('actions');
        if (block?.kind === 'actions') {
            expect(block.items.map(i => [i.id, i.label, i.icon, Boolean(i.disclosure), Boolean(i.dividerBefore)])).toEqual([
                ['edit', '编辑歌单', 'pencil', true, false],
                ['import', '导入歌曲', 'download', true, false],
                ['copy', '复制歌单', 'copy', false, false],
                ['remove', '批量管理歌曲', 'list-checks', true, false],
                ['scan', '智能去重', 'list-filter', true, false],
                ['delete', '删除歌单', 'trash-2', true, false],
            ]);
        }

        // Open edit submode and verify unified single form block (no duplicate 确定 buttons)
        await act(async () => { capturedPanels.get('owned-playlist-manage')?.onAction('edit'); });
        const editPanel = capturedPanels.get('owned-playlist-manage')?.panel;
        const formBlock = editPanel?.blocks.find(b => b.kind === 'form');
        expect(formBlock?.kind).toBe('form');
        if (formBlock?.kind === 'form') {
            expect(formBlock.fields.map(f => f.id)).toEqual(['name', 'description']);
            expect(formBlock.submitLabel).toBe('保存修改');
            expect(formBlock.cover).toMatchObject({ changeLabel: '更换封面', resetLabel: '恢复自动封面' });
        }
        const edit = capturedPanels.get('owned-playlist-manage')!;
        await act(async () => edit.onAction('auto', { text: JSON.stringify({ name: '新名字', description: '新简介' }) }));
        expect((await readOwnedPlaylists())[0]).toMatchObject({ name: '测试菜单歌单', inheritedCover: 'https://cover.example/initial.jpg' });
        await act(async () => {
            capturedPanels.get('owned-playlist-manage')!.onAction('edit-form', { text: JSON.stringify({ name: '新名字', description: '新简介' }) });
            await vi.waitFor(async () => expect((await readOwnedPlaylists())[0].name).toBe('新名字'));
        });
        await vi.waitFor(async () => expect((await readOwnedPlaylists())[0]).toMatchObject({
            name: '新名字', description: '新简介', inheritedCover: undefined,
        }));
        await deleteOwnedPlaylist(id);
    });

    const track = (id: string, name: string, isrc = '', providerId = 'qq'): SongResult => ({
        id, name, artists: [{ id: 2, name: '测试歌手' }],
        album: { id: 3, name: '测试专辑' }, durationMs: 183_000,
        sourceRef: { kind: 'online', providerId, mediaId: id, providerData: { isrc } },
    });

    it('offers matching and removes the exact owned entry on a mixed-source detail page', async () => {
        const { id } = await createOwnedPlaylist({ name: '独立测试歌单' }, [
            { song: track('first', '保留歌曲') },
            { song: track('second', '移除歌曲', '', 'netease') },
        ], false);
        const entries = await readOwnedPlaylistEntries(id);
        const songs = entries.map(ownedPlaybackSong);
        const onClose = vi.fn();
        const collection = { source: 'online' as const, type: 'discovery', id, name: '混合来源', providerId: 'discovery' };
        type Props = Parameters<typeof MobileCollectionMenu>[0];
        const model = {
            mutations: EMPTY_COLLECTION_MUTATION_SNAPSHOT,
            playlistSort: { supported: true, field: 'default' },
            sourceFilter: '', view: { displayTracks: songs },
        } as unknown as Props['model'];
        const render = async (ownedPlaylistId?: string) => act(async () => root.render(h(MobileCollectionMenu, {
            target: { song: songs[1], index: 1, entryKey: entries[1].id },
            props: { collection: { ...collection, ownedPlaylistId }, localSongs: [] } as unknown as Props['props'],
            model, onClose,
        })));
        const menu = () => capturedPanels.get('collection-menu')!;
        const actions = () => menu().panel!.blocks.flatMap(block => block.kind === 'actions' ? block.items.map(item => item.id) : []);
        await render();
        expect(actions()).not.toContain('removeEntry');
        expect(actions()).not.toContain('matchSong');
        await render(id);
        expect(actions()).toEqual(expect.arrayContaining(['removeEntry', 'matchSong', 'moveUp']));
        await act(async () => menu().onAction('removeEntry'));
        const confirm = menu().panel!.blocks.find(block => block.kind === 'confirm');
        expect(confirm).toBeDefined();
        expect((await readOwnedPlaylistEntries(id)).map(entry => entry.id)).toEqual(entries.map(entry => entry.id));
        await act(async () => {
            menu().onAction(confirm!.id);
            await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
        });
        expect((await readOwnedPlaylistEntries(id)).map(entry => entry.id)).toEqual([entries[0].id]);
    });

    const openManage = async (id: string, mode: 'scan' | 'remove') => {
        await act(async () => root.render(h(OwnedPlaylistManagePanel, { id, onClose: vi.fn(), onImport: vi.fn(), onDeleted: vi.fn() })));
        await vi.waitFor(() => expect(capturedPanels.get('owned-playlist-manage')?.panel?.blocks.length).toBeGreaterThan(0));
        await act(async () => capturedPanels.get('owned-playlist-manage')!.onAction(mode));
    };

    const selection = () => capturedPanels.get('owned-playlist-selection')!.panel!.selectionPage!;
    const choose = async (id: string, text?: string) => act(async () => capturedPanels.get('owned-playlist-selection')!.onAction(id, { text }));

    it('groups merge suggestions, confirms suspected choices, and reports actual records and sources', async () => {
        const { id } = await createOwnedPlaylist({ name: '去重验证' }, [
            track('a', '同一录音', 'USAAA2000001'),
            track('b', '同一录音', 'USAAA2000001', 'netease'),
            track('c', '同一录音', 'USAAA2000001', 'kugou'),
            track('d', '试听'),
            track('e', '试听', '', 'netease'),
            track('f', '明确不同', 'USAAA2000002'),
            track('g', '明确不同', 'USAAA2000003', 'netease'),
        ].map(song => ({ song })), false);
        await openManage(id, 'scan');
        expect(selection().total).toBe(2);
        expect(selection().rows.every(row => !row.selected)).toBe(true);
        await choose(selection().rows[0].secondary!);
        expect(selection().comparison?.rows.map(row => row.detail)).toEqual([
            expect.stringMatching(/测试专辑[\s\S]*3:03[\s\S]*建议保留/),
            expect.stringContaining('版本 · 未知'),
            expect.stringContaining('版本 · 未知'),
        ]);
        await choose('close-compare');
        await choose('all');
        expect(selection().confirm?.message).toContain('疑似');
        await choose('apply');
        expect(selection().footerText).toContain('预计减少 3 条');
        await choose('clear');
        expect(selection().footer[0].disabled).toBe(true);
        await choose('high');
        expect(selection().footerText).toContain('已选 1 组 · 预计减少 2 条');
        await choose('merge');
        await choose('apply');
        await vi.waitFor(() => expect(selection().footerText).toContain('实际减少 2 条，保留 3 个来源关联'));
        const after = await readOwnedPlaylistEntries(id);
        expect(after).toHaveLength(5);
        expect(after[0].sources.map(source => source.song.id)).toEqual(['a', 'b', 'c']);
        expect(after[0].primaryIdentity).toBe(after[0].sources[0].identity);
    });

    it('selects songs beyond the bridge window and removes only the current search scope', async () => {
        const { id } = await createOwnedPlaylist({ name: '长歌单' }, Array.from({ length: 135 }, (_, index) => ({
            song: track(String(index), index < 130 ? `常规 ${index}` : `筛选目标 ${index}`),
        })), false);
        await openManage(id, 'remove');
        expect(selection().rows).toHaveLength(100);
        await choose('all');
        expect(selection().summary).toContain('已选 135 首');
        await choose('range', '120');
        expect(selection().rows.at(-1)).toMatchObject({ title: '筛选目标 134', selected: true });
        await choose('query', '筛选目标');
        expect(selection().summary).toContain('当前已选 5 首');
        expect(selection().notice).toContain('另有 130 首');
        await choose('clear');
        expect(selection().summary).toContain('当前已选 0 首');
        await choose('all');
        expect(selection().footer.at(-1)?.label).toBe('移除 5 首');
        await choose('remove');
        expect(selection().confirm?.message).toContain('不会删除本地文件或第三方平台歌曲');
        await choose('apply');
        await vi.waitFor(() => expect(selection().footerText).toContain('移除 5 首'));
        expect((await readOwnedPlaylistEntries(id)).map(row => row.sources[0].song.id)).toEqual(Array.from({length: 130}, (_, i) => String(i)));
    });

    it('syncs library display group toggles while keeping owned playlist data intact', async () => {
        const { id } = await createOwnedPlaylist({ name: '隐藏不删除歌单' });
        await act(async () => { root.render(h(LibraryDisplayGroupRows)); });
        const ownedSwitch = host.querySelector<HTMLButtonElement>('button[aria-label="显示我的歌单"]')!;
        const smartSwitch = host.querySelector<HTMLButtonElement>('button[aria-label="显示智能歌单"]')!;
        expect(ownedSwitch.disabled).toBe(false);
        expect(ownedSwitch.getAttribute('aria-checked')).toBe('true');

        await act(async () => { ownedSwitch.click(); smartSwitch.click(); });
        expect(useLibraryOrganization.getState().showOwnedGroup).toBe(false);
        expect(useLibraryOrganization.getState().showSmartGroup).toBe(false);
        expect(await readOwnedPlaylists()).toHaveLength(1);

        // Turning off feature master toggle disables row switch while preserving saved preference
        await act(async () => {
            useLibraryOrganization.getState().patch({ showOwnedGroup: true });
            useOwnedPlaylistSettings.getState().setEnabled(false);
        });
        expect(host.querySelector<HTMLButtonElement>('button[aria-label="显示我的歌单"]')!.disabled).toBe(true);
        expect(useLibraryOrganization.getState().showOwnedGroup).toBe(true);
        await deleteOwnedPlaylist(id);
    });

    it('routes suspected duplicates during import to shared confirmation page, supports confirm/keep-all/abort, and fixes Chinese copy', async () => {
        const s1 = track('s1', '疑似相同', '', 'qq');
        const s2 = track('s2', '疑似相同', '', 'netease');
        const s3 = track('s3', '独立歌曲', 'USAAA2000099', 'qq');
        const smartSeed = {
            key: 'smart-week',
            name: '最近常听 · 7天',
            source: 'smart',
            tracks: [{ song: s1 }, { song: s2 }, { song: s3 }],
        };

        await act(async () => {
            root.render(h(OwnedPlaylistImportPanel, {
                target: { name: '一次完成去重歌单' },
                seeds: [smartSeed],
                extra: [],
                onClose: vi.fn(),
            }));
            await new Promise(resolve => setTimeout(resolve, 20));
        });

        // Section 7: no duplicate 歌单歌单 placeholder, no broken no-scrollbar class
        const searchInput = document.body.querySelector<HTMLInputElement>('input[aria-label="搜索智能歌单"]');
        expect(searchInput).not.toBeNull();
        expect(document.body.innerHTML).not.toContain('搜索智能歌单歌单');
        const tablist = document.body.querySelector('[role="tablist"]');
        expect(tablist?.className).toContain('hide-scrollbar');
        expect(tablist?.className).not.toContain('no-scrollbar');

        // Start import -> must enter shared OwnedPlaylistSelectionPage in import-dedup mode, NOT result screen
        const startBtn = [...document.body.querySelectorAll('button')].find(btn => btn.textContent?.trim() === '开始导入')!;
        await act(async () => {
            startBtn.click();
            await new Promise(resolve => setTimeout(resolve, 40));
        });

        expect(document.body.textContent).not.toContain('导入完成');
        const panel = capturedPanels.get('owned-playlist-selection')?.panel;
        expect(panel?.title).toBe('确认重复歌曲');
        expect(panel?.selectionPage?.interceptBack).toBe(true);
        expect(panel?.selectionPage?.rows).toHaveLength(1);
        expect(panel?.selectionPage?.rows[0].selected).toBe(false);
        expect(panel?.selectionPage?.footer).toMatchObject([{ id: 'confirm-import', label: '确认并完成导入', disabled: false }]);
        expect(panel?.selectionPage?.footerSecondary).toMatchObject({ id: 'keep-all', label: '保留全部疑似重复', disabled: false });
        // No empty playlist created yet
        expect(await readOwnedPlaylists()).toHaveLength(0);

        // Test 3-choice back/exit dialog and abort-import safety
        await choose('request-close');
        expect(selection().confirm).toMatchObject({
            label: '保留疑似重复并完成导入',
            cancelLabel: '继续确认',
            secondaryLabel: '取消本次导入',
            secondaryAction: 'abort-import',
        });
        await choose('cancel-confirm');
        expect(selection().confirm).toBeUndefined();

        // Pick suspected group and confirm import -> transitions directly to final result
        await choose(selection().rows[0].action!);
        expect(selection().footerText).toContain('已选 1 组 · 预计减少 1 条歌曲记录');
        await choose('confirm-import');
        await vi.waitFor(() => expect(document.body.textContent).toContain('导入完成'));
        const playlists = await readOwnedPlaylists();
        expect(playlists).toHaveLength(1);
        expect(playlists[0].trackCount).toBe(2);
        const detailsBtn = [...document.body.querySelectorAll('button')].find(btn => btn.textContent?.includes('查看详细结果'))!;
        await act(async () => { detailsBtn.click(); });
        expect(document.body.textContent).toContain('用户确认合并1 首');
        expect(document.body.textContent).toContain('新增关联来源1 个来源');

        // Keep all suspected duplicates keeps 3 tracks and completes directly to result
        await act(async () => {
            root.render(h(OwnedPlaylistImportPanel, {
                key: 'keep-all-run',
                target: { name: '保留疑似重复歌单' },
                seeds: [smartSeed],
                extra: [],
                onClose: vi.fn(),
            }));
            await new Promise(resolve => setTimeout(resolve, 20));
        });
        const startKeep = [...document.body.querySelectorAll('button')].find(btn => btn.textContent?.trim() === '开始导入')!;
        await act(async () => {
            startKeep.click();
            await new Promise(resolve => setTimeout(resolve, 40));
        });
        await choose('keep-all');
        await vi.waitFor(() => expect(document.body.textContent).toContain('导入完成'));
        const keepPlaylist = (await readOwnedPlaylists()).find(p => p.name === '保留疑似重复歌单')!;
        expect(keepPlaylist.trackCount).toBe(3);

        // Smart dedup OFF skips confirmation page even with identical title+artist across platforms
        useOwnedPlaylistSettings.getState().setSmart(false);
        await act(async () => {
            root.render(h(OwnedPlaylistImportPanel, {
                key: 'smart-off-run',
                target: { name: '关闭去重歌单' },
                seeds: [smartSeed],
                extra: [],
                onClose: vi.fn(),
            }));
            await new Promise(resolve => setTimeout(resolve, 20));
        });
        const startOff = [...document.body.querySelectorAll('button')].find(btn => btn.textContent?.trim() === '开始导入')!;
        await act(async () => {
            startOff.click();
            await new Promise(resolve => setTimeout(resolve, 40));
        });
        await vi.waitFor(() => expect(document.body.textContent).toContain('导入完成'));
        expect((await readOwnedPlaylists()).find(p => p.name === '关闭去重歌单')!.trackCount).toBe(3);

        // Also test abort-import on a fresh import does not create any empty playlist
        useOwnedPlaylistSettings.getState().setSmart(true);
        await act(async () => {
            root.render(h(OwnedPlaylistImportPanel, {
                key: 'abort-run',
                target: { name: '取消不建空歌单' },
                seeds: [smartSeed],
                extra: [],
                onClose: vi.fn(),
            }));
            await new Promise(resolve => setTimeout(resolve, 20));
        });
        const startBtn2 = [...document.body.querySelectorAll('button')].find(btn => btn.textContent?.trim() === '开始导入')!;
        await act(async () => {
            startBtn2.click();
            await new Promise(resolve => setTimeout(resolve, 40));
        });
        await choose('request-close');
        await choose('abort-import');
        await vi.waitFor(() => expect(document.body.textContent).toContain('导入已取消'));
        expect((await readOwnedPlaylists()).some(p => p.name === '取消不建空歌单')).toBe(false);

        // Verify Chinese locale keys for playlist sort & providers
        expect(zhCN.mobileLibrary.playlistSort).toBe('歌曲排序');
        expect(zhCN.mobileLibrary.sortDefaultOrder).toBe('手动排序');
        expect(zhCN.mobileLibrary.sortByName).toBe('歌曲名称');
        expect(zhCN.mobileLibrary.sortByArtist).toBe('歌手');
        expect(zhCN.mobileLibrary.sortByAddedAt).toBe('添加时间');
        expect(zhCN.musicProviders.netease.full).toBe('网易云音乐');
        expect(zhCN.musicProviders.qq.full).toBe('QQ音乐');
        expect(zhCN.musicProviders.kugou.full).toBe('酷狗音乐');
        expect(zhCN.musicProviders.kuwo.full).toBe('酷我音乐');
        expect(zhCN.musicProviders.qishui.full).toBe('汽水音乐');
        expect(zhCN.musicProviders.appleMusic.full).toBe('Apple Music');
    });
});
