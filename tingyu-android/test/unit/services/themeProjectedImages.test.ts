import { afterEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { projectedImages } from '../../../theme-stage/projectedImages';

afterEach(() => vi.unstubAllGlobals());

it('keeps valid host geometry over zero layout, hidden resize and a resume before resize', () => {
    const frame = { style: {}, contentWindow: { themeLifecycle: vi.fn() }, addEventListener: vi.fn() };
    const root = { clientWidth: 976, clientHeight: 596 };
    const events: Record<string, () => void> = {};
    const document = { hidden: false, documentElement: root, getElementById: () => frame,
        addEventListener: (name: string, cb: () => void) => { events[name] = cb; } };
    const window: any = { addEventListener: document.addEventListener,
        TINGYU_THEME_BUILD: {}, visualViewport: { scale: 1, addEventListener: vi.fn() } };
    runInNewContext(readFileSync('theme-stage/maml-host.js', 'utf8'), { document, window, devicePixelRatio: 1 });
    for (let i=0; i<10; i++) {
        window.themeLifecycle('pause');
        document.hidden = true;
        root.clientWidth = 1;
        events.resize();
        root.clientWidth = 0;
        document.hidden = false;
        window.themeLifecycle('resume');
        expect(frame.style).toMatchObject({width: '976px', height: '596px'});
        root.clientWidth = 976;
        events.resize();
    }
    root.clientWidth = 904;
    root.clientHeight = 572;
    window.themeLifecycle('exitAod');
    expect(frame.style).toMatchObject({width: '904px', height: '572px'});
    expect(frame.contentWindow.themeLifecycle).toHaveBeenCalledTimes(21);
});

const input = (id: string) => ({ background: { customImage: {url:'theme-resource:' + id} } });
function setup() {
    let sequence = 0;
    const revoke = vi.fn();
    const read = vi.fn(async () => new Uint8Array([1]));
    const decode = vi.fn(async () => {});
    vi.stubGlobal('Image', class { naturalWidth=976; naturalHeight=1301; decode=decode; });
    vi.stubGlobal('URL', { createObjectURL: () => 'blob:' + ++sequence, revokeObjectURL: revoke });
    let epoch = 1;
    return { resolve: projectedImages(read, () => epoch), retire: () => ++epoch, read, decode, revoke };
}

it('predecodes only changed photos, preserving the current photo while the cache turns over', async () => {
    const {resolve, decode, read, revoke} = setup();
    const first = input('a');
    expect(await resolve(first,1)).toEqual({missing:false,dimensions:'976x1301'});
    const active = first.background.customImage.url;
    for (let i=0; i<36; i++) await resolve({url:'theme-resource:' + i}, 1, active);
    await resolve(input('a'), 1, active);
    expect(revoke).not.toHaveBeenCalledWith(active);
    expect(revoke).toHaveBeenCalledTimes(5);
    expect(read).toHaveBeenCalledTimes(37);
    expect(decode).toHaveBeenCalledTimes(1);
    resolve.clear();
    expect(revoke).toHaveBeenCalledWith(active);
    expect(revoke).toHaveBeenCalledTimes(37);
});

it('retires delayed decodes, releases obsolete blobs and retries a missing photo', async () => {
    const {resolve, decode, retire, revoke} = setup();
    decode.mockImplementationOnce(async () => {retire();});
    await expect(resolve(input('a'),1)).rejects.toThrow('retired image');
    expect(revoke).toHaveBeenCalledWith('blob:1');
    decode.mockRejectedValueOnce(Error('bad'));
    expect((await resolve(input('a'),2)).missing).toBe(true);
    const current = input('a');
    expect((await resolve(current,2)).missing).toBe(false);
    expect(current.background.customImage.url).toBe('blob:3');
});
