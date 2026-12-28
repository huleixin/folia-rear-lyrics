import type {ReviewedHost} from './hostBridge';
// Literal local imports only: resource IDs cannot become an import URL.
const loaders={
 'ext:tingyu.cinerama':()=>import('./compiled/cinerama.mjs'),
 'ext:tingyu.huayu':()=>import('./compiled/huayu.mjs'),
 'ext:tingyu.wave-light':()=>import('./compiled/wave-light.mjs'),
 'ext:tingyu.visualizer-jump':()=>import('./compiled/visualizer-jump.mjs'),
 'ext:tingyu.zhaixing':()=>import('./compiled/zhaixing.mjs'),
 'ext:tingyu.cocteau-dreams':()=>import('./compiled/cocteau-dreams.mjs'),
 'ext:tingyu.letterpress':()=>import('./compiled/letterpress.mjs'),
 'ext:tingyu.stellar-stub':()=>import('./compiled/stellar-stub.mjs'),
 'ext:tingyu.sandglint':()=>import('./compiled/sandglint.mjs'),
 'ext:tingyu.lizi-665-color-gazette':()=>import('./compiled/lizi-665-color-gazette.mjs'),
 'ext:tingyu.lizi-663-spring-verse':()=>import('./compiled/lizi-663-spring-verse.mjs'),
 'ext:tingyu.lizi-664-deep-specimen':()=>import('./compiled/lizi-664-deep-specimen.mjs'),
};
export type ThirdBatchId=keyof typeof loaders;
export async function loadReviewedStage(id:ThirdBatchId):Promise<(host:ReviewedHost)=>void>{return (await loaders[id]()).createStage();}
