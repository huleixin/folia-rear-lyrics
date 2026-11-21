import type { OnlineRecommendationProvider, ProviderCollection } from '../../../types/onlineMusic';
type PersonalFmCatalog = { modes: Array<{ id: string }>; categories: Array<{ id: string; labelKey: string; labelFallback: string }>; scenes: Array<{ id: string; category: string; labelKey: string; labelFallback: string; keywords: string[] }> };
import { PERSONAL_FM_MODES } from '../fmModes';
import { requestQishui } from './qishuiTransport';
import { normalizeQishuiSong, qishuiImage } from './qishuiNormalize';

// The live car scene list supplies both radio cards and the existing FM mode picker.
type Scene = { id: string; name: string; group: string; coverUrl?: unknown };
type NormalizedScene = { id: string; name: string; group: string; coverUrl: string };
let catalogTask: Promise<PersonalFmCatalog> | null = null;
let sceneRowsTask: Promise<NormalizedScene[]> | null = null;
let catalogAt = 0;
let scenes: NormalizedScene[] = [];
// Counts the clears, so that a catalogue read under the account before does not refill the list.
let generation = 0;
export function clearQishuiRecommendations() {
    generation++;
    catalogTask = null;
    sceneRowsTask = null;
    scenes = [];
    catalogAt = 0;
}

export function buildQishuiSceneCoverUrl(id: string, name: string, group: string): string {
    return `tingyu://scene-cover?id=${encodeURIComponent(id)}&name=${encodeURIComponent(name)}&group=${encodeURIComponent(group)}`;
}

async function readQishuiSceneRows(): Promise<NormalizedScene[]> {
    if (!sceneRowsTask || Date.now() - catalogAt > 10 * 60_000) {
        catalogAt = Date.now();
        const mine = generation;
        const task: Promise<NormalizedScene[]> = requestQishui<Scene[]>('feed_modes').then(rows => {
            const seen = new Set<string>();
            const read: NormalizedScene[] = [];
            for (const row of Array.isArray(rows) ? rows : []) {
                const id = String(row?.id ?? '').trim();
                const name = String(row?.name ?? '').trim();
                if (!/^\d+$/.test(id) || !name || seen.has(id)) continue;
                seen.add(id);
                const group = String(row?.group ?? '').trim() || '场景电台';
                // Upstream feed_modes url_info is a monochrome white icon PNG, not a full-bleed cover.
                // Route scene artwork to the native SceneRadioArtwork component via tingyu://scene-cover.
                void qishuiImage(row?.coverUrl);
                read.push({
                    id,
                    name,
                    group,
                    coverUrl: buildQishuiSceneCoverUrl(id, name, group),
                });
            }
            if (mine === generation) scenes = read;
            return read;
        }).catch(error => {
            if (sceneRowsTask === task) sceneRowsTask = null;
            throw error;
        });
        sceneRowsTask = task;
    }
    return sceneRowsTask;
}

export async function getQishuiFmCatalog(): Promise<PersonalFmCatalog> {
    if (!catalogTask || Date.now() - catalogAt > 10 * 60_000) {
        const task: Promise<PersonalFmCatalog> = readQishuiSceneRows().then(read => {
            const groups = [...new Set(read.map(scene => scene.group))];
            return {
                modes: PERSONAL_FM_MODES.filter(entry => entry.id !== 'PUZZLE_MODE_RCMD'),
                categories: groups.map((group, index) => ({ id: `group-${index}`, labelKey: '', labelFallback: group })),
                scenes: read.map(scene => ({
                    id: scene.id,
                    category: `group-${groups.indexOf(scene.group)}`,
                    labelKey: '',
                    labelFallback: scene.name,
                    keywords: [scene.name, scene.id],
                })),
            };
        }).catch(error => {
            if (catalogTask === task) catalogTask = null;
            throw error;
        });
        catalogTask = task;
    }
    return catalogTask;
}

export async function getQishuiSceneCollections(limit?: number): Promise<ProviderCollection[]> {
    const read = await readQishuiSceneRows();
    const list = typeof limit === 'number' && limit > 0 ? read.slice(0, limit) : read;
    return list.map(scene => ({
        providerId: 'qishui',
        id: `scene-${scene.id}`,
        type: 'radio',
        name: scene.name,
        ...(scene.coverUrl ? { coverUrl: scene.coverUrl } : {}),
        description: scene.group,
        isOwned: false,
        providerData: {
            recommendationKind: 'scene_radio',
            sceneId: scene.id,
            sceneGroup: scene.group,
        },
    }));
}

export const qishuiRecommendations: OnlineRecommendationProvider = {
    async dislikeSong(id) {
        await requestQishui('dislike_song', { id: String(id), disliked: true });
        console.info('[Qishui] Recommendation disliked');
        return {};
    },
    async getPersonalFm(options) {
        // This branch's generic picker contains NetEase-only scenes. Qishui uses its own live scene cards.
        const selected = options || { mode: 'DEFAULT' };
        const rawLimit = typeof selected.limit === 'number' && Number.isFinite(selected.limit)
            ? Math.floor(selected.limit)
            : 20;
        const limit = Math.min(30, Math.max(1, rawLimit));
        const data = await requestQishui<{ items: unknown[] }>('feed', {
            queue: 'fm',
            limit,
            ...(selected.mode === 'SCENE_RCMD' ? { scene: selected.submode } : {}),
            ...(selected.mode === 'FAMILIAR' ? { preference: 'familiar' } : selected.mode === 'EXPLORE' ? { preference: 'fresh' } : {}),
        });
        const items = Array.isArray(data?.items) ? data.items : [];
        const seen = new Set<string>();
        const normalized = items.map(normalizeQishuiSong).filter(song => {
            const key = String(song.id);
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
        const sceneId = selected.mode === 'SCENE_RCMD' && selected.submode ? String(selected.submode) : '';
        if (sceneId) {
            return normalized.map(song => song.sourceRef?.kind === 'online'
                ? {
                    ...song,
                    sourceRef: {
                        ...song.sourceRef,
                        providerData: {
                            ...song.sourceRef.providerData,
                            qishuiSceneId: sceneId,
                        },
                    },
                }
                : song);
        }
        return normalized;
    },
    async getRecommendedCollections(limit) {
        return getQishuiSceneCollections(limit);
    },
};
