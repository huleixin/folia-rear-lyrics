/**
 * 换景设置面板：顶部单独置顶「透明背景」，下面按「换景 / 歌词 / 纸面」三页画出其余 13 个参数；
 * 值仍由 Folium 的 settings schema 统一保存、校验与导入导出。
 */
import { DEFAULTS, FIELDS, OPTION_LABELS, PANEL_TABS, numberText } from './settings.mjs';
import { normalizeLocale, translate } from './i18n.mjs';

const CSS = `
.hj-panel{display:flex;flex-direction:column;gap:10px;min-width:0;color:inherit;font:inherit;font-size:12px;line-height:1.45}
.hj-head{display:flex;flex-direction:column;gap:3px;min-width:0}
.hj-title{font-size:14px;font-weight:650;letter-spacing:.01em}
.hj-sub{font-size:11.5px;line-height:1.55;opacity:.64}
.hj-pinned{padding:9px 11px;border:1px solid color-mix(in srgb,var(--folium-accent,#8b7bff) 32%,transparent);border-radius:10px;background:color-mix(in srgb,var(--folium-accent,#8b7bff) 7%,transparent)}
.hj-pinned .hj-label{font-weight:650}
.hj-tabs{display:flex;flex-wrap:wrap;gap:6px}
.hj-tab,.hj-btn,.hj-reset{appearance:none;color:inherit;font:inherit;cursor:pointer;border:1px solid color-mix(in srgb,currentColor 16%,transparent);background:color-mix(in srgb,currentColor 6%,transparent)}
.hj-tab{border-radius:999px;padding:4px 13px}
.hj-tab.is-on,.hj-btn.is-on{background:color-mix(in srgb,var(--folium-accent,#8b7bff) 24%,transparent);border-color:color-mix(in srgb,var(--folium-accent,#8b7bff) 55%,transparent);font-weight:600}
.hj-body{display:flex;flex-direction:column;gap:12px;min-width:0}
.hj-section{display:flex;flex-direction:column;gap:12px;min-width:0}
.hj-section[hidden]{display:none}
.hj-group{display:flex;flex-direction:column;gap:11px;min-width:0;border-top:1px solid color-mix(in srgb,currentColor 10%,transparent);padding-top:10px}
.hj-group:first-child{border-top:0;padding-top:0}
.hj-group-title{font-size:11px;font-weight:600;opacity:.82}
.hj-field{display:flex;flex-direction:column;gap:5px;min-width:0}
.hj-field-head{display:flex;justify-content:space-between;gap:10px;align-items:baseline;min-width:0}
.hj-label{font-size:12px;font-weight:500}
.hj-value{font-size:11px;opacity:.65;font-variant-numeric:tabular-nums;flex:0 0 auto}
.hj-hint{font-size:11px;line-height:1.5;opacity:.66}
.hj-choices{display:flex;flex-wrap:wrap;gap:5px}
.hj-btn{display:inline-flex;align-items:center;gap:5px;max-width:100%;border-radius:999px;padding:3px 10px;font-size:11px;line-height:1.4;text-align:left}
.hj-btn:hover:not(:disabled),.hj-tab:hover,.hj-reset:hover{background:color-mix(in srgb,currentColor 13%,transparent)}
.hj-btn.is-on:hover{background:color-mix(in srgb,var(--folium-accent,#8b7bff) 32%,transparent)}
.hj-range{width:100%;margin:0;accent-color:var(--folium-accent,#8b7bff);cursor:pointer}
.hj-color-row{display:flex;align-items:center;gap:8px}
.hj-color{width:32px;height:24px;padding:0;border:1px solid color-mix(in srgb,currentColor 20%,transparent);border-radius:6px;background:transparent;cursor:pointer}
.hj-color-value{font:11px/1.4 ui-monospace,SFMono-Regular,Consolas,monospace;opacity:.7;text-transform:lowercase}
.hj-footer{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;border-top:1px solid color-mix(in srgb,currentColor 10%,transparent);padding-top:9px}
.hj-footnote{font-size:11px;line-height:1.5;opacity:.58;flex:1 1 180px}
.hj-reset{border-radius:999px;padding:3px 11px;font-size:11px;line-height:1.4}
.hj-tab:focus-visible,.hj-btn:focus-visible,.hj-range:focus-visible,.hj-color:focus-visible,.hj-reset:focus-visible{outline:2px solid var(--folium-accent,#8b7bff);outline-offset:2px}
`;

