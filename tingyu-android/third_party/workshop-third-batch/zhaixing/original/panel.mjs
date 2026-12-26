/** 摘星设置面板：按 Zilux2 的「银河 / 歌词」两组画出全部参数，宿主主题明暗都继承文字色。 */
import { DEFAULTS, SETTINGS, SLIDERS, SPECTRA, spectrumDescription } from './settings.mjs';
import { normalizeLocale, translate } from './i18n.mjs';

const CSS = `
.zx-panel{display:flex;flex-direction:column;gap:10px;min-width:0;color:inherit;font:inherit;font-size:12px;line-height:1.45}
.zx-top{display:flex;flex-direction:column;gap:7px;min-width:0;border:1px solid color-mix(in srgb,var(--folium-accent,var(--zx-accent,#8b7bff)) 42%,transparent);background:color-mix(in srgb,var(--folium-accent,var(--zx-accent,#8b7bff)) 10%,transparent);border-radius:12px;padding:10px 12px}
.zx-top-row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.zx-top-title{font-size:13px;font-weight:700;color:inherit;overflow-wrap:anywhere}
.zx-top .zx-btn{padding:5px 14px;font-size:12px;font-weight:600}
.zx-tabs{display:flex;flex-wrap:wrap;gap:6px}
.zx-tab,.zx-btn{appearance:none;color:inherit;font:inherit;cursor:pointer;border:1px solid color-mix(in srgb,currentColor 16%,transparent);background:color-mix(in srgb,currentColor 6%,transparent)}
.zx-tab{border-radius:999px;padding:4px 13px}
.zx-tab.is-on,.zx-btn.is-on{background:color-mix(in srgb,var(--folium-accent,var(--zx-accent,#8b7bff)) 24%,transparent);border-color:color-mix(in srgb,var(--folium-accent,var(--zx-accent,#8b7bff)) 55%,transparent);font-weight:600}
.zx-body{display:flex;flex-direction:column;gap:12px;min-width:0}
.zx-section{display:flex;flex-direction:column;gap:12px;min-width:0}
.zx-section[hidden]{display:none}
.zx-group{display:flex;flex-direction:column;gap:7px;min-width:0;border-top:1px solid color-mix(in srgb,currentColor 10%,transparent);padding-top:10px}
.zx-group:first-child{border-top:0;padding-top:0}
.zx-group-title{font-size:11px;font-weight:600;opacity:.84}
.zx-hint{font-size:11px;line-height:1.5;opacity:.68}
.zx-hint[hidden]{display:none}
.zx-choices{display:flex;flex-wrap:wrap;gap:5px}
.zx-btn{display:inline-flex;align-items:center;gap:5px;max-width:100%;border-radius:999px;padding:3px 10px;font-size:11px;line-height:1.4;text-align:left}
.zx-btn:hover:not(:disabled),.zx-tab:hover{background:color-mix(in srgb,currentColor 13%,transparent)}
.zx-btn.is-on:hover{background:color-mix(in srgb,var(--folium-accent,#8b7bff) 32%,transparent)}
.zx-swatch{width:10px;height:10px;border-radius:50%;flex:0 0 auto;box-shadow:inset 0 0 0 1px rgba(0,0,0,.16)}
.zx-row{display:flex;flex-direction:column;gap:4px}
.zx-row-head{display:flex;justify-content:space-between;gap:10px;align-items:baseline}
.zx-value{font-size:11px;opacity:.65;font-variant-numeric:tabular-nums;flex:0 0 auto}
.zx-range{width:100%;margin:0;accent-color:var(--folium-accent,var(--zx-accent,#8b7bff));cursor:pointer}
.zx-tab:focus-visible,.zx-btn:focus-visible,.zx-range:focus-visible{outline:2px solid var(--folium-accent,var(--zx-accent,#8b7bff));outline-offset:2px}
`;

