import { describe,it,expect } from 'vitest';
import { thirdBatchBackdrop } from '@/components/visualizer/workshop/thirdBatch/backdropPolicy';

const foregrounds=['ext:tingyu.lizi-665-color-gazette','ext:tingyu.lizi-663-spring-verse','ext:tingyu.lizi-664-deep-specimen'];
describe('third batch independent background ownership',()=>{
    for(const id of foregrounds) {
        it(id+' renders a real selected background on front, preview or theme',()=>{
            for(const target of ['front','rear'] as const)
                for(const mode of ['latent','common','monet','nomand','sora','url'] as const)
                    expect(thirdBatchBackdrop(id,target,false,{mode})).toEqual({render:true,transparent:true,transparentRoot:false});
        });
        it(id+' inherits the outer rear wallpaper without duplication',()=>{
            expect(thirdBatchBackdrop(id,'rear',false,{mode:'latent',transparent:true})).toEqual({render:false,transparent:true,transparentRoot:true});
            expect(thirdBatchBackdrop(id,'front',false,{mode:'latent',transparent:true})).toEqual({render:false,transparent:true,transparentRoot:true});
        });
        it(id+' retains a genuine theme fallback unless explicitly transparent',()=>{
            expect(thirdBatchBackdrop(id,'front',false)).toEqual({render:false,transparent:false,transparentRoot:false});
            expect(thirdBatchBackdrop(id,'rear',true,{mode:null})).toEqual({render:false,transparent:true,transparentRoot:true});
            expect(thirdBatchBackdrop(id,'front',true,{mode:'latent'})).toEqual({render:true,transparent:true,transparentRoot:false});
        });
    }
    it('does not change the existing opaque artwork or transparency rules of previous stages',()=>{
        for(const id of ['ext:tingyu.cinerama','ext:tingyu.huayu','ext:tingyu.wave-light','ext:tingyu.visualizer-jump','ext:tingyu.zhaixing','ext:tingyu.cocteau-dreams','ext:tingyu.letterpress','ext:tingyu.stellar-stub','ext:tingyu.sandglint']) {
            expect(thirdBatchBackdrop(id,'rear',false,{mode:'latent',transparent:true})).toEqual({render:false,transparent:false,transparentRoot:false});
            expect(thirdBatchBackdrop(id,'front',false,{mode:'latent'})).toEqual({render:false,transparent:false,transparentRoot:false});
            expect(thirdBatchBackdrop(id,'front',false,{mode:'latent',transparent:true})).toEqual({render:false,transparent:true,transparentRoot:true});
            expect(thirdBatchBackdrop(id,'rear',true,{mode:'latent'})).toEqual({render:false,transparent:true,transparentRoot:true});
        }
    });
});
