/**
 * 月落星阶设置面板。
 * 顶部常驻「透明背景」大卡片/开关，下面按上游六个页签（镜头/歌词/阶梯/月相/星空/星海）排列
 * 47 个滑杆与 21 个分段选择；全部主题色继承 currentColor，明暗主题都能用。
 * 写设置同时兼容 Folia 的 settings.set(patch) 与测试里常见的 set(key, value)，并跟随 onChange。
 */
import {
    CHOICES,
    DEFAULTS,
    PALETTES,
    SETTINGS,
    SLIDERS,
    TABS,
    formatSlider,
    optionsOf,
} from './settings.mjs';
import { normalizeLocale, translate } from './i18n.mjs';

const CSS = `
.mf-panel{display:flex;flex-direction:column;gap:11px;min-width:0;width:100%;color:inherit;font:inherit;font-size:12px;line-height:1.45}
.mf-panel [hidden]{display:none!important}
.mf-top{position:relative;display:flex;flex-direction:column;gap:8px;min-width:0;border:1px solid color-mix(in srgb,var(--folium-accent,currentColor) 44%,transparent);border-radius:16px;padding:13px 14px 12px;background:linear-gradient(135deg,color-mix(in srgb,var(--folium-accent,currentColor) 17%,transparent),color-mix(in srgb,currentColor 4%,transparent))}
.mf-top-head{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;min-width:0}
.mf-top-copy{display:flex;flex-direction:column;gap:2px;min-width:0}
.mf-kicker{font-size:10px;font-weight:700;letter-spacing:.12em;opacity:.66;line-height:1.4}
.mf-top-title{font-size:14px;font-weight:700;line-height:1.35;color:inherit;overflow-wrap:anywhere}
.mf-top-status{display:inline-flex;align-items:center;gap:6px;font-size:11px;line-height:1.5;opacity:.82;overflow-wrap:anywhere}
.mf-top-status::before{content:"";width:6px;height:6px;flex:0 0 auto;border-radius:50%;background:currentColor;opacity:.38}
.mf-top.is-on .mf-top-status::before{background:var(--folium-accent,currentColor);opacity:1;box-shadow:0 0 0 3px color-mix(in srgb,var(--folium-accent,currentColor) 20%,transparent)}
.mf-switch{appearance:none;position:relative;flex:0 0 auto;width:50px;height:28px;margin-top:2px;padding:0;border-radius:999px;border:1px solid color-mix(in srgb,currentColor 22%,transparent);background:color-mix(in srgb,currentColor 14%,transparent);color:inherit;cursor:pointer;transition:background .16s ease,border-color .16s ease}
.mf-switch::after{content:"";position:absolute;left:3px;top:3px;width:20px;height:20px;border-radius:50%;background:color-mix(in srgb,currentColor 66%,transparent);box-shadow:0 1px 2px rgba(0,0,0,.22);transition:transform .16s ease,background .16s ease}
.mf-switch[aria-checked="true"]{background:color-mix(in srgb,var(--folium-accent,currentColor) 72%,transparent);border-color:color-mix(in srgb,var(--folium-accent,currentColor) 66%,currentColor)}
.mf-switch[aria-checked="true"]::after{transform:translateX(22px);background:var(--folium-bg,#fff)}
.mf-top .mf-hint{margin-top:1px}
.mf-tabs{display:flex;flex-wrap:wrap;gap:5px;min-width:0}
.mf-tab,.mf-btn,.mf-reset{appearance:none;color:inherit;font:inherit;cursor:pointer;border:1px solid color-mix(in srgb,currentColor 16%,transparent);background:color-mix(in srgb,currentColor 6%,transparent);-webkit-tap-highlight-color:transparent}
.mf-tab{border-radius:999px;padding:4px 12px;font-size:11px;line-height:1.45}
.mf-tab.is-on,.mf-btn.is-on{background:color-mix(in srgb,var(--folium-accent,currentColor) 24%,transparent);border-color:color-mix(in srgb,var(--folium-accent,currentColor) 55%,transparent);font-weight:650}
.mf-body{display:flex;flex-direction:column;gap:10px;min-width:0}
.mf-section{display:flex;flex-direction:column;gap:8px;min-width:0}
.mf-group{display:flex;flex-direction:column;gap:7px;min-width:0;border:1px solid color-mix(in srgb,currentColor 9%,transparent);border-radius:12px;padding:10px 12px;background:color-mix(in srgb,currentColor 2.6%,transparent)}
.mf-group-title{font-size:11px;font-weight:650;opacity:.84;letter-spacing:.01em;overflow-wrap:anywhere}
.mf-hint{font-size:11px;line-height:1.55;opacity:.68;overflow-wrap:anywhere}
.mf-choices{display:flex;flex-wrap:wrap;gap:5px;min-width:0}
.mf-btn{display:inline-flex;align-items:center;gap:5px;max-width:100%;border-radius:999px;padding:3px 10px;font-size:11px;line-height:1.45;text-align:left;overflow-wrap:anywhere}
.mf-btn:hover:not(:disabled),.mf-tab:hover,.mf-reset:hover{background:color-mix(in srgb,currentColor 13%,transparent)}
.mf-btn.is-on:hover{background:color-mix(in srgb,var(--folium-accent,currentColor) 32%,transparent)}
.mf-swatch{width:11px;height:11px;border-radius:50%;flex:0 0 auto;box-shadow:inset 0 0 0 1px rgba(0,0,0,.16),0 0 0 1px color-mix(in srgb,currentColor 12%,transparent)}
.mf-row{display:flex;flex-direction:column;gap:4px;min-width:0}
.mf-row-head{display:flex;justify-content:space-between;align-items:baseline;gap:10px;min-width:0}
.mf-label{font-size:11px;opacity:.9;overflow-wrap:anywhere}
.mf-value{font-size:11px;opacity:.66;font-variant-numeric:tabular-nums;flex:0 0 auto;white-space:nowrap}
.mf-range{width:100%;margin:0;accent-color:var(--folium-accent,currentColor);cursor:pointer}
.mf-footer{display:flex;align-items:center;justify-content:space-between;gap:8px 12px;flex-wrap:wrap;min-width:0;padding-top:2px}
.mf-footer .mf-hint{flex:1 1 180px}
.mf-reset{border-radius:10px;padding:5px 12px;font-size:11px;font-weight:600;line-height:1.45}
.mf-error{border:1px solid color-mix(in srgb,#ef4444 55%,currentColor);background:color-mix(in srgb,#ef4444 12%,transparent);border-radius:10px;padding:8px 10px;font-size:11px;line-height:1.5;color:inherit}
.mf-tab:focus-visible,.mf-btn:focus-visible,.mf-range:focus-visible,.mf-reset:focus-visible,.mf-switch:focus-visible{outline:2px solid var(--folium-accent,currentColor);outline-offset:2px}
`;