export function mountSettingsPanel(container, panelCtx) {
    const doc = container.ownerDocument || document;
    const locale = normalizeLocale(panelCtx.locale || doc.documentElement?.lang || '');
    const settings = panelCtx.settings;
    const read = () => settings.get();
    /** 宿主理论上会给合并后的默认值；这里再兜一层缺键/null，面板回显就与引擎的 optionsOf 一致。 */
    const valueOf = (key) => {
        const value = read()?.[key];
        return value === undefined || value === null ? DEFAULTS[key] : value;
    };
    const write = (key, value) => {
        if (settings.set.length >= 2) settings.set(key, value);
        else settings.set({ [key]: value });
    };
    const t = (text) => translate(text, locale);
    const el = (tag, className, text) => {
        const node = doc.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    };
    const bindings = [];
    let disposed = false;
    let active = 'galaxy';

    const root = el('div', 'zx-panel');
    const style = doc.createElement('style');
    style.textContent = CSS;
    root.appendChild(style);
    container.appendChild(root);

    // 透明背景是用户最高频的开关：常驻面板最顶部，不藏在任何页签里。
    const top = el('section', 'zx-top');
    top.setAttribute('aria-label', t('透明背景'));
    const topRow = el('div', 'zx-top-row');
    topRow.appendChild(el('div', 'zx-top-title', t('透明背景 · 透出 Folia 自己的背景')));
    root.appendChild(top);
    const tabs = el('div', 'zx-tabs');
    tabs.setAttribute('role', 'tablist');
    root.appendChild(tabs);
    const body = el('div', 'zx-body');
    root.appendChild(body);

    const group = (box, title) => {
        const node = el('div', 'zx-group');
        node.appendChild(el('div', 'zx-group-title', t(title)));
        box.appendChild(node);
        return node;
    };

    const choices = (box, key, options) => {
        const grid = el('div', 'zx-choices');
        grid.setAttribute('role', 'group');
        grid.setAttribute('aria-label', t(SETTINGS.find((field) => field.key === key)?.label?.['zh-CN'] ?? key));
        for (const option of options) {
            const button = el('button', 'zx-btn', t(option.zh));
            button.type = 'button';
            button.addEventListener('click', () => {
                write(key, option.value);
                sync();
            });
            bindings.push(() => {
                const on = Boolean(valueOf(key)) === option.value;
                button.classList.toggle('is-on', on);
                button.setAttribute('aria-pressed', String(on));
            });
            grid.appendChild(button);
        }
        box.appendChild(grid);
    };

    choices(topRow, 'transparentBackground', [{ value: false, zh: '关闭' }, { value: true, zh: '开启' }]);
    top.appendChild(topRow);
    top.appendChild(el('div', 'zx-hint', t('打开后隐藏银河、星云、银盘与星流等全部背景，只保留星尘歌词，露出 Folia 自己的背景。')));

    const range = (box, key) => {
        const meta = SLIDERS[key];
        const row = el('div', 'zx-row');
        const head = el('div', 'zx-row-head');
        const value = el('span', 'zx-value');
        head.append(el('span', 'zx-label', t(meta.zh)), value);
        const input = el('input', 'zx-range');
        input.type = 'range';
        input.min = String(meta.min);
        input.max = String(meta.max);
        input.step = String(meta.step);
        input.setAttribute('aria-label', t(meta.zh));
        input.addEventListener('input', () => {
            write(key, input.valueAsNumber);
            sync();
        });
        row.append(head, input);
        box.appendChild(row);
        bindings.push(() => {
            const current = Number(read()[key]);
            const shown = Number.isFinite(current) ? current : meta.value;
            input.value = String(shown);
            const text = meta.kind === 'deg'
                ? `${Math.round(shown)}°`
                : meta.kind === 'ms'
                    ? `${Math.round(shown)} ms`
                    : `${Math.round(shown)}%`;
            value.textContent = text;
            input.setAttribute('aria-valuetext', text);
        });
    };

    const sections = [
        {
            id: 'galaxy',
            title: '银河',
            build(box) {
                const source = group(box, '配色方式');
                choices(source, 'followCover', [{ value: false, zh: '固定配色' }, { value: true, zh: '跟随封面' }]);

                const palette = group(box, '银河配色');
                const grid = el('div', 'zx-choices');
                grid.setAttribute('role', 'group');
                grid.setAttribute('aria-label', t('银河配色'));
                for (const [id, item] of Object.entries(SPECTRA)) {
                    const button = el('button', 'zx-btn');
                    button.type = 'button';
                    const swatch = el('span', 'zx-swatch');
                    swatch.style.background = `linear-gradient(130deg,${item.gas},${item.rim},${item.heart})`;
                    swatch.setAttribute('aria-hidden', 'true');
                    button.append(swatch, doc.createTextNode(t(item.zh)));
                    button.addEventListener('click', () => {
                        write('spectrum', id);
                        write('followCover', false);
                        sync();
                    });
                    bindings.push(() => {
                        const on = valueOf('followCover') !== true && valueOf('spectrum') === id;
                        button.classList.toggle('is-on', on);
                        button.setAttribute('aria-pressed', String(on));
                    });
                    grid.appendChild(button);
                }
                palette.appendChild(grid);
                const hint = el('div', 'zx-hint');
                palette.appendChild(hint);
                bindings.push(() => {
                    const current = String(valueOf('spectrum'));
                    hint.hidden = !valueOf('followCover');
                    hint.textContent = spectrumDescription(current, locale);
                });

                const disk = group(box, '银盘与星云');
                for (const key of ['inclination', 'orbit', 'luminance']) range(disk, key);
            },
        },
        {
            id: 'lyrics',
            title: '歌词',
            build(box) {
                const dust = group(box, '星尘聚字');
                for (const key of ['gather', 'reveal', 'scale']) range(dust, key);
                const emphasis = group(box, '重点词');
                choices(emphasis, 'emphasis', [{ value: false, zh: '关闭' }, { value: true, zh: '开启' }]);
                const next = group(box, '下一句');
                choices(next, 'next', [{ value: false, zh: '关闭' }, { value: true, zh: '开启' }]);
            },
        },
    ];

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
    for (const def of sections) {
        const section = el('section', 'zx-section');
        section.id = `zx-section-${def.id}`;
        section.setAttribute('role', 'tabpanel');
        section.setAttribute('aria-labelledby', `zx-tab-${def.id}`);
        def.build(section);
        section.hidden = true;
        body.appendChild(section);
        sectionNodes.set(def.id, section);
        const button = el('button', 'zx-tab', t(def.title));
        button.type = 'button';
        button.id = `zx-tab-${def.id}`;
        button.setAttribute('role', 'tab');
        button.setAttribute('aria-controls', section.id);
        button.addEventListener('click', () => activate(def.id));
        button.addEventListener('keydown', (event) => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            const order = sections.map((entry) => entry.id);
            const index = order.indexOf(active);
            const nextId = order[(index + (event.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length];
            activate(nextId);
            tabButtons.get(nextId)?.focus();
        });
        tabs.appendChild(button);
        tabButtons.set(def.id, button);
    }
    activate(active);

    const sync = () => {
        if (disposed) return;
        for (const change of bindings) change();
    };
    const stop = settings.onChange(sync);
    sync();

    return () => {
        disposed = true;
        if (typeof stop === 'function') stop();
        root.remove();
    };
}
