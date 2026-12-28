
import { registerPlugin } from '@capacitor/core';
import { clearWorkshopStage } from '../../services/stageWorkshopBridge';
import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, ChevronUp } from 'lucide-react';
import { editableStageRules, ordinaryStageFields, showEffectiveOrdinaryTuning } from './stageProVisual';
import type { VisualizerMode } from '../../types';
import { isBuiltinVisualizerMode } from '../../types/visualizerModes';
import { useVisualizerSettingsStore } from '../../stores/useVisualizerSettingsStore';
import { useRearStageAppearanceStore } from '../../stores/useRearStageAppearanceStore';
import { normalizeRandomVisualizerModes, RANDOM_VISUALIZER_POOL_STORAGE_KEY } from '../../utils/randomVisualizerModes';
import { eligibleWorkshopIds,readFrontWorkshopPool,writeFrontWorkshopPool,splitFrontWorkshopPool,readRearWorkshopPool,mergeRearWorkshopPool,splitRearWorkshopPool } from '../../utils/workshopRandomPool';
import type { RearWorkshopPoolIntent } from '../../utils/workshopRandomPool';
import { useWorkshopSnapshot } from '../../services/stageWorkshopBridge';
import { chromeNative } from '../../services/nativeChrome';
import { runStageProEditorAction, useStageProRuntimeDocument } from '../../services/stageProRuntimeBridge';
import { VISUALIZER_REGISTRY, getVisualizerModeLabel } from './registry';

type Screen = 'front' | 'rear';
type SpectrumStrength = 'soft' | 'balanced' | 'strong';
type Mode = 'fixed' | 'random' | 'smart';
type Profile = { configured?: boolean; mode?: Mode; style?: VisualizerMode; preference?: string; poolId?: string; rhythm?: boolean; spectrumStrength?: SpectrumStrength; presetId?: string; tuning?: Record<string, Record<string, number>> };
type Snapshot = {
    screens?: Partial<Record<Screen, Profile>>;
    outputs?: Partial<Record<Screen, { stage: VisualizerMode; status?: string; rhythmSupported?: boolean } | null>>;
    presets?: { id: string; name: string; screen?: Screen; style: VisualizerMode }[];
    pools?: { id: string; name: string; screen?: Screen }[];
    supportedStyles?: Partial<Record<Screen, VisualizerMode[]>>;
    rearNativeModulationSupported?: boolean;
};
type Rule = NonNullable<ReturnType<typeof editableStageRules>>[string];
type InlinePack = { phase: string; resourceBytes: number | null; installed: boolean };
const inlinePack = registerPlugin<{
    inlinePackState(): Promise<InlinePack>;
    inlinePackAction(options: {op:'refresh' | 'download' | 'cancel'}): Promise<void>;
}>('TingyuStageProPack');
const modes: {value: Mode; label: string}[] = [{value:'fixed',label:'手动'}, {value:'random',label:'随机'}, {value:'smart',label:'智能'}];
const preferences = [{value:'balanced',label:'均衡'}, {value:'atmosphere',label:'氛围优先'}, {value:'rhythm',label:'节奏优先'}];
const themeRearTuned = new Set(['classic', 'cadenza', 'fume', 'pendolo', 'machi']);
const section = '{"gap":8,"padding":[0,4,0,4]}';
const row = '{"align":"between","gap":8,"minHeight":44,"padding":[0,4,0,4],"font":14}';
const spectrumStrengths: readonly {value: SpectrumStrength; label: string}[] = [
    {value:'soft',label:'柔和'}, {value:'balanced',label:'均衡'}, {value:'strong',label:'强烈'},
];
let nextEditorId = 0;
const editorOrigin = globalThis.performance?.timeOrigin ?? Date.now();
const small = '{"font":12,"tone":"muted","padding":[0,0,0,4]}';

