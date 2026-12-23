import {beforeEach,it,expect,vi} from 'vitest';
import type {ObsBrowserSourceConfig} from '@/types/obsBrowserSource';
import {resolveRearStageConfig,validateRearAppearance} from '@/services/rearStageAppearance';
import {compressConfig,decompressConfig} from '@/utils/appearanceCodec';
const storage=vi.hoisted(()=>new Map<string,any>());
vi.mock('@/services/appDatabase',()=>({appDatabase:{appearance_profiles:{get:async(id:string)=>storage.get(id),put:async(value:any)=>{storage.set(value.id,structuredClone(value));}}}}));
const front=()=>({activePlaybackContext:'main',playbackSongKey:'qq:B',playbackSessionId:'n1',song:{id:'B',name:'B'},lyrics:{lines:[{fullText:'B'}]},hasTrack:true,seed:123,theme:{name:'Front',backgroundColor:'#123456',primaryColor:'#fff',secondaryColor:'#ccc',accentColor:'#00cc99',fontStyle:'sans',animationIntensity:'normal'},isDaylight:false,visualizerMode:'claddagh',visualizerTunings:{claddagh:{radiusScale:1}},background:{mode:'monet',customImage:{id:'image',name:'kept',url:'data:image/png;base64,front'}},lyricsFontScale:1,staticMode:false}) as unknown as ObsBrowserSourceConfig;
beforeEach(()=>{storage.clear();vi.resetModules();});
it('defaults to following front without changing the live config or song',async()=>{
    const {useRearStageAppearanceStore:s}=await import('@/stores/useRearStageAppearanceStore');await s.getState().initialize();
    const f=front();expect(resolveRearStageConfig(f,s.getState())).toBe(f);expect(s.getState().mode).toBe('follow');
});
it('first independent switch copies visuals/font bytes; front edits and clearing assets cannot mutate rear',async()=>{
    const {useRearStageAppearanceStore:s}=await import('@/stores/useRearStageAppearanceStore');const f=front();
    s.getState().observeFront(f,{id:'font',family:'uploaded',url:'data:font/ttf;base64,kept'});await s.getState().setMode('independent');
    f.theme.primaryColor='#111';f.background!.customImage=null;
    expect(s.getState().profile!.visual.theme.primaryColor).toBe('#fff');expect(s.getState().profile!.visual.background!.customImage!.id).toBe('image');expect(s.getState().profile!.font?.url).toContain('kept');
    s.getState().patch({lyricsFontScale:1.5});expect(f.lyricsFontScale).toBe(1);
    const resolved=resolveRearStageConfig({...f,playbackSongKey:'qq:C',seed:999},s.getState());
    expect(resolved.lyricsFontScale).toBe(1.5);expect(resolved.playbackSongKey).toBe('qq:C');expect(resolved.seed).toBe(999);expect(resolved.lyrics).toBe(f.lyrics);
});
it('follow / independent / restart preserves the independent profile and shares it across backends',async()=>{
    let {useRearStageAppearanceStore:s}=await import('@/stores/useRearStageAppearanceStore');s.getState().observeFront(front(),null);await s.getState().setMode('independent');s.getState().patch({visualizerMode:'monet'});
    await s.getState().setMode('follow');expect(s.getState().profile!.visual.visualizerMode).toBe('monet');
    const changed=front();changed.visualizerMode='classic';s.getState().observeFront(changed,null);expect(resolveRearStageConfig(changed,s.getState()).visualizerMode).toBe('classic');
    await s.getState().setMode('independent');vi.resetModules();({useRearStageAppearanceStore:s}=await import('@/stores/useRearStageAppearanceStore'));await s.getState().initialize();
    expect(s.getState().mode).toBe('independent');expect(s.getState().profile!.visual.visualizerMode).toBe('monet');expect([...storage.keys()]).toEqual(['rear-stage']);
});
it('shortcode roundtrip includes rear visuals and strips imported playback fields',async()=>{
    const {useRearStageAppearanceStore:s,exportRearAppearance}=await import('@/stores/useRearStageAppearanceStore');s.getState().observeFront(front(),null);await s.getState().setMode('independent');
    const data=decompressConfig(compressConfig({rearStageAppearance:exportRearAppearance()}));expect(data.rearStageAppearance.mode).toBe('independent');
    data.rearStageAppearance.profile.visual.playbackSongKey='wrong';data.rearStageAppearance.profile.visual.lyrics={lines:[]};
    await s.getState().restore(data.rearStageAppearance);expect(resolveRearStageConfig(front(),s.getState()).playbackSongKey).toBe('qq:B');expect(s.getState().profile!.visual).not.toHaveProperty('lyrics');
    expect(()=>validateRearAppearance({version:1,mode:'independent',profile:null})).toThrow();
});
it('existing editor callbacks write only the rear profile including tuning, background and subtitles',async()=>{
    const {useRearStageAppearanceStore:s}=await import('@/stores/useRearStageAppearanceStore');s.getState().observeFront(front(),null);await s.getState().setMode('independent');
    const {rearStageEditorProps}=await import('@/components/modal/settings/rearStageEditorProps');const props=rearStageEditorProps(s.getState().profile!.visual,()=>{});
    props.onFontScaleChange(1.7);props.onCladdaghTuningChange!({radiusScale:1.2} as any);props.onSubtitleFontFamilyChange!('RearSubtitle');props.backgroundActions!.common!.onOpacityChange!(.4);
    expect(s.getState().profile!.visual.lyricsFontScale).toBe(1.7);expect(s.getState().profile!.visual.subtitleTheme!.fontFamily).toBe('RearSubtitle');expect(s.getState().profile!.visual.background!.common!.opacity).toBe(.4);expect(front().lyricsFontScale).toBe(1);
});
it('Nebbia and Machi controls persist independently and reset only their own rear tuning',async()=>{
    const {useRearStageAppearanceStore:s}=await import('@/stores/useRearStageAppearanceStore');
    const f=front();s.getState().observeFront(f,null);await s.getState().setMode('independent');
    const {rearStageEditorProps}=await import('@/components/modal/settings/rearStageEditorProps');
    const props=rearStageEditorProps(s.getState().profile!.visual,()=>{});
    props.onNebbiaTuningChange!({behind:'aquarium',strokeWidth:.08});props.onMachiTuningChange!({scene:'station'});
    props.onVisualizerModeChange!('nebbia');
    expect(s.getState().profile!.visual.visualizerTunings!.nebbia!.behind).toBe('aquarium');
    expect(s.getState().profile!.visual.visualizerTunings!.machi!.scene).toBe('station');
    expect(resolveRearStageConfig(f,s.getState()).visualizerMode).toBe('nebbia');
    expect(f.visualizerTunings).not.toHaveProperty('nebbia');expect(f.visualizerMode).toBe('claddagh');
    props.onResetNebbiaTuning!();
    expect(s.getState().profile!.visual.visualizerTunings).not.toHaveProperty('nebbia');
    expect(s.getState().profile!.visual.visualizerTunings!.machi!.scene).toBe('station');
    props.onResetMachiTuning!();
    expect(s.getState().profile!.visual.visualizerTunings).not.toHaveProperty('machi');
});
it('rear light/dark palettes remain independent and survive a follow roundtrip',async()=>{
    const {useRearStageAppearanceStore:s}=await import('@/stores/useRearStageAppearanceStore');s.getState().observeFront(front(),null);await s.getState().setMode('independent');
    const base=front().theme;s.getState().patch({},undefined,{light:{...base,name:'Rear day'},dark:{...base,name:'Rear night'}});
    expect(s.getState().profile!.visual.theme.name).toBe('Rear night');s.getState().patch({isDaylight:true});expect(s.getState().profile!.visual.theme.name).toBe('Rear day');
    await s.getState().setMode('follow');await s.getState().setMode('independent');expect(s.getState().profile!.visual.theme.name).toBe('Rear day');
});

