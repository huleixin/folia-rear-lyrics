import { chromeNative, PREHIDE_COMPOSE_CHROME } from '../../services/nativeChrome';
import { AnimatePresence } from 'framer-motion';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import MobileSheet from './MobileSheet';
import {
    canUseNativePanels,
    decodePanelAction,
    markNativePanels,
    nativePanelsReady,
    onNativePanelAction,
    pushNativePanel,
    removeNativePanel,
} from '../../services/nativePanels';
import type { NativePanelBlock, NativePanelModel } from '../../types/nativePanels';
import { Check, ChevronRight, Ellipsis } from 'lucide-react';
import { useLucideIcons } from '../../hooks/useLucideIcons';
import { resolveLucideIcon } from '../../services/lucideIconResolver';

// src/components/shared/OperationPanel.tsx
//
// 二级操作面板的唯一渲染入口（原生化专项·第 21 轮）。
//
// 调用方只做两件事：
//   1. 用既有业务状态拼一份 NativePanelModel（有哪些动作、可用不可用、当前值）；
//   2. 在 onAction 里按 id 分派到**原有的闭包**。
//
// 渲染由本组件决定：Android 原生可用 → 推给 Compose 画；否则（桌面 / 网页 / 旧包）
// → 用 MobileSheet 画同一份模型。两条路径消费同一个 spec，不存在"原生有、网页没有"
// 的分叉，也不存在第二份业务逻辑。
//
// 关闭语义：panel 变 null 时先推 enabled=false 让原生播完退场动画，再卸载；
// 用户从原生侧关掉（遮罩/返回/关闭键）会走 dismiss，回调 onClose 把 React 状态对齐。

export type PanelActionPayload = { text?: string };
export type PanelActionHandler = (id: string, payload?: PanelActionPayload) => void;

type Props = {
    /** null = 关闭。保持组件常挂，原生才能播完退场动画。 */
    panel: NativePanelModel | null;
    onAction: PanelActionHandler;
    onClose: () => void;
    preventDismiss?: boolean;
    /** 面板身份，用于会话对账；同名面板会互相替换。 */
    id?: string;
    /** menu 形态的锚点元素（取 boundingClientRect 交给原生定位）。 */
    anchorRef?: React.RefObject<HTMLElement | null>;
};

function readAnchor(node: HTMLElement | null | undefined) {
    if (!node) return undefined;
    const box = node.getBoundingClientRect();
    if (!box.width || !box.height) return undefined;
    return { x: box.left, y: box.top, w: box.width, h: box.height };
}

