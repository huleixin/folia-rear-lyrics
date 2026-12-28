// @vitest-environment jsdom
import React, {act} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {semanticControl} from '@/services/settingsSemanticControls';
import {captureSemanticSettings} from '@/services/nativeSettingsSemantic';
import {StageAppearanceTools, StageModePicker, useStageProAppearance} from '@/components/visualizer/StageAppearanceEnhancements';

const mocks = vi.hoisted(()=>({
    document: null as any, rearPatch:vi.fn(), rearProfile: {visual:{randomVisualizer:undefined}} as any,
    workshop:{supportedTargets:['front','rear'],installed:[]} as any, clearWorkshop:vi.fn(),
    frontToggle:vi.fn(), frontPool:vi.fn(), runtimeAction:vi.fn(), openStagePro:vi.fn(), openEntitlements:vi.fn(),
    legacy:vi.fn(), frontRandom:false, packAction:vi.fn(), packState:vi.fn(),
}));
vi.mock('@capacitor/core',async original=>({...await original<any>(),registerPlugin:()=>({inlinePackAction:mocks.packAction,inlinePackState:mocks.packState})}));
vi.mock('@/components/visualizer/registry',()=>({VISUALIZER_REGISTRY:[{mode:'classic'},{mode:'hanabi'}],getVisualizerModeLabel:(mode:string)=>mode}));
vi.mock('@/stores/useRearStageAppearanceStore',()=>({useRearStageAppearanceStore:Object.assign(
    (selector:any)=>selector({profile:mocks.rearProfile, frontSongKey:'song-A'}),{getState:()=>({patch:mocks.rearPatch,profile:mocks.rearProfile,frontSongKey:'song-A'})}
)}));
vi.mock('@/stores/useVisualizerSettingsStore',()=>({useVisualizerSettingsStore:Object.assign(
    (selector:any)=>selector({randomVisualizerModePerSong:mocks.frontRandom,randomVisualizerModes:['classic','hanabi']}),
    {getState:()=>({handleToggleRandomVisualizerModePerSong:mocks.frontToggle,handleSetRandomVisualizerModes:mocks.frontPool})}
)}));
vi.mock('@/services/stageWorkshopBridge',()=>({useWorkshopSnapshot:()=>mocks.workshop,clearWorkshopStage:mocks.clearWorkshop}));
vi.mock('@/services/nativeChrome',()=>({PREHIDE_COMPOSE_CHROME:true,chromeNative:{openStagePro:mocks.openStagePro,openEntitlementsSettings:mocks.openEntitlements}}));
vi.mock('@/services/stageProRuntimeBridge',()=>({runStageProEditorAction:mocks.runtimeAction,stageProRuntime:{runtimeAction:mocks.runtimeAction},useStageProRuntimeDocument:Object.assign(
    (selector:any)=>selector({document:mocks.document}),{getState:()=>({document:mocks.document})}
)}));
vi.mock('@/utils/platform',async original=>({...await original<any>(),isAndroidNativeRuntime:()=>true}));

