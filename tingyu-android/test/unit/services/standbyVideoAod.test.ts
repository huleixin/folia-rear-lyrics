import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {describe,expect,it,vi} from 'vitest';
import {singleAnimation} from '../../../theme-stage/standbyAnimation';

function fixture(loop:boolean){
    const frames=new Map<number,()=>void>();
    let id=0;
    const drawImage=vi.fn();
    const root={clientWidth:976,clientHeight:596,append:vi.fn(),prepend:vi.fn(),style:{cssText:''}};
    const node=()=>({style:{},remove:vi.fn(),removeAttribute:vi.fn()});
    const video={
        ...node(),currentTime:0,readyState:2,videoWidth:976,videoHeight:596,
        play:vi.fn().mockResolvedValue(undefined),pause:vi.fn(),load:vi.fn(),
        requestVideoFrameCallback:(callback:()=>void)=>{frames.set(++id,callback);return id;},
        cancelVideoFrameCallback:(key:number)=>frames.delete(key),
    };
    const window:Record<string,any>={devicePixelRatio:1};
    runInNewContext(readFileSync('android/app/src/main/assets/standby/surface.js','utf8'),{
        window,ResizeObserver:class{observe(){}disconnect(){}},
        document:{createElement:(tag:string)=>tag==='video'?video:tag==='canvas'
            ?{...node(),getContext:()=>({drawImage})}:node()},
    });
    const ready=vi.fn(),failed=vi.fn();
    const surface=new window.StandbySurface(root,{kind:'video',width:976,height:596,zoom:1,x:.5,y:.5,loop},'first.jpg',false,ready);
    function advance(time:number){
        video.currentTime=time;
        for(const [key,callback] of [...frames]){frames.delete(key);callback();}
    }
    return {surface,video,frames,drawImage,ready,failed,advance,root};
}

describe('theme standby playback',()=>{
    it('shows the poster and stops decoder callbacks in AOD, then resumes on the bright surface',()=>{
        const {surface,video,frames,drawImage,ready,advance,root}=fixture(true);
        surface.play('clip.mp4');
        advance(.2);
        expect(root.prepend).toHaveBeenCalledWith(video);
        expect(video).toMatchObject({muted:true,loop:true,src:'clip.mp4'});
        expect(ready).toHaveBeenCalledTimes(1);
        surface.setPlayback(true,true);
        expect(video.pause).toHaveBeenCalledOnce();
        expect(surface.motion.hidden).toBe(true);
        expect(frames.size).toBe(0);
        advance(.5);
        expect(drawImage).toHaveBeenCalledOnce();
        surface.setPlayback(false,true);
        advance(.7);
        expect(video.play).toHaveBeenCalledTimes(2);
        expect(surface.motion.hidden).toBe(false);
        expect(drawImage).toHaveBeenCalledTimes(3);
        surface.destroy();
        expect(frames.size).toBe(0);
    });

    it('ends once, reveals the saved poster and leaves no callback loop',()=>{
        const {surface,video,frames,advance}=fixture(false);
        surface.play('clip.mp4');
        advance(.5);
        (video as any).onended();
        expect(video).toMatchObject({loop:false});
        expect(surface.motion.hidden).toBe(true);
        expect(frames.size).toBe(0);
    });

    it('reports autoplay refusal so the theme can request a native image rendition',async()=>{
        const {surface,video,frames,failed}=fixture(true);
        video.play.mockRejectedValueOnce(new DOMException('host policy','NotAllowedError'));
        surface.play('clip.mp4','video',failed);
        await Promise.resolve();
        expect(failed).toHaveBeenCalledWith('NotAllowedError');
        expect(surface.motion).toBeNull();
        expect(frames.size).toBe(0);
    });

    it('removes the normalised GIF repeat extension without changing its image data',()=>{
        const header=[...Buffer.from('GIF89a'),1,0,1,0,0,0,0];
        const repeat=[0x21,255,11,...Buffer.from('NETSCAPE2.0'),3,1,0,0,0];
        const image=[0x2c,0,0,0,0,1,0,1,0,0,2,2,0x44,1,0,0x3b];
        const bytes=Uint8Array.from([...header,...repeat,...image]);
        expect(new Uint8Array(singleAnimation(bytes.buffer,'image/gif'))).toEqual(Uint8Array.from([...header,...image]));
    });

    it('sets WebP to one presentation and preserves the animation frame payload',()=>{
        const bytes=Uint8Array.from([...Buffer.from('RIFF'),22,0,0,0,...Buffer.from('WEBPANIM'),6,0,0,0,7,6,5,4,0,0]);
        const expected=bytes.slice();expected[24]=1;
        expect(new Uint8Array(singleAnimation(bytes.buffer,'image/webp'))).toEqual(expected);
    });
});
