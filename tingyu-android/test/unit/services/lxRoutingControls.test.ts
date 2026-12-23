// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { useLxSourceStore } from '@/stores/useLxSourceStore';
import { captureSemanticSettings } from '@/services/nativeSettingsSemantic';
import LxSourceDialog from '@/components/audio-tools/LxSourceDialog';

afterEach(() => { document.body.innerHTML = ''; vi.unstubAllGlobals(); });
it('selects and persists both priorities through the current native semantic selector', async () => {
    vi.stubGlobal('PointerEvent', MouseEvent);
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    useLxSourceStore.setState({extensionEnabled:true});
    useLxSourceStore.getState().setPolicy({ routing: 'lx-first' });
    const host = document.createElement('div'); document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(LxSourceDialog,{isDaylight:true})));
    try {
        const panel=document.querySelector<HTMLElement>('[data-folia-settings-panel]')!;
        for (const routing of ['original-first','lx-first']) {
            const capture=captureSemanticSettings(panel,'lxSources','第三方音源管理');
            const node=capture.document.flow!.nodes.find(n=>n.kind==='select')!;
            expect(node).toBeDefined();
            await act(async()=>capture.actions[`set:${node.id}`]({text:routing}));
            expect(useLxSourceStore.getState().policy.routing).toBe(routing);
            expect(JSON.parse(localStorage.getItem('tingyu_lx_sources_v1')!).policy.routing).toBe(routing);
            expect(panel.querySelector('select')?.value).toBe(routing);
        }
    } finally { await act(async () => root.unmount()); }
});
