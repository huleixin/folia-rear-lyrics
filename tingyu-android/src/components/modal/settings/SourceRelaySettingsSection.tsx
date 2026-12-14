import { useSyncExternalStore } from 'react';
import { useLxSourceStore } from '../../../stores/useLxSourceStore';
import { useSourceRelaySettings } from '../../../stores/useSourceRelaySettings';
import { useAudioSettingsStore } from '../../../stores/useAudioSettingsStore';
import { useOnlineProviderAccountStore } from '../../../stores/useOnlineProviderAccountStore';
import { omni } from '../../../services/onlineMusic/omni';
import SettingsRow, { SettingsToggle } from './SettingsRow';
import NativeOrderSetting from './NativeOrderSetting';

// SourceRelaySettingsSection.tsx: policy only; script inventory belongs to its single manager.
export default function SourceRelaySettingsSection({ cardClass }: { cardClass: string }) {
    useSyncExternalStore(omni.subscribeProviders,omni.getProviderRegistryVersion);
    const state = useSourceRelaySettings();
    const lx = useLxSourceStore();
    const autoSkip = useAudioSettingsStore(s => s.autoSkipUnplayable);
    useOnlineProviderAccountStore(s => s.accounts);
    const providers = omni.getProviderSummaries().filter(p => p.availability.configured && !p.providerId.startsWith('lx-')
        && omni.getProviderCapabilities(p.providerId).search && omni.getProviderCapabilities(p.providerId).playback);
    const ids = [...new Set([...state.providerOrder, ...providers.map(p => p.providerId)])].filter(id => providers.some(p => p.providerId === id));
    const toggle = (title: string, value: boolean, change: () => void, disabled = false, hint?: string) =>
        <SettingsRow title={title} description={hint} dividerClass="border-current/10" control={
            <SettingsToggle checked={value} onChange={change} disabled={disabled} ariaLabel={title} offClass="bg-current/20" onColor="var(--accent-color)"/>
        }/>;
    return <div data-settings-layout="column" data-settings-style='{"gap":14}'>
        <div data-settings-layout="card" data-settings-style='{"radius":12,"border":true}'>{toggle('自动音源接力', state.enabled, () => state.update({enabled:!state.enabled}), false, '当前来源不可播放时，自动尝试其他来源。')}</div>
        {state.enabled && <>
            <div data-settings-layout="card" data-settings-style='{"radius":12,"border":true}'>
            <h3 data-settings-style='{"font":13,"weight":600,"padding":[14,10,14,4]}'>官方音乐平台</h3>
            {toggle('官方平台接力', state.official, () => state.update({official:!state.official}))}
            {state.official && <>
                <NativeOrderSetting title="调整排序" ids={ids} labels={Object.fromEntries(providers.map(p => [p.providerId, p.displayName]))}
                    onChange={providerOrder => state.update({providerOrder})}/>
                {ids.map((id, index) => { const p = providers.find(p => p.providerId === id)!;
                    return <div key={id}>{toggle(`${index+1}. ${p.displayName}`, !(state.disabledProviders ?? []).includes(id), () => state.update({
                        disabledProviders: (state.disabledProviders ?? []).includes(id) ? state.disabledProviders.filter(v => v !== id) : [...(state.disabledProviders ?? []),id],
                    }), false, p.status === 'authenticated' ? '已登录' : p.status === 'anonymous' ? '未登录 · 可尝试公开资源' : '登录状态待确认')}</div>;
                })}
            </>}
            </div><div data-settings-layout="card" data-settings-style='{"radius":12,"border":true}'>
            <h3 data-settings-style='{"font":13,"weight":600,"padding":[14,10,14,4]}'>第三方音源</h3>
            {toggle('第三方音源接力', lx.policy.scriptFallback, () => lx.setPolicy({scriptFallback:!lx.policy.scriptFallback}), !lx.extensionEnabled)}
            <button type="button" data-settings-style='{"padding":[14,12,14,12],"minHeight":48}' onClick={lx.show}>管理第三方音源 · 已导入 {lx.scripts.length}/16</button>
            </div><div data-settings-layout="card" data-settings-style='{"radius":12,"border":true}'>
            <h3 data-settings-style='{"font":13,"weight":600,"padding":[14,10,14,4]}'>其他设置</h3>
            {toggle('显示接力成功提示',state.notify,()=>state.update({notify:!state.notify}))}
            <div data-settings-row><select data-native-standard aria-label="全部接力失败时的处理方式" value={autoSkip?'next':'stop'} onChange={e=>useAudioSettingsStore.getState().handleToggleAutoSkipUnplayable(e.target.value==='next')}>
                <option value="next">自动下一首</option><option value="stop">停止并提示</option>
            </select></div></div>
        </>}
    </div>;
}