/** The existing appearance editor owns this session. Screen scope is a route argument, never a setting. */
export function useStageProAppearance(screen: Screen, legacyStyle: VisualizerMode, enabled: boolean, legacySelect?: (style: VisualizerMode) => void) {
    // Select stable, coarse fields; front/rear rhythm pulses must not rebuild the controls or preview.
    const profileJson = useStageProRuntimeDocument(state => enabled ? JSON.stringify((state.document as Snapshot | null)?.screens?.[screen] ?? {}) : '{}');
    const poolsJson = useStageProRuntimeDocument(state => enabled ? JSON.stringify((state.document as Snapshot | null)?.pools ?? []) : '[]');
    const allowedJson = useStageProRuntimeDocument(state => enabled ? JSON.stringify((state.document as Snapshot | null)?.supportedStyles?.[screen] ?? null) : 'null');
    const outputStage = useStageProRuntimeDocument(state => enabled ? (state.document as Snapshot | null)?.outputs?.[screen]?.stage : undefined);
    const status = useStageProRuntimeDocument(state => enabled ? (state.document as Snapshot | null)?.outputs?.[screen]?.status : undefined);
    const rhythmSupported = useStageProRuntimeDocument(state => enabled ? (state.document as Snapshot | null)?.outputs?.[screen]?.rhythmSupported : undefined);
    const rearTheme = useStageProRuntimeDocument(state => enabled && screen === 'rear' && (state.document as Snapshot | null)?.rearNativeModulationSupported === false);
    const entitled = useStageProRuntimeDocument(state => enabled && state.document?.entitled === true);
    const enhanced = useStageProRuntimeDocument(state => enabled && state.document?.entitled === true && state.document?.installed === true);
    const frontRandom = useVisualizerSettingsStore(s => enabled && screen === 'front' && s.randomVisualizerModePerSong);
    const rearRandom = useRearStageAppearanceStore(s => enabled && screen === 'rear' ? s.profile?.visual.randomVisualizer : undefined);
    const frontPool = useVisualizerSettingsStore(s => enabled && screen === 'front' ? s.randomVisualizerModes : undefined);
    const profile: Profile = React.useMemo(() => JSON.parse(profileJson), [profileJson]);
    const allowed: VisualizerMode[] | null = React.useMemo(() => JSON.parse(allowedJson), [allowedJson]);
    const pools: NonNullable<Snapshot['pools']> = React.useMemo(() => JSON.parse(poolsJson), [poolsJson]);
    const legacyRandom = frontRandom || rearRandom?.enabled === true;
    const mode = enhanced && profile.configured ? profile.mode ?? 'fixed' : legacyRandom ? 'random' : 'fixed';
    const [pendingStyle, setPendingStyle] = useState<VisualizerMode | null>(null);
    const [feedback, setFeedback] = useState('');
    const [showTuning, setShowTuning] = useState(false);
    const [offerResources, setOfferResources] = useState(false);
    type Values = Record<string, number | null>;
    const [draft, setDraft] = useState<Values>({});
    const session = useRef<{ id: string; draft: Values; edits: Record<string, number>; frame?: number; active: boolean } | null>(null);
    const trackGeneration = useStageProRuntimeDocument(state => enabled ? state.document?.outputs?.[screen]?.generation : undefined);
    const selectedPresetName = useStageProRuntimeDocument(state => {
        if (!enabled) return undefined;
        const current = (state.document as Snapshot | null)?.presets?.find(item => item.id === profile.presetId && item.screen === screen);
        return current?.style === (outputStage ?? legacyStyle) ? current?.name : undefined;
    });
    const [pack, setPack] = useState<InlinePack | null>(null);
    const [packError, setPackError] = useState(false);
    useEffect(() => {
        if (!offerResources || !entitled || enhanced) return;
        let cancelled = false;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const tick = async () => {
            try {
                const state = await inlinePack.inlinePackState();
                if (cancelled) return;
                setPack(state);
                if (!state.installed) timer = setTimeout(tick,650);
            } catch { if (!cancelled) setPackError(true); }
        };
        setPackError(false);
        void inlinePack.inlinePackAction({op:'refresh'}).then(tick, () => { if (!cancelled) setPackError(true); });
        return () => { cancelled = true; clearTimeout(timer); };
    }, [offerResources, entitled, enhanced]);
    const packAction = (op: 'refresh' | 'download' | 'cancel') => {
        setPackError(false);
        void inlinePack.inlinePackAction({op}).catch(()=>setPackError(true));
    };
    const chooseTicket = useRef(0);
    const style = enabled ? pendingStyle ?? (enhanced && profile.configured ? outputStage ?? profile.style : undefined) ?? legacyStyle : legacyStyle;
    const config = enhanced && (!rearTheme || themeRearTuned.has(style)) ? editableStageRules(style) : undefined;
    const params = enhanced ? {...profile.tuning?.[style], ...draft} : undefined;
    const editQueue = useRef<Promise<unknown>>(Promise.resolve());
    const serialize = (operation: () => Promise<unknown>) => {
        editQueue.current = editQueue.current.catch(() => undefined).then(operation);
    };
    const editIdentity = () => {
        const output = useStageProRuntimeDocument.getState().document?.outputs?.[screen];
        return output?.trackId && output.epoch && output.outputSessionId && typeof output.generation === 'number'
            ? { trackId: output.trackId, epoch: output.epoch, outputSessionId: output.outputSessionId, generation: output.generation } : {};
    };
    const cancelEditor = (editor: NonNullable<typeof session.current>) => {
        if (editor.frame !== undefined) cancelAnimationFrame(editor.frame);
        editor.frame = undefined;
        Object.keys(editor.draft).forEach(key => { editor.edits[key] = (editor.edits[key] ?? 0) + 1; });
        editor.draft = {};
        setDraft({});
        serialize(() => runStageProEditorAction({op:'clear-preview',screen,editId:editor.id}));
    };
    const cancelPreview = () => { if (session.current) cancelEditor(session.current); };
    useEffect(() => {
        setDraft({});
        if (!enhanced || !enabled) return;
        const editor = { id: String(editorOrigin) + ":" + String(++nextEditorId), draft: {} as Values, edits: {}, active: true } as NonNullable<typeof session.current>;
        session.current = editor;
        const clear = () => cancelEditor(editor);
        const hidden = () => { if (document.hidden) clear(); };
        window.addEventListener('blur', clear);
        document.addEventListener('visibilitychange', hidden);
        return () => {
            editor.active = false;
            session.current = null;
            window.removeEventListener('blur', clear);
            document.removeEventListener('visibilitychange', hidden);
            clear();
        };
    }, [enabled, enhanced, screen, style, trackGeneration, showTuning]);
    const updateDraft = (next: Values) => {
        const editor = session.current;
        if (!editor?.active) return;
        Object.assign(editor.draft,next);
        Object.keys(next).forEach(key => { editor.edits[key] = (editor.edits[key] ?? 0) + 1; });
        if (editor.frame !== undefined) return;
        editor.frame = requestAnimationFrame(() => {
            editor.frame = undefined;
            if (!editor.active) return;
            const values = {...editor.draft};
            const revisions = {...editor.edits};
            setDraft(values);
            const identity = editIdentity();
            serialize(() => {
                const current = Object.fromEntries(Object.entries(values).filter(([key]) => editor.draft[key] !== undefined && editor.edits[key] === revisions[key]));
                return editor.active && Object.keys(current).length
                    ? runStageProEditorAction({op:'preview-tuning',screen,style,editId:editor.id,values:current,...identity})
                    : Promise.resolve();
            });
        });
    };
    const baseKeys = (mode: VisualizerMode, patch: object) =>
        enhanced ? ordinaryStageFields(mode).filter(key => Object.prototype.hasOwnProperty.call(patch,key) &&
            (profile.tuning?.[mode]?.[key] !== undefined || draft[key] === null)) : [];
    const previewBase = (mode: VisualizerMode, patch: object) => {
        if (mode !== style) return;
        const keys = baseKeys(mode, patch);
        if (keys.length) updateDraft(Object.fromEntries(keys.map(key => [key,null])));
    };
    const releaseBaseOverrides = (mode: VisualizerMode, patch: object) => {
        const keys = baseKeys(mode, patch);
        if (!keys.length || mode !== style) return;
        const editor = session.current;
        const identity = editIdentity();
        serialize(async () => {
            const ok = await call('release-base-tuning',{style,keys,editId:editor?.id,...identity});
            if (ok && editor && editor === session.current) {
                keys.forEach(key => { if (editor.draft[key] === null) delete editor.draft[key]; });
                setDraft({...editor.draft});
            }
        });
    };
    const effectiveBase = <T extends object,>(mode: VisualizerMode, base: T) =>
        showEffectiveOrdinaryTuning(mode, base, mode === style ? params : undefined);
    const setLegacyRandom = (next: boolean, pool?: VisualizerMode[], workshopPool?: RearWorkshopPoolIntent) => {
        if (screen === 'front') {
            const store = useVisualizerSettingsStore.getState();
            if (pool) store.handleSetRandomVisualizerModes(pool);
            else store.handleToggleRandomVisualizerModePerSong(next, {notify:false});
        } else {
            const store = useRearStageAppearanceStore.getState();
            const previous = store.profile?.visual.randomVisualizer;
            store.patch({ randomVisualizer: {
                enabled: next, modes: pool ?? normalizeRandomVisualizerModes(previous?.modes),
                seed: previous?.seed ?? ('rear-' + Date.now()), initialSongKey: pool ? previous?.initialSongKey ?? store.frontSongKey : store.frontSongKey,
                ...(workshopPool ?? (previous ? { workshopDefaultAll: previous.workshopDefaultAll, workshopExtensionIds: previous.workshopExtensionIds, workshopOnly: previous.workshopOnly } : {workshopDefaultAll:true})),
            } });
        }
    };
    const call = async (op: string, extras: Record<string, unknown> = {}) => {
        try {
            if (op === 'reset-tuning') {
                cancelPreview();
                await editQueue.current.catch(() => undefined);
            }
            const answer = await runStageProEditorAction({op, screen, ...extras});
            if ('error' in answer) {
                setFeedback(answer.error === 'unsupported_style' ? '当前屏幕不支持这个舞台' : '暂时无法应用，请重试');
                return false;
            }
            return true;
        } catch {
            setFeedback('暂时无法应用，请重试');
            return false;
        }
    };
    const open = async (target: 'resources' | 'pools' | 'presets', baseParams?: Record<string,number>) => {
        try {
            if (target === 'presets') {
                await editQueue.current.catch(() => undefined);
                if (Object.keys(session.current?.draft ?? {}).length > 0) {
                    setFeedback('请先完成当前调节，再保存预设');
                    return;
                }
            }
            const result = await (target === 'resources' && !entitled ?
                chromeNative.openEntitlementsSettings() : chromeNative.openStagePro({screen, section:target, style, baseParams}));
            if (!result.opened) setFeedback('暂时无法打开，请重试');
        } catch { setFeedback('暂时无法打开，请重试'); }
    };
    useEffect(() => {
        if (!feedback) return;
        const timer = setTimeout(() => setFeedback(''), 3600);
        return () => clearTimeout(timer);
    }, [feedback]);
    const changeMode = async (next: Mode) => {
        if (next === mode) return;
        setOfferResources(false);
        if (next === 'smart' && !enhanced) {
            setOfferResources(true);
            setFeedback(entitled ? '下载舞台资源后即可使用舞台导演' : '舞台导演属于听屿 Pro，原全功能组合卡也可使用');
            return;
        }
        if (!enhanced || (next === 'random' && !profile.configured)) {
            if (next !== 'fixed') await clearWorkshopStage(screen);
            setLegacyRandom(next === 'random');
            return;
        }
        if (!isBuiltinVisualizerMode(style)) return;
        const changes = next === 'fixed' ? {mode:next, style} : {mode:next, fallbackStyle:style};
        if (await call('configure', changes)) {
            if (screen === 'front' && next !== 'fixed') await clearWorkshopStage('front');
            if (next !== 'smart') setLegacyRandom(next === 'random');
            if (next === 'fixed') legacySelect?.(style);
        }
    };
    const selectStyle = async (next: VisualizerMode) => {
        // Explicit ordinary rear button changes the canonical Workshop selection even
        // when the chosen built-in is already the persisted fallback (no profile diff).
        // No automatic/random selection is cleared by this manual-only rule.
        if (enabled && screen === 'rear' && (!enhanced || !profile.configured || mode === 'fixed') && isBuiltinVisualizerMode(next)) {
            const clearTicket = ++chooseTicket.current;
            await clearWorkshopStage('rear');
            if (clearTicket !== chooseTicket.current) return;
        }
        if (!enabled || !enhanced || !profile.configured || !isBuiltinVisualizerMode(next)) {
            legacySelect?.(next);
            return;
        }
        const ticket = ++chooseTicket.current;
        setPendingStyle(next);
        const output = useStageProRuntimeDocument.getState().document?.outputs?.[screen];
        const identity = output?.trackId ? {trackId:output.trackId,
            ...(output.epoch ? {epoch:output.epoch} : {}),
            ...(output.outputSessionId ? {outputSessionId: output.outputSessionId} : {}),
            ...(typeof output.generation === 'number' ? {generation: output.generation} : {})} : {};
        const ok = await call('select-style', {style:next, ...identity});
        if (ticket !== chooseTicket.current) return;
        setPendingStyle(null);
        if (ok && mode !== 'fixed' && screen === 'front') await clearWorkshopStage('front');
        if (ok && mode === 'fixed') legacySelect?.(next);
        else if (ok) setFeedback('本首使用所选舞台，下首继续自动切换');
    };
    const preview = (id: string, value: number) => updateDraft({[id]:value});
    const commit = (id: string, value: number) => {
        const editor = session.current;
        if (!editor?.active) return;
        updateDraft({[id]:value});
        const revision = editor.edits[id];
        const identity = editIdentity();
        serialize(async () => {
            if (!editor.active) return;
            const ok = await call('tune', {style, key:id, value, editId:editor.id, ...identity});
            if (ok && editor === session.current && editor.edits[id] === revision) {
                delete editor.draft[id];
                setDraft({...editor.draft});
            }
        });
    };
    const openWorkshop = async () => {
        try {
            const result = await chromeNative.openStagePro({screen, section:'resources', style,
                baseParams:{stageWorkshopManual: mode === 'fixed' ? 1 : 0}});
            if (!result.opened) setFeedback('暂时无法打开，请重试');
        } catch { setFeedback('暂时无法打开，请重试'); }
    };
    return { enabled, screen, style, mode, profile, config, params, selectStyle, changeMode, open, openWorkshop, call, status, entitled, enhanced, rearTheme,
        rhythmSupported, feedback, showTuning, setShowTuning, preview, commit, previewBase, releaseBaseOverrides, effectiveBase, selectedPresetName, cancelPreview,
        allowed: allowed ?? VISUALIZER_REGISTRY.map(entry => entry.mode),
        pools: pools.filter(pool => pool.id !== 'default' && (!pool.screen || pool.screen === screen)),
        offerResources, pack, packError, packAction, legacyPool: screen === 'front' ? normalizeRandomVisualizerModes(frontPool) : normalizeRandomVisualizerModes(rearRandom?.modes),
        rearRandom, setLegacyPool: (pool: VisualizerMode[], workshopPool?: RearWorkshopPoolIntent) => setLegacyRandom(true,pool,workshopPool), setFeedback };
}

