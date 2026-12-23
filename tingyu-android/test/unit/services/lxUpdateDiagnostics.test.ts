// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    lxHttp: vi.fn(),
    pickLxSourceFile: vi.fn(),
    activateLxSource: vi.fn(),
    validateLxScript: vi.fn(),
    cancelLxValidation: vi.fn(async () => {}),
}));

vi.mock('@capacitor/core', () => ({
    Capacitor: { isNativePlatform: () => false },
    registerPlugin: () => ({
        addListener: async () => ({ remove: async () => {} }),
    }),
}));
vi.mock('@/utils/platform', () => ({
    isAndroidNativeRuntime: () => false,
}));
vi.mock('@/platform/tingyuPlayback', () => ({
    getTingyuPlayback: () => ({ validateLxScript: mocks.validateLxScript, cancelLxValidation: mocks.cancelLxValidation }),
}));
vi.mock('@/platform/foliaNative', () => ({
    getFoliaNative: () => ({ pickLxSourceFile: mocks.pickLxSourceFile }),
}));
vi.mock('@/services/lxSource/http', () => ({
    lxHttp: mocks.lxHttp,
}));
vi.mock('@/services/onlineMusic/omni', () => ({
    omni: { activateLxSource: mocks.activateLxSource },
}));

import LxManagerControls from '@/components/audio-tools/LxManagerControls';
import LxSourceDialog from '@/components/audio-tools/LxSourceDialog';
import { classifyLx, lxUpdateErrorMessage } from '@/services/lxSource/diagnostics';
import { loadLxScriptUrl } from '@/services/lxSource/management';
import { lxNetworkDetail, type LxNetworkDiagnostic } from '@/services/lxSource/networkDiagnostic';
import { useLxSourceStore } from '@/stores/useLxSourceStore';
import type { LxScript } from '@/services/lxSource/contract';

const ORIGINAL_SCRIPT: LxScript = {
    id: 'src-1',
    name: 'TestSource',
    version: '1.0.0',
    description: 'desc',
    author: 'author',
    homepage: '',
    code: '/**\n * @name TestSource\n * @version 1.0.0\n */\nconsole.log("orig");',
    capabilities: { tx: { name: 'QQ', qualitys: ['128k'] } },
    importUrl: 'https://cdn.example.com/lx-source.js',
    importKind: 'url',
};

