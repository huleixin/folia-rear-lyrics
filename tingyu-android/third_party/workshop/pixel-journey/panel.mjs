/**
 * 像素旅途设置面板：自绘透明背景开关与「演出 / 风景 / 显示」三组参数。
 * 键、默认值和校验仍由 settings.mjs 的 schema 管；这里只负责画法与写入。
 * 文字全部经 i18n；颜色只继承 currentColor 与宿主 accent 变量，明暗主题都适用。
 */
import {
    ACT_LABELS,
    CAMERAS,
    DEFAULTS,
    DETAILS,
    JOURNEY_LABELS,
    LIMITS,
    ON_OFF,
    SLIDERS,
    selectionHint,
    textOf,
} from './settings.mjs';
import { normalizeLocale, translate } from './i18n.mjs';

const CSS = `
.pj-panel{--pj-accent:var(--folium-accent,var(--st-accent,#8b7bff));display:flex;flex-direction:column;gap:10px;min-width:0;color:inherit;font:inherit;font-size:12px;line-height:1.45}
.pj-tabs{display:flex;flex-wrap:wrap;gap:6px}
.pj-tab,.pj-btn{appearance:none;color:inherit;font:inherit;cursor:pointer;border:1px solid color-mix(in srgb,currentColor 16%,transparent);background:color-mix(in srgb,currentColor 6%,transparent)}
.pj-tab{border-radius:999px;padding:4px 13px}
.pj-tab.is-on,.pj-btn.is-on{background:color-mix(in srgb,var(--folium-accent,var(--st-accent,#8b7bff)) 24%,transparent);border-color:color-mix(in srgb,var(--folium-accent,var(--st-accent,#8b7bff)) 55%,transparent);font-weight:600}
.pj-body{display:flex;flex-direction:column;gap:12px;min-width:0}
.pj-section{display:flex;flex-direction:column;gap:12px;min-width:0}
.pj-section[hidden]{display:none}
.pj-top{display:flex;flex-direction:column;gap:7px;min-width:0;padding-bottom:10px;border-bottom:1px solid color-mix(in srgb,currentColor 10%,transparent)}
.pj-bg-card{display:flex;align-items:center;gap:12px;flex-wrap:wrap;min-width:0;padding:11px 13px;border-radius:13px;border:1px solid color-mix(in srgb,var(--pj-accent) 42%,transparent);background:color-mix(in srgb,var(--pj-accent) 10%,transparent)}
.pj-bg-card.is-on{border-color:color-mix(in srgb,var(--pj-accent) 78%,transparent);background:color-mix(in srgb,var(--pj-accent) 22%,transparent);box-shadow:0 0 0 1px color-mix(in srgb,var(--pj-accent) 25%,transparent)}
.pj-bg-copy{display:flex;flex-direction:column;gap:4px;flex:1 1 220px;min-width:0}
.pj-bg-title{font-size:13px;font-weight:700;line-height:1.35}
.pj-bg-toggle{appearance:none;display:inline-flex;align-items:center;justify-content:center;gap:9px;min-width:122px;padding:9px 14px;border-radius:999px;border:1px solid color-mix(in srgb,currentColor 26%,transparent);background:color-mix(in srgb,currentColor 8%,transparent);color:inherit;font:inherit;font-size:13px;font-weight:700;cursor:pointer;flex:0 0 auto}
.pj-bg-toggle:hover{background:color-mix(in srgb,currentColor 15%,transparent)}
.pj-bg-toggle[aria-checked="true"]{background:color-mix(in srgb,var(--pj-accent) 36%,transparent);border-color:color-mix(in srgb,var(--pj-accent) 82%,transparent);color:inherit}
.pj-bg-toggle[aria-checked="true"]:hover{background:color-mix(in srgb,var(--pj-accent) 46%,transparent)}
.pj-bg-toggle:focus-visible{outline:2px solid var(--pj-accent);outline-offset:2px}
.pj-bg-knob{width:11px;height:11px;border-radius:50%;flex:0 0 auto;background:currentColor;opacity:.32}
.pj-bg-toggle[aria-checked="true"] .pj-bg-knob{opacity:1;background:currentColor;box-shadow:0 0 0 3px color-mix(in srgb,var(--pj-accent) 45%,transparent)}
.pj-group{display:flex;flex-direction:column;gap:7px;min-width:0;border-top:1px solid color-mix(in srgb,currentColor 10%,transparent);padding-top:10px}
.pj-group:first-child{border-top:0;padding-top:0}
.pj-group-title{font-size:11px;font-weight:600;opacity:.84}
.pj-hint{font-size:11px;line-height:1.5;opacity:.68}
.pj-choices{display:flex;flex-wrap:wrap;gap:5px}
.pj-btn{display:inline-flex;align-items:center;gap:5px;max-width:100%;border-radius:999px;padding:3px 10px;font-size:11px;line-height:1.4;text-align:left}
.pj-btn:hover:not(:disabled),.pj-tab:hover{background:color-mix(in srgb,currentColor 13%,transparent)}
.pj-btn.is-on:hover{background:color-mix(in srgb,var(--folium-accent,var(--st-accent,#8b7bff)) 32%,transparent)}
.pj-swatch{width:10px;height:10px;border-radius:50%;flex:0 0 auto;box-shadow:inset 0 0 0 1px rgba(0,0,0,.16)}
.pj-row{display:flex;flex-direction:column;gap:4px}
.pj-row-head{display:flex;justify-content:space-between;gap:10px;align-items:baseline}
.pj-value{font-size:11px;opacity:.65;font-variant-numeric:tabular-nums;flex:0 0 auto}
.pj-range{width:100%;margin:0;accent-color:var(--folium-accent,var(--st-accent,#8b7bff));cursor:pointer}
.pj-tab:focus-visible,.pj-btn:focus-visible,.pj-range:focus-visible{outline:2px solid var(--folium-accent,var(--st-accent,#8b7bff));outline-offset:2px}
`;