function StageRow({ label, detail, action, expanded, direct = false }: {
    label: string; detail?: string; action: () => void; expanded?: boolean; direct?: boolean;
}) {
    const Arrow = expanded == null ? ChevronRight : expanded ? ChevronUp : ChevronDown;
    return <button type="button" onClick={action} aria-label={label} aria-expanded={expanded}
        data-stage-setting-row data-settings-layout="row"
        data-settings-style='{"align":"between","gap":8,"minHeight":54,"padding":[0,4,0,4],"font":14}'>
        <span data-settings-layout="wrap" data-settings-style='{"grow":true}'>{label}</span>
        {detail && <span data-settings-layout="wrap" data-settings-style='{"font":12,"tone":"muted","width":88}'>{detail}</span>}
        {!direct && <Arrow size={16}/>}
    </button>;
}
function StageSelect({ label, value, options, onChange }: {label: string; value: string; options: {value:string;label:string}[]; onChange:(value:string)=>void}) {
    return <label data-settings-layout="row" data-settings-style={row}>
        <span data-settings-layout="wrap">{label}</span>
        <select aria-label={label} value={value} onChange={e=>onChange(e.currentTarget.value)}>{options.map(option=>
            <option key={option.value} value={option.value}>{option.label}</option>)}</select>
    </label>;
}

