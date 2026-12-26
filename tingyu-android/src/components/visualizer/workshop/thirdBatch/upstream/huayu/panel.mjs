/**
 * 话语的自定义设置面板。
 *
 * 按上游 huayuSettingsPanel.ts 的分组（布局 / 界面 / 外观 / 头像 / 动效）组织全部 57 项：
 * 顶部单独放 Folia 专用的透明背景开关（打开时强制 bgMode='off'，并在「背景」项旁标明被覆盖）。
 * 滑块显示倍 / % / ms / 秒 / 度 / 条数；30 种消息形状既做单选（shape）也做多选（shapePool）；
 * 头像图片支持本机文件（FileReader.readAsDataURL）、粘贴 data URL、预览缩略图与清除，900 000 字符上限与上游一致。
 * 兼容 settings.set(patch) 与 settings.set(key, value) 两种宿主，onChange 时同步显示。
 * 所有可见文字按 panelCtx.locale 走五语言 i18n。
 */
import {
    CHOICES,
    DEFAULTS,
    SETTINGS,
    SHAPES,
    SLIDERS,
    TABS,
    TEXTS,
    TOGGLES,
    encodeShapePool,
    formatSlider,
    parseShapePool,
} from './settings.mjs';
import { format, normalizeLocale, translate } from './i18n.mjs';

const IMAGE_LIMIT = 900_000;