describe('LX source update diagnostics and non-destructive error handling', () => {
    let root: Root;

    beforeEach(() => {
        localStorage.clear();
        vi.clearAllMocks();
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        vi.stubGlobal('ResizeObserver', class {
            observe() {}
            unobserve() {}
            disconnect() {}
        });
        const host = document.createElement('div');
        document.body.append(host);
        root = createRoot(host);
        useLxSourceStore.setState({
            extensionEnabled: true,
            riskAccepted: true,
            scripts: [ORIGINAL_SCRIPT],
            activeId: ORIGINAL_SCRIPT.id,
            scriptStatus: {},
            open: true,
            consent: null,
        });
    });

    afterEach(async () => {
        await act(async () => { root.unmount(); });
        document.body.replaceChildren();
        vi.unstubAllGlobals();
    });

    it('uses 30s timeout and attaches httpStatus diagnostic metadata on HTTP failure', async () => {
        const baseDiag: LxNetworkDiagnostic = {
            taskId: 'task-1',
            purpose: 'script-update',
            phase: 'body',
            category: 'success',
            securityBlock: 'none',
            dns: 'resolved-public',
            redirects: 1,
            elapsedMs: 120,
        };
        mocks.lxHttp.mockResolvedValue({ statusCode: 404, headers: {}, body: 'not found', diagnostic: baseDiag });

        let caught: (Error & { diagnostic?: LxNetworkDiagnostic }) | null = null;
        try {
            await loadLxScriptUrl('https://cdn.example.com/lx-source.js');
        } catch (err) {
            caught = err as Error & { diagnostic?: LxNetworkDiagnostic };
        }
        expect(mocks.lxHttp).toHaveBeenCalledWith(
            'https://cdn.example.com/lx-source.js',
            { timeout: 30000 },
            expect.any(AbortSignal),
            true,
        );
        expect(caught).toBeTruthy();
        expect(caught?.message).toContain('HTTP 404');
        expect(caught?.diagnostic).toMatchObject({
            phase: 'response',
            category: 'import',
            httpStatus: 404,
            redirects: 1,
        });
    });

    it('classifies native LxFailureInfo strings and formats update diagnostics cleanly', () => {
        expect(classifyLx('无法解析音源服务器地址')).toBe('dns');
        expect(classifyLx('无法连接音源服务器')).toBe('connection');

        const diag: LxNetworkDiagnostic = {
            taskId: 'task-sec',
            purpose: 'script-update',
            phase: 'dns',
            category: 'security',
            securityBlock: 'cgnat',
            addressFamily: 'ipv4+ipv6',
            dns: 'blocked',
            redirects: 0,
            elapsedMs: 18,
            vpnTransport: false,
            systemProxyConfigured: false,
            errorType: 'UnknownHostException',
        };
        const formatted = lxUpdateErrorMessage(Object.assign(new Error('LX egress blocked (non-public address: cgnat)'), { diagnostic: diag }));
        expect(formatted).toContain('音源连接触发网络安全限制');
        expect(formatted).toContain('运营商级 NAT 网段 (100.64.0.0/10)');
        expect(formatted).toContain('IPv4 / IPv6');
        expect(formatted).toContain('VPN 通道：否');
        expect(lxNetworkDetail(diag)).toContain('底层异常：UnknownHostException');
        expect(lxUpdateErrorMessage(new Error('下载地址返回了网页内容而非 .js 音源脚本，请检查链接是否为直链'))).toContain('返回了网页内容');
    });

    it('records update failure diagnostic in LxManagerControls without modifying the installed script', async () => {
        const diag: LxNetworkDiagnostic = {
            taskId: 'task-fail-1',
            purpose: 'script-update',
            phase: 'redirect-validation',
            category: 'security',
            securityBlock: 'benchmark-or-fake-ip',
            dns: 'blocked',
            redirects: 1,
            elapsedMs: 42,
        };
        mocks.lxHttp.mockRejectedValue(Object.assign(new Error('LX egress blocked (non-public address: benchmark-or-fake-ip)'), { diagnostic: diag }));

        await act(async () => {
            root.render(React.createElement(LxManagerControls, {
                busy: false,
                onInstall: vi.fn(async () => true),
                onError: vi.fn(),
                onBusyChange: vi.fn(),
                selected: ORIGINAL_SCRIPT,
                onSelect: vi.fn(),
            }));
        });

        const checkButton = [...document.querySelectorAll('button')].find(btn => btn.textContent?.includes('检查更新'))!;
        expect(checkButton).toBeTruthy();

        await act(async () => {
            checkButton.click();
            await Promise.resolve();
            await Promise.resolve();
        });

        expect(document.body.textContent).toContain('基准测试或 Fake-IP 保留网段');
        const store = useLxSourceStore.getState();
        expect(store.scripts).toHaveLength(1);
        expect(store.scripts[0]).toEqual(ORIGINAL_SCRIPT);
        expect(store.scriptStatus[ORIGINAL_SCRIPT.id]?.lastFailure).toContain('task-fail-1');
    });

    it('renders two-line version and status labels for scripts in sorting mode', async () => {
        useLxSourceStore.setState({
            scripts: [{ ...ORIGINAL_SCRIPT, version: '' }],
            activeId: ORIGINAL_SCRIPT.id,
        });
        await act(async () => {
            root.render(React.createElement(LxSourceDialog, { isDaylight: true }));
        });
        const sortButton = [...document.querySelectorAll('button')].find(btn => btn.getAttribute('aria-label') === '调整排序')!;
        expect(sortButton).toBeTruthy();
        await act(async () => {
            sortButton.click();
        });
        const orderEl = document.querySelector('[data-native-order]');
        expect(orderEl).toBeTruthy();
        expect(orderEl!.textContent).toContain('TestSource');
        const serializedAttrs = [
            ...Array.from(orderEl!.attributes),
            ...Array.from(orderEl!.querySelectorAll('*')).flatMap(el => Array.from(el.attributes)),
        ].map(attr => attr.value).join('\n');
        expect(serializedAttrs).toContain('{"src-1":"TestSource"}');
        expect(serializedAttrs).toContain('{"src-1":"未标版本 · 首选音源"}');
        expect(Array.from(orderEl!.attributes).some(attr => attr.value === 'true')).toBe(true);
    });
});
