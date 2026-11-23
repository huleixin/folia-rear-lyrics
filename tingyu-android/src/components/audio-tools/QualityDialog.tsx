import React, { useEffect } from 'react';
import ThemedDialog from '../shared/ThemedDialog';
import { useAudioToolsStore } from '../../stores/useAudioToolsStore';
import { useAudioSettingsStore } from '../../stores/useAudioSettingsStore';
import { usePlaybackStore } from '../../stores/usePlaybackStore';
import { useOnlineProviderAccountStore } from '../../stores/useOnlineProviderAccountStore';
import { useLxSourceStore } from '../../stores/useLxSourceStore';
import { getPlaybackSourceRef } from '../../utils/appPlaybackGuards';
import type { QualityDimension } from '../../types/onlineMusic';
import { playbackQualityDetails, usePlayingAudioFormat } from '../../services/playingAudioFormat';
import { omni } from '../../services/onlineMusic/omni';
import {
    getPlatformQualityOptions,
    QUALITY_DIMENSION_LABELS,
} from '../../services/onlineMusic/qualityCapabilities';
import { refreshDolbyCapabilities, useDolbyCapabilitiesStore } from '../../services/nativeDolbyCapabilities';

// src/components/audio-tools/QualityDialog.tsx
const DIMENSIONS: readonly QualityDimension[] = ['conventional', 'lossless', 'master', 'spatial'];

export default function QualityDialog({ isDaylight }: { isDaylight: boolean }) {
    const state = useAudioToolsStore();
    const quality = useAudioSettingsStore(s => s.audioQuality);
    const song = usePlaybackStore(s => s.currentSong);
    const audioSrc = usePlaybackStore(s => s.audioSrc);
    const source = song ? getPlaybackSourceRef(song) : null;
    const local = source?.kind === 'local' || source?.kind === 'navidrome' || source?.kind === 'stage';
    const account = source?.kind === 'online'
        ? useOnlineProviderAccountStore(s => s.accounts[source.providerId])
        : undefined;
    const evidence = usePlayingAudioFormat();
    const dolbyReport = useDolbyCapabilitiesStore(s => s.report);
    const lxState = useLxSourceStore();
    const lxScript = lxState.extensionEnabled && lxState.activeId && lxState.policy.routing !== 'original-first'
        ? lxState.scripts.find(item => item.id === lxState.activeId)
        : undefined;
    const details = playbackQualityDetails(song, audioSrc, quality, evidence, dolbyReport);
    const platform = lxScript
        ? `LX · ${lxScript.name}`
        : details.providerId ? omni.getProviderLabel(details.providerId) + (details.providerConfirmed ? '' : '（曲目平台）')
        : source?.kind === 'local' ? '本地音乐' : source?.kind === 'navidrome' ? 'Navidrome' : '';
    const options = local ? [] : getPlatformQualityOptions(song, {
        hasAccount: account ? account.status === 'authenticated' : undefined,
        dolbyReport,
        ...(lxScript ? {
            lxCapabilities: lxScript.capabilities,
            lxPreferredSource: lxState.policy.preferredSource,
            lxAutoSwitch: lxState.policy.autoSwitch,
        } : {}),
    });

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

    return (
        <ThemedDialog
            isOpen
            onClose={state.close}
            isDaylight={isDaylight}
            title="音质"
            panelKind="audio-tools"
            description={local ? '本地或外部音频按原文件播放，不重新编码' : '切换后保留播放位置；可用音质由音源和账号决定'}
        >
            {!local && DIMENSIONS.map(dimension => {
                const group = options.filter(option => option.dimension === dimension);
                if (!group.length) return null;
                return (
                    <div key={dimension} className="ty-quality-section">
                        <p className="ty-audio-hint">{QUALITY_DIMENSION_LABELS[dimension]}</p>
                        <div className="ty-quality-choices">
                            {group.map(option => {
                                const selected = option.id === quality;
                                const disabled = state.switching || !option.selectable;
                                return (
                                    <button
                                        key={option.id}
                                        disabled={disabled}
                                        aria-pressed={selected}
                                        title={option.subtitle || option.availabilityText}
                                        onClick={() => state.switchQuality(option.id)}
                                    >
                                        <span>{option.label}{selected ? ' ✓' : ''}</span>
                                        {option.availability !== 'available' && (
                                            <small className="block opacity-75">{option.availabilityText}</small>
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
                <p className="ty-audio-hint">当前：{details.actual}</p>
                {platform && <p className="ty-audio-hint">音源：{platform}</p>}
                {details.reportedLabel && <p className="ty-audio-hint">平台返回：{details.reportedLabel}</p>}
                {details.specs && <p className="ty-audio-hint">源音轨：{details.specs}</p>}
                <p className="ty-audio-hint">状态：{details.status}</p>
            </div>
            {state.notice && <p className="ty-audio-hint" role="status">{state.notice}</p>}
            {state.error && <p role="alert">{state.error}</p>}
            <button
                className="ty-source-entry"
                onClick={() => {
                    state.close();
                    useAudioSettingsStore.getState().openAudioEqualizer();
                }}
            >
                音效调节器 ›
            </button>
        </ThemedDialog>
    );
}
