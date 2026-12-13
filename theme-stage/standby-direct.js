/* Original renderer using the existing, integrity-checked Tingyu provider. */
(() => {
    const bridge = window.maml;
    const video = document.querySelector('video');
    const authority = 'content://io.github.huleixin.tingyu.theme';
    const clamp = (n, min, max, fallback) => Number.isFinite(n) ? Math.max(min, Math.min(n, max)) : fallback;
    let active = false;
    let generation = 0;
    let serial = 0;
    let waiting = null;
    let selection = '';
    let revision = '';
    let spec = null;
    let decoderReady = false;
    let playbackTimer = 0;
    let frameRequest = null;
    let cached = null;

    const canPlay = () => !document.hidden && bridge?.getDoubleByName('standbyDirectActive') === 1 &&
        bridge.getDoubleByName('isAodState') !== 1 && bridge.getDoubleByName('webDeep') !== 1;

    function publish(ready, failed = false, ended = false) {
        bridge?.putInt('standbyDirectReady', Number(ready));
        bridge?.putInt('standbyDirectFailed', Number(failed));
        bridge?.putInt('standbyDirectDone', Number(ended));
        bridge?.doAction('standbyDirectChanged');
    }

    function clearPending() {
        if (!waiting) return;
        const transfer = waiting;
        waiting = null;
        clearTimeout(transfer.timeout);
        transfer.reject(Error('Standby suspended'));
    }

    function stop() {
        active = false;
        generation++;
        clearPending();
        clearTimeout(playbackTimer);
        if (frameRequest !== null) video.cancelVideoFrameCallback?.(frameRequest);
        frameRequest = null;
        video.onloadedmetadata = video.onplaying = video.ontimeupdate = video.onended = video.onerror = null;
        video.pause();
        if (video.hasAttribute('src')) {
            video.removeAttribute('src');
            video.load();
        }
        decoderReady = false;
        spec = null;
    }

    function fail(guard) {
        if (guard !== generation || !active) return;
        stop();
        publish(false, true);
    }

    function requestOnce(path, guard) {
        if (generation !== guard || !active || !canPlay()) return Promise.reject(Error('Standby suspended'));
        const id = 'direct-' + (++serial);
        const sep = path.includes('?') ? '&' : '?';
        return new Promise((resolve, reject) => {
            const timeout = setTimeout(() => {
                waiting = null;
                reject(Error('Standby provider timeout'));
            }, 2800);
            waiting = {id, resolve, reject, timeout};
            try {
                bridge.putString('standbyDirectUri', authority + path + sep + 'rid=' + id);
                bridge.doAction('standbyDirectRequest');
            } catch {
                clearPending();
            }
        });
    }

    async function request(path, guard) {
        try { return await requestOnce(path, guard); }
        catch (error) {
            if (error.message !== 'Standby provider timeout') throw error;
            return requestOnce(path, guard);
        }
    }

    window.tingyuStandbyAccept = (encoded) => {
        if (!waiting || !encoded) return;
        let envelope;
        try { envelope = window.ThemeCore.decode(encoded); } catch { return; }
        const transfer = waiting;
        if (envelope.rid !== transfer.id) return;
        waiting = null;
        clearTimeout(transfer.timeout);
        if (envelope.ok) transfer.resolve(envelope.result);
        else transfer.reject(Error(envelope.error || 'Standby provider rejected the request'));
    };

    async function originalVideo(current, guard) {
        if (current.id === 'default') return './standby/night-island.mp4';
        if (cached?.id === current.id) return cached.url;
        const path = '/standby?id=' + encodeURIComponent(current.id) + '&part=motion' +
            (current.revision ? '&rev=' + encodeURIComponent(current.revision) : '');
        const assembly = new window.ThemeCore.Assembly(path);
        for (let index = 0; ; index++) {
            const packet = await request(path + '&chunk=' + index, guard);
            if (packet.chunk !== index) throw Error('Wrong standby chunk');
            assembly.add(packet);
            if (index + 1 === packet.chunks) break;
        }
        const source = await assembly.finish();
        if (guard !== generation || !canPlay()) throw Error('Standby suspended');
        const url = URL.createObjectURL(new Blob([source], {type: current.mime || 'video/mp4'}));
        cached = {id: current.id, url};
        return url;
    }

    function layout() {
        if (!spec) return;
        const view = document.documentElement;
        const width = video.videoWidth || spec.width;
        const height = video.videoHeight || spec.height;
        const scale = Math.max(view.clientWidth / width, view.clientHeight / height) * clamp(spec.zoom, 1, 5, 1);
        const coverWidth = width * scale;
        const coverHeight = height * scale;
        Object.assign(video.style, {
            width: coverWidth + 'px', height: coverHeight + 'px',
            left: (view.clientWidth - coverWidth) * clamp(spec.x, 0, 1, .5) + 'px',
            top: (view.clientHeight - coverHeight) * clamp(spec.y, 0, 1, .5) + 'px',
        });
    }

    async function prepare(guard) {
        const snapshot = await request('/snapshot', guard);
        if (guard !== generation || !canPlay()) return;
        const current = snapshot.wallpaper;
        if (snapshot.idle !== true || current?.kind !== 'video' || current.id !== selection ||
            revision && current.revision !== revision) throw Error('No current standby video');
        if (cached && cached.id !== current.id) {
            URL.revokeObjectURL(cached.url);
            cached = null;
        }
        const source = await originalVideo(current, guard);
        if (guard !== generation || !canPlay()) return;
        spec = current;
        const presented = (mediaTime) => {
            if (decoderReady || guard !== generation || !canPlay() || video.paused || video.readyState < 2 || mediaTime <= 0) return;
            decoderReady = true;
            clearTimeout(playbackTimer);
            publish(true);
            if (current.revision) {
                request('/standby-status?phase=playing&rev=' + encodeURIComponent(current.revision), guard).catch(() => {});
            }
        };
        const watchFrame = () => {
            if (!video.requestVideoFrameCallback || frameRequest !== null || decoderReady) return;
            frameRequest = video.requestVideoFrameCallback((_, frame) => {
                frameRequest = null;
                presented(frame.mediaTime);
                if (guard === generation) watchFrame();
            });
        };
        video.onloadedmetadata = layout;
        video.onplaying = watchFrame;
        if (!video.requestVideoFrameCallback) video.ontimeupdate = () => presented(video.currentTime);
        video.onerror = () => fail(guard);
        video.onended = () => {
            if (guard !== generation) return;
            stop();
            publish(false, false, true);
        };
        video.muted = video.defaultMuted = true;
        video.loop = current.loop === true;
        video.src = source;
        layout();
        playbackTimer = setTimeout(() => fail(guard), 6500);
        await video.play();
    }

    window.tingyuStandbyPause = () => {
        stop();
        publish(false);
    };
    window.tingyuStandbySync = (refresh = false) => {
        if (!canPlay()) {
            if (active) window.tingyuStandbyPause();
            return;
        }
        const next = bridge.getStringByName('poster_id');
        const nextRevision = bridge.getStringByName('poster_revision') || '';
        if (!next || active && selection === next && revision === nextRevision && (!refresh || !decoderReady)) return;
        stop();
        publish(false);
        active = true;
        selection = next;
        revision = nextRevision;
        const guard = generation;
        prepare(guard).catch(() => fail(guard));
    };
    window.addEventListener('resize', layout);
    document.addEventListener('visibilitychange', () => window.tingyuStandbySync());
    window.addEventListener('pageshow', () => window.tingyuStandbySync());
    window.addEventListener('pagehide', () => {
        window.tingyuStandbyPause();
        if (cached) URL.revokeObjectURL(cached.url);
        cached = null;
    });
    window.tingyuStandbySync();
})();
