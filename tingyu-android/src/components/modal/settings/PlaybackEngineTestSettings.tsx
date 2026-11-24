import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePlaybackEngineTestStore } from '../../../stores/usePlaybackEngineTestStore';
import { applyPlaybackEngine, canSelectPlaybackEngine, canUsePlaybackEngineTest, exportPlaybackTestLog, loadPlaybackTestTone } from '../../../services/playbackEngineTest';
import { notePlaybackTest } from '../../../services/playbackTestLog';
import { isAndroidNativeRuntime } from '../../../utils/platform';
import { PLAYBACK_TEST_SESSION_ENGINE } from '../../../utils/playbackEngineTestBuild';
import GraphicsDiagnosticsSettings from './GraphicsDiagnosticsSettings';

// src/components/modal/settings/PlaybackEngineTestSettings.tsx
// The engine preference is a functional setting: it is applied only through an acknowledged stop
// and a reload. Strict isolation, tone loading and log export support isolated dual-channel verification.
export default function PlaybackEngineTestSettings({ settingsCardClass }: { settingsCardClass: string }) {
    const { t } = useTranslation();
    const { selected, actual, reason, strictMedia3, select, setStrictMedia3 } = usePlaybackEngineTestStore();
    const [busy, setBusy] = useState(false), [message, setMessage] = useState('');
    const [advancedOpen, setAdvancedOpen] = useState(false);
    if (!canSelectPlaybackEngine()) return null;
    const diagnostic = canUsePlaybackEngineTest() || isAndroidNativeRuntime();
    const pendingApply = selected !== PLAYBACK_TEST_SESSION_ENGINE;
    const run = async (action: () => Promise<unknown>, success: string) => {
        setBusy(true); setMessage('');
        try { await action(); setMessage(success); }
        catch (error) { notePlaybackTest('engine-action-failed', { error }); setMessage(t('playbackEngine.failed')); }
        finally { setBusy(false); }
    };
    const label = (engine: string) => t(`playbackEngine.${engine === 'media3' ? 'native' : engine === 'web' ? 'compatible' : engine === 'blocked' ? 'blocked' : 'pending'}`);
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
        {strictMedia3 && <p role="status" className="text-xs font-medium" data-settings-style='{"font":12,"weight":500}' data-settings-layout="wrap">严格原生隔离测试已开启</p>}
        <button type="button" aria-expanded={advancedOpen} aria-controls="engine-advanced" onClick={() => setAdvancedOpen(!advancedOpen)} className="min-h-11 w-full text-left text-xs" data-settings-style='{"minHeight":44,"padding":[12,8,12,8],"font":12,"radius":8}' data-settings-layout="row">高级诊断 {advancedOpen ? '⌃' : '⌄'}</button>
        {advancedOpen && <div id="engine-advanced" className="space-y-3" data-settings-style='{"gap":12}' data-settings-layout="column">
        <div className="flex items-center justify-between gap-3 pt-1" data-settings-style='{"align":"between","gap":12,"padding":[4,0,0,0]}' data-settings-layout="row">
            <div className="min-w-0 flex-1 space-y-0.5" data-settings-style='{"gap":2,"grow":true}' data-settings-layout="column">
                <div className="text-xs font-medium" data-settings-style='{"font":12,"weight":500}' data-settings-layout="wrap">{t('playbackEngine.strictMedia3Title', { defaultValue: '严格原生隔离测试（禁止自动回退兼容）' })}</div>
                <div className="text-[11px] opacity-60 leading-relaxed" data-settings-style='{"font":11,"tone":"muted"}' data-settings-layout="wrap">{t('playbackEngine.strictMedia3Desc', { defaultValue: '开启后，使用系统原生时若失败或不支持将直接报错停播，绝不悄悄切到兼容通道。' })}</div>
            </div>
            <button type="button" role="switch" aria-checked={strictMedia3} aria-label={t('playbackEngine.strictMedia3Title', { defaultValue: '严格原生隔离测试' })}
                onClick={() => setStrictMedia3(!strictMedia3)} className={`w-11 h-6 rounded-full p-1 transition-colors shrink-0 ${strictMedia3 ? 'bg-emerald-500/80' : 'bg-current/20'}`}>
                <span className={`block w-4 h-4 rounded-full bg-white transition-transform ${strictMedia3 ? 'translate-x-5' : 'translate-x-0'}`} />
            </button>
        </div>
        {diagnostic && <>
            <button type="button" disabled={busy} className={`${button} w-full`} onClick={() => void run(loadPlaybackTestTone, t('playbackTest.toneLoaded'))} data-settings-style='{"minHeight":36,"padding":[12,8,12,8],"font":12,"center":true,"radius":8,"border":true}' data-settings-layout="row">{t('playbackTest.tone')}</button>
            <button type="button" className={`${button} w-full`} onClick={() => { void exportPlaybackTestLog().catch(error => {
                notePlaybackTest('export-failed', { error }); setMessage(t('playbackEngine.failed'));
            }); }} data-settings-style='{"minHeight":36,"padding":[12,8,12,8],"font":12,"center":true,"radius":8,"border":true}' data-settings-layout="row">{t('playbackTest.export')}</button>
        </>}
        <GraphicsDiagnosticsSettings />
        </div>}
        {message && <p role="status" className="text-xs leading-relaxed" data-settings-style='{"font":12}' data-settings-layout="wrap">{message}</p>}
    </div>;
}
