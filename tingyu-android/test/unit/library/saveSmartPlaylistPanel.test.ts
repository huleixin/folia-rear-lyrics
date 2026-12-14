// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import SaveSmartPlaylistPanel from '@/library/suites/mobile/native/SaveSmartPlaylistPanel';
import type { SongResult } from '@/types';

const { importPanel } = vi.hoisted(() => ({ importPanel: vi.fn((_props: unknown) => null) }));
vi.mock('@/library/suites/mobile/native/OwnedPlaylistImportPanel', () => ({ default: importPanel }));
vi.mock('@/services/onlineMusic/songMetadata', () => ({ getSongCoverUrl: (song: SongResult) => song.album.coverUrl }));

it('passes the fixed mixed-source snapshot in its original order to the importer', async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    const root = createRoot(document.createElement('div'));
    const songs: SongResult[] = [
        { id: 'b', name: '乙', artists: [], album: { id: 0, name: '', coverUrl: 'https://example.com/cover.jpg' },
            durationMs: 123000, sourceRef: { kind: 'online', providerId: 'qq', mediaId: 'b' } },
        { id: 'a', name: '甲', artists: [], album: { id: 0, name: '' },
            durationMs: 123000, sourceRef: { kind: 'local', mediaId: 'a' } },
    ];
    await act(() => root.render(createElement(SaveSmartPlaylistPanel, {
        selection: { name: '最近常听', sourceId: 'recent', songs }, onClose: vi.fn(),
    })));
    expect(importPanel.mock.calls[0]?.[0]).toMatchObject({
        target: { name: '最近常听', coverUrl: 'https://example.com/cover.jpg' },
        seeds: [{ key: 'recent', source: 'smart', tracks: songs.map(song => ({ song })) }],
    });
    await act(() => root.unmount());
});