let panelSequence = 0;

export function mountSettingsPanel(container, panelCtx) {
    const doc = container.ownerDocument || document;
    const locale = normalizeLocale(panelCtx?.locale || doc.documentElement?.lang || '');
    const settings = panelCtx?.settings;
    const t = (text) => translate(text, locale);
    const el = (tag, className, text) => {
        const node = doc.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    };

    const root = el('div', 'mf-panel');
    root.id = `mf-panel-${++panelSequence}`;
    const style = doc.createElement('style');
    style.textContent = CSS;
    root.appendChild(style);
    container.appendChild(root);

    let disposed = false;
    let active = TABS[0].id;
    const bindings = [];
    let stop = null;
    let errorBox = null;

    const clearError = () => {
        if (!errorBox) return;
        errorBox.hidden = true;
        errorBox.textContent = '';
    };
    const showError = (message) => {
        if (!errorBox) return;
        errorBox.textContent = message;
        errorBox.hidden = false;
    };

    const safeRead = () => {
        if (!settings || typeof settings.get !== 'function') return {};
        const value = settings.get();
        return value && typeof value === 'object' ? value : {};
    };

    const write = (key, value) => {
        if (disposed || !settings || typeof settings.set !== 'function') return;
        try {
            // Folia 的 set(patch) 只有一个参数；兼容只实现 set(key, value) 的宿主/测试替身。
            if (settings.set.length >= 2) settings.set(key, value);
            else settings.set({ [key]: value });
            clearError();
        } catch {
            showError(t('无法保存设置，请重试。'));
        }
        sync();
    };

    const writeMany = (patch) => {
        if (disposed || !settings || typeof settings.set !== 'function') return;
        try {
            if (settings.set.length >= 2) {
                for (const [key, value] of Object.entries(patch)) settings.set(key, value);
            } else {
                settings.set(patch);
            }
            clearError();
        } catch {
            showError(t('无法保存设置，请重试。'));
        }
        sync();
    };

    /* ── 顶部常驻透明背景卡片 ─────────────────────────────────────── */
    const top = el('section', 'mf-top');
    top.setAttribute('aria-label', t('透明背景'));
    const topHead = el('div', 'mf-top-head');
    const topCopy = el('div', 'mf-top-copy');
    topCopy.append(
        el('div', 'mf-kicker', t('FOLIA 专属')),
        el('div', 'mf-top-title', t('透明背景 · 透出 Folia 自己的背景')),
    );
    const status = el('div', 'mf-top-status');
    topCopy.appendChild(status);
    const toggle = el('button', 'mf-switch');
    toggle.type = 'button';
    toggle.setAttribute('role', 'switch');
    toggle.setAttribute('aria-label', t('透明背景'));
    toggle.addEventListener('click', () => {
        const state = optionsOf(safeRead());
        write('transparentBackground', !state.transparentBackground);
    });
    topHead.append(topCopy, toggle);
    top.append(topHead, el('div', 'mf-hint', t('打开后隐藏整屏夜空、月相、阶梯与光浪等背景，只保留歌词、沿线细光与逐字星火，让 Folia 自己的背景直接透出。')));
    root.appendChild(top);

    bindings.push((state) => {
        const on = state.transparentBackground === true;
        top.classList.toggle('is-on', on);
        toggle.setAttribute('aria-checked', String(on));
        status.textContent = t(on ? '已开启：Folia 背景直接透出' : '已关闭：按完整月落星阶画面显示');
    });

    /* ── 六个页签 ─────────────────────────────────────────────────── */
    const tabs = el('div', 'mf-tabs');
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', t('月落星阶设置'));
    root.appendChild(tabs);
    const body = el('div', 'mf-body');
    root.appendChild(body);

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

    for (const def of TABS) {
        const section = el('section', 'mf-section');
        section.id = `${root.id}-${def.id}`;
        section.setAttribute('role', 'tabpanel');
        section.setAttribute('aria-labelledby', `${root.id}-tab-${def.id}`);
        const button = el('button', 'mf-tab', t(def.title));
        button.type = 'button';
        button.id = `${root.id}-tab-${def.id}`;
        button.setAttribute('role', 'tab');
        button.setAttribute('aria-controls', section.id);
        button.addEventListener('click', () => activate(def.id));
        button.addEventListener('keydown', (event) => {
            const order = TABS.map((entry) => entry.id);
            let nextId = null;
            if (event.key === 'ArrowRight') nextId = order[(order.indexOf(active) + 1) % order.length];
            else if (event.key === 'ArrowLeft') nextId = order[(order.indexOf(active) + order.length - 1) % order.length];
            else if (event.key === 'Home') nextId = order[0];
            else if (event.key === 'End') nextId = order[order.length - 1];
            if (!nextId) return;
            event.preventDefault();
            activate(nextId);
            tabButtons.get(nextId)?.focus();
        });
        tabs.appendChild(button);
        tabButtons.set(def.id, button);
        sectionNodes.set(def.id, section);
        body.appendChild(section);

        for (const group of def.groups) {
            const groupNode = el('div', 'mf-group');
            groupNode.dataset.group = group.title;
            groupNode.appendChild(el('div', 'mf-group-title', t(group.title)));
            let hintNode = null;
            if (group.hint) {
                hintNode = el('div', 'mf-hint');
                groupNode.appendChild(hintNode);
            }
            bindings.push((state) => {
                const visible = !group.when || group.when(state);
                groupNode.hidden = !visible;
                if (hintNode) {
                    const text = typeof group.hint === 'function' ? group.hint(state) : group.hint;
                    hintNode.hidden = !text;
                    hintNode.textContent = text ? t(text) : '';
                }
            });

            for (const key of group.items) {
                if (SLIDERS[key]) {
                    const meta = SLIDERS[key];
                    const row = el('div', 'mf-row');
                    row.dataset.key = key;
                    const head = el('div', 'mf-row-head');
                    const value = el('span', 'mf-value');
                    head.append(el('span', 'mf-label', t(meta.zh)), value);
                    const input = el('input', 'mf-range');
                    input.type = 'range';
                    input.min = String(meta.min);
                    input.max = String(meta.max);
                    input.step = String(meta.step);
                    input.setAttribute('aria-label', t(meta.zh));
                    input.addEventListener('input', () => {
                        write(key, input.valueAsNumber);
                    });
                    row.append(head, input);
                    groupNode.appendChild(row);
                    bindings.push((state) => {
                        const shown = state[key];
                        input.value = String(shown);
                        const text = formatSlider(key, shown, locale);
                        value.textContent = text;
                        input.setAttribute('aria-valuetext', text);
                    });
                    continue;
                }

                const meta = CHOICES[key];
                if (!meta) continue;
                const grid = el('div', 'mf-choices');
                grid.dataset.key = key;
                grid.setAttribute('role', 'group');
                grid.setAttribute('aria-label', t(meta.zh));
                for (const [index, option] of meta.options.entries()) {
                    const choice = el('button', 'mf-btn');
                    choice.type = 'button';
                    choice.dataset.value = String(index);
                    if (key === 'palette') {
                        const palette = PALETTES[index];
                        const swatch = el('span', 'mf-swatch');
                        swatch.setAttribute('aria-hidden', 'true');
                        swatch.style.background = `linear-gradient(125deg, ${palette.sky}, rgb(${palette.gold}) 58%, rgb(${palette.pale}))`;
                        choice.appendChild(swatch);
                    }
                    choice.appendChild(doc.createTextNode(t(option)));
                    choice.addEventListener('click', () => {
                        if (key === 'palette') {
                            // 配色联动：点选场景色板时退出跟随封面，回到固定配色。
                            writeMany({ palette: String(index), followCover: '0' });
                        } else {
                            write(key, String(index));
                        }
                    });
                    bindings.push((state) => {
                        const on = key === 'palette'
                            ? state.followCover === 0 && state.palette === index
                            : state[key] === index;
                        choice.classList.toggle('is-on', on);
                        choice.setAttribute('aria-pressed', String(on));
                    });
                    grid.appendChild(choice);
                }
                groupNode.appendChild(grid);
            }
            section.appendChild(groupNode);
        }
    }
    activate(active);

    /* ── 重置与错误行 ─────────────────────────────────────────────── */
    const footer = el('div', 'mf-footer');
    footer.appendChild(el('div', 'mf-hint', t('只重置月落星阶的参数，不影响其他模组与 Folia 设置。')));
    const reset = el('button', 'mf-reset', t('恢复默认'));
    reset.type = 'button';
    reset.addEventListener('click', () => {
        if (disposed) return;
        try {
            if (typeof settings?.reset === 'function') settings.reset();
            else {
                if (typeof settings?.set === 'function' && settings.set.length >= 2) {
                    for (const [key, value] of Object.entries(DEFAULTS)) settings.set(key, value);
                } else {
                    settings?.set?.({ ...DEFAULTS });
                }
            }
            clearError();
        } catch {
            showError(t('无法保存设置，请重试。'));
        }
        sync();
    });
    footer.appendChild(reset);
    root.appendChild(footer);

    errorBox = el('div', 'mf-error');
    errorBox.setAttribute('role', 'alert');
    errorBox.hidden = true;
    root.appendChild(errorBox);

    const sync = () => {
        if (disposed) return;
        let state;
        try {
            state = optionsOf(safeRead());
        } catch {
            showError(t('无法保存设置，请重试。'));
            return;
        }
        for (const change of bindings) {
            try {
                change(state);
            } catch {
                /* one broken control must not freeze the rest of the panel */
            }
        }
    };

    if (settings && typeof settings.onChange === 'function') {
        try {
            stop = settings.onChange(sync);
        } catch {
            showError(t('无法保存设置，请重试。'));
        }
    }
    sync();

    return () => {
        disposed = true;
        if (typeof stop === 'function') stop();
        stop = null;
        root.remove();
    };
}
