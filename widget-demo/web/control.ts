import '@tingyu/styles/tingyuTokens.css';
import '@tingyu/styles/interfaceSemantic.css';
import './control.css';
import { defaultStage, hasAndroidBridge, openPlayer, readState, report, selectSource, selectStage,
    stageName, stages, type LoadReport, type Snapshot } from './bridge';

// The list and corner button both write the same Android provider selection.
const list = document.querySelector<HTMLDivElement>('#stages')!;
const reports = document.querySelector<HTMLUListElement>('#reports')!;
const song = document.querySelector<HTMLParagraphElement>('#song')!;
const error = document.querySelector<HTMLParagraphElement>('#error')!;
const preview = document.querySelector<HTMLIFrameElement>('iframe')!;
const sourceButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-source]')];
let current = defaultStage;
let historyKey = '';
let timer = 0;
let generation = 0;
let selectionInFlight = 0;

const items = new Map(stages.map(stage => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = stage.name;
    button.dataset.stage = stage.id;
    button.addEventListener('click', () => {
        markSelected(stage.id);
        const request = ++selectionInFlight;
        void selectStage(stage.id).then(result => {
            if (selectionInFlight === request) {
                selectionInFlight = 0;
                markSelected(result.stage);
            }
        }, reason => {
            if (selectionInFlight !== request) return;
            selectionInFlight = 0;
            error.textContent = String(reason);
        });
    });
    list.append(button);
    return [stage.id, button];
}));

function markSelected(id: string) {
    current = id;
    for (const [stage, button] of items) button.setAttribute('aria-pressed', String(stage === id));
}
markSelected(defaultStage);

function updateReports(records: LoadReport[]) {
    const key = JSON.stringify(records);
    if (key === historyKey) return;
    historyKey = key;
    reports.replaceChildren(...[...records].sort((a, b) => b.time - a.time).map(record => {
        const item = document.createElement('li');
        const surface = record.host === 'desktop' ? '桌面' : '应用内预览';
        const status = record.status === 'loaded' ? '已加载' : '异常';
        item.textContent = `${stageName(record.stage)} · ${surface} · ${status} · ${record.detail}`;
        return item;
    }));
    if (!records.length) {
        const empty = document.createElement('li');
        empty.textContent = '暂无加载记录';
        reports.append(empty);
    }
}

function update(state: Snapshot) {
    if (!selectionInFlight) markSelected(state.stage);
    for (const button of sourceButtons) button.setAttribute('aria-pressed', String(button.dataset.source === state.source));
    const title = state.source === 'loop' ? '潮汐来信 · 内置逐字循环'
        : state.title ? [state.title, state.artist, state.playing ? '播放中' : '已暂停'].filter(Boolean).join(' · ')
        : '等待 Demo 播放器播放';
    if (song.textContent !== title) song.textContent = title;
    updateReports(state.reports ?? []);
}

function visibility(visible: boolean) {
    const id = ++generation;
    clearTimeout(timer);
    const frame = preview.contentWindow as (Window & { widgetVisibility?: (visible: boolean) => void }) | null;
    frame?.widgetVisibility?.(visible);
    if (!visible) return;
    const refresh = async () => {
        try {
            const state = await readState();
            if (id === generation) update(state);
        } catch (reason) {
            if (id === generation) error.textContent = String(reason);
        } finally {
            if (id === generation) timer = window.setTimeout(refresh, 450);
        }
    };
    void refresh();
}

(window as Window & { widgetVisibility?: typeof visibility }).widgetVisibility = visibility;
document.addEventListener('visibilitychange', () => visibility(!document.hidden));
for (const button of sourceButtons) {
    button.addEventListener('click', () => { void selectSource(button.dataset.source!).catch(reason => {
        error.textContent = String(reason);
    }); });
}
document.querySelector<HTMLButtonElement>('#player')!.hidden = !hasAndroidBridge;
document.querySelector('#player')!.addEventListener('click', openPlayer);
document.querySelectorAll<HTMLButtonElement>('[data-detail]').forEach(button => {
    button.addEventListener('click', () => {
        void report(current, 'failed', '手动记录：' + button.dataset.detail, 'desktop').catch(reason => {
            error.textContent = String(reason);
        });
    });
});
visibility(!document.hidden);