type Appearance = ReturnType<typeof useStageProAppearance>;
type Translate = (key: string) => string;
export function StageModePicker({stage,t}: {stage:Appearance;t:Translate}) {
    const poolButton = useRef<HTMLButtonElement>(null);
    const ordinary = stage.enabled && stage.mode === 'random' && (!stage.enhanced || !stage.profile.configured);
    const workshop = useWorkshopSnapshot(ordinary);
    const eligible = ordinary && workshop.supportedTargets.includes(stage.screen) ? eligibleWorkshopIds(workshop.installed,stage.screen,64-stage.allowed.length) : [];
    const workshopChoices = !ordinary ? [] : stage.screen === 'front' ? readFrontWorkshopPool(localStorage,RANDOM_VISUALIZER_POOL_STORAGE_KEY,stage.legacyPool,eligible) : readRearWorkshopPool(stage.rearRandom,eligible);
    const combinedPool = [...(stage.screen==='rear'&&stage.rearRandom?.workshopOnly?[]:stage.legacyPool.filter(id=>stage.allowed.includes(id))),...workshopChoices];
    useEffect(() => {
        const target = poolButton.current;
        const apply = (event: Event) => {
            const choices: unknown = (event as CustomEvent).detail;
            if (ordinary) {
                const split=(stage.screen==='front'?splitFrontWorkshopPool:splitRearWorkshopPool)(choices,stage.allowed,eligible);
                if(!split){stage.setFeedback(stage.screen==='front'?'请至少保留一种内置舞台作为回退。':'请至少选择一种当前可用的舞台。');return;}
                try{
                    // Extension intent remains outside the builtin renderer enum.
                    if(stage.screen==='front'){
                        writeFrontWorkshopPool(localStorage,split.builtins,split.extensions);
                        stage.setLegacyPool(split.builtins as VisualizerMode[]);
                    }else{
                        const hiddenBuiltins=stage.legacyPool.filter(id=>!stage.allowed.includes(id));
                        const only=split.builtins.length===0;
                        const intent=mergeRearWorkshopPool(stage.rearRandom,split.extensions,eligible,stage.allowed.every(id=>split.builtins.includes(id)),only);
                        // An extension-only pool still retains the old builtin settings as
                        // a safe compatibility fallback, not as participating choices.
                        const builtins=only?stage.legacyPool:[...split.builtins,...hiddenBuiltins];
                        stage.setLegacyPool(builtins as VisualizerMode[],intent);
                    }
                    stage.setFeedback('');
                }catch{stage.setFeedback('随机池未能保存，请重试。');}
            } else if (Array.isArray(choices) && choices.length && new Set(choices).size === choices.length && choices.every(item => stage.allowed.includes(item))) {
                stage.setLegacyPool(choices);
            }
        };
        target?.addEventListener('tingyu-native-multi', apply);
        return () => target?.removeEventListener('tingyu-native-multi', apply);
    }, [stage]);
    if (!stage.enabled) return null;
    const statusLabel = stage.mode !== 'smart' ? '' : stage.status === 'analyzing' ? '舞台导演 · 正在分析音乐' :
        stage.status === 'matched' ? '已匹配 · ' + getVisualizerModeLabel(stage.style,t) :
        stage.status === 'fallback' ? '暂用默认舞台' : '';
    return <div data-settings-layout="column" data-settings-style={section}>
        <div role="group" aria-label="舞台切换模式" data-settings-layout="segment"
            data-settings-style='{"tone":"choice","columns":3,"gap":4,"radius":16,"border":true,"padding":[4,4,4,4],"fill":true}'>
            {modes.map(({value,label})=>{
                const pro = value === 'smart' && !stage.entitled;
                return <button key={value} type="button" aria-pressed={stage.mode===value} aria-label={pro ? label + ' Pro' : label}
                    data-settings-layout="row" data-settings-style='{"radius":12,"center":true,"fill":true,"minHeight":44,"font":14}'
                    onClick={()=>void stage.changeMode(value)}>{label}{pro && <small style={{fontSize: '0.72em'}}> Pro</small>}</button>;
            })}
        </div>
        {stage.mode === 'smart' && stage.enhanced && <StageSelect label="风格偏好" options={preferences}
            value={stage.profile.preference ?? 'balanced'} onChange={preference=>void stage.call('configure',{preference})}/>}
        {(stage.mode === 'smart' || (stage.mode === 'random' && stage.enhanced)) &&
            <StageSelect label="舞台范围" value={stage.profile.poolId ?? 'default'} onChange={poolId=>void stage.call('configure',{poolId, ...(!stage.profile.configured ? {mode:stage.mode,fallbackStyle:stage.style} : {})})}
                options={[{value:'default',label:'全部舞台'},...stage.pools.map(pool=>({value:pool.id,label:pool.name}))]}/>}
        {stage.mode === 'random' && (!stage.enhanced || !stage.profile.configured) &&
            <button ref={poolButton} type="button" aria-label="参与随机的舞台" data-native-multi={JSON.stringify(combinedPool)}
                data-native-options={JSON.stringify([...stage.allowed.map(entry=>({value:entry,label:getVisualizerModeLabel(entry,t)})),
                    ...workshop.installed.filter(entry=>eligible.includes(entry.manifest.id)).map(entry=>({value:entry.manifest.id,label:entry.manifest.name+' · 扩展'}))])}
                data-settings-layout="row" data-settings-style={row}>参与随机的舞台 · 已选 {combinedPool.length}</button>}
        {ordinary && stage.screen==='rear' && stage.rearRandom?.workshopOnly && workshopChoices.length===0 &&
            <p data-settings-layout="wrap" data-settings-style={small}>所选工坊舞台暂不可用，临时使用内置舞台；原勾选已保留。</p>}
        {stage.screen === 'front' && stage.mode === 'random' && stage.enhanced && stage.profile.configured &&
            <p data-settings-layout="wrap" data-settings-style={small}>高级随机池暂仅支持内置舞台；扩展舞台可通过手动选择或普通随机使用。</p>}
        {stage.mode !== 'fixed' && stage.enhanced &&
            <StageRow label="自定义舞台池" detail={stage.mode === 'random' ? '一轮不重复' : undefined} action={()=>void stage.open('pools')}/>}
        {!stage.enhanced && stage.offerResources && (!stage.entitled ? <StageRow label="查看听屿 Pro" action={()=>void stage.open('resources')}/> :
            stage.packError || stage.pack?.phase === 'failed' ? <StageRow label="资源未下载 · 重试" direct action={()=>stage.packAction('refresh')}/> :
            stage.pack?.phase === 'downloading' ? <StageRow label="正在下载 · 取消" direct action={()=>stage.packAction('cancel')}/> :
            stage.pack?.phase === 'verifying' ? <div role="status" data-settings-layout="wrap" data-settings-style={small}>正在校验资源</div> :
            stage.pack?.resourceBytes && stage.pack.phase !== 'checking' ?
                <StageRow label={'下载舞台资源 · ' + (stage.pack.resourceBytes < 1024 ? stage.pack.resourceBytes + ' B' :
                    (stage.pack.resourceBytes / 1024).toFixed(1) + ' KB')} direct action={()=>stage.packAction('download')}/> :
                <div role="status" data-settings-layout="wrap" data-settings-style={small}>正在检查可下载资源</div>)}
        {(stage.feedback || statusLabel) && <div role="status" data-settings-layout="wrap" data-settings-style={small}>{stage.feedback || statusLabel}</div>}
    </div>;
}

