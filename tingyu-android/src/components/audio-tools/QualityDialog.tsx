import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import ThemedDialog from '../shared/ThemedDialog';
import { currentSongQuality, useAudioToolsStore, type AudioToolsTab } from '../../stores/useAudioToolsStore';
import { useAudioSettingsStore } from '../../stores/useAudioSettingsStore';
import { usePlaybackStore } from '../../stores/usePlaybackStore';
import { useOnlineProviderAccountStore } from '../../stores/useOnlineProviderAccountStore';
import { getPlaybackSourceRef } from '../../utils/appPlaybackGuards';
import type { QualityDimension } from '../../types/onlineMusic';
import { confirmedPlaybackSource, selectPlaybackResolution, playbackSourceLabel, playbackQualityDetails, usePlayingAudioFormat } from '../../services/playingAudioFormat';
import { omni } from '../../services/onlineMusic/omni';
import { useLxSourceStore } from '../../stores/useLxSourceStore';
import {
    QUALITY_DIMENSION_LABELS,
} from '../../services/onlineMusic/qualityCapabilities';
import { refreshDolbyCapabilities, useDolbyCapabilitiesStore } from '../../services/nativeDolbyCapabilities';
import { buildSourceSwitchInventory } from '../../services/audioTools/sourceSwitchInventory';
import { parseSourceChoiceKey } from '../../services/manualSourceOverride';
import { playbackQualityOptions } from '../../services/audioTools/playbackQualityOptions';
import { checkQualityCatalog, qualityRecording, useQualityAvailability } from '../../services/audioTools/qualityAvailability';

// src/components/audio-tools/QualityDialog.tsx
const DIMENSIONS: readonly QualityDimension[] = ['conventional', 'lossless', 'master', 'spatial'];

