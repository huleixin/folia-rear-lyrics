import type { EditorStageConfig } from './components/visualizer/editorStageConfig';

// Small entry. Do not import the renderer while the native host is moving.
let runtime: typeof import('./components/visualizer/EditorStageSurface') | undefined;
let current = 0;
let pending = 0;
let running = false;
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
                if (active(ticket)) mark('ready',ticket);
            }, () => {
                if (active(ticket)) mark('failed',ticket);
            });
        });
    } catch {
        if (active(ticket)) mark('failed',ticket);
    }
}

Object.assign(window, {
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
        document.documentElement.style.visibility = '';
        pending = requestAnimationFrame(() => { if (active(ticket)) void apply(ticket,config); });
    },
});
mark('boot',0);
