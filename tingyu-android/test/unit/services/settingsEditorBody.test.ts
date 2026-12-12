// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { captureSemanticSettings } from '@/services/nativeSettingsSemantic';

afterEach(() => { document.body.innerHTML = ''; });
it('never reuses the suspended stage page body for the first theme frame', () => {
    document.body.innerHTML = `<main><div data-front-stage-settings="true">
        <header><h1>Colors</h1></header>
        <section style="display:none"><div data-settings-page-body>
            <div data-ty-editor-stage="old"></div><p>stale</p>
        </div></section>
        <section><div data-settings-page-body><p data-settings-layout="wrap">palette</p></div></section>
    </div></main>`;
    const flow = captureSemanticSettings(document.querySelector('main')!, 'editor', 'editor').document.flow;
    expect(JSON.stringify(flow.layout)).toContain('palette');
    expect(JSON.stringify(flow.layout)).not.toContain('stale');
    expect(flow.nodes.some(node => node.kind === 'preview')).toBe(false);
});