const SCENE_SWATCHES = [
    '125deg,#ffa468,#51cace,#653ab9',
    '#633b91,#ff9970,#362151',
    '#062941,#42c598,#123540',
    '#3366ba,#ffebe1,#50abbe',
    '#17124a,#ce4ab1,#131330',
    '#0c94b5,#1e4f95,#17193b',
    '#100e42,#9b6ee0,#221139',
];

let instance = 0;

export function mountSettingsPanel(container, panelCtx) {
    const doc = container.ownerDocument || document;
    const locale = normalizeLocale(panelCtx.locale || doc.documentElement?.lang || '');
    const settings = panelCtx.settings;
    const read = () => settings.get();
    /** 兼容宿主两种写入签名：settings.set(patch) 与 settings.set(key, value)。 */
    const write = (key, value) => {
        if (settings.set.length >= 2) settings.set(key, value);
        else settings.set({ [key]: value });
    };
    const t = (text) => translate(text, locale);
    const labelOf = (key) => t(textOf(key, 'label', 'zh-CN'));
    const valueOf = (key) => {
        const value = read()?.[key];
        return value === undefined || value === null ? DEFAULTS[key] : value;
    };
    const el = (tag, className, text) => {
        const node = doc.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    };
    const bindings = [];
    let disposed = false;
    let active = 'perform';
    const uid = `pj${++instance}`;

    const root = el('div', 'pj-panel');
    root.setAttribute('aria-label', t('像素旅途'));
    const style = doc.createElement('style');
    style.textContent = CSS;
    root.appendChild(style);
    container.appendChild(root);

    /** 一组同键选项（关闭/开启、镜头、密度……），以按钮形式写入标量。 */
    const choices = (box, key, options) => {
        const grid = el('div', 'pj-choices');
        grid.setAttribute('role', 'group');
        grid.setAttribute('aria-label', labelOf(key));
        for (const option of options) {
            const button = el('button', 'pj-btn', t(option.zh));
            button.type = 'button';
            button.addEventListener('click', () => {
                write(key, option.value);
                sync();
            });
            bindings.push(() => {
                const current = valueOf(key);
                const on = typeof option.value === 'boolean' ? Boolean(current) === option.value : Number(current) === option.value;
                button.classList.toggle('is-on', on);
                button.setAttribute('aria-pressed', String(on));
            });
            grid.appendChild(button);
        }
        box.appendChild(grid);
        return grid;
    };

    /** 位掩码多选：自动 = 0；每项写回同一个整数掩码，和上游 worldSettingsPanel 的 pool() 一致。 */
    const pool = (box, field, labels, swatches) => {
        const title = labelOf(field);
        const note = el('div', 'pj-hint');
        const grid = el('div', 'pj-choices');
        grid.setAttribute('role', 'group');
        grid.setAttribute('aria-label', title);
        box.append(note, grid);
        bindings.push(() => {
            note.textContent = selectionHint(field, Number(valueOf(field)), locale);
        });
        ['自动', ...labels].forEach((label, index) => {
            const bit = index ? 1 << (index - 1) : 0;
            const button = el('button', 'pj-btn');
            button.type = 'button';
            const color = swatches?.[index];
            if (color) {
                const swatch = el('span', 'pj-swatch');
                swatch.style.background = `linear-gradient(${color})`;
                swatch.setAttribute('aria-hidden', 'true');
                button.appendChild(swatch);
            }
            button.appendChild(doc.createTextNode(t(label)));
            button.addEventListener('click', () => {
                const current = Number(valueOf(field)) || 0;
                write(field, bit ? current ^ bit : 0);
                sync();
            });
            bindings.push(() => {
                const mask = Number(valueOf(field)) || 0;
                const on = bit ? Boolean(mask & bit) : mask === 0;
                button.classList.toggle('is-on', on);
                button.setAttribute('aria-pressed', String(on));
            });
            grid.appendChild(button);
        });
        return grid;
    };

    /** 滑杆：范围取上游 limits，步进与单位取上游面板；数值始终写整数。 */
    const range = (box, key) => {
        const meta = SLIDERS[key];
        const [min, max] = LIMITS[key];
        const label = labelOf(key);
        const row = el('div', 'pj-row');
        const head = el('div', 'pj-row-head');
        const value = el('span', 'pj-value');
        head.append(el('span', 'pj-label', label), value);
        const input = el('input', 'pj-range');
        input.type = 'range';
        input.min = String(min);
        input.max = String(max);
        input.step = String(meta.step);
        input.setAttribute('aria-label', label);
        input.addEventListener('input', () => {
            write(key, Math.round(input.valueAsNumber));
            sync();
        });
        row.append(head, input);
        box.appendChild(row);
        bindings.push(() => {
            const current = Number(valueOf(key));
            const shown = Number.isFinite(current) ? current : DEFAULTS[key];
            input.value = String(shown);
            const text = meta.unit === 'seconds' ? `${Math.round(shown)} ${t('秒')}` : `${Math.round(shown)}%`;
            value.textContent = text;
            input.setAttribute('aria-valuetext', text);
        });
    };

    const group = (box, title) => {
        const node = el('div', 'pj-group');
        node.appendChild(el('div', 'pj-group-title', t(title)));
        box.appendChild(node);
        return node;
    };

    // 透明背景常驻在最上面（显著的大卡片 + switch 按钮），不进标签页，任何一页都能直接开关。
    const top = el('div', 'pj-top');
    const bgCard = el('div', 'pj-bg-card');
    const bgCopy = el('div', 'pj-bg-copy');
    bgCopy.appendChild(el('div', 'pj-bg-title', t('透明背景（透出 Folia 自己的背景）')));
    bgCopy.appendChild(el('div', 'pj-hint', t(textOf('transparentBackground', 'description', 'zh-CN'))));
    const bgToggle = el('button', 'pj-bg-toggle');
    bgToggle.type = 'button';
    bgToggle.setAttribute('role', 'switch');
    const bgKnob = el('span', 'pj-bg-knob');
    bgKnob.setAttribute('aria-hidden', 'true');
    const bgState = el('span', 'pj-bg-state');
    bgToggle.append(bgKnob, bgState);
    bgToggle.addEventListener('click', () => {
        write('transparentBackground', !Boolean(valueOf('transparentBackground')));
        sync();
    });
    bindings.push(() => {
        const on = Boolean(valueOf('transparentBackground'));
        bgCard.classList.toggle('is-on', on);
        bgToggle.classList.toggle('is-on', on);
        bgToggle.setAttribute('aria-checked', String(on));
        bgState.textContent = t(on ? '已开启' : '已关闭');
    });
    bgCard.append(bgCopy, bgToggle);
    top.appendChild(bgCard);
    root.appendChild(top);

    const tabs = el('div', 'pj-tabs');
    tabs.setAttribute('role', 'tablist');
    root.appendChild(tabs);
    const body = el('div', 'pj-body');
    root.appendChild(body);

    const sections = [
        {
            id: 'perform',
            title: '演出',
            build(box) {
                pool(group(box, '演出方式'), 'acts', ACT_LABELS);
                choices(group(box, '立体镜头'), 'camera', CAMERAS);
                choices(group(box, '围巾小狐'), 'fox', ON_OFF);
                choices(group(box, '歌词触发星雨、花瓣与浪花'), 'magic', ON_OFF);
                const rhythm = group(box, '旅途节奏');
                for (const key of ['motion', 'depth', 'speed', 'sparks']) range(rhythm, key);
            },
        },
        {
            id: 'scenery',
            title: '风景',
            build(box) {
                pool(group(box, '沿途风景'), 'scenes', JOURNEY_LABELS, SCENE_SWATCHES);
                range(group(box, '换景'), 'interval');
            },
        },
        {
            id: 'display',
            title: '显示',
            build(box) {
                choices(group(box, '像素密度'), 'detail', DETAILS);
                choices(group(box, '译文'), 'translation', ON_OFF);
                const picture = group(box, '画面');
                for (const key of ['size', 'contrast', 'scan']) range(picture, key);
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
        const section = el('section', 'pj-section');
        section.id = `${uid}-section-${def.id}`;
        section.setAttribute('role', 'tabpanel');
        section.setAttribute('aria-labelledby', `${uid}-tab-${def.id}`);
        def.build(section);
        section.hidden = true;
        body.appendChild(section);
        sectionNodes.set(def.id, section);
        const button = el('button', 'pj-tab', t(def.title));
        button.type = 'button';
        button.id = `${uid}-tab-${def.id}`;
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