function StageTuningSlider({rule, value, onPreview, onCommit}: {
    rule: {label:string;min:number;max:number;step:number}; value: number; onPreview: (value:number) => void; onCommit: (value:number) => void;
}) {
    const latest = useRef(onCommit);
    latest.current = onCommit;
    const input = useRef<HTMLInputElement>(null);
    useEffect(() => {
        const node = input.current;
        if (!node) return;
        const finish = () => latest.current(Number(node.value));
        // Compose slider dispatches preview as input and commit as change.
        node.addEventListener('change',finish);
        return () => node.removeEventListener('change',finish);
    }, []);
    return <label data-settings-layout="column" data-settings-style={section}>
        <span data-settings-layout="wrap">{rule.label}</span>
        <input ref={input} aria-label={rule.label} type="range" min={rule.min} max={rule.max} step={rule.step}
            value={value} onInput={event=>onPreview(Number(event.currentTarget.value))}/>
    </label>;
}

export function StageAppearanceTools({stage, previewSlot}: {stage: Appearance; previewSlot?: React.ReactNode}) {
    const [confirmReset, setConfirmReset] = useState<string | null>(null);
    useEffect(() => setConfirmReset(null), [stage.showTuning,stage.style,stage.screen,stage.enhanced]);
    if (!stage.enabled || !stage.enhanced) return null;
    const resetScope = stage.screen + ':' + stage.style;
    const spectrumStrength = spectrumStrengths.some(option => option.value === stage.profile.spectrumStrength)
        ? stage.profile.spectrumStrength : 'balanced';
    const spectrumUnavailable = stage.rearTheme ? '当前背屏显示方式不支持频谱联动'
        : stage.style === 'still' ? '静止舞台不产生频谱动画'
        : stage.rhythmSupported === false ? '当前播放方式暂无法提供实时频谱' : null;
    return <div data-settings-layout="column" data-settings-style={section}>
        <div data-settings-layout="row" data-settings-style={row}>
            <span data-settings-layout="wrap">频谱联动</span>
            <button type="button" role="switch" aria-label="频谱联动" aria-checked={stage.profile.rhythm===true}
                disabled={stage.rearTheme && !stage.profile.rhythm} onClick={()=>void stage.call('configure',{rhythm:!stage.profile.rhythm, ...(stage.profile.configured ? {} : {mode:stage.mode, fallbackStyle:stage.style})})}/>
        </div>
        {stage.profile.rhythm === true && !stage.rearTheme &&
            <div role="group" aria-label="频谱联动强度" data-settings-layout="segment"
                data-settings-style='{"tone":"choice","columns":3,"gap":4,"radius":16,"border":true,"padding":[4,4,4,4],"fill":true}'>
                {spectrumStrengths.map(({value,label}) =>
                    <button key={value} type="button" aria-pressed={spectrumStrength===value} aria-label={label}
                        data-settings-layout="row" data-settings-style='{"radius":12,"center":true,"fill":true,"minHeight":44,"font":14}'
                        onClick={()=>{if(value!==spectrumStrength) void stage.call('configure',{spectrumStrength:value});}}>{label}</button>)}
            </div>}
        {spectrumUnavailable && <div data-settings-layout="wrap" data-settings-style={small}>{spectrumUnavailable}</div>}
        {stage.config && <StageRow label="高级调节" expanded={stage.showTuning} action={()=>stage.setShowTuning(!stage.showTuning)}/>}
        {stage.config && stage.showTuning && <div data-settings-layout="column" data-settings-style={section}>
            {previewSlot}
            {Object.entries(stage.config).map(([id,rule])=><StageTuningSlider key={stage.style+id} rule={rule}
                value={stage.params?.[id] ?? rule.default} onPreview={value=>stage.preview(id,value)}
                onCommit={value=>void stage.commit(id,value)}/>)}
            <StageRow label="恢复默认参数" direct action={()=>setConfirmReset(resetScope)}/>
            {confirmReset === resetScope && <div data-settings-layout="column" data-settings-style={section}>
                <span data-settings-layout="wrap" data-settings-style={small}>仅恢复当前屏幕和舞台的高级参数，不删除预设。</span>
                <StageRow label="确认恢复" direct action={()=>void stage.call('reset-tuning',{style:stage.style})
                    .then(ok=>{if(ok)setConfirmReset(null);})}/>
                <StageRow label="取消" direct action={()=>setConfirmReset(null)}/>
            </div>}
        </div>}
        <StageRow label="我的预设" detail={stage.selectedPresetName ? (Array.from(stage.selectedPresetName).length > 6 ? Array.from(stage.selectedPresetName).slice(0,6).join("") + "…" : stage.selectedPresetName) : undefined} action={()=>void stage.open('presets')}/>
    </div>;
}
