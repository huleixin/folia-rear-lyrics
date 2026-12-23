// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import PlatformAccountsPage from '@/components/modal/settings/PlatformAccountsPage';

const fake = vi.hoisted(() => {
    const accounts = Object.fromEntries(['netease', 'kugou', 'bodian'].map(id =>
        [id, { status: 'anonymous', hydration: 'ready' }],
    ));
    const accountStore = { accounts };
    return { accountStore, page: null as any, actions: {} as Record<string, Function>,
        methods: vi.fn(), create: vi.fn(), check: vi.fn(), cancel: vi.fn() };
});
vi.mock('@/services/nativePages', () => ({ NATIVE_FIRST: true }));
vi.mock('@/services/nativeShellRouting', () => ({ setAccountQrActive: vi.fn() }));
vi.mock('@/hooks/useNativePage', () => ({
    useNativePage: (_1: unknown, _2: unknown, _3: unknown, page: any, actions: typeof fake.actions) => {
        fake.page = page;
        fake.actions = actions;
    },
}));
vi.mock('@/services/onlineMusic/omni', () => ({
    omni: {
        subscribeProviders: () => () => {}, getProviderRegistryVersion: () => 1,
        getProviderSummaries: () => ['netease', 'kugou', 'bodian'].map(providerId => ({ providerId, displayName: providerId })),
        getProviderLabel: (id: string) => id, getLoginForm: () => null, usesLoginWindow: () => false,
        resolveQrLoginMethods: fake.methods, createQrLogin: fake.create, checkQrLogin: fake.check, cancelQrLogin: fake.cancel,
    },
}));
vi.mock('@/stores/useOnlineProviderAccountStore', () => ({
    useOnlineProviderAccountStore: Object.assign((select: any) => select(fake.accountStore), { getState: () => fake.accountStore }),
}));
vi.mock('@/components/shared/MobileSheet', () => ({ default: () => null }));
vi.mock('@/components/shared/useLiquidReduced', () => ({ useLiquidReduced: () => false }));
vi.mock('@/library/suites/mobile/native/sheetThemeTokens', () => ({ useSheetThemeTokens: () => ({}) }));
vi.mock('@/services/onlineMusic/fnmusic/fnmusicTransport', () => ({ fnMusicBridgeStatus: async () => null }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (s: string) => s }) }));

let root: ReturnType<typeof createRoot>;
const modal = () => fake.page.document.flow.modal;
const click = (id: string) => act(async () => { fake.actions['act:provider-' + id]({}); });
beforeEach(async () => {
    vi.useFakeTimers();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.clearAllMocks();
    fake.methods.mockResolvedValue([]);
    fake.create.mockImplementation(async (provider: string) => ({ key: provider + '-fixture', imageUrl: 'data:image/png;base64,fixture' }));
    fake.check.mockResolvedValue({ state: 'waiting' });
    fake.cancel.mockResolvedValue(undefined);
    root = createRoot(document.createElement('div'));
    await act(async () => { root.render(React.createElement(PlatformAccountsPage, { onClose: () => {} })); });
});
afterEach(async () => {
    await act(async () => root.unmount());
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

it('native account actions keep the newer QR when older method discovery finishes late', async () => {
    let finish!: (methods: unknown[]) => void;
    fake.methods.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    await click('netease');
    await click('kugou');
    expect(modal().title).toContain('kugou');
    await act(async () => finish([]));
    expect(modal().title).toContain('kugou');
    expect(fake.create.mock.calls.map(([provider]) => provider)).toEqual(['kugou']);
    expect(fake.cancel).not.toHaveBeenCalled();
});

it('native QR stops polling at the session limit and offers retry', async () => {
    await click('bodian');
    await act(async () => { await vi.advanceTimersByTimeAsync(90_000); });
    expect(fake.check).toHaveBeenCalledTimes(45);
    expect(fake.cancel).toHaveBeenCalledWith('bodian', 'bodian-fixture');
    expect(modal().nodes).toContainEqual(expect.objectContaining({ id: 'status', value: 'error' }));
    expect(fake.actions['act:refresh']).toBeTypeOf('function');
});