function newPanelSession(): string {
    // 与 nativeMinimalPlayer 同一套兜底：老 WebView 里 crypto.randomUUID 可能不存在，
    // 而 session 是面板包对账的唯一凭据，缺了它就等于收不到任何动作。
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    return `panel-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export default function OperationPanel({ panel, onAction, onClose, id = 'overlay', anchorRef, preventDismiss }: Props) {
    const [artistPicker, setArtistPicker] = useState<NativePanelModel | null>(null);
    useEffect(() => { if (!panel) setArtistPicker(null); }, [panel]);
    // null = 还在探测；探测过一次之后就记住结论，后续面板不再等一个微任务。
    const [native, setNative] = useState<boolean | null>(() => (PREHIDE_COMPOSE_CHROME || nativePanelsReady() ? true : null));
    const session = useRef<string>('');
    if (!session.current) session.current = newPanelSession();
    const revision = useRef(0);
    const lastPushed = useRef('');
    // Android offers a native retry on delivery failure. Browser clients keep their independent renderer.
    const [rejected, setRejected] = useState(false);
    const [retry, setRetry] = useState(0);
    const latest = useRef<{ onAction: PanelActionHandler; onClose: () => void; navigationKey?: string }>({ onAction, onClose });

    useEffect(() => {
        if (native !== null) return;
        let alive = true;
        void canUseNativePanels().then(ok => {
            if (!alive) return;
            markNativePanels(ok);
            setNative(ok);
        });
        return () => { alive = false; };
    }, [native]);

    // 原生可用时订阅动作回传。session/id 不匹配的事件直接丢弃 —— 那是上一张面板的尾巴。
    const open = panel !== null;
    useEffect(() => {
        if (!open || native !== true) return;
        let listener: { remove(): Promise<void> } | undefined;
        let disposed = false;
        void onNativePanelAction(event => {
            if (disposed || event.id !== id || event.session !== session.current) return;
            const decoded = decodePanelAction(event);
            if (decoded.kind === 'dismiss') { latest.current.onClose(); return; }
            if (latest.current.navigationKey && event.key !== latest.current.navigationKey) return;
            if (decoded.kind === 'action') latest.current.onAction(decoded.id);
            else latest.current.onAction(decoded.id, { text: decoded.text });
        }).then(value => { if (disposed) void value.remove(); else listener = value; });
        return () => { disposed = true; void listener?.remove(); };
    }, [native, id, open]);

    const displayedPanel = artistPicker ?? panel;
    const displayedAction: PanelActionHandler = (action, payload) => {
        if (action === 'operation-panel-artist-back' && artistPicker) { setArtistPicker(null); return; }
        if (action === 'artist-picker' && panel) {
            const rows = panel.blocks.flatMap(block => block.kind === 'actions' ? block.items : [])
                .find(item => item.id === 'artist-picker')?.choices ?? [];
            if (rows.length > 2) setArtistPicker({ title: '选择歌手', subtitle: panel.title,
                ...(panel.navigationKey ? { navigationKey: panel.navigationKey + ':artists', backAction: 'operation-panel-artist-back', dragHandle: true } : {}),
                blocks: [{ kind: 'actions', id: 'artist-choices', items: rows }] });
            return;
        }
        setArtistPicker(null);
        onAction(action, payload);
    };
    const displayedClose = () => { if (artistPicker) setArtistPicker(null); else onClose(); };
    latest.current = { onAction: displayedAction, navigationKey: displayedPanel?.navigationKey,
        onClose: panel?.navigationKey ? () => { setArtistPicker(null); onClose(); } : displayedClose };

    const frame = useMemo(() => {
        if (!displayedPanel) return null;
        return {
            id,
            session: session.current,
            title: displayedPanel.title,
            subtitle: displayedPanel.subtitle ?? '',
            ...(displayedPanel.image ? { image: displayedPanel.image } : {}),
            ...(displayedPanel.dragHandle ? { dragHandle: displayedPanel.dragHandle } : {}),
            ...(displayedPanel.navigationKey ? { navigationKey: displayedPanel.navigationKey } : {}),
            ...(displayedPanel.backAction ? { backAction: displayedPanel.backAction } : {}),
            busy: displayedPanel.busy ?? false,
            error: displayedPanel.error ?? '',
            ...(displayedPanel.headerAction ? { headerAction: displayedPanel.headerAction } : {}),
            kind: displayedPanel.kind ?? 'sheet',
            ...(displayedPanel.selectionPage ? { selectionPage: displayedPanel.selectionPage } : {}),
            heightFraction: displayedPanel.heightFraction ?? 0.86,
            anchor: !PREHIDE_COMPOSE_CHROME && displayedPanel.kind === 'menu' ? readAnchor(anchorRef?.current) : undefined,
            blocks: displayedPanel.blocks,
        };
    }, [displayedPanel, id, anchorRef]);

    // A rejection belongs to this presentation only.
    useEffect(() => { if (!open) setRejected(false); }, [open]);

    // 内容变化就推一帧；内容不变不重复过桥（revision 在推送时才自增，
    // 否则每次渲染都会生成"看起来不同"的帧，形成无休止的推送）。
    useEffect(() => {
        if (native !== true || (!frame && !lastPushed.current)) return;
        const serialized = frame ? JSON.stringify(frame) : '';
        if (serialized === lastPushed.current) return;
        lastPushed.current = serialized;
        if (!frame) { void removeNativePanel(id, session.current); return; }
        revision.current += 1;
        let alive = true;
        void pushNativePanel({ ...frame, revision: revision.current, enabled: true })
            .then(result => { if (alive && !result.accepted) setRejected(true); })
            .catch(() => { if (alive) setRejected(true); });
        return () => { alive = false; };
    }, [frame, native, id, retry]);

    useEffect(() => {
        if (!PREHIDE_COMPOSE_CHROME || !rejected || !open) return;
        let current = true;
        void chromeNative.panelDeliveryProblem({session:session.current,locked:!!preventDismiss}).then(result => {
            if (!current) return;
            setRejected(false);
            if (!result.retry) { latest.current.onClose(); return; }
            lastPushed.current = '';
            setRetry(value => value + 1);
        }).catch(() => { if (current && !preventDismiss) latest.current.onClose(); });
        return () => { current = false; };
    }, [rejected, open, preventDismiss]);

    // 卸载时清掉原生面板（页面整体退场、路由切换）。
    useEffect(() => () => { if (native === true && lastPushed.current) void removeNativePanel(id, session.current); }, [native, id]);

    if (PREHIDE_COMPOSE_CHROME) return null;
    const drawDom = native === false || rejected;
    return <AnimatePresence>{displayedPanel && drawDom ? <DomPanel key={id} panel={displayedPanel} onAction={displayedAction} onClose={displayedClose} preventDismiss={preventDismiss} /> : null}</AnimatePresence>;
}

/** 非原生环境的等价渲染：消费同一份 spec，产出与 .ml-sheet 一致的 DOM。 */
function DomPanel({ panel, onAction, onClose, preventDismiss }: { panel: NativePanelModel; onAction: PanelActionHandler; onClose: () => void; preventDismiss?: boolean }) {
    return (
        <MobileSheet key={panel.navigationKey ? 'nested-sheet' : panel.title} title={panel.title} image={panel.image} onClose={onClose}
            onBack={panel.backAction ? () => onAction(panel.backAction!) : undefined} preventDismiss={preventDismiss}>
            {panel.subtitle || panel.headerAction ? (
                <div className="ml-sheet-subrow">
                    {panel.subtitle ? <p className="ml-sheet-hint">{panel.subtitle}</p> : <span />}
                    {panel.headerAction ? (
                        <button
                            type="button"
                            className="ml-text-button"
                            disabled={panel.headerAction.disabled || panel.busy}
                            onClick={() => onAction(panel.headerAction!.id)}
                        >
                            {panel.headerAction.label}
                        </button>
                    ) : null}
                </div>
            ) : null}
            {panel.selectionPage && <p className="ml-error" role="alert">无法打开原生管理页面，请关闭后重试。</p>}
            {panel.blocks.map(block => (
                <DomBlock key={block.id} block={block} onAction={onAction} onClose={onClose} />
            ))}
            {panel.error ? (
                <p className="ml-error" role="alert">
                    {panel.error}
                </p>
            ) : null}
        </MobileSheet>
    );
}

function DomBlock({
    block,
    onAction,
    onClose,
}: {
    block: NativePanelBlock;
    onAction: PanelActionHandler;
    onClose: () => void;
}) {
    useLucideIcons(block.kind === 'actions' ? block.items.flatMap(item => item.icon ? [item.icon] : [])
        : block.kind === 'toggle' && block.icon ? [block.icon] : []);
    const [draft, setDraft] = useState(block.kind === 'input' ? block.value : '');
    const [formValues, setFormValues] = useState<Record<string, string>>(() => (
        block.kind === 'form' ? Object.fromEntries(block.fields.map(field => [field.id, field.value])) : {}
    ));
    useEffect(() => {
        if (block.kind === 'input') setDraft(block.value);
        if (block.kind === 'form' && !block.cover) setFormValues(Object.fromEntries(block.fields.map(field => [field.id, field.value])));
    }, [block]);

    if (block.kind === 'tabs') {
        return (
            <div className="ml-sheet-tabs" role="tablist">
                {block.items.map(item => (
                    <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={Boolean(item.selected)}
                        disabled={item.disabled}
                        className="ml-sheet-tab"
                        data-selected={item.selected ? 'true' : 'false'}
                        onClick={() => onAction(block.id, { text: item.id })}
                    >
                        {item.label}
                    </button>
                ))}
            </div>
        );
    }
    if (block.kind === 'cards') {
        return (
            <div className="ml-sheet-cards-wrap">
                {block.label ? <p className="ml-sheet-hint">{block.label}</p> : null}
                {block.loading && block.items.length === 0 ? (
                    <p className="ml-sheet-hint">正在加载榜单…</p>
                ) : block.items.length === 0 ? (
                    <div className="ml-sheet-card-empty">
                        <p className={block.emptyTone === 'error' ? 'ml-error' : 'ml-sheet-hint'}>
                            {block.emptyText || '暂无可展示内容'}
                        </p>
                        {block.retryActionId ? (
                            <button
                                type="button"
                                className="ml-text-button"
                                onClick={() => onAction(block.retryActionId!)}
                            >
                                {block.retryLabel || '重试'}
                            </button>
                        ) : null}
                    </div>
                ) : (
                    <div className="ml-sheet-cards">
                        {block.items.map(item => (
                            <button
                                key={item.id}
                                type="button"
                                className="ml-sheet-card"
                                disabled={item.disabled}
                                onClick={() => onAction(item.id)}
                            >
                                {item.coverUrl ? (
                                    <img className="ml-sheet-card-cover" src={item.coverUrl} alt="" loading="lazy" />
                                ) : (
                                    <span className="ml-sheet-card-cover ml-sheet-card-cover-fallback" aria-hidden="true" />
                                )}
                                <span className="ml-sheet-card-body">
                                    <strong>{item.title}</strong>
                                    {item.subtitle ? <small>{item.subtitle}</small> : null}
                                    {item.badge ? <span className="ml-sheet-card-badge">{item.badge}</span> : null}
                                </span>
                            </button>
                        ))}
                    </div>
                )}
            </div>
        );
    }
    if (block.kind === 'actions') {
        const iconFor = (name?: string) => {
            if (!name) return null;
            const Icon = resolveLucideIcon(name);
            return Icon ? <Icon size={22} strokeWidth={1.8} /> : null;
        };
        const quick = block.layout === 'quick';
        return (
            <>
                {block.separated ? <div style={{ height: 1, background: 'var(--ty-ui-line)', margin: '6px 0' }} /> : null}
                {block.label ? <p className="ml-sheet-hint">{block.label}</p> : null}
                <div style={quick ? { display: 'grid', gridTemplateColumns: 'repeat(' + block.items.length + ', minmax(0, 1fr))', gap: 8 } : block.compact && block.items.length > 1 ? { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 7em), 1fr))', gap: 6 } : undefined}>
                {block.items.map(item => (
                    <React.Fragment key={item.id}>
                        {item.dividerBefore ? <div style={{ height: 1, background: 'var(--ty-ui-line)', margin: '6px 0' }} /> : null}
                        <ActionRowLayout secondary={item.secondary} onAction={onAction}>
                        <button
                            className="ml-sheet-action"
                            style={quick ? { minHeight: 76, justifyContent: 'center', textAlign: 'center', flexDirection: 'column', gap: 6,
                                padding: '10px 2px', color: item.selected ? 'var(--ty-ui-accent)' : undefined,
                                background: item.selected ? 'var(--ty-ui-info-surface)' : undefined } : item.selected ? { color: 'var(--ty-ui-accent)', background: 'var(--ty-ui-selected)' } : item.tone === 'danger' ? { color: 'var(--ty-ui-danger)' } : undefined}
                            disabled={item.disabled}
                            aria-pressed={item.selected || undefined}
                            onClick={() => onAction(item.id)}
                        >
                            {item.image && !quick ? <img src={item.image} alt="" loading="lazy" width={36} height={36} style={{ borderRadius: 8, objectFit: 'cover', flexShrink: 0 }} />
                                : item.icon ? <span style={{ display: 'grid', placeItems: 'center', flexShrink: 0, color: item.tone === 'danger' ? undefined : 'var(--ty-ui-accent)' }}>{iconFor(item.icon)}</span> : null}
                            <span style={quick ? { maxWidth: '100%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontSize: 12 } : { flex: 1, minWidth: 0 }}>
                                <strong>{item.label}</strong>
                                {item.hint ? <small>{item.hint}</small> : null}
                            </span>
                            {item.badge ? <small>{item.badge}</small> : null}
                            {item.selected && !quick ? <Check size={18} style={{ flexShrink: 0 }} /> : null}
                            {item.disclosure && !item.selected && !quick ? <ChevronRight size={18} style={{ flexShrink: 0 }} /> : null}
                        </button>
                        </ActionRowLayout>
                    </React.Fragment>
                ))}
                </div>
            </>
        );
    }
    if (block.kind === 'select') {
        return (
            <div className="ml-prompt">
                <label>
                    {block.label}
                    <select
                        value={block.value}
                        disabled={block.disabled}
                        onChange={event => onAction(block.id, { text: event.target.value })}
                    >
                        {block.options.map(option => (
                            <option key={option.value} value={option.value}>
                                {option.label}
                            </option>
                        ))}
                    </select>
                </label>
            </div>
        );
    }
    if (block.kind === 'toggle') {
        const ToggleIcon = resolveLucideIcon(block.icon);
        return (
            <button
                className="ml-sheet-action"
                disabled={block.disabled}
                aria-pressed={block.value}
                onClick={() => onAction(block.id, { text: block.value ? '0' : '1' })}
            >
                {ToggleIcon ? <span style={{ color: 'var(--ty-ui-accent)', flexShrink: 0 }}><ToggleIcon size={22} strokeWidth={1.8} /></span> : null}
                <span>
                    <strong>{block.label}</strong>
                    {block.hint ? <small>{block.hint}</small> : null}
                </span>
                <small>{block.value ? '开' : '关'}</small>
            </button>
        );
    }
    if (block.kind === 'form') {
        const canSubmit = block.fields.every(field => !field.required || (formValues[field.id] ?? '').trim().length > 0);
        return (
            <form
                className="ml-prompt"
                onSubmit={event => {
                    event.preventDefault();
                    if (canSubmit) onAction(block.id, { text: JSON.stringify(formValues) });
                }}
            >
                {block.cover && <div className="ml-sheet-subrow">
                    {block.cover.image && <img src={block.cover.image} alt="当前歌单封面" width={84} height={84} />}
                    <div>
                        <strong>歌单封面</strong>
                        <button type="button" className="ml-text-button" onClick={() => onAction('cover', { text: JSON.stringify(formValues) })}>{block.cover.changeLabel}</button>
                        {block.cover.resetLabel && <button type="button" className="ml-text-button" onClick={() => onAction('auto', { text: JSON.stringify(formValues) })}>{block.cover.resetLabel}</button>}
                    </div>
                </div>}
                {block.fields.map((field, index) => (
                    <div key={field.id} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <label>{field.label}</label>
                        {field.multiline ? (
                            <textarea
                                rows={3}
                                aria-label={field.label}
                                placeholder={field.placeholder}
                                value={formValues[field.id] ?? ''}
                                onChange={event => setFormValues(prev => ({ ...prev, [field.id]: event.target.value }))}
                                style={{ borderRadius: 12, padding: '10px 12px', resize: 'vertical' }}
                            />
                        ) : (
                            <input
                                autoFocus={index === 0 && !block.cover}
                                aria-label={field.label}
                                placeholder={field.placeholder}
                                value={formValues[field.id] ?? ''}
                                onChange={event => setFormValues(prev => ({ ...prev, [field.id]: event.target.value }))}
                            />
                        )}
                    </div>
                ))}
                <button className="ml-solid" disabled={!canSubmit}>
                    {block.submitLabel}
                </button>
                {block.secondaryAction ? (
                    <button
                        type="button"
                        className="ml-text-button"
                        style={{ alignSelf: 'center' }}
                        onClick={() => onAction(block.secondaryAction!.id, { text: JSON.stringify(formValues) })}
                    >
                        {block.secondaryAction.label}
                    </button>
                ) : null}
            </form>
        );
    }
    if (block.kind === 'input') {
        return (
            <form
                className="ml-prompt"
                onSubmit={event => {
                    event.preventDefault();
                    if (draft.trim()) onAction(block.id, { text: draft });
                }}
            >
                {block.label ? <label>{block.label}</label> : null}
                <input
                    autoFocus
                    aria-label={block.label || block.placeholder || block.confirmLabel}
                    placeholder={block.placeholder}
                    value={draft}
                    onChange={event => setDraft(event.target.value)}
                />
                <button className="ml-solid" disabled={!draft.trim()}>
                    {block.confirmLabel}
                </button>
                <button type="button" className="ml-text-button" onClick={onClose}>
                    取消
                </button>
            </form>
        );
    }
    if (block.kind === 'confirm') {
        return (
            <form
                className="ml-prompt"
                onSubmit={event => {
                    event.preventDefault();
                    onAction(block.id);
                }}
            >
                {block.label ? <label>{block.label}</label> : null}
                <p>{block.message}</p>
                <button className="ml-solid">{block.confirmLabel}</button>
                <button type="button" className="ml-text-button" onClick={onClose}>
                    {block.cancelLabel || '取消'}
                </button>
            </form>
        );
    }
    return <p className={block.tone === 'error' ? 'ml-error' : 'ml-sheet-hint'}>{block.text}</p>;
}

function ActionRowLayout({ secondary, onAction, children }: React.PropsWithChildren<{
    secondary?: { id: string; label: string }; onAction: PanelActionHandler;
}>) {
    if (!secondary) return <>{children}</>;
    return <div style={{ display: 'flex', alignItems: 'center' }}>
        <div style={{ flex: 1, minWidth: 0 }}>{children}</div>
        <button type="button" className="ml-icon" style={{ minWidth: 48, minHeight: 48 }}
            aria-label={secondary.label} onClick={() => onAction(secondary.id)}><Ellipsis size={20} /></button>
    </div>;
}
