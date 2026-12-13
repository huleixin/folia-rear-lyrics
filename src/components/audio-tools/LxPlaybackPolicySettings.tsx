import {useLxSourceStore} from '../../stores/useLxSourceStore';
import {useAudioSettingsStore} from '../../stores/useAudioSettingsStore';
import { DEFAULT_SELECTABLE_QUALITY_PREFERENCES, GLOBAL_QUALITY_LABELS } from '../../services/onlineMusic/qualityCapabilities';
import SettingsRow,{SettingsToggle} from '../modal/settings/SettingsRow';
import NativeOrderSetting from '../modal/settings/NativeOrderSetting';
import {lxPlatformLabel} from './LxManagerControls';
// Preserve existing advanced policy controls outside individual script details.
export default function LxPlaybackPolicySettings(){
    const policy=useLxSourceStore(s=>s.policy),setPolicy=useLxSourceStore(s=>s.setPolicy);
    const quality=useAudioSettingsStore(s=>s.audioQuality);
    return <details data-settings-layout="column"><summary>全局播放与换源设置</summary>
        <div data-settings-layout="card" data-settings-style='{"radius":12,"border":true}'>
            <div data-settings-row><select data-native-standard aria-label="默认音质" value={quality} onChange={e=>useAudioSettingsStore.getState().setAudioQuality(e.target.value as typeof quality)}>
                {DEFAULT_SELECTABLE_QUALITY_PREFERENCES.map(id=><option key={id} value={id}>{GLOBAL_QUALITY_LABELS[id]}</option>)}
            </select></div>
            <div data-settings-row><select data-native-standard aria-label="默认播放来源" value={policy.preferredSource??''} onChange={e=>setPolicy({preferredSource:e.target.value||null})}>
                <option value="">跟随歌曲所属平台</option>{policy.priority.map(id=><option key={id} value={id}>{lxPlatformLabel(id)}</option>)}
            </select></div>
            {([['autoDowngrade','自动音质降级'],['autoSwitch','匹配后自动换源']] as const).map(([key,label])=><SettingsRow key={key} title={label} dividerClass="border-current/10"
                control={<SettingsToggle checked={policy[key]} ariaLabel={label} onChange={()=>setPolicy({[key]:!policy[key]})} offClass="bg-current/20"/>}/>)}
            <div data-settings-row><select data-native-standard aria-label="同来源重试次数" value={policy.retries} onChange={e=>setPolicy({retries:Number(e.target.value)})}><option value="0">不重试</option><option value="1">重试一次</option></select></div>
            <NativeOrderSetting title="跨平台换源优先级" ids={policy.priority} labels={Object.fromEntries(policy.priority.map(id=>[id,lxPlatformLabel(id)]))} onChange={priority=>setPolicy({priority})}/>
        </div>
    </details>;
}