it('roundtrips independent random rules through the existing rear appearance shortcode',async()=>{
    const {useRearStageAppearanceStore:s,exportRearAppearance}=await import('@/stores/useRearStageAppearanceStore');
    s.getState().observeFront(front(),null);await s.getState().setMode('independent');
    s.getState().patch({randomVisualizer:{enabled:true,modes:['classic','hanabi'],seed:'rear-session',initialSongKey:'qq:B'}});
    const backup=decompressConfig(compressConfig({rearStageAppearance:exportRearAppearance()}));
    await s.getState().restore(backup.rearStageAppearance);
    expect(s.getState().profile!.visual.randomVisualizer).toEqual({enabled:true,modes:['classic','hanabi'],seed:'rear-session',initialSongKey:'qq:B'});
});


it('binds all Tune controls to the independent rear profile and renders updated same-song tuning',async()=>{
    let {useRearStageAppearanceStore:s}=await import('@/stores/useRearStageAppearanceStore');
    const {rearStageEditorProps}=await import('@/components/modal/settings/rearStageEditorProps');
    const {applyVisualizerTuning}=await import('@/components/visualizer/tuningRegistry');
    const f=front();f.visualizerMode='tune';
    const original={character:'deepseek',scene:'flight',keywordColors:true} as const;
    f.visualizerTunings={...f.visualizerTunings,tune:original};
    s.getState().observeFront(f,null);await s.getState().setMode('independent');
    const props=rearStageEditorProps(s.getState().profile!.visual,()=>{});
    expect(props.tuneTuning).toEqual(original);
    props.onTuneTuningChange!({character:'folia'});
    props.onTuneTuningChange!({scene:'snow'});
    props.onTuneTuningChange!({keywordColors:false});
    const expected={character:'folia',scene:'snow',keywordColors:false};
    const resolved=resolveRearStageConfig(f,s.getState());
    expect(resolved.playbackSongKey).toBe(f.playbackSongKey);
    expect(applyVisualizerTuning('tune',{} as never,resolved.visualizerTunings)).toMatchObject({tuneTuning:expected});
    expect(f.visualizerTunings.tune).toEqual(original);
    await s.getState().setMode('follow');
    props.onTuneTuningChange!({scene:'room'}); // Late callbacks cannot update a followed profile.
    expect(resolveRearStageConfig(f,s.getState())).toBe(f);
    await s.getState().setMode('independent');
    vi.resetModules();({useRearStageAppearanceStore:s}=await import('@/stores/useRearStageAppearanceStore'));await s.getState().initialize();
    expect(s.getState().profile!.visual.visualizerTunings!.tune).toEqual(expected);
    const reloadedEditor=(await import('@/components/modal/settings/rearStageEditorProps')).rearStageEditorProps;
    reloadedEditor(s.getState().profile!.visual,()=>{}).onResetTuneTuning!();
    expect(resolveRearStageConfig(f,s.getState()).visualizerTunings?.tune).toEqual({character:'original',scene:'auto',keywordColors:true});
    expect(resolveRearStageConfig(f,s.getState()).visualizerTunings?.claddagh).toEqual(f.visualizerTunings.claddagh);
    const closingEditor=reloadedEditor(s.getState().profile!.visual,()=>{});
    await s.getState().restore({version:1,mode:'follow',profile:null});
    expect(()=>closingEditor.onTuneTuningChange!({scene:'room'})).not.toThrow();
    expect(()=>closingEditor.onResetTuneTuning!()).not.toThrow();
    expect(s.getState().profile).toBeNull();
});

