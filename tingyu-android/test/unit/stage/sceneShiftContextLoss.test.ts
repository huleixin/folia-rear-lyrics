// @vitest-environment jsdom
import {expect,it,vi} from 'vitest';
import {createSceneShiftAdapter} from '@/components/visualizer/workshop/SceneShiftRenderer.mjs';
it('never emits a Scene Shift render receipt when the Canvas2D graphics context is lost',()=>{
    const context={isContextLost:()=>true};
    const stub=vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation((()=>context) as unknown as typeof HTMLCanvasElement.prototype.getContext);
    try{
        const canvas=document.createElement('canvas');
        const adapter=createSceneShiftAdapter(canvas);
        expect(()=>adapter.render({lyrics:[],duration:263,width:376,height:818,density:2,accent:'#c7362f',fontStack:'sans-serif',fontWeight:800,
            lyricsScale:1,showText:true,transparent:false,locale:'en',wordColorOf:null,wordColorsKey:'',settings:{},time:185,still:false,staticLineIndex:-1}))
            .toThrow('scene-shift-context-lost');
    }finally{stub.mockRestore();}
});
it('uses standard alpha composition only when requested by the trusted host',()=>{
    const context={isContextLost:()=>false};
    const stub=vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation((()=>context) as unknown as typeof HTMLCanvasElement.prototype.getContext);
    try{
        createSceneShiftAdapter(document.createElement('canvas'),()=>{},{composited:true});
        expect(stub.mock.calls[0]).toEqual(['2d',{alpha:true,desynchronized:false}]);
        stub.mockClear();
        createSceneShiftAdapter(document.createElement('canvas'));
        expect(stub.mock.calls[0]).toEqual(['2d',{alpha:true,desynchronized:true}]);
    }finally{stub.mockRestore();}
});
