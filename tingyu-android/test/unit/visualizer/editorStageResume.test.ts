// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';

const scene = vi.hoisted(() => ({
    suspend: vi.fn(), prepare: vi.fn(),
    render: vi.fn((_cfg: unknown, id: number, ready: () => void) => {
        const el = document.createElement('div');
        el.dataset.request = String(id);
        el.append(document.createElement('canvas'));
        Object.defineProperties(el, { clientWidth: { value: 320 }, clientHeight: { value: 240 } });
        document.body.replaceChildren(el);
        ready();
    }),
}));
vi.mock('../../../src/components/visualizer/EditorStageSurface', () => scene);

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
});

it('resumes only a verified document, invalidates stale frames and falls back on a size change', async () => {
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => {});
    Object.defineProperty(document, 'fonts', { value: { status:'loaded' }, configurable: true });
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => window.setTimeout(callback, 1));
    vi.stubGlobal('cancelAnimationFrame', window.clearTimeout.bind(window));
    await import('../../../src/editorStage');
    const { tyEditor, tyResume } = window as unknown as {
        tyEditor(id: number, config: object | null, freeze?: boolean): void;
        tyResume(id: number): boolean;
    };
    expect(tyResume(1)).toBe(false);
    tyEditor(1, {});
    await vi.waitFor(() => expect(debug).toHaveBeenCalledWith('TY.editor:ready:1'));
    tyEditor(2, null, true);
    expect(tyResume(2)).toBe(false);
    expect(tyResume(3)).toBe(true);
    tyEditor(4, null, true);
    expect(tyResume(5)).toBe(true);
    await vi.waitFor(() => expect(debug).toHaveBeenCalledWith('TY.editor:ready:5'));
    expect(debug).not.toHaveBeenCalledWith('TY.editor:ready:3');
    expect(scene.render).toHaveBeenCalledTimes(1);
    tyEditor(6, null, true);
    vi.stubGlobal('innerWidth', innerWidth + 50);
    expect(tyResume(7)).toBe(false);
    tyEditor(7, {});
    await vi.waitFor(() => expect(debug).toHaveBeenCalledWith('TY.editor:ready:7'));
    expect(scene.render).toHaveBeenCalledTimes(2);
});
