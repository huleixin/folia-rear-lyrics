import { SETTINGS_ANCHOR_DEFINITIONS } from '../components/modal/settings/navigation/settingsAnchorModel';
import { lyricAnimationEditorScope } from '../components/modal/settings/navigation/settingsCatalogRoute';

export const performanceSurfaceKinds = {
    home: 'compose-bridge', library: 'compose-bridge', search: 'compose-bridge',
    'collection-playlist': 'compose-bridge', 'collection-album': 'compose-bridge',
    'collection-artist': 'compose-bridge', 'collection-chart': 'compose-bridge',
    'collection-local': 'compose-bridge', 'collection-other': 'compose-bridge',
    'settings-index': 'compose-bridge', 'settings-other': 'compose-bridge',
    'settings-rear': 'compose-bridge', 'settings-web-preview': 'mixed',
    'settings-rear-guide': 'compose-bridge',
    'settings-rear-diagnostics': 'compose-bridge',
    'settings-rear-advanced': 'compose-bridge',
    'settings-rear-appearance': 'compose-bridge',
    'settings-rear-appearance-editor': 'compose-bridge',
    'settings-rear-appearance-theme': 'compose-bridge',
    'settings-rear-appearance-backup': 'compose-bridge',
    'settings-lyric-animation': 'mixed',
    'platform-accounts': 'compose-bridge', 'platform-accounts-qr': 'compose-bridge', 'device-performance-check': 'webview',
    'performance-center': 'compose-bridge',
    'player-minimal': 'compose', 'player-stage': 'mixed', 'mini-player': 'compose',
    'native-panel': 'compose-bridge', 'web-panel': 'webview', 'web-overlay': 'webview',
    'player-queue': 'compose', 'player-tools': 'compose', web: 'webview',
} as const;

const catalogCategories = new Set(['playback-queue','audio','lyrics-stage','appearance-interaction',
    'sources-library','storage-sync','system-support','about-updates','search']);
const settingsSections = new Set(['appearance','general','audio','playback','graphics','membership',
    'help','lyrics','integration','onlineSources','sources','lxSources','search','discovery',
    'localMusicScan','personalization','feedback','privacy','data','storage']);
const inlinePreview = new Set(['lyricsRenderPlayground', 'themePresets', 'globalLyricOffset', 'visualizer']);

export const registeredPerformanceSurfaces = new Set([
    ...Object.keys(performanceSurfaceKinds),
    ...[...catalogCategories].map(key => 'settings-catalog-' + key),
    ...[...settingsSections].map(key => 'settings-section-' + key.toLowerCase()),
    ...Object.keys(SETTINGS_ANCHOR_DEFINITIONS).map(key => 'settings-anchor-' + key.toLowerCase()),
    'settings-anchor-androidoffline',
]);

type RouteInput = {
    route: string; tab?: number; target?: string; collection?: string;
    stage?: boolean; accounts?: boolean; qr?: boolean; editor?: string | null; perfCheck?: boolean; overlay?: string;
};

/** Uses app-owned route vocabulary. Raw collection IDs, text and URL data never leave the router. */
export function performanceSurface(input: RouteInput): [string, string] {
    const kind = (id: keyof typeof performanceSurfaceKinds): [string, string] => [id, performanceSurfaceKinds[id]];
    if (input.qr) return kind('platform-accounts-qr');
    if (input.accounts) return kind('platform-accounts');
    if (input.perfCheck) return kind('device-performance-check');
    // Unscoped editor shortcuts otherwise share the default appearance backing key.
    if (input.route === 'settings' && input.editor === 'visualizer') return kind('settings-lyric-animation');
    if (input.route === 'settings' && input.editor === 'themePark') return kind('settings-web-preview');
    if (input.overlay === 'sheet') return kind('web-panel');
    if (input.overlay === 'blocking') return kind('web-overlay');
    if (input.route === 'stage') return kind(input.stage ? 'player-stage' : 'player-minimal');
    if (input.route === 'home') return kind(input.tab === 1 ? 'library' : 'home');
    if (input.route === 'search') return kind('search');
    if (input.route === 'collection') {
        switch (input.collection) {
            case 'artist': return kind('collection-artist');
            case 'album': return kind('collection-album');
            case 'playlist': case 'localPlaylist': return kind('collection-playlist');
            case 'ranking': case 'chart': case 'toplist': return kind('collection-chart');
            case 'local': case 'folder': return kind('collection-local');
            default: return kind('collection-other');
        }
    }
    if (input.route !== 'settings') return kind('web');
    const target = input.target ?? '';
    if (target === 'settings:index') return kind('settings-index');
    if (target.startsWith('settings:rear:advanced')) return kind('settings-rear-advanced');
    if (target.startsWith('settings:rear')) return kind('settings-rear');
    if (target.startsWith('settings:document:rear-')) {
        const id = 'settings-' + target.split(':')[2];
        if (Object.hasOwn(performanceSurfaceKinds, id)) return kind(id as keyof typeof performanceSurfaceKinds);
    }
    const [, family, first, section, destination, scopes] = target.split(':');
    if (family === 'document' && first === 'lyrics-stage') return ['settings-catalog-lyrics-stage', 'compose-bridge'];
    if (family === 'catalog' && catalogCategories.has(first)) return ['settings-catalog-' + first, 'compose-bridge'];
    if (family !== 'document') return kind('settings-other');
    if (destination === 'destination' && scopes) {
        try {
            const [anchors, focus] = JSON.parse(decodeURIComponent(scopes));
            const anchor = typeof focus === 'string' && focus ? focus : Array.isArray(anchors) ? anchors[0] : undefined;
            if (anchor === lyricAnimationEditorScope) return kind('settings-lyric-animation');
            if (anchor === 'performanceDiagnostics') return kind('performance-center');
            if (anchor === 'androidOffline') return ['settings-anchor-androidoffline','compose-bridge'];
            if (typeof anchor === 'string' && Object.hasOwn(SETTINGS_ANCHOR_DEFINITIONS, anchor)) {
                return ['settings-anchor-' + anchor.toLowerCase(), inlinePreview.has(anchor) ? 'mixed' : 'compose-bridge'];
            }
        } catch { /* Invalid route metadata is reduced to the known section. */ }
    }
    const parent = section || first;
    return settingsSections.has(parent) ? ['settings-section-' + parent.toLowerCase(), 'compose-bridge'] : kind('settings-other');
}