const CSS = `
.hy-panel{--hy-accent:var(--folium-accent,var(--st-accent,#8b7bff));display:flex;flex-direction:column;gap:10px;color:inherit;font-family:inherit;font-size:12px;line-height:1.45;min-width:0}
.hy-head{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 10px}
.hy-title{font-size:14px;font-weight:700;color:inherit}
.hy-badge{font-size:10px;font-weight:600;letter-spacing:.04em;border-radius:999px;padding:2px 8px;color:inherit;background:color-mix(in srgb,var(--hy-accent) 20%,transparent);border:1px solid color-mix(in srgb,var(--hy-accent) 45%,transparent)}
.hy-note{font-size:11px;line-height:1.5;color:inherit;opacity:.7}
.hy-top{display:flex;flex-direction:column;gap:9px;min-width:0;border:2px solid color-mix(in srgb,var(--hy-accent) 60%,transparent);background:color-mix(in srgb,var(--hy-accent) 13%,transparent);border-radius:16px;padding:14px 16px;box-shadow:0 2px 10px color-mix(in srgb,var(--hy-accent) 16%,transparent)}
.hy-top-row{display:flex;flex-direction:column;align-items:stretch;gap:10px;min-width:0}
.hy-top-label{font-size:15px;font-weight:800;line-height:1.35;letter-spacing:.01em;color:inherit;overflow-wrap:anywhere}
.hy-top-controls{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.hy-top .hy-btn{min-width:82px;justify-content:center;border-radius:12px;padding:8px 20px;font-size:13px;font-weight:700;line-height:1.3;border-width:1.5px;border-color:color-mix(in srgb,currentColor 24%,transparent)}
.hy-top .hy-btn.is-on{background:color-mix(in srgb,var(--hy-accent) 38%,transparent);border-color:var(--hy-accent);box-shadow:0 0 0 1px color-mix(in srgb,var(--hy-accent) 50%,transparent)}
.hy-top-state{display:inline-flex;align-items:center;border-radius:999px;padding:3px 10px;font-size:11px;font-weight:700;line-height:1.5;color:inherit;border:1px solid color-mix(in srgb,currentColor 20%,transparent);background:color-mix(in srgb,currentColor 5%,transparent);overflow-wrap:anywhere}
.hy-top-state.is-on{background:color-mix(in srgb,var(--hy-accent) 22%,transparent);border-color:color-mix(in srgb,var(--hy-accent) 55%,transparent)}
.hy-top-hint{font-size:12px;line-height:1.6;color:inherit;opacity:.82}
.hy-tabs{display:flex;flex-wrap:wrap;gap:6px}
.hy-tab,.hy-btn{appearance:none;color:inherit;font:inherit;cursor:pointer;border:1px solid color-mix(in srgb,currentColor 16%,transparent);background:color-mix(in srgb,currentColor 6%,transparent)}
.hy-tab{border-radius:999px;padding:4px 12px;font-size:12px}
.hy-tab.is-on,.hy-btn.is-on{background:color-mix(in srgb,var(--hy-accent) 26%,transparent);border-color:color-mix(in srgb,var(--hy-accent) 55%,transparent);font-weight:600}
.hy-body{display:flex;flex-direction:column;gap:12px;min-width:0}
.hy-section{display:flex;flex-direction:column;gap:12px;min-width:0}
.hy-section[hidden]{display:none}
.hy-group{display:flex;flex-direction:column;gap:11px;min-width:0}
.hy-row{display:flex;flex-direction:column;gap:4px;min-width:0}
.hy-row.is-muted > .hy-row-head,.hy-row.is-muted > .hy-hint{opacity:.62}
.hy-row.is-overridden > .hy-row-head .hy-label{text-decoration:underline dotted color-mix(in srgb,currentColor 45%,transparent);text-underline-offset:3px}
.hy-row-head{display:flex;justify-content:space-between;align-items:baseline;gap:10px;min-width:0}
.hy-label{font-weight:600;overflow-wrap:anywhere}
.hy-value{font-size:11px;opacity:.66;font-variant-numeric:tabular-nums;flex:0 0 auto}
.hy-hint{font-size:11px;line-height:1.5;color:inherit;opacity:.66;overflow-wrap:anywhere}
.hy-range{width:100%;margin:0;accent-color:var(--hy-accent);cursor:pointer}
.hy-choices{display:flex;flex-wrap:wrap;gap:5px;min-width:0}
.hy-btn{display:inline-flex;align-items:center;gap:5px;max-width:100%;border-radius:999px;padding:3px 9px;font-size:11px;line-height:1.35;text-align:left}
.hy-btn:hover:not(:disabled),.hy-tab:hover{background:color-mix(in srgb,currentColor 13%,transparent)}
.hy-btn.is-on:hover:not(:disabled),.hy-tab.is-on:hover{background:color-mix(in srgb,var(--hy-accent) 33%,transparent)}
.hy-btn:disabled{opacity:.35;cursor:not-allowed}
.hy-tab:focus-visible,.hy-btn:focus-visible,.hy-range:focus-visible,.hy-text:focus-visible{outline:2px solid var(--hy-accent);outline-offset:2px}
.hy-text{width:100%;box-sizing:border-box;border-radius:8px;border:1px solid color-mix(in srgb,currentColor 16%,transparent);background:color-mix(in srgb,currentColor 6%,transparent);color:inherit;padding:6px 8px;font:inherit;font-size:12px}
.hy-text::placeholder{color:color-mix(in srgb,currentColor 45%,transparent)}
.hy-text.is-compact{max-width:240px}
.hy-avatar-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.hy-thumb{width:38px;height:38px;border-radius:10px;object-fit:cover;flex:0 0 auto;border:1px solid color-mix(in srgb,currentColor 18%,transparent);background:color-mix(in srgb,currentColor 5%,transparent)}
.hy-thumb[hidden]{display:none}
.hy-status{font-size:11px;line-height:1.5;color:inherit;opacity:.74;min-height:0;overflow-wrap:anywhere}
.hy-status.is-error{color:#c2410c;opacity:1}
.hy-status:empty{display:none}
.hy-foot{display:flex;align-items:center;gap:8px;flex-wrap:wrap;border-top:1px solid color-mix(in srgb,currentColor 10%,transparent);padding-top:9px}
.hy-btn.is-primary{background:color-mix(in srgb,var(--hy-accent) 24%,transparent);border-color:color-mix(in srgb,var(--hy-accent) 55%,transparent);font-weight:600}
@media (prefers-color-scheme: light){.hy-status.is-error{color:#b91c1c}}
`;