export function mountSettingsPanel(container, panelCtx) {
    const doc = container.ownerDocument || document;
    const locale = normalizeLocale(panelCtx.locale || doc.documentElement?.lang || '');
    const settings = panelCtx.settings;
    const t = (text) => translate(text, locale);
    const read = () => settings.get() || {};
    const actual = (key) => { const value = read()[key]; return value === undefined ? DEFAULTS[key] : value; };
    const write = (key, value) => {
        if (settings.set.length >= 2) settings.set(key, value);
        else settings.set({ [key]: value });
    };
    const el = (tag, className, text) => {
        const node = doc.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    };
    const bindings = [];
    let disposed = false;
    let active = PANEL_TABS[0].id;

    const root = el('div', 'hj-panel');
    root.setAttribute('data-huanjing', 'settings');
    const style = doc.createElement('style');
    style.textContent = CSS;
    root.appendChild(style);
    container.appendChild(root);

    const head = el('div', 'hj-head');
    head.appendChild(el('div', 'hj-title', t('换景 · 复古纸感')));
    head.appendChild(el('div', 'hj-sub', t('换景把一首歌切成段落，每段在横线纸、线场和剪报拼贴之间换景；一句歌词再切成几镜。画面只跟歌词时间走，拖动进度条也会跟着换。')));
    root.appendChild(head);

    const tabs = el('div', 'hj-tabs');
    tabs.setAttribute('role', 'tablist');
    root.appendChild(tabs);
    const body = el('div', 'hj-body');
    root.appendChild(body);

    const describe = (box, key) => {
        box.appendChild(el('div', 'hj-hint', t(FIELDS[key].description)));
    };

    const buildField = (box, key) => {
        const field = FIELDS[key];
        const fieldBox = el('div', 'hj-field');
        fieldBox.setAttribute('data-hj-field', key);
        const headRow = el('div', 'hj-field-head');
        const label = el('span', 'hj-label', t(field.label));
        label.id = `hj-label-${key}`;
        headRow.appendChild(label);
        fieldBox.appendChild(headRow);

        if (field.type === 'boolean') {
            const choices = el('div', 'hj-choices');
            choices.setAttribute('role', 'group'); choices.setAttribute('aria-labelledby', label.id);
            for (const value of [false, true]) {
                const button = el('button', 'hj-btn', t(value ? '开启' : '关闭'));
                button.type = 'button';
                button.addEventListener('click', () => { write(key, value); sync(); });
                bindings.push(() => {
                    const on = Boolean(actual(key)) === value;
                    button.classList.toggle('is-on', on);
                    button.setAttribute('aria-pressed', String(on));
                });
                choices.appendChild(button);
            }
            fieldBox.appendChild(choices);
            describe(fieldBox, key);
        } else if (field.type === 'select') {
            const choices = el('div', 'hj-choices');
            choices.setAttribute('role', 'group'); choices.setAttribute('aria-labelledby', label.id);
            for (const value of field.options) {
                const button = el('button', 'hj-btn', t(OPTION_LABELS[key][value]));
                button.type = 'button';
                button.addEventListener('click', () => { write(key, value); sync(); });
                bindings.push(() => {
                    const on = String(actual(key) ?? '') === value;
                    button.classList.toggle('is-on', on);
                    button.setAttribute('aria-pressed', String(on));
                });
                choices.appendChild(button);
            }
            fieldBox.appendChild(choices);
            describe(fieldBox, key);
        } else if (field.type === 'number') {
            const value = el('span', 'hj-value');
            headRow.appendChild(value);
            const input = el('input', 'hj-range');
            input.type = 'range';
            input.min = String(field.min); input.max = String(field.max); input.step = String(field.step);
            input.setAttribute('aria-label', t(field.label));
            input.id = `hj-input-${key}`;
            input.addEventListener('input', () => { write(key, input.valueAsNumber); sync(); });
            fieldBox.appendChild(input);
            describe(fieldBox, key);
            bindings.push(() => {
                const current = Number(actual(key));
                const shown = Number.isFinite(current) ? current : Number(DEFAULTS[key] ?? field.min);
                input.value = String(shown);
                const text = numberText(field, shown);
                value.textContent = text;
                input.setAttribute('aria-valuetext', text);
            });
        } else if (field.type === 'color') {
            const value = el('code', 'hj-value hj-color-value');
            headRow.appendChild(value);
            const row = el('div', 'hj-color-row');
            const input = el('input', 'hj-color');
            input.type = 'color';
            input.setAttribute('aria-label', t(field.label));
            input.id = `hj-input-${key}`;
            const commit = () => { write(key, String(input.value).toLowerCase()); sync(); };
            input.addEventListener('input', commit);
            input.addEventListener('change', commit);
            row.appendChild(input);
            fieldBox.appendChild(row);
            describe(fieldBox, key);
            bindings.push(() => {
                const current = String(actual(key) ?? DEFAULTS.accentColor).toLowerCase();
                if (/^#[0-9a-f]{6}$/.test(current)) input.value = current;
                value.textContent = current;
            });
        }
        box.appendChild(fieldBox);
    };

    const tabButtons = new Map();
    const sectionNodes = new Map();
    const activate = (id) => {
        active = id;
        for (const [key, button] of tabButtons) {
            const on = key === id;
            button.classList.toggle('is-on', on);
            button.setAttribute('aria-selected', String(on));
            button.tabIndex = on ? 0 : -1;
        }
        for (const [key, section] of sectionNodes) section.hidden = key !== id;
    };

    // 透明背景不埋在「纸面」页里：钉在页签上方，三页里都看得到。
    const pinned = el('div', 'hj-pinned');
    pinned.setAttribute('data-hj-pinned', 'transparentBackground');
    buildField(pinned, 'transparentBackground');
    root.insertBefore(pinned, tabs);

    for (const def of PANEL_TABS) {
        const section = el('section', 'hj-section');
        section.id = `hj-section-${def.id}`;
        section.setAttribute('role', 'tabpanel');
        section.setAttribute('aria-labelledby', `hj-tab-${def.id}`);
        for (const group of def.groups) {
            const node = el('div', 'hj-group');
            node.appendChild(el('div', 'hj-group-title', t(group.title)));
            for (const key of group.keys) buildField(node, key);
            section.appendChild(node);
        }
        section.hidden = true;
        body.appendChild(section);
        sectionNodes.set(def.id, section);
        const button = el('button', 'hj-tab', t(def.title));
        button.type = 'button'; button.id = `hj-tab-${def.id}`;
        button.setAttribute('role', 'tab');
        button.setAttribute('aria-controls', section.id);
        button.addEventListener('click', () => activate(def.id));
        button.addEventListener('keydown', (event) => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            const order = PANEL_TABS.map((entry) => entry.id);
            const index = order.indexOf(active);
            const nextId = order[(index + (event.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length];
            activate(nextId);
            tabButtons.get(nextId)?.focus();
        });
        tabs.appendChild(button);
        tabButtons.set(def.id, button);
    }
    activate(active);

    const footer = el('div', 'hj-footer');
    footer.appendChild(el('div', 'hj-footnote', t('所有设置都会随 Folia 的视觉配置一起导出。')));
    const reset = el('button', 'hj-reset', t('恢复默认'));
    reset.type = 'button';
    reset.addEventListener('click', () => { settings.reset(); sync(); });
    footer.appendChild(reset);
    root.appendChild(footer);

    const sync = () => { if (!disposed) for (const change of bindings) change(); };
    const stop = settings.onChange(sync);
    sync();

    return () => {
        disposed = true;
        if (typeof stop === 'function') stop();
        root.remove();
    };
}
