import type {LxScript} from '../../services/lxSource/contract';
import {useLxSourceStore} from '../../stores/useLxSourceStore';
import SettingsRow from '../modal/settings/SettingsRow';
import {lxPlatformLabel} from './LxManagerControls';
export function lxInspectionSummary(status:ReturnType<typeof useLxSourceStore.getState>['scriptStatus'][string]|undefined){
    if(status?.inspection?.running)return '检测中';
    if(status?.inspection?.items.some(i=>i.result==='failed'))return '检测失败';
    if(status?.inspection?.items.some(i=>i.result==='cancelled'))return '检测已取消';
    if(status?.lastSuccess)return '实际播放曾成功';
    return status?.inspection?'初始化已检查 · 播放未验证':'实际播放未验证';
}
export default function LxScriptDetails({script,busy,onCheck}:{script:LxScript;busy:boolean;onCheck:()=>void}){
    const status=useLxSourceStore(s=>s.scriptStatus[script.id]);
    const row=(title:string,value:string,last=false)=><SettingsRow title={title} control={<span data-settings-style='{"font":12,"tone":"muted"}'>{value}</span>} dividerClass="border-current/10" isLast={last}/>;
    return <>
        <h3 data-settings-style='{"font":13,"tone":"muted","padding":[4,4,4,0]}'>音源基本信息</h3>
        <div data-settings-layout="card" data-settings-style='{"radius":16,"border":true}'>
            {row('脚本名称',script.name)}{row('版本',script.version||'未声明')}{row('作者',script.author||'未声明')}
            {row('导入方式',script.importKind==='url'?'URL 导入':script.importKind==='file'?'本地文件':script.importUrl?'URL / 更新地址已绑定':'历史导入（未记录方式）')}
            {row('初始化状态',status?.state==='ready'?'初始化成功':status?.state==='initializing'?'初始化中':status?.state==='failed'?'初始化失败':'尚未初始化')}
            {row('实际播放检测',lxInspectionSummary(status),true)}
            {status?.inspection&&<div data-settings-style='{"font":11,"tone":"muted","padding":[14,4,14,8]}'>检测时间：{new Date(status.inspection.at).toLocaleString()}</div>}
            <button type="button" disabled={busy} onClick={onCheck} data-settings-style='{"minHeight":48,"padding":[14,12,14,12],"tone":"accent"}'>检查音源</button>
        </div>
        <div data-settings-layout="column" data-settings-style='{"gap":8}'>
            <h3 data-settings-style='{"font":13,"tone":"muted","padding":[4,4,4,0]}'>脚本声明的支持能力</h3>
            <div data-settings-layout="card" data-settings-style='{"radius":16,"border":true}'>
                {Object.entries(script.capabilities).map(([platform,value],index,all)=><SettingsRow key={platform} title={lxPlatformLabel(platform)}
                    control={<span data-settings-style='{"font":12,"tone":"muted"}'>{value.qualitys.join(' / ')||value.actions?.join(' / ')||'未声明音质'}</span>} dividerClass="border-current/10" isLast={index===all.length-1}/>)}
            </div>
        </div>
    </>;
}