export function mountSettingsPanel(container, panelCtx) {
    const doc = container.ownerDocument || document;
    const locale = normalizeLocale(panelCtx.locale || doc.documentElement?.lang || '');
    const settings = panelCtx.settings;
    const read = () => settings.get() || {};
    /** 缺键/null 时回退 schema 默认，保证 Lite / 部分配置宿主的面板回显与引擎的 optionsOf 一致。 */
    const valueOf = (key) => {
        const value = read()?.[key];
        return value === undefined || value === null ? DEFAULTS[key] : value;
    };
    // 桌面版 Folium 的 settings.set 收 { key: value }；Folia Lite 的自定义面板收 (key, value)。
    const write = (key, value) => {
        if (settings.set.length >= 2) settings.set(key, value);
        else settings.set({ [key]: value });
    };
    const writeMany = (patch) => {
        if (settings.set.length >= 2) {
            for (const [key, value] of Object.entries(patch)) settings.set(key, value);
        } else {
            settings.set(patch);
        }
    };
    const t = (text, values) => (values ? format(text, locale, values) : translate(text, locale));
    const el = (tag, className, text) => {
        const node = doc.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    };
    const bindings = [];
    let disposed = false;
    let syncing = false;
    let activeTab = TABS[0].id;

    const root = el('div', 'hy-panel');
    const style = doc.createElement('style');
    style.textContent = CSS;
    root.appendChild(style);
    container.appendChild(root);

    /* ── 顶部：标题、说明与 Folia 透明背景 ───────────────────── */
    const head = el('div', 'hy-head');
    head.append(el('span', 'hy-title', t('话语设置')), el('span', 'hy-badge', t('Folia 扩展')));
    root.appendChild(head);
    root.appendChild(el('div', 'hy-note', t('所有设置即时生效，并随配置导入导出。')));

    const top = el('section', 'hy-top');
    const topTitle = t('透明背景 · 透出 Folia 自己的背景');
    top.setAttribute('aria-label', topTitle);
    root.appendChild(top);

    const topRow = el('div', 'hy-top-row');
    topRow.append(el('span', 'hy-top-label', topTitle));
    const topControls = el('div', 'hy-top-controls');
    const topChoices = el('div', 'hy-choices');
    topChoices.setAttribute('role', 'group');
    topChoices.setAttribute('aria-label', topTitle);
    const topState = el('span', 'hy-top-state');
    topState.setAttribute('aria-live', 'polite');
    const topButtons = [true, false].map((value) => {
        const button = el('button', 'hy-btn', value ? t('开启') : t('关闭'));
        button.type = 'button';
        button.addEventListener('click', () => {
            write('transparentBackground', value);
            sync();
        });
        bindings.push(() => {
            const on = Boolean(valueOf('transparentBackground'));
            const selected = on === value;
            button.classList.toggle('is-on', selected);
            button.setAttribute('aria-pressed', String(selected));
        });
        topChoices.appendChild(button);
        return button;
    });
    bindings.push(() => {
        const transparent = Boolean(valueOf('transparentBackground'));
        topState.textContent = transparent ? t('已开启：Folia 背景直接透出') : t('已关闭：按「背景」项显示');
        topState.classList.toggle('is-on', transparent);
    });
    topControls.append(topChoices, topState);
    topRow.appendChild(topControls);
    top.appendChild(topRow);
    top.appendChild(el('div', 'hy-top-hint', t('打开后强制把背景设为「关闭」：不画封面底，舞台不铺任何底色，只保留气泡、头像、文字、会话栏与输入条，露出 Folia 自己的背景。关闭后由「背景」项决定显示封面还是透明。')));
    const topOverride = el('div', 'hy-status');
    bindings.push(() => {
        const transparent = Boolean(valueOf('transparentBackground'));
        topOverride.textContent = transparent ? t('透明背景打开时，「背景」被强制为关闭；关闭透明背景后，可继续选择「封面」或「关闭」。') : '';
    });
    top.appendChild(topOverride);

    /* ── 页签 ────────────────────────────────────────────────── */
    const tabs = el('div', 'hy-tabs');
    tabs.setAttribute('role', 'tablist');
    root.appendChild(tabs);
    const body = el('div', 'hy-body');
    root.appendChild(body);

    const tabButtons = new Map();
    const sectionNodes = new Map();
    function activate(id) {
        activeTab = id;
        for (const [key, button] of tabButtons) {
            const on = key === id;
            button.classList.toggle('is-on', on);
            button.setAttribute('aria-selected', String(on));
            button.tabIndex = on ? 0 : -1;
        }
        for (const [key, section] of sectionNodes) section.hidden = key !== id;
    }

    /* ── 通用控件 ────────────────────────────────────────────── */
    function numberRow(box, key) {
        const meta = SLIDERS[key];
        const row = el('div', 'hy-row');
        row.dataset.key = key;
        const headRow = el('div', 'hy-row-head');
        const label = el('span', 'hy-label', t(meta.label));
        const value = el('span', 'hy-value');
        headRow.append(label, value);
        const input = el('input', 'hy-range');
        input.type = 'range';
        input.min = String(meta.min);
        input.max = String(meta.max);
        input.step = String(meta.step);
        input.setAttribute('aria-label', t(meta.label));
        input.addEventListener('input', () => {
            const next = input.valueAsNumber;
            if (!Number.isFinite(next)) return;
            write(key, next);
            sync();
        });
        row.append(headRow, input, el('div', 'hy-hint', t(meta.hint)));
        box.appendChild(row);
        bindings.push(() => {
            const current = Number(valueOf(key));
            const shown = Number.isFinite(current) ? Math.min(meta.max, Math.max(meta.min, current)) : meta.max;
            // 只有值真的变了才改 input.value，避免拖动时回写光标 / 滑块位置。
            if (Number(input.value) !== shown) input.value = String(shown);
            const text = formatSlider(key, shown, t);
            value.textContent = text;
            input.setAttribute('aria-valuetext', text);
            row.classList.toggle('is-muted', key === 'shapeChance' && !valueOf('randomShapes'));
            row.classList.toggle('is-overridden', key === 'shapeChance' && !valueOf('randomShapes'));
        });
    }

    function toggleRow(box, key) {
        const meta = TOGGLES[key];
        const row = el('div', 'hy-row');
        row.dataset.key = key;
        const headRow = el('div', 'hy-row-head');
        headRow.append(el('span', 'hy-label', t(meta.label)));
        const choices = el('div', 'hy-choices');
        choices.setAttribute('role', 'group');
        choices.setAttribute('aria-label', t(meta.label));
        for (const value of [true, false]) {
            const button = el('button', 'hy-btn', value ? t('开启') : t('关闭'));
            button.type = 'button';
            button.addEventListener('click', () => {
                write(key, value);
                sync();
            });
            bindings.push(() => {
                const on = Boolean(valueOf(key));
                const selected = on === value;
                button.classList.toggle('is-on', selected);
                button.setAttribute('aria-pressed', String(selected));
            });
            choices.appendChild(button);
        }
        row.append(headRow, choices, el('div', 'hy-hint', t(meta.hint)));
        box.appendChild(row);
    }

    function choiceRow(box, key) {
        const meta = CHOICES[key];
        const multi = key === 'shape';
        const row = el('div', 'hy-row');
        row.dataset.key = key;
        const headRow = el('div', 'hy-row-head');
        const label = el('span', 'hy-label', t(meta.label));
        headRow.append(label);
        const grid = el('div', 'hy-choices');
        grid.setAttribute('role', multi ? 'radiogroup' : 'group');
        grid.setAttribute('aria-label', t(meta.label));
        for (const [value, nameKey, descKey] of meta.options) {
            const button = el('button', 'hy-btn', t(nameKey));
            button.type = 'button';
            button.dataset.value = value;
            const desc = descKey ? t(descKey) : '';
            button.title = desc;
            button.setAttribute('aria-label', desc ? `${t(nameKey)} — ${desc}` : t(nameKey));
            if (multi) {
                button.setAttribute('role', 'radio');
                button.setAttribute('aria-checked', 'false');
            }
            button.addEventListener('click', () => {
                write(key, value);
                sync();
            });
            bindings.push(() => {
                const on = String(valueOf(key)) === value;
                button.classList.toggle('is-on', on);
                if (multi) button.setAttribute('aria-checked', String(on));
                else button.setAttribute('aria-pressed', String(on));
                // 透明背景打开时，背景选择仍可点击并保存，但标明当前被覆盖（强制关闭）。
                if (key === 'bgMode') {
                    const overridden = Boolean(valueOf('transparentBackground'));
                    button.classList.toggle('is-muted', overridden && value !== 'off');
                    button.setAttribute('aria-disabled', 'false');
                }
            });
            grid.appendChild(button);
        }
        if (key === 'bgMode') {
            row.append(headRow, grid);
            const overridden = el('div', 'hy-hint');
            bindings.push(() => {
                overridden.textContent = Boolean(valueOf('transparentBackground')) ? t('透明背景打开时，「背景」被强制为关闭；关闭透明背景后，可继续选择「封面」或「关闭」。') : '';
            });
            row.append(overridden);
            row.append(el('div', 'hy-hint', t(meta.hint)));
        } else {
            row.append(headRow, grid, el('div', 'hy-hint', t(meta.hint)));
        }
        box.appendChild(row);
    }

    function shapePoolRow(box) {
        const meta = TEXTS.shapePool;
        const row = el('div', 'hy-row');
        row.dataset.key = 'shapePool';
        const headRow = el('div', 'hy-row-head');
        const label = el('span', 'hy-label', t(meta.label));
        const count = el('span', 'hy-value');
        headRow.append(label, count);
        const grid = el('div', 'hy-choices');
        grid.setAttribute('role', 'group');
        grid.setAttribute('aria-label', t(meta.label));
        grid.dataset.role = 'shapePool';
        for (const [id, nameKey, descKey] of SHAPES) {
            const button = el('button', 'hy-btn', t(nameKey));
            button.type = 'button';
            button.dataset.value = id;
            button.title = t(descKey);
            button.setAttribute('aria-label', `${t(nameKey)} — ${t(descKey)}`);
            button.addEventListener('click', () => {
                const current = parseShapePool(valueOf('shapePool'));
                const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
                write('shapePool', encodeShapePool(next));
                sync();
            });
            bindings.push(() => {
                const on = parseShapePool(valueOf('shapePool')).includes(id);
                button.classList.toggle('is-on', on);
                button.setAttribute('aria-pressed', String(on));
            });
            grid.appendChild(button);
        }
        bindings.push(() => {
            const selected = parseShapePool(valueOf('shapePool')).length;
            count.textContent = t('已选 {n} 项', { n: String(selected) });
            row.classList.toggle('is-muted', !valueOf('randomShapes'));
        });
        row.append(headRow, grid, el('div', 'hy-hint', t(meta.hint)));
        box.appendChild(row);
    }

    function avatarTextRow(box, key) {
        const meta = TEXTS[key];
        const row = el('div', 'hy-row');
        row.dataset.key = key;
        const headRow = el('div', 'hy-row-head');
        headRow.append(el('span', 'hy-label', t(meta.label)));
        const input = el('input', 'hy-text is-compact');
        input.type = 'text';
        input.maxLength = 2;
        input.spellcheck = false;
        input.autocomplete = 'off';
        input.placeholder = t('默认');
        input.setAttribute('aria-label', t(meta.label));
        input.addEventListener('input', () => {
            write(key, Array.from(input.value.trim()).slice(0, 2).join(''));
            sync();
        });
        row.append(headRow, input, el('div', 'hy-hint', t(meta.hint)));
        bindings.push(() => {
            const current = String(valueOf(key));
            if (doc.activeElement !== input && input.value !== current) input.value = current;
        });
        box.appendChild(row);
    }

    function avatarImageRow(box, key) {
        const meta = TEXTS[key];
        const row = el('div', 'hy-row');
        row.dataset.key = key;
        const headRow = el('div', 'hy-row-head');
        const label = el('span', 'hy-label', t(meta.label));
        const state = el('span', 'hy-value');
        headRow.append(label, state);
        const controls = el('div', 'hy-avatar-row');
        const thumb = el('img', 'hy-thumb');
        thumb.alt = t(meta.label);
        thumb.hidden = true;
        const pick = el('button', 'hy-btn is-on', t('选图片…'));
        pick.type = 'button';
        const clear = el('button', 'hy-btn', t('清除'));
        clear.type = 'button';
        const file = doc.createElement('input');
        file.type = 'file';
        file.accept = 'image/*';
        file.hidden = true;
        file.tabIndex = -1;
        const status = el('div', 'hy-status');
        status.setAttribute('aria-live', 'polite');
        let statusError = false;
        const setStatus = (text, isError = false) => {
            statusError = isError;
            status.textContent = text;
            status.classList.toggle('is-error', isError);
        };
        const accept = (value, source) => {
            const text = String(value ?? '').trim();
            if (!text.startsWith('data:image/')) {
                setStatus(t('只接受 data:image/ 开头的图片数据'), true);
                return false;
            }
            if (text.length > IMAGE_LIMIT) {
                setStatus(t('图片超过 900 KB 上限，未使用。'), true);
                return false;
            }
            write(key, text);
            setStatus(t(source === 'paste' ? '头像图片已更新' : '头像图片已更新'), false);
            sync();
            return true;
        };
        pick.addEventListener('click', () => file.click());
        file.addEventListener('change', () => {
            const chosen = file.files && file.files[0];
            file.value = '';
            if (!chosen) {
                setStatus(t('请选择图片文件'), true);
                return;
            }
            const reader = new FileReader();
            reader.onload = () => {
                if (disposed) return;
                const result = typeof reader.result === 'string' ? reader.result : '';
                accept(result, 'file');
            };
            reader.onerror = () => {
                if (disposed) return;
                setStatus(t('图片解码失败'), true);
            };
            try {
                reader.readAsDataURL(chosen);
            } catch {
                setStatus(t('图片解码失败'), true);
            }
        });
        clear.addEventListener('click', () => {
            write(key, '');
            setStatus('');
            sync();
        });
        controls.append(thumb, pick, clear, file);
        row.append(headRow, controls);

        // 也接受直接粘贴 data URL（例如从别处复制来的头像）。
        const pasteWrap = el('div', 'hy-avatar-row');
        const paste = el('input', 'hy-text');
        paste.type = 'text';
        paste.spellcheck = false;
        paste.autocomplete = 'off';
        paste.placeholder = t('粘贴 data URL');
        paste.setAttribute('aria-label', `${t(meta.label)} — ${t('粘贴 data URL')}`);
        const apply = el('button', 'hy-btn', t('应用 data URL'));
        apply.type = 'button';
        apply.addEventListener('click', () => {
            if (!paste.value.trim()) {
                setStatus(t('只接受 data:image/ 开头的图片数据'), true);
                return;
            }
            if (accept(paste.value, 'paste')) paste.value = '';
        });
        paste.addEventListener('keydown', (event) => {
            if (event.key === 'Enter') {
                event.preventDefault();
                apply.click();
            }
        });
        pasteWrap.append(paste, apply);
        row.append(pasteWrap, status, el('div', 'hy-hint', t(meta.hint)));
        bindings.push(() => {
            const current = String(valueOf(key));
            const has = current.length > 0;
            state.textContent = has ? t('已设置') : t('未设置');
            thumb.hidden = !has;
            if (has && thumb.src !== current) thumb.src = current;
            if (!has && thumb.getAttribute('src')) thumb.removeAttribute('src');
            clear.disabled = !has;
            clear.classList.toggle('is-on', false);
        });
        box.appendChild(row);
    }

    function rowFor(box, key) {
        if (SLIDERS[key]) numberRow(box, key);
        else if (TOGGLES[key]) toggleRow(box, key);
        else if (CHOICES[key]) choiceRow(box, key);
        else if (key === 'shapePool') shapePoolRow(box);
        else if (key === 'avatarLeftText' || key === 'avatarRightText') avatarTextRow(box, key);
        else if (key === 'avatarLeftImage' || key === 'avatarRightImage') avatarImageRow(box, key);
        else throw new Error(`huayu panel: unknown key ${key}`);
    }

    for (const tab of TABS) {
        const section = el('section', 'hy-section');
        section.id = `hy-section-${tab.id}`;
        section.setAttribute('role', 'tabpanel');
        section.setAttribute('aria-labelledby', `hy-tab-${tab.id}`);
        const group = el('div', 'hy-group');
        group.dataset.tab = tab.id;
        for (const key of tab.keys) rowFor(group, key);
        section.appendChild(group);
        section.hidden = true;
        body.appendChild(section);
        sectionNodes.set(tab.id, section);

        const button = el('button', 'hy-tab', t(tab.title));
        button.type = 'button';
        button.id = `hy-tab-${tab.id}`;
        button.setAttribute('role', 'tab');
        button.setAttribute('aria-controls', section.id);
        button.addEventListener('click', () => activate(tab.id));
        button.addEventListener('keydown', (event) => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            const order = TABS.map((entry) => entry.id);
            const index = order.indexOf(activeTab);
            const next = order[(index + (event.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length];
            activate(next);
            tabButtons.get(next)?.focus();
        });
        tabs.appendChild(button);
        tabButtons.set(tab.id, button);
    }
    activate(activeTab);

    /* ── 底部：恢复上游默认值 ───────────────────────────────── */
    const foot = el('div', 'hy-foot');
    const reset = el('button', 'hy-btn is-primary', t('恢复默认'));
    reset.type = 'button';
    const footStatus = el('span', 'hy-status');
    footStatus.setAttribute('aria-live', 'polite');
    reset.addEventListener('click', () => {
        writeMany({ ...DEFAULTS });
        footStatus.classList.remove('is-error');
        footStatus.textContent = t('已恢复为上游默认值');
        sync();
    });
    foot.append(reset, footStatus);
    root.appendChild(foot);

    function sync() {
        if (disposed || syncing) return;
        syncing = true;
        try {
            for (const change of bindings) change();
        } finally {
            syncing = false;
        }
    }
    const stopSettings = typeof settings.onChange === 'function' ? settings.onChange(sync) : null;
    sync();

    return () => {
        disposed = true;
        if (typeof stopSettings === 'function') stopSettings();
        root.remove();
    };
}

/** 供验证脚本核对：面板必须出现在五语表里的全部键（不含只在布局/样式 CSS 里出现的值）。 */
export const PANEL_TEXT_KEYS = [
    '话语设置', 'Folia 扩展', '所有设置即时生效，并随配置导入导出。',
    'Folia 透明背景', '透明背景 · 透出 Folia 自己的背景',
    '已开启：Folia 背景直接透出', '已关闭：按「背景」项显示',
    '开启', '关闭', '恢复默认', '已恢复为上游默认值',
    '打开后强制把背景设为「关闭」：不画封面底，舞台不铺任何底色，只保留气泡、头像、文字、会话栏与输入条，露出 Folia 自己的背景。关闭后由「背景」项决定显示封面还是透明。',
    '透明背景打开时，「背景」被强制为关闭；关闭透明背景后，可继续选择「封面」或「关闭」。',
    '选图片…', '清除', '已设置', '未设置', '粘贴 data URL', '应用 data URL',
    '只接受 data:image/ 开头的图片数据', '图片超过 900 KB 上限，未使用。', '图片解码失败',
    '请选择图片文件', '头像图片已更新', '已选 {n} 项',
    ...SETTINGS.flatMap((field) => [field.label['zh-CN']].concat(field.description ? [field.description['zh-CN']] : [])),
    ...Object.values(CHOICES).flatMap((meta) => meta.options.flatMap(([, name, desc]) => [name].concat(desc ? [desc] : []))),
    ...TABS.map((tab) => tab.title),
];
