import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronRight, ListFilter, FileCode2, Upload } from 'lucide-react';
import ConfirmDialog from '../shared/ConfirmDialog';
import { useLxSourceStore } from '../../stores/useLxSourceStore';
import {lxScriptRevision, parseLxScript, type LxScript} from '../../services/lxSource/contract';
import { omni } from '../../services/onlineMusic/omni';
import {inspectLxScript, type LxInspection} from '../../services/lxSource/inspection';
import { classifyLx, noteLx, redactLx, lxUpdateErrorMessage, lxUserMessage } from '../../services/lxSource/diagnostics';
import LxManagerControls, { lxPlatformLabel } from './LxManagerControls';
import { pickLxScript, pasteLxScript, type LxFile } from '../../services/lxSource/importFile';
import { createPortal } from 'react-dom';
import { installLxSource, isLxAbortError, type InstallLxOptions, type LxImportStage } from '../../services/lxSource/installation';
import { useSettingsModalStore } from '../../stores/useSettingsModalStore';

import { useNativeSettingsDocument } from '../../hooks/useNativeSettingsDocument';
import { NATIVE_FIRST } from '../../services/nativePages';
import NativeOrderSetting from '../modal/settings/NativeOrderSetting';
import LxScriptDetails,{lxInspectionSummary} from './LxScriptDetails';
import LxInspectionSheet from './LxInspectionSheet';
import LxPlaybackPolicySettings from './LxPlaybackPolicySettings';

// src/components/audio-tools/LxSourceDialog.tsx
const IMPORT_STAGE_LABELS: Record<LxImportStage, string> = {
    consent: '等待风险确认…',
    picking: '等待选择文件…',
    reading: '正在读取文件…',
    downloading: '正在下载音源…',
    validating: '正在校验脚本与原生初始化…',
    saving: '正在保存音源…',
};