export default function QualityDialog({ isDaylight }: { isDaylight: boolean }) {
    const state = useAudioToolsStore();
    const defaultQuality = useAudioSettingsStore(s => s.audioQuality);
    const song = usePlaybackStore(s => s.currentSong);
    const quality = currentSongQuality(song, defaultQuality, state.songQuality);
    const audioSrc = usePlaybackStore(s => s.audioSrc);
    const accounts = useOnlineProviderAccountStore(s => s.accounts);
    const lxRevision = useLxSourceStore(s => s.revision);
    const evidence = usePlayingAudioFormat();
    const dolbyReport = useDolbyCapabilitiesStore(s => s.report);

    const activeTab = state.activeTab;
    const baseId = useId();
    const qualityTabId = `${baseId}-tab-quality`;
    const sourceTabId = `${baseId}-tab-source`;
    const tabRefs = useRef<Record<AudioToolsTab, HTMLButtonElement | null>>({ quality: null, source: null });

    const source = song ? getPlaybackSourceRef(song) : null;
    const local = source?.kind === 'local' || source?.kind === 'navidrome' || source?.kind === 'stage';
    const confirmed = confirmedPlaybackSource(song, audioSrc, evidence);
    const resolved = selectPlaybackResolution(song, audioSrc, evidence);
    const details = playbackQualityDetails(song, audioSrc, quality, evidence, dolbyReport);
    const platform = playbackSourceLabel(confirmed, id => omni.getProviderLabel(id));
    useQualityAvailability(s => s.evidence);
    const options = local ? [] : playbackQualityOptions(song, resolved, details.format, state.manualSource, dolbyReport);
    const recording = qualityRecording(song, resolved, state.manualSource);
    useEffect(() => {
        if (activeTab === 'quality') void checkQualityCatalog(recording);
    }, [activeTab, recording?.key]);

    const inventory = useMemo(
        () => buildSourceSwitchInventory({ song, audioSrc }),
        [song, audioSrc, accounts, lxRevision, quality, state.manualSource, evidence],
    );

    const [pendingChoiceKey, setPendingChoiceKey] = useState<string>(inventory.activeChoiceKey || 'auto');
    useEffect(() => {
        setPendingChoiceKey(inventory.activeChoiceKey || 'auto');
    }, [inventory.songTitle, inventory.activeChoiceKey]);

    useEffect(() => {
        void refreshDolbyCapabilities();
        const back = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.stopPropagation();
                state.close();
            }
        };
        window.addEventListener('keydown', back);
        return () => window.removeEventListener('keydown', back);
    }, []);

    const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
        const order: readonly AudioToolsTab[] = ['quality', 'source'];
        const currentIndex = order.indexOf(activeTab);
        let nextIndex = -1;
        if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % order.length;
        else if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + order.length) % order.length;
        else if (event.key === 'Home') nextIndex = 0;
        else if (event.key === 'End') nextIndex = order.length - 1;
        if (nextIndex >= 0) {
            event.preventDefault();
            const nextTab = order[nextIndex];
            state.setActiveTab(nextTab);
            tabRefs.current[nextTab]?.focus();
        }
    };

    const handleConfirmSourceSwitch = () => {
        const parsed = parseSourceChoiceKey(pendingChoiceKey);
        if (!parsed) return;
        const label = parsed.kind === 'auto'
            ? '自动选择'
            : parsed.kind === 'official'
                ? (inventory.platforms.find(item => item.id === parsed.id)?.label ?? omni.getProviderLabel(parsed.id))
                : (inventory.channels.find(item => item.id === parsed.id)?.label ?? '解析渠道');
        state.switchSource(parsed, label);
    };

    const hasSourceSelectionChange = Boolean(
        pendingChoiceKey && (pendingChoiceKey !== inventory.activeChoiceKey || pendingChoiceKey !== 'auto'),
    );

    const sourceFooter = activeTab === 'source' && inventory.canSwitchSources ? (
        <div className="ty-source-footer" data-light={isDaylight ? 'true' : undefined}>
            {state.switching && (
                <p className="ty-audio-hint" role="status" aria-live="polite">
                    正在匹配并验证目标音源，原音频继续播放…
                </p>
            )}
            {!state.switching && state.error && <p className="ty-source-feedback-error" role="alert">{state.error}</p>}
            {!state.switching && !state.error && state.notice && (
                <p className="ty-source-feedback-notice" role="status" aria-live="polite">{state.notice}</p>
            )}
            <button
                type="button"
                className="ty-source-confirm-btn"
                disabled={state.switching || !hasSourceSelectionChange}
                onClick={handleConfirmSourceSwitch}
            >
                {state.switching ? '正在切换…' : '确认切换'}
            </button>
        </div>
    ) : undefined;

    return (
        <ThemedDialog
            isOpen
            onClose={state.close}
            isDaylight={isDaylight}
            title="音质与音源"
            panelKind="audio-tools"
            footer={sourceFooter}
            description={
                activeTab === 'source'
                    ? '仅对当前播放歌曲生效；切换失败时保留当前播放'
                    : local
                        ? '本地或外部音频按原文件播放，不重新编码'
                        : '切换后保留播放位置；可用音质由音源和账号决定'
            }
        >
            <div className="ty-quality-sheet" data-light={isDaylight ? 'true' : undefined}>
                <div
                    role="tablist"
                    aria-label="音质与音源切换"
                    className="ty-audio-tablist"
                    onKeyDown={handleTabKeyDown}
                >
                    <button
                        ref={el => { tabRefs.current.quality = el; }}
                        type="button"
                        role="tab"
                        id={qualityTabId}
                        aria-selected={activeTab === 'quality'}
                        tabIndex={activeTab === 'quality' ? 0 : -1}
                        className="ty-audio-tab"
                        onClick={() => state.setActiveTab('quality')}
                    >
                        音质选择
                    </button>
                    <button
                        ref={el => { tabRefs.current.source = el; }}
                        type="button"
                        role="tab"
                        id={sourceTabId}
                        aria-selected={activeTab === 'source'}
                        tabIndex={activeTab === 'source' ? 0 : -1}
                        className="ty-audio-tab"
                        onClick={() => state.setActiveTab('source')}
                    >
                        音源切换
                    </button>
                </div>

                <div
                    role="tabpanel"
                    aria-labelledby={qualityTabId}
                    hidden={activeTab !== 'quality'}
                >
                    {activeTab === 'quality' && (
                        <>
                            {!local && !options.length && <p className="ty-audio-hint">当前音源没有可手动切换的档位</p>}
                            {!local && DIMENSIONS.map(dimension => {
                                const group = options.filter(option => option.dimension === dimension);
                                if (!group.length) return null;
                                return (
                                    <div key={dimension} className="ty-quality-section">
                                        <p className="ty-audio-hint">{QUALITY_DIMENSION_LABELS[dimension]}</p>
                                        <div className="ty-quality-choices">
                                            {group.map(option => {
                                                const selected = option.id === details.preferredTier;
                                                const disabled = state.switching || !option.selectable;
                                                return (
                                                    <button
                                                        type="button"
                                                        key={option.id}
                                                        disabled={disabled}
                                                        aria-pressed={selected}
                                                        title={option.subtitle || option.availabilityText}
                                                        onClick={() => {
                                                            if (option.id !== 'qq_atmos3' && option.id !== 'qq_nac') state.switchQuality(option.id);
                                                        }}
                                                    >
                                                        <span>{option.label}{selected ? ' ✓' : ''}</span>
                                                        {(option.availabilityText || option.subtitle) && (
                                                            <small className="block opacity-75">{option.availabilityText || option.subtitle}</small>
                                                        )}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                );
                            })}
                            <div className="ty-quality-details">
                                <p className="ty-audio-hint">
                                    {state.switching ? '正在准备新音质，原音频继续播放…' : `首选：${details.preferredLabel}`}
                                </p>
                                <p className="ty-audio-hint">实际播放：{details.actual}</p>
                                {platform && (
                                    <p className="ty-audio-hint">
                                        实际音源：{platform}{inventory.actualSourceKindLabel ? `（${inventory.actualSourceKindLabel}）` : ''}
                                    </p>
                                )}
                                {details.reportedLabel && <p className="ty-audio-hint">平台返回：{details.reportedLabel}</p>}
                                {details.specs && <p className="ty-audio-hint">源音轨：{details.specs}</p>}
                                {details.outputRoute && <p className="ty-audio-hint">设备输出路径：{details.outputRoute}</p>}
                                <p className="ty-audio-hint">状态：{details.status}</p>
                            </div>
                            {state.notice && <p className="ty-audio-hint" role="status" aria-live="polite">{state.notice}</p>}
                            {state.error && <p className="ty-source-feedback-error" role="alert">{state.error}</p>}
                            <button
                                type="button"
                                className="ty-source-entry"
                                onClick={() => {
                                    state.close();
                                    useAudioSettingsStore.getState().openAudioEqualizer();
                                }}
                            >
                                音效调节器 ›
                            </button>
                        </>
                    )}
                </div>

                <div
                    role="tabpanel"
                    aria-labelledby={sourceTabId}
                    hidden={activeTab !== 'source'}
                >
                    {activeTab === 'source' && (
                        <div className="ty-source-panel">
                            <div className="ty-source-summary-card">
                                <div className="ty-source-summary-row">
                                    <span>当前歌曲</span>
                                    <strong>
                                        {inventory.songTitle || '未知歌曲'}
                                        {inventory.artist ? ` · ${inventory.artist}` : ''}
                                    </strong>
                                </div>
                                <div className="ty-source-summary-row">
                                    <span>实际音源</span>
                                    <strong>
                                        {inventory.actualSourceLabel || '未知'}
                                        {inventory.actualSourceKindLabel ? ` · ${inventory.actualSourceKindLabel}` : ''}
                                    </strong>
                                </div>
                                <div className="ty-source-summary-row">
                                    <span>当前音质</span>
                                    <strong>{inventory.actualQualityLabel || '未知'}</strong>
                                </div>
                                <div className="ty-source-summary-row">
                                    <span>当前策略</span>
                                    <strong>
                                        {inventory.mode === 'manual' ? `手动锁定（${inventory.activeChoiceLabel}）` : '自动选择'}
                                    </strong>
                                </div>
                            </div>

                            {!inventory.canSwitchSources ? (
                                <p className="ty-audio-hint">{inventory.disabledReason}</p>
                            ) : (
                                <>
                                    <div className="ty-source-group">
                                        <p className="ty-source-group-title">路由模式</p>
                                        <button
                                            type="button"
                                            className="ty-source-option"
                                            aria-pressed={pendingChoiceKey === 'auto'}
                                            disabled={state.switching}
                                            onClick={() => setPendingChoiceKey('auto')}
                                        >
                                            <span className="ty-source-option-head">
                                                <strong>自动选择</strong>
                                                {inventory.activeChoiceKey === 'auto' && <em className="ty-source-tag">当前策略</em>}
                                            </span>
                                            <small>{inventory.autoSubtitle}</small>
                                        </button>
                                    </div>

                                    <div className="ty-source-group">
                                        <p className="ty-source-group-title">音乐平台</p>
                                        {inventory.platforms.length === 0 ? (
                                            <p className="ty-audio-hint">暂无可用的在线音乐平台</p>
                                        ) : (
                                            <div className="ty-source-list">
                                                {inventory.platforms.map(item => (
                                                    <button
                                                        type="button"
                                                        key={item.key}
                                                        className="ty-source-option"
                                                        aria-pressed={pendingChoiceKey === item.key}
                                                        disabled={state.switching}
                                                        onClick={() => setPendingChoiceKey(item.key)}
                                                    >
                                                        <span className="ty-source-option-head">
                                                            <strong>{item.label}</strong>
                                                            {item.badge && <em className="ty-source-tag">{item.badge}</em>}
                                                        </span>
                                                        <small>{item.subtitle}</small>
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    <div className="ty-source-group">
                                        <p className="ty-source-group-title">解析渠道</p>
                                        {inventory.channels.length === 0 ? (
                                            <p className="ty-audio-hint">{inventory.channelsHint}</p>
                                        ) : (
                                            <div className="ty-source-list">
                                                {inventory.channels.map(channel => (
                                                    <button
                                                        type="button"
                                                        key={channel.key}
                                                        className="ty-source-option"
                                                        aria-pressed={pendingChoiceKey === channel.key}
                                                        disabled={state.switching}
                                                        onClick={() => setPendingChoiceKey(channel.key)}
                                                    >
                                                        <span className="ty-source-option-head">
                                                            <strong>{channel.label}</strong>
                                                            {channel.badge && <em className="ty-source-tag">{channel.badge}</em>}
                                                        </span>
                                                        <small>{channel.subtitle}</small>
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </ThemedDialog>
    );
}
