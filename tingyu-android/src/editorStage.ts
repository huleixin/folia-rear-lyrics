import type { EditorStageConfig } from './components/visualizer/editorStageConfig';

// Small entry. Do not import the renderer while the native host is moving.
let runtime: typeof import('./components/visualizer/EditorStageSurface') | undefined;
let current = 0;
let pending = 0;
let running = false;
// Provenance for the last *real* scene commit, not a cache of settings or pixels.
let verified: { request: string; width: number; height: number; scale: number } | undefined;
const mark = (phase: string, ticket: number) => console.debug('TY.editor:' + phase + ':' + ticket);
const active = (ticket: number) => running && ticket === current;

async function apply(ticket: number, config: EditorStageConfig) {
    try {
        runtime ??= await import('./components/visualizer/EditorStageSurface');
        if (!active(ticket)) return;
        runtime.suspend(false);
        mark('resources',ticket);
        await runtime.prepare(config);
        if (!active(ticket)) return;
        pending = requestAnimationFrame(() => {
            if (!active(ticket)) return;
            runtime!.render(config, ticket, () => {
                if (!active(ticket)) return;
                verified = { request: String(ticket), width: innerWidth, height: innerHeight, scale: devicePixelRatio };
                mark('ready',ticket);
            }, () => {
                if (active(ticket)) mark('failed',ticket);
            });
        });
    } catch {
        if (active(ticket)) mark('failed',ticket);
    }
}

Object.assign(window, {
    // Android has already matched payload, frame key, lifecycle and document owner.
    // Revalidate the live viewport as well. A miss leaves the ticket available
    // for the ordinary configuration path. Neither branch bypasses the draw fence.
    tyResume(ticket: number) {
        const previous = verified;
        if (!previous || !runtime || running || current >= ticket || previous.width !== innerWidth ||
            previous.height !== innerHeight || previous.scale !== devicePixelRatio ||
            !innerWidth || !innerHeight || document.fonts.status !== 'loaded') return false;
        const scene = document.querySelector<HTMLElement>('[data-request]');
        if (!scene?.childElementCount || scene.dataset.request !== previous.request) return false;
        current = ticket;
        running = true;
        document.documentElement.style.visibility = '';
        runtime.suspend(false);
        pending = requestAnimationFrame(() => {
            if (!active(ticket)) return;
            if (!scene.isConnected || scene.dataset.request !== previous.request ||
                !scene.clientWidth || !scene.clientHeight || !scene.childElementCount) {
                mark('failed', ticket);
                return;
            }
            mark('ready', ticket);
        });
        return true;
    },
    tyEditor(ticket: number, config: EditorStageConfig | null, freeze = false) {
        if (ticket <= current) return;
        current = ticket;
        running = config !== null;
        cancelAnimationFrame(pending);
        if (!config) {
            runtime?.suspend(true);
            if (freeze) document.documentElement.style.visibility = 'hidden';
            return;
        }
        verified = undefined;
        document.documentElement.style.visibility = '';
        pending = requestAnimationFrame(() => { if (active(ticket)) void apply(ticket,config); });
    },
});
mark('boot',0);