describe('Stage controls in the original appearance editor',()=>{
    let host: HTMLDivElement;
    let root: Root;
    beforeEach(()=>{
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
        mocks.document=null; mocks.frontRandom=false;mocks.rearProfile={visual:{randomVisualizer:undefined}};
        mocks.workshop={supportedTargets:['front','rear'],installed:[]};mocks.clearWorkshop.mockReset();mocks.clearWorkshop.mockResolvedValue(undefined);
        for(const fn of [mocks.rearPatch,mocks.frontToggle,mocks.frontPool,mocks.runtimeAction,mocks.openStagePro,mocks.openEntitlements,mocks.legacy,mocks.packAction,mocks.packState])fn.mockReset();
        mocks.runtimeAction.mockResolvedValue({revision:1});
        mocks.openStagePro.mockResolvedValue({opened:true});mocks.openEntitlements.mockResolvedValue({opened:true});
        mocks.packAction.mockResolvedValue(undefined);mocks.packState.mockResolvedValue({phase:'ready',resourceBytes:841,installed:false});
        host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);
        if (!('PointerEvent' in window)) vi.stubGlobal('PointerEvent', MouseEvent);
    });
    afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.unstubAllGlobals();});
    function Harness({rear=false}:{rear?:boolean}) {
        const stage=useStageProAppearance(rear?'rear':'front','classic',true,mocks.legacy);
        return React.createElement(React.Fragment, null,
            React.createElement(StageModePicker, {stage, t:(key:string)=>key}),
            React.createElement('button', {onClick:()=>void stage.selectStyle('hanabi')}, '花火'),
            React.createElement(StageAppearanceTools, {stage, previewSlot: React.createElement('div', {'data-ty-editor-stage':'{}'})}), React.createElement('output', null, stage.style));
    }
    const setup=(rear=false)=>act(async()=>root.render(React.createElement(Harness,{rear})));
    const button=(text:string)=>Array.from(host.querySelectorAll('button')).find(el=>el.textContent?.includes(text))!;
    const tap=(text:string)=>act(async()=>button(text).click());
    it('exposes native segment semantics and keeps the style list directly accessible even without Pro',async()=>{
        await setup();
        const segment=host.querySelector('[data-settings-layout=segment]')!;
        expect([...segment.querySelectorAll('button')].map(b=>b.textContent)).toEqual(['手动','随机','智能 Pro']);
        const actions:Record<string,any>={};
        const selected=semanticControl(button('手动'),actions);
        expect(selected.detail).toBe('✓');
        const random=semanticControl(button('随机'),actions);
        await act(async()=>actions['act:'+random.id]({}));
        expect(mocks.frontToggle).toHaveBeenCalledWith(true,{notify:false});
        await tap('花火');
        expect(mocks.legacy).toHaveBeenCalledWith('hanabi');
        expect(mocks.runtimeAction).not.toHaveBeenCalled();
        expect(host.textContent).not.toMatch(/当前配置|选择屏幕|原有舞台设置/);
    });
    it('uses only rear preferences and forwards a native manual selection with the actual track receipt',async()=>{
        mocks.document={entitled:true,installed:true,screens:{front:{configured:true,mode:'random'},rear:{configured:true,mode:'smart'}},
            outputs:{rear:{stage:'classic',status:'matched',trackId:'track-B',epoch:'9',outputSessionId:'rear-playback',generation:7}}};
        await setup(true);
        expect(button('智能').getAttribute('aria-pressed')).toBe('true');
        expect(host.textContent).toContain('已匹配 · classic');
        await tap('花火');
        expect(mocks.runtimeAction).toHaveBeenCalledWith({op:'select-style',screen:'rear',style:'hanabi',
            trackId:'track-B',epoch:'9',outputSessionId:'rear-playback',generation:7});
        expect(mocks.legacy).not.toHaveBeenCalled();
        expect(mocks.frontToggle).not.toHaveBeenCalled();
        expect(host.textContent).toContain('下首继续自动切换');
        await tap('我的预设');
        expect(mocks.openStagePro).toHaveBeenCalledWith({screen:'rear',section:'presets',style:'classic'});
    });
    it.each(['front','rear'] as const)('keeps %s spectrum preferences in the existing Compose settings document',async(screen)=>{
        mocks.document={entitled:true,installed:true,showSwitchAvailable:true,screens:{
            front:{configured:true,mode:'smart',rhythm:true,showSwitch:true},
            rear:{configured:true,mode:'fixed',rhythm:true,showSwitch:true},
        }};
        await setup(screen==='rear');
        const {document:doc,actions}=captureSemanticSettings(host,'stage-appearance','Stage appearance');
        const rhythm=doc.flow.nodes.find(c=>c.kind==='switch' && c.title==='频谱联动')!;
        expect(rhythm.value).toBe('1');
        expect(host.textContent).not.toMatch(/随段落切换|音乐起伏明显时，自动切换舞台/);
        const strengths=host.querySelector('[aria-label="频谱联动强度"]')!;
        expect([...strengths.querySelectorAll('button')].map(b=>[b.textContent,b.getAttribute('aria-pressed')]))
            .toEqual([['柔和','false'],['均衡','true'],['强烈','false']]);
        const strong=doc.flow.nodes.find(c=>c.title==='强烈')!;
        await act(async()=>actions['act:'+strong.id]({text:'',value:0}));
        expect(mocks.runtimeAction).toHaveBeenCalledExactlyOnceWith({op:'configure',screen,spectrumStrength:'strong'});
        mocks.document.screens[screen].spectrumStrength='strong';
        await setup(screen==='rear');
        expect(strengths.querySelector('[aria-label="强烈"]')?.getAttribute('aria-pressed')).toBe('true');
        await act(async()=>actions['set:'+rhythm.id]({text:'0',value:0}));
        expect(mocks.runtimeAction).toHaveBeenLastCalledWith({op:'configure',screen,rhythm:false});
    });
    it('leaves spectrum disabled on upgrade until enabled without resetting the strength',async()=>{
        mocks.document={entitled:true,installed:true,screens:{front:{configured:true,mode:'random',rhythm:false,spectrumStrength:'soft'}}};
        await setup();
        expect(host.querySelector('[aria-label="频谱联动强度"]')).toBeNull();
        const {document:doc,actions}=captureSemanticSettings(host,'stage-appearance','Stage appearance');
        const rhythm=doc.flow.nodes.find(c=>c.kind==='switch' && c.title==='频谱联动')!;
        await act(async()=>actions['set:'+rhythm.id]({text:'1',value:0}));
        expect(mocks.runtimeAction).toHaveBeenCalledExactlyOnceWith({op:'configure',screen:'front',rhythm:true});
        mocks.document.screens.front.rhythm=true;
        await setup();
        expect(host.querySelector('[aria-label="柔和"]')?.getAttribute('aria-pressed')).toBe('true');
    });
    it('does not offer spectrum controls on a rear display method without renderer support',async()=>{
        mocks.document={entitled:true,installed:true,rearNativeModulationSupported:false,
            screens:{rear:{configured:true,mode:'fixed',rhythm:false}}};
        await setup(true);
        expect(host.textContent).toContain('当前背屏显示方式不支持频谱联动');
        expect(host.querySelector('[aria-label="频谱联动"]')?.hasAttribute('disabled')).toBe(true);
        expect(host.querySelector('[aria-label="频谱联动强度"]')).toBeNull();
    });
    it('bridges a single native stage action with a growing title and a trailing fold icon',async()=>{
        mocks.document={entitled:true,installed:true,screens:{front:{configured:true,mode:'fixed',style:'sonnet'}}};
        await setup();
        const capture=()=>captureSemanticSettings(host,'stage-appearance','Stage appearance');
        const first=capture();
        const fold=first.document.flow.nodes.find(n=>n.title==='高级调节')!;
        expect(fold.inputType).toBe('stage-row-collapsed');
        const foldControl=button('高级调节');
        expect(foldControl.getAttribute('aria-expanded')).toBe('false');
        expect(foldControl.querySelector('.lucide-chevron-down')).not.toBeNull();
        expect(foldControl.querySelector('[data-settings-style*="grow"]')).not.toBeNull();
        expect(host.querySelectorAll('[data-ty-editor-stage]')).toHaveLength(0);
        await act(async()=>first.actions['act:'+fold.id]({text:'',value:0}));
        const opened=capture();
        expect(opened.document.flow.nodes.find(n=>n.id===fold.id)?.inputType).toBe('stage-row-expanded');
        expect(foldControl.querySelector('.lucide-chevron-up')).not.toBeNull();
        expect(opened.document.flow.nodes.filter(n=>n.inputType==='editor-stage')).toHaveLength(1);
        expect(button('恢复默认参数').querySelector('svg')).toBeNull();
        await tap('恢复默认参数');
        expect(host.textContent).toContain('仅恢复当前屏幕和舞台的高级参数');
        await tap('确认恢复');
        expect(mocks.runtimeAction).toHaveBeenCalledWith({op:'reset-tuning',screen:'front',style:'sonnet'});
        expect(button('我的预设').querySelector('.lucide-chevron-right')).not.toBeNull();
    });
    it('keeps rear free random isolated from front prefs',async()=>{
        await setup(true);
        await tap('随机');
        expect(mocks.rearPatch).toHaveBeenCalledWith({randomVisualizer:expect.objectContaining({enabled:true,initialSongKey:'song-A'})});
        expect(mocks.frontToggle).not.toHaveBeenCalled();
    });
    it('actually saves native rear random choices independently, including an extension-only inverse and temporary fallback',async()=>{
        const ext='ext:tingyu.cinerama',future='ext:local.future',frontOnly='ext:local.phone',unavailable='ext:local.invalid';
        const entry=(id:string,front:boolean,rear:boolean)=>({available:front||rear,manifest:{id,name:id,targets:['front','rear']},availability:{front:{canUse:front},rear:{canUse:rear}}});
        mocks.workshop.installed=[entry(ext,true,true),entry(future,false,true),entry(frontOnly,true,false),entry(unavailable,false,false)];
        mocks.rearProfile.visual.randomVisualizer={enabled:true,modes:['classic','hanabi'],seed:'rear-own',initialSongKey:'song-A'};
        await setup(true);
        const select=()=>{const capture=captureSemanticSettings(host,'rear-appearance','Rear');return {capture,row:capture.document.flow.nodes.find(c=>c.kind==='multiSelect'&&c.title==='参与随机的舞台')!};};
        const first=select();
        expect(first.row.options?.map(o=>o.value)).toEqual(['classic','hanabi',ext,future]);
        expect(JSON.parse(first.row.value!)).toEqual(['classic','hanabi']);
        // Invert the existing builtin-only list. No permanent builtin is added to the visible pool.
        await act(async()=>first.capture.actions['act:'+first.row.id]({text:JSON.stringify([ext,future]),value:0}));
        const saved=mocks.rearPatch.mock.lastCall![0].randomVisualizer;
        expect(saved).toMatchObject({enabled:true,modes:['classic','hanabi'],workshopExtensionIds:[ext,future],workshopOnly:true});
        expect(mocks.frontPool).not.toHaveBeenCalled();
        mocks.rearProfile.visual.randomVisualizer=saved;await setup(true);
        expect(JSON.parse(select().row.value!)).toEqual([ext,future]);
        mocks.workshop.installed=[];await setup(true);
        expect(JSON.parse(select().row.value!)).toEqual([]);
        expect(host.textContent).toContain('原勾选已保留');
        mocks.workshop.installed=[entry(ext,true,true),entry(future,false,true)];await setup(true);
        expect(JSON.parse(select().row.value!)).toEqual([ext,future]);
        const restored=select();
        await act(async()=>restored.capture.actions['act:'+restored.row.id]({text:JSON.stringify(['classic','hanabi',ext,future]),value:0}));
        expect(mocks.rearPatch.mock.lastCall![0].randomVisualizer).toMatchObject({workshopDefaultAll:true,workshopOnly:false,workshopExtensionIds:[]});
        expect(mocks.frontPool).not.toHaveBeenCalled();
    });
    it('offers 841 byte download in place and waits for the explicit click',async()=>{
        mocks.document={entitled:true,installed:false};
        await setup();
        await tap('智能');
        expect(mocks.packAction.mock.calls).toEqual([[{op:'refresh'}]]);
        expect(button('841 B')).toBeDefined();
        expect(mocks.openStagePro).not.toHaveBeenCalled();
        expect(mocks.openEntitlements).not.toHaveBeenCalled();
        await tap('841 B');
        expect(mocks.packAction).toHaveBeenLastCalledWith({op:'download'});
    });
    it('switches to fixed using the stage visible at the time and does not hide ordinary styles',async()=>{
        mocks.document={entitled:true,installed:true,screens:{front:{configured:true,mode:'smart'}},
            outputs:{front:{stage:'hanabi',status:'fallback'}}};
        await setup();
        await tap('手动');
        expect(mocks.runtimeAction).toHaveBeenCalledWith({op:'configure',screen:'front',mode:'fixed',style:'hanabi'});
        expect(mocks.legacy).toHaveBeenCalledWith('hanabi');
        expect(button('花火')).toBeDefined();
    });
});