it('isolates default and malformed Tune profiles instead of inheriting front-only Tune values',()=>{
    const f=front();f.visualizerTunings={tune:{character:'folia',scene:'snow',keywordColors:false}};
    const old=front();delete old.visualizerTunings;
    const profile=validateRearAppearance({version:1,mode:'independent',profile:{visual:old,font:null}});
    expect(resolveRearStageConfig(f,profile).visualizerTunings?.tune).toEqual({character:'original',scene:'auto',keywordColors:true});
    old.visualizerTunings={tune:{character:'invalid',scene:'invalid',keywordColors:false}} as never;
    const migrated=validateRearAppearance({version:1,mode:'independent',profile:{visual:old,font:null}});
    expect(resolveRearStageConfig(f,migrated).visualizerTunings?.tune).toEqual({character:'original',scene:'auto',keywordColors:false});
});


it('roundtrips every Tune character and scene, toggle, and the next-scene control sequence',async()=>{
    const {useRearStageAppearanceStore:s}=await import('@/stores/useRearStageAppearanceStore');
    const {rearStageEditorProps}=await import('@/components/modal/settings/rearStageEditorProps');
    const {characters,sceneChoices,nextScene}=await import('@/components/visualizer/tune/types');
    const f=front();f.visualizerMode='tune';s.getState().observeFront(f,null);await s.getState().setMode('independent');
    const editor=()=>rearStageEditorProps(s.getState().profile!.visual,()=>{});
    const effective=()=>resolveRearStageConfig(f,s.getState()).visualizerTunings!.tune!;
    for(const character of characters){
        editor().onTuneTuningChange!({character});
        expect(effective().character).toBe(character);
    }
    for(const scene of sceneChoices){
        editor().onTuneTuningChange!({scene});
        expect(effective().scene).toBe(scene);
    }
    for(const keywordColors of [false,true]){
        editor().onTuneTuningChange!({keywordColors});
        expect(effective().keywordColors).toBe(keywordColors);
    }
    // Same math and partial update as TuneSettingsPanel's "switch scene" button.
    const next=(shown:number|null)=>editor().onTuneTuningChange!({scene:nextScene(editor().tuneTuning!.scene,shown)});
    next(null);expect(effective().scene).toBe('auto'); // Last fixed scene wraps to auto.
    next(null);expect(effective().scene).toBe('flight'); // Auto without a ready preview takes the first scene.
    editor().onTuneTuningChange!({scene:'auto'});
    next(2);expect(effective().scene).toBe('snow'); // Auto showing the room continues from that scene.
    await s.getState().setMode('follow');
    await s.getState().setMode('independent');
    expect(storage.get('rear-stage').data.profile.visual.visualizerTunings.tune).toEqual(effective());
});

