// @vitest-environment jsdom
import {describe,expect,it} from 'vitest';
import {hasDrawableEditorStage} from '../../../src/components/visualizer/editorStageDrawable';

const exact={id:'ext:cloudy.huanjing',versionCode:2};
const dimensions=(el:HTMLElement,width=374,height=816)=>Object.defineProperties(el,{clientWidth:{value:width,configurable:true},clientHeight:{value:height,configurable:true}});
const host=()=>{const el=document.createElement('div');dimensions(el);return el;};
const workshopCanvas=(id=exact.id,version=2,presented=true)=>{
    const c=document.createElement('canvas');c.width=748;c.height=1632;dimensions(c);
    c.dataset.workshopStage=id;c.dataset.workshopVersion=String(version);if(presented)c.dataset.workshopLine='0';return c;
};

describe('stage editor renderer-specific draw fence',()=>{
    it('accepts the exact presented installed Scene canvas even with a Hanabi fallback',()=>{
        const node=host();node.append(workshopCanvas());
        expect(node.querySelector('.z-10 > canvas')).toBeNull();
        expect(hasDrawableEditorStage(node,'hanabi',exact)).toBe(true);
        expect(hasDrawableEditorStage(node,'classic',exact)).toBe(true);
    });
    it('does not accept a stale version, different stage, or mere DOM mount',()=>{
        const node=host();node.append(workshopCanvas(exact.id,1),workshopCanvas('ext:other.stage'),workshopCanvas(exact.id,2,false));
        expect(hasDrawableEditorStage(node,'hanabi',exact)).toBe(false);
        const c=workshopCanvas();node.append(c);c.dataset.workshopLine='-1'; // actual prelude/no-lyric render receipt
        expect(hasDrawableEditorStage(node,'hanabi',exact)).toBe(true);
    });
    it('rejects zero-sized editor, decoded canvas or hidden/unmeasured canvas',()=>{
        const node=host(),c=workshopCanvas();node.append(c);
        dimensions(node,0,816);expect(hasDrawableEditorStage(node,'hanabi',exact)).toBe(false);
        dimensions(node);c.width=0;expect(hasDrawableEditorStage(node,'hanabi',exact)).toBe(false);
        c.width=748;dimensions(c,0,816);expect(hasDrawableEditorStage(node,'hanabi',exact)).toBe(false);
    });
    it('preserves the built-in Hanabi Pixi fence and other built-in layout checks',()=>{
        const node=host();node.append(workshopCanvas());
        expect(hasDrawableEditorStage(node,'hanabi',null)).toBe(false);
        expect(hasDrawableEditorStage(node,'classic',null)).toBe(true);
        const pixi=document.createElement('div');pixi.className='z-10';pixi.append(document.createElement('canvas'));node.append(pixi);
        expect(hasDrawableEditorStage(node,'hanabi',null)).toBe(true);
        expect(hasDrawableEditorStage(node,'hanabi',exact)).toBe(true);
        dimensions(node,374,0);expect(hasDrawableEditorStage(node,'hanabi',null)).toBe(false);
    });
});
