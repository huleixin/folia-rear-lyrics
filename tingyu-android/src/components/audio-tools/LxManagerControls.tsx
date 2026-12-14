import {useEffect,useRef,useState} from 'react';
import {ChevronRight} from 'lucide-react';
import {useLxSourceStore} from '../../stores/useLxSourceStore';
import {loadLxScriptUrl} from '../../services/lxSource/management';
import {isLxAbortError} from '../../services/lxSource/installation';
import {classifyLx,lxUpdateErrorMessage,noteLx} from '../../services/lxSource/diagnostics';
import type {InstallLxOptions} from '../../services/lxSource/installation';
import type {LxScript} from '../../services/lxSource/contract';
import {lxNetworkDetail,type LxNetworkError} from '../../services/lxSource/networkDiagnostic';
import {readLxScriptCode} from '../../services/lxSource/scriptFiles';
import OperationPanel from '../shared/OperationPanel';

// Script-local management only; global playback policy has a separate owner.
export const LX_PLATFORM_LABELS:Record<string,string>={kw:'酷我音乐',tx:'QQ音乐',wy:'网易云音乐',kg:'酷狗音乐',mg:'咪咕音乐',local:'本地音乐'};
export const lxPlatformLabel=(id:string)=>LX_PLATFORM_LABELS[id]??id;
export const lxManagementRowStyle='{"align":"between","gap":12,"minHeight":50,"padding":[14,12,14,12],"divider":true}';
type Props={busy:boolean;onInstall:(load:(signal?:AbortSignal)=>Promise<Omit<LxScript,'capabilities'>|null>,activate:boolean,options?:Pick<InstallLxOptions,'sourceKind'|'replaceId'>)=>Promise<boolean>;
    onError:(text:string)=>void;onBusyChange:(busy:boolean)=>void;selected:LxScript|null;onSelect:(script:LxScript)=>void;onReimport?:()=>void};
export default function LxManagerControls({busy,onInstall,onError,onBusyChange,selected,onSelect,onReimport}:Props){
    const [url,setUrl]=useState(''),[panel,setPanel]=useState<'url'|'description'|'failure'|'update'|null>(null);
    const [notice,setNotice]=useState('');
    const [candidate,setCandidate]=useState<Omit<LxScript,'capabilities'>|null>(null);
    const checkAbortRef=useRef<AbortController|null>(null);
    const mountedRef=useRef(true);
    useEffect(()=>{mountedRef.current=true;return ()=>{mountedRef.current=false;checkAbortRef.current?.abort();};},[]);
    const checkUpdate=async()=>{
        if(!selected?.importUrl){setNotice('请先设置当前音源的更新地址');setPanel('update');return;}
        const target=selected;
        checkAbortRef.current?.abort();
        const controller=new AbortController();
        checkAbortRef.current=controller;
        onBusyChange(true);setCandidate(null);
        try{
            const next=await loadLxScriptUrl(target.importUrl!,controller.signal);
            if(controller.signal.aborted||!mountedRef.current)return;
            if (next.generatedName && target.generatedName) next.name = target.name;
            if(next.name!==target.name)throw Error('更新脚本名称不一致，请使用重新导入');
            if(next.code===await readLxScriptCode(target))setNotice('没有新版本');
            else{setCandidate({...next,id:target.id});setNotice(`发现版本 ${next.version||'未标版本'}，安装前将验证初始化`);}
        }catch(error){
            if(!mountedRef.current)return;
            const diagnostic=(error as LxNetworkError)?.diagnostic;
            const summary=isLxAbortError(error)?'已取消检查更新':lxUpdateErrorMessage(error);
            noteLx('update-check',classifyLx(error),diagnostic?`${summary} | ${lxNetworkDetail(diagnostic).replace(/\n/g,'; ')}`:error);
            useLxSourceStore.getState().updateScriptStatus(target.id,{lastFailure:summary});
            setNotice(summary);
        }finally{
            if(checkAbortRef.current===controller)checkAbortRef.current=null;
            if(mountedRef.current){onBusyChange(false);setPanel('update');}
        }
    };
    if(!selected)return <div data-settings-layout="card" data-settings-style='{"radius":12,"border":true,"padding":[14,12,14,12],"gap":10}'>
        <label data-settings-layout="column" data-settings-style='{"gap":8}'>新音源 URL<input aria-label="新音源 URL" type="url" value={url} disabled={busy} onChange={e=>setUrl(e.target.value)}/></label>
        <button type="button" disabled={busy||!url.trim()} onClick={()=>void onInstall(signal=>loadLxScriptUrl(url,signal),true,{sourceKind:'url'})}>从 URL 导入</button>
    </div>;
    const row=(title:string,action:()=>void,detail='')=><button type="button" disabled={busy} onClick={action} data-settings-layout="row" data-settings-style={lxManagementRowStyle}>
        <span data-settings-style='{"grow":true,"font":14,"weight":500}'>{title}</span>{detail&&<span data-settings-style='{"font":12,"tone":"muted"}'>{detail}</span>}<ChevronRight size={16}/>
    </button>;
    return <>
        <div data-settings-layout="card" data-settings-style='{"radius":16,"border":true}'>
            {row('音源说明',()=>setPanel('description'))}
            {row('更新地址',()=>{setUrl(selected.importUrl??'');setPanel('url');},selected.importUrl?'已绑定':'未设置')}
            {row('检查更新',()=>void checkUpdate())}
            {row('重新导入',()=>onReimport?.())}
            {row('最近失败记录',()=>setPanel('failure'))}
            {selected.previous&&row('回退上一版',()=>{useLxSourceStore.getState().rollback(selected.id);onSelect(useLxSourceStore.getState().scripts.find(s=>s.id===selected.id)!);})}
        </div>
        <OperationPanel id={'lx-management-'+selected.id} panel={panel?{kind:'sheet',title:panel==='url'?'更新地址':panel==='description'?'音源说明':panel==='failure'?'最近失败记录':'检查更新',blocks:
            panel==='url'?[{kind:'note',id:'scope',text:'只修改当前音源的更新地址，不导入其他脚本。'},
                {kind:'input',id:'save-url',label:'更新地址',value:url,confirmLabel:'保存',placeholder:'HTTPS 脚本地址'}]:
            panel==='description'?[{kind:'note',id:'description',text:selected.description||'脚本未提供说明。'}]:
            panel==='failure'?[{kind:'note',id:'failure',text:useLxSourceStore.getState().scriptStatus[selected.id]?.lastFailure||'暂无失败记录'}]:
            [{kind:'note',id:'update-result',text:notice},...(candidate?[{kind:'actions' as const,id:'install',items:[{id:'install-update',label:'验证并安装更新'}]}]:[])]}:null}
            onClose={()=>setPanel(null)} onAction={(id,payload)=>{
                if(id==='save-url')try{useLxSourceStore.getState().setImportUrl(selected.id,payload?.text??'');setPanel(null);}catch(error){onError(lxUpdateErrorMessage(error));}
                if(id==='install-update'&&candidate){setPanel(null);void onInstall(async()=>candidate,false,{sourceKind:'update',replaceId:selected.id}).then(ok=>{if(ok)setCandidate(null);});}
            }}/>
    </>;
}