it('keeps legacy Machi camera settings with gravity off by default, and isolates independent rear tuning',async()=>{
    const {useRearStageAppearanceStore:s}=await import('@/stores/useRearStageAppearanceStore');
    const {rearStageEditorProps}=await import('@/components/modal/settings/rearStageEditorProps');
    const {DEFAULT_MACHI_TUNING}=await import('@/components/visualizer/machi/types');
    const f=front();f.visualizerTunings={...f.visualizerTunings,machi:{...DEFAULT_MACHI_TUNING,scene:'station',camera:'custom',views:{...DEFAULT_MACHI_TUNING.views,station:{azimuth:12,elevation:3,zoom:1.2,panX:.5,panZ:.2}}}};
    const legacy=JSON.parse(JSON.stringify(f));
    delete legacy.visualizerTunings.machi.parallaxEnabled;
    delete legacy.visualizerTunings.machi.parallaxStrength;
    const data=validateRearAppearance({version:1,mode:'independent',profile:{visual:legacy,font:null}});
    expect(data.profile!.visual.visualizerTunings!.machi).toMatchObject({scene:'station',camera:'custom',views:f.visualizerTunings.machi!.views,parallaxEnabled:false,parallaxStrength:.5});
    await s.getState().restore(data);
    const props=rearStageEditorProps(s.getState().profile!.visual,()=>{});
    props.onMachiTuningChange!({parallaxEnabled:true,parallaxStrength:.7,motion:true});
    expect(resolveRearStageConfig(f,s.getState()).visualizerTunings?.machi).toMatchObject({parallaxEnabled:true,parallaxStrength:.7,motion:true});
    expect(f.visualizerTunings.machi!.parallaxEnabled).toBe(false);
    await s.getState().setMode('follow');
    props.onMachiTuningChange!({parallaxStrength:1}); // late editor result must not mutate saved independent profile
    expect(resolveRearStageConfig(f,s.getState())).toBe(f);
    await s.getState().setMode('independent');
    expect(resolveRearStageConfig(f,s.getState()).visualizerTunings?.machi?.parallaxStrength).toBe(.7);
    await s.getState().restore({version:1,mode:'follow',profile:null});
    expect(()=>props.onMachiTuningChange!({motion:false})).not.toThrow();
    expect(()=>props.onResetMachiTuning!()).not.toThrow();
    expect(s.getState().profile).toBeNull();
});

