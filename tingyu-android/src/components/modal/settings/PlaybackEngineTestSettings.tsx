import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePlaybackEngineTestStore } from '../../../stores/usePlaybackEngineTestStore';
import { applyPlaybackEngine, canSelectPlaybackEngine } from '../../../services/playbackEngineTest';
import { notePlaybackTest } from '../../../services/playbackTestLog';
import { PLAYBACK_TEST_SESSION_ENGINE } from '../../../utils/playbackEngineTestBuild';

// src/components/modal/settings/PlaybackEngineTestSettings.tsx
// The engine preference is a functional setting: it is applied only through an acknowledged stop and reload.
export default function PlaybackEngineTestSettings({ settingsCardClass }: { settingsCardClass: string }) {
    const { t } = useTranslation();
    const { selected, actual, reason, select } = usePlaybackEngineTestStore();
    const [busy, setBusy] = useState(false), [message, setMessage] = useState('');
    if (!canSelectPlaybackEngine()) return null;
    const pendingApply = selected !== PLAYBACK_TEST_SESSION_ENGINE;
    const run = async (action: () => Promise<unknown>, success: string) => {
        setBusy(true); setMessage('');
        try { await action(); setMessage(success); }
        catch (error) { notePlaybackTest('engine-action-failed', { error }); setMessage(t('playbackEngine.failed')); }
        finally { setBusy(false); }
    };
    const label = (engine: string) => t(`playbackEngine.${engine === 'media3' ? 'native' : engine === 'web' ? 'compatible' : 'pending'}`);
    const button = 'min-h-9 px-3 py-2 rounded-lg border border-current/15 text-xs hover:bg-current/5 disabled:opacity-40';
    return <div data-testid="playback-engine" className={`mt-4 rounded-xl border p-4 space-y-3 ${settingsCardClass}`} data-settings-style='{"radius":12,"border":true,"gap":12,"padding":[16,16,16,16],"margin":[0,16,0,0]}' data-settings-layout="card">
        <h3 className="text-sm font-semibold" data-settings-style='{"font":14,"weight":600}' data-settings-layout="wrap">{t('playbackEngine.title')}</h3>
        <p className="text-xs opacity-60 leading-relaxed" data-settings-style='{"font":12,"tone":"muted"}' data-settings-layout="wrap">{t('playbackEngine.description')}</p>
        <div className="flex gap-2" role="radiogroup" aria-label={t('playbackEngine.title')} data-settings-style='{"gap":8}' data-settings-layout="row">
            {(['media3', 'web'] as const).map(engine => <button key={engine} type="button" disabled={busy} role="radio" aria-checked={selected === engine} aria-label={label(engine)}
                onClick={() => select(engine)} className={`${button} flex-1 ${selected === engine ? 'bg-current/10 font-semibold' : ''}`} data-settings-style='{"grow":true,"minHeight":36,"padding":[12,8,12,8],"font":12,"center":true,"radius":8,"border":true}' data-settings-layout="row">
                {label(engine)}{selected === engine && <span data-native-decoration aria-hidden="true"> ✓</span>}
            </button>)}
        </div>
        <p className="text-xs leading-relaxed" aria-live="polite" data-settings-style='{"font":12}' data-settings-layout="wrap">{t('playbackEngine.actual', { engine: label(actual) })}
            {selected !== actual || reason !== 'native-selected' ? ` · ${t(`playbackEngine.reason.${reason}`, { defaultValue: reason })}` : ''}</p>
        {pendingApply && <p className="text-xs leading-relaxed opacity-85" data-settings-style='{"font":12,"weight":600}' data-settings-layout="wrap">{t('playbackEngine.pendingApply', { defaultValue: '已更改引擎选择，请点击下方「停止播放并应用」重新加载生效' })}</p>}
        <button type="button" disabled={busy} className={`${button} w-full ${pendingApply ? 'bg-current/15 font-semibold' : ''}`} onClick={() => void run(() => applyPlaybackEngine(selected), '')} data-settings-style={pendingApply ? '{"minHeight":36,"padding":[12,8,12,8],"font":12,"center":true,"radius":8,"tone":"primary"}' : '{"minHeight":36,"padding":[12,8,12,8],"font":12,"center":true,"radius":8,"border":true}'} data-settings-layout="row">{t('playbackEngine.apply')}</button>
        <p className="text-xs opacity-60 leading-relaxed" data-settings-style='{"font":12,"tone":"muted"}' data-settings-layout="wrap">{t('playbackEngine.note')}</p>
        {message && <p role="status" className="text-xs leading-relaxed" data-settings-style='{"font":12}' data-settings-layout="wrap">{message}</p>}
    </div>;
}
