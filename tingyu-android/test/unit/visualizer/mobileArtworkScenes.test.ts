// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import MobileArtwork from '@/library/suites/mobile/MobileArtwork';
import { coverForScene } from '@/utils/coverUrl';

const a = 'https://p1.music.126.net/cover/song-a.jpg';
const b = 'https://p1.music.126.net/cover/song-b.jpg';
let root: Root, host: HTMLDivElement;
beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe('responsive mobile cover delivery', () => {
    it('measures card width and DPR; list and mini keep their own bounded requests', () => {
        vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({width: 250} as DOMRect);
        vi.stubGlobal('devicePixelRatio', 2);
        const img = () => host.querySelector('img')!;
        for (const scene of ['home','detail','mini','list'] as const) {
            act(() => root.render(React.createElement(MobileArtwork, {src:a, scene})));
            expect(img().src).toBe(coverForScene(a,scene,scene==='home'||scene==='detail'?250:undefined,2));
            expect(img().getAttribute('loading')).toBe('lazy');
        }
    });
    it('falls back once to the same source; the next song replaces the old image', () => {
        act(() => root.render(React.createElement(MobileArtwork,{src:a})));
        const old = host.querySelector('img')!;
        act(() => old.dispatchEvent(new Event('error')));
        expect(old.src).toBe(a);
        act(() => old.dispatchEvent(new Event('error')));
        expect(old.hidden).toBe(true);
        act(() => root.render(React.createElement(MobileArtwork,{src:b})));
        const fresh = host.querySelector('img')!;
        expect(fresh).not.toBe(old);
        expect(fresh.src).toBe(coverForScene(b,'list'));
        expect(fresh.hidden).toBe(false);
    });
});