it('merges camera fields from stale view maps without replacing other scenes, and ignores unknown fields',async()=>{
    const {mergeRearMachiEditorPatch,configuredRearMachiScene}=await import('@/services/rearStageAppearance');
    const {DEFAULT_MACHI_TUNING}=await import('@/components/visualizer/machi/types');
    const before=DEFAULT_MACHI_TUNING;
    const latest={...before,views:{...before.views,station:{...before.views.station,zoom:1.5},kowloon:{...before.views.kowloon,panX:1}}};
    const result=mergeRearMachiEditorPatch(before,latest,{views:{...before.views,konbini:{...before.views.konbini,azimuth:20}}});
    expect(result.views.konbini.azimuth).toBe(20);
    expect(result.views.station.zoom).toBe(1.5);
    expect(result.views.kowloon.panX).toBe(1);
    expect(mergeRearMachiEditorPatch(before,latest,{unknown:'bad'} as never)).not.toHaveProperty('unknown');
    expect(configuredRearMachiScene({scene:'station'},null)).toBe('station');
    expect(configuredRearMachiScene({scene:'auto'},null)).toBeNull();
    expect(configuredRearMachiScene({scene:'auto'},123)).toMatch(/^(konbini|station|kowloon)$/);
});
it('publishes live rear preview and calibration without saving, commits and reloads the edited scene, and rejects stale callbacks after profile transitions',async()=>{
    let {useRearStageAppearanceStore:s,exportRearAppearance}=await import('@/stores/useRearStageAppearanceStore');
    const {rearStageEditorProps}=await import('@/components/modal/settings/rearStageEditorProps');
    const {applyRearMachiLiveConfig}=await import('@/services/rearStageAppearance');
    const {DEFAULT_MACHI_TUNING}=await import('@/components/visualizer/machi/types');
    const f=front();f.visualizerMode='machi';f.visualizerTunings={...f.visualizerTunings,machi:{...DEFAULT_MACHI_TUNING,parallaxEnabled:true,scene:'auto',camera:'custom'}};
    s.getState().observeFront(f,null);await s.getState().setMode('independent');
    const props=rearStageEditorProps(s.getState().profile!.visual,()=>{});
    expect(props.machiRearScene).not.toBeNull();
    const scene=props.machiRearScene!;
    const baseline=s.getState().profile!.visual.visualizerTunings!.machi!;
    const patch={views:{...baseline.views,[scene]:{...baseline.views[scene],azimuth:22,zoom:1.3}}};
    props.onMachiRearPreview!(patch);
    expect(s.getState().machiPreview?.views[scene].azimuth).toBe(22);
    expect(s.getState().profile!.visual.visualizerTunings!.machi!.views[scene].azimuth).toBe(0);
    expect(storage.get('rear-stage').data.profile.visual.visualizerTunings.machi.views[scene].azimuth).toBe(0);
    props.onMachiRearRecalibrate!();
    const token=s.getState().machiCalibrationRequest;
    expect(token).toBeGreaterThan(0);
    const live=applyRearMachiLiveConfig(resolveRearStageConfig(f,s.getState()),'independent',s.getState().machiPreview,token);
    expect(live.visualizerTunings?.machi?.views[scene].azimuth).toBe(22);
    expect(live.rearMachiCalibrationRequest).toBe(token);
    expect(applyRearMachiLiveConfig(f,'follow',s.getState().machiPreview,token)).toBe(f);
    expect(exportRearAppearance()).not.toHaveProperty('machiCalibrationRequest');
    expect(exportRearAppearance()).not.toHaveProperty('machiPreview');
    props.onMachiTuningChange!(patch);
    expect(s.getState().machiPreview).toBeUndefined();
    expect(resolveRearStageConfig(f,s.getState()).visualizerTunings?.machi?.views[scene].azimuth).toBe(22);
    expect(f.visualizerTunings.machi!.views[scene].azimuth).toBe(0);
    await s.getState().setMode('follow');await s.getState().setMode('independent');
    props.onMachiRearPreview!({motion:true});props.onMachiTuningChange!({motion:true});props.onMachiRearRecalibrate!();
    expect(s.getState().machiPreview).toBeUndefined();
    expect(s.getState().machiCalibrationRequest).toBeUndefined();
    expect(s.getState().profile!.visual.visualizerTunings!.machi!.motion).toBe(false);
    vi.resetModules();({useRearStageAppearanceStore:s,exportRearAppearance}=await import('@/stores/useRearStageAppearanceStore'));await s.getState().initialize();
    expect(s.getState().profile!.visual.visualizerTunings!.machi!.views[scene]).toMatchObject({azimuth:22,zoom:1.3});
    expect(s.getState().machiPreview).toBeUndefined();
    expect(s.getState().machiCalibrationRequest).toBeUndefined();
});