export default function LxSourceDialog({ isDaylight }: { isDaylight: boolean }) {
    const state = useLxSourceStore();
    const [busy, setBusy] = useState(false);
    const [importStage, setImportStage] = useState<LxImportStage | null>(null);
    const [message, setMessage] = useState('');
    const [failed, setFailed] = useState(false);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const rootRef = useRef<HTMLDivElement>(null);
    const [pendingDelete,setPendingDelete]=useState<string|null>(null);
    const [importing,setImporting]=useState(false);
    const [details, setDetails] = useState(false);
    const [help,setHelp]=useState(false);
    const [draftOrder,setDraftOrder]=useState<string[]>([]);
    const [sorting, setSorting] = useState(false);
    const checkController=useRef<AbortController|null>(null);
    const mounted=useRef(true);
    const [inspection,setInspection]=useState<{name:string;report:LxInspection}|null>(null);
    const [files,setFiles]=useState<LxFile[]>([]);
    const [checked,setChecked]=useState<string[]>([]);
    const clearFiles=()=>{setFiles([]);setChecked([]);};
    const back = () => {if(files.length&&!busy){clearFiles();setMessage('');return;} if(checkController.current){checkController.current.abort();return;}setMessage('');if(help)setHelp(false);else if (details) setDetails(false); else if (sorting) setSorting(false); else if(importing)setImporting(false); else {state.close();if(NATIVE_FIRST)useSettingsModalStore.getState().returnSettingsToIndex();} };
    useNativeSettingsDocument(rootRef, NATIVE_FIRST, 'lxSources', '第三方音源管理');
    const importAbortRef = useRef<AbortController | null>(null);
    // 设置路由被其它方式关闭时，这里打开的弹窗不能留下来挂在首页上（68600）。
    // 导入/验证进行中（busy）保持不动：那是弹窗自己的操作面，等它跑完再收。
    const settingsOpen = useSettingsModalStore(store => store.settingsModalState.isOpen);
    const ownedBySettings = useRef(false);
    const orphanPending = useRef(false);
    useEffect(() => {
        if (settingsOpen) { ownedBySettings.current = true; orphanPending.current = false; return; }
        if (!ownedBySettings.current) return;
        ownedBySettings.current = false;
        if (busy) { orphanPending.current = true; return; }
        state.close();
    }, [settingsOpen, busy, state.close]);
    useEffect(() => {
        if (!orphanPending.current || busy) return;
        orphanPending.current = false;
        state.close();
    }, [busy, state.close]);
    useEffect(() => {mounted.current=true;return () => {mounted.current=false;importAbortRef.current?.abort();checkController.current?.abort(); useLxSourceStore.getState().close();};}, []);
    const active = state.scripts.find(script => script.id === state.activeId);
    const selected = state.scripts.find(script => script.id === (selectedId ?? state.activeId)) ?? state.scripts[0] ?? null;
    const cancelImport = () => {
        importAbortRef.current?.abort();
        useLxSourceStore.getState().cancelConsent();
    };
    const runInstall = async (
        load: (signal?: AbortSignal) => Promise<Omit<LxScript, 'capabilities'> | null>,
        activate: boolean,
        options?: Pick<InstallLxOptions, 'sourceKind'|'replaceId'|'installDisabled'> & {onResult?:(message:string,cancelled:boolean)=>void},
    ) => {
        const controller = new AbortController();
        importAbortRef.current = controller;
        setBusy(true); setFailed(false); setImportStage('consent'); setMessage(IMPORT_STAGE_LABELS.consent);
        try {
            const result = await installLxSource(() => load(controller.signal), activate, {
                sourceKind: options?.sourceKind ?? 'file',
                replaceId:options?.replaceId, installDisabled:options?.installDisabled,
                signal: controller.signal,
                onStage: stage => { setImportStage(stage); setMessage(IMPORT_STAGE_LABELS[stage]); },
            });
            setMessage(result ? options?.replaceId?'已验证并替换当前音源':'导入成功，已启用该音源' : '已取消导入');
            options?.onResult?.('',!result);
            return !!result;
        } catch (error) {
            options?.onResult?.(isLxAbortError(error)?'已取消':lxUpdateErrorMessage(error),isLxAbortError(error));
            if (isLxAbortError(error)) {
                setFailed(false);
                setMessage('已取消导入');
                return false;
            }
            setFailed(true);
            setMessage(`导入失败：${lxUpdateErrorMessage(error)}`);
            noteLx('import', classifyLx(error), error);
            return false;
        } finally {
            if (importAbortRef.current === controller) importAbortRef.current = null;
            setImportStage(null);
            setBusy(false);
        }
    };
    const test = async (script: LxScript) => {
        if(busy||checkController.current)return;
        const controller=new AbortController();checkController.current=controller;
        setBusy(true);setMessage('');
        state.updateScriptStatus(script.id,{inspection:{at:Date.now(),running:true,items:[]}});
        try {
            const report=await inspectLxScript(script,controller.signal);
            const current=useLxSourceStore.getState().scripts.find(s=>s.id===script.id);
            if(checkController.current!==controller||!current||lxScriptRevision(current)!==lxScriptRevision(script))return;
            const init=report.items.find(i=>i.id==='initialization');
            const failure=report.items.find(i=>i.result==='failed');
            state.updateScriptStatus(script.id,{inspection:report,...(init?.result==='success'?{state:'ready' as const}:failure?{state:'failed' as const}:{}),...(failure?{lastFailure:failure.detail}:{})});
            if(mounted.current)setInspection({name:script.name,report});
        }finally{if(checkController.current===controller){checkController.current=null;if(mounted.current)setBusy(false);}}
    };
    const reimport=(script:LxScript)=>void runInstall(signal=>pickLxScript({signal}),false,{sourceKind:'file',replaceId:script.id});
    const batch=async()=>{
        const outcomes:string[]=[];
        let stopped=false;
        for(const file of files.filter(item=>checked.includes(item.name))){
            if(!mounted.current||orphanPending.current)break;
            let reason='';
            const ok=await runInstall(async()=>{
                try{return parseLxScript(file.text);}catch(error){reason=lxUpdateErrorMessage(error);throw error;}
            },false,{installDisabled:true,onResult:(detail,cancelled)=>{reason=detail;stopped=cancelled;}});
            outcomes.push(file.name+' — '+(ok?'已验证并保存，待启用':reason||'已取消'));
            if(stopped)break;
        }
        clearFiles();setMessage(outcomes.join('\n'));
    };
    const importFile = async () => {
        let archive:LxFile[]=[];
        if (busy) return;
        await runInstall(
            signal => pickLxScript({ signal, onArchive:items=>{archive=items;}, onPicked: () => { setImportStage('reading'); setMessage(IMPORT_STAGE_LABELS.reading); } }),
            true,
            { sourceKind: 'file' },
        );
        if(archive.length&&mounted.current){setFiles(archive);setChecked([]);setMessage('');}
    };
    if(!state.extensionEnabled)return null;
    const busyTitle = importStage ? IMPORT_STAGE_LABELS[importStage] : '正在处理…';
    const canCancelImport = busy && importStage !== null && importStage !== 'saving';
    const ids=[...new Set([...state.policy.scriptOrder,...state.scripts.map(s=>s.id)])].filter(id=>state.scripts.some(s=>s.id===id));
    const ordered=ids.map(id=>state.scripts.find(s=>s.id===id)!);
    const firstEnabled=(sorting?draftOrder:ids).find(id=>state.scripts.some(s=>s.id===id&&!s.disabled));
    const initialization=(id:string)=>!state.scriptStatus[id]?.state?'已保存，等待初始化':({ready:'初始化成功',initializing:'初始化中',failed:'初始化失败'} as const)[state.scriptStatus[id]?.state??'ready'] ?? '尚未初始化';
    const finishSort=()=>{state.setPolicy({scriptOrder:draftOrder});setSorting(false);};
    return createPortal(<div ref={rootRef} data-folia-settings-panel="true" data-native-internal-back={details||sorting||importing||help||busy?'true':undefined}>
        <header data-native-settings-header><button type="button" disabled={busy&&!!importStage} onClick={back}><ArrowLeft/></button>
            <h1>{details?selected?.name:help?'使用说明与诊断':importing?'导入自定义音源':'第三方音源管理'}</h1></header>
        <ConfirmDialog isOpen={!!pendingDelete} title="删除音源" description="删除会取消依赖该音源的解析，其他音源不受影响。" confirmVariant="danger"
            onClose={()=>setPendingDelete(null)} onConfirm={()=>{if(pendingDelete)state.remove(pendingDelete);setPendingDelete(null);setDetails(false);setSelectedId(null);}}/>
        <div data-settings-layout="column" data-settings-style='{"gap":12}'>
        {!details&&!importing&&!help&&<>
            {!sorting&&<div data-settings-layout="card" data-settings-style='{"radius":16,"border":true}'>
                <div data-settings-row><select data-native-standard aria-label="播放来源偏好" value={state.policy.routing} disabled={busy} onChange={e=>state.setPolicy({routing:e.target.value as typeof state.policy.routing})}>
                    <option value="original-first">原平台优先</option><option value="lx-first">优先使用自定义音源</option>
                </select><span data-settings-description>选择优先使用的播放来源。</span></div>
            </div>}
            <div data-settings-layout="row" data-settings-style='{"align":"between","gap":12,"padding":[0,8,0,8]}'>
                <strong data-settings-layout="column" data-settings-style='{"grow":true,"font":14,"weight":600}'>{sorting?'调整音源顺序':`我的音源（${ordered.length}/16）`}</strong>
                <button type="button" aria-label={sorting?'完成排序':'调整排序'} disabled={busy}
                    data-settings-layout="row" data-settings-style='{"gap":6,"border":true,"fill":true,"radius":10,"minHeight":44,"padding":[12,8,12,8],"tone":"accent"}'
                    onClick={()=>{setMessage('');if(sorting)finishSort();else{setDraftOrder(ids);setSorting(true);}}}><ListFilter size={16}/>{sorting?'完成':'调整排序'}</button>
            </div>
            {sorting?<><p data-settings-style='{"font":12,"tone":"muted"}'>长按右侧手柄拖动，越靠前的音源越优先使用。返回将取消未保存的调整。</p>
                <NativeOrderSetting inline title="脚本列表" ids={draftOrder}
                labels={Object.fromEntries(ordered.map(script=>[script.id,script.name]))}
                subtitles={Object.fromEntries(ordered.map(script=>[script.id,[script.version||'未标版本',script.disabled?'已停用':script.id===firstEnabled?'首选音源':'已启用'].join(' · ')]))}
                onChange={setDraftOrder}/></>:<>
                {ordered.map((script,index)=><section key={script.id} data-settings-layout="card" data-settings-style='{"gap":8,"border":true,"radius":16,"padding":[14,12,14,8]}'>
                    <div data-settings-layout="row" data-settings-style='{"gap":10,"align":"center","minHeight":48}'>
                        <FileCode2 size={22}/><div data-settings-layout="column" data-settings-style='{"grow":true,"gap":3}'>
                            <strong data-settings-style='{"font":14,"weight":600}'>{script.name}</strong>
                            <span data-settings-style='{"font":11,"tone":"muted"}'>{script.version||'未标版本'}</span>
                        </div>
                        <button type="button" role="switch" aria-label={script.name+' 启用'} aria-checked={!script.disabled} disabled={busy}
                            data-settings-style='{"width":46,"height":28}' onClick={()=>state.setScriptEnabled(script.id,!!script.disabled)}/>
                    </div>
                    <div data-settings-layout="column" data-settings-style='{"gap":6,"divider":true,"padding":[0,0,0,8]}'>
                    <div data-settings-layout="row" data-settings-style='{"gap":8,"font":11,"tone":"muted"}'>
                        <span>优先级 {index+1}</span><span>{script.disabled?'已停用':script.id===firstEnabled?'首选音源':'已启用'}</span>
                    </div>
                    <div data-settings-layout="row" data-settings-style='{"gap":10,"font":11,"tone":"muted"}'>
                        <span>{state.scriptStatus[script.id]?.state?initialization(script.id):'尚未初始化'}</span>
                        <span>{lxInspectionSummary(state.scriptStatus[script.id])}</span>
                    </div>
                    {state.scriptStatus[script.id]?.inspection&&<span data-settings-style='{"font":11,"tone":"muted"}'>检测：{new Date(state.scriptStatus[script.id].inspection!.at).toLocaleString()}</span>}
                    </div>
                    <div data-settings-layout="row" data-settings-style='{"align":"between","gap":12}'>
                        <button type="button" disabled={busy} data-settings-style='{"minHeight":44,"tone":"accent"}' onClick={()=>void test(script)}>检查音源</button>
                        <button type="button" disabled={busy} data-settings-layout="row" data-settings-style='{"gap":4,"minHeight":44}' onClick={()=>{setMessage('');setSelectedId(script.id);setDetails(true);}}>详情<ChevronRight size={16}/></button>
                    </div>
                </section>)}
                {!ordered.length&&<p>还没有导入音源。</p>}
                <button type="button" disabled={busy} data-settings-layout="row" data-settings-style='{"gap":8,"border":true,"fill":true,"radius":12,"minHeight":48,"center":true,"tone":"accent"}'
                    onClick={()=>{setMessage('');setImporting(true);}}><Upload size={18}/>导入自定义音源</button>
                <button type="button" data-settings-layout="row" data-settings-style='{"align":"between","minHeight":48,"padding":[14,12,14,12]}' onClick={()=>{setMessage('');setHelp(true);}}><span data-settings-style='{"grow":true}'>使用说明与诊断</span><ChevronRight size={16}/></button>
            </>}
        </>}
        {details&&selected&&<>
            <LxScriptDetails script={selected} busy={busy} onCheck={()=>void test(selected)}/>
            <h3 data-settings-style='{"font":13,"tone":"muted","padding":[4,4,4,0]}'>音源管理</h3>
            <LxManagerControls key={selected.id} busy={busy} onBusyChange={setBusy} onInstall={(load,activate,opts)=>runInstall(load,activate,opts)} onReimport={()=>reimport(selected)}
                onError={text=>{setFailed(true);setMessage(text);}} selected={selected} onSelect={script=>setSelectedId(script.id)}/>
            <button type="button" disabled={busy} onClick={()=>setPendingDelete(selected.id)} data-settings-style='{"tone":"danger","minHeight":48,"border":true,"radius":12,"padding":[14,12,14,12]}'>删除音源</button>
        </>}
        {importing&&files.length>0&&<>
            <p>勾选要验证的脚本。每项需确认风险，保存后手动启用，同名项不会覆盖。</p>
            {files.map(file=><button type="button" key={file.name} disabled={busy}
                aria-pressed={checked.includes(file.name)}
                onClick={()=>setChecked(old=>old.includes(file.name)?old.filter(v=>v!==file.name):[...old,file.name])}>
                {(checked.includes(file.name)?'☑ ':'☐ ')+file.name}
            </button>)}
            <button type="button" disabled={busy||!checked.length} onClick={()=>void batch()}>验证并保存所选脚本（{checked.length}）</button>
            {busy?<button disabled={!canCancelImport} onClick={cancelImport}>取消导入</button>:<button onClick={clearFiles}>放弃选择</button>}
        </>}
        {importing&&files.length===0&&<>
            <button type="button" disabled={busy} onClick={()=>void runInstall(pasteLxScript,true)}>粘贴脚本</button>
            <p>支持 JS、TXT、无扩展名文本和本地 ZIP。单个脚本最大 5 MiB（5242880 字节），最多保存 16 个。</p>
            <button type="button" disabled={busy} onClick={()=>void importFile()}>{busy?busyTitle:'从本地文件导入'}</button>
            <LxManagerControls busy={busy} onBusyChange={setBusy} onInstall={(load,activate,opts)=>runInstall(load,activate,opts)}
                onError={text=>{setFailed(true);setMessage(text);}} selected={null} onSelect={script=>setSelectedId(script.id)}/>
            {canCancelImport&&<button type="button" onClick={cancelImport}>取消导入</button>}
        </>}
        {help&&<>
            <p>仅导入你信任且有权使用的脚本，不内置或推荐第三方脚本。</p>
            <p>初始化和声明的音质不等于实际音频已验证；播放检测只反映当次歌曲。</p>
            <p>停用的脚本不参与接力，首个启用的脚本是首选。自动接力不改永久顺序。</p>
            <p>音源故障、沙箱和网络安全分类记录在播放诊断中；不记录账号凭证或脚本正文。</p>
            <LxPlaybackPolicySettings/>
            <button type="button" onClick={()=>{void import('../../utils/buildDiagnosticReport').then(async({buildDiagnosticReport})=>{const {exportDiagnosticReport}=await import('../../services/exportDiagnosticReport');await exportDiagnosticReport(await buildDiagnosticReport(),'听屿播放诊断');}).catch(error=>{setFailed(true);setMessage(lxUserMessage(error));});}}>导出诊断日志</button>
        </>}
        {message&&(details||importing)&&<p role={failed?'alert':'status'} data-settings-style='{"font":12,"tone":"muted"}'>{message}</p>}
        </div>
        <LxInspectionSheet name={inspection?.name??''} report={inspection?.report??null} onClose={()=>setInspection(null)}/>
    </div>,document.body);
}
