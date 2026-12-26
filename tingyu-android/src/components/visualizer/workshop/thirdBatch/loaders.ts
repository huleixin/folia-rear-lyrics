import type {ReviewedHost} from './hostBridge';
// Literal local imports only: resource IDs cannot become an import URL.
const loaders={
 'ext:tingyu.cinerama':()=>import('./compiled/cinerama.mjs'),
 'ext:tingyu.huayu':()=>import('./compiled/huayu.mjs'),
 'ext:tingyu.wave-light':()=>import('./compiled/wave-light.mjs'),
 'ext:tingyu.visualizer-jump':()=>import('./compiled/visualizer-jump.mjs'),
 'ext:tingyu.zhaixing':()=>import('./compiled/zhaixing.mjs'),
 'ext:tingyu.cocteau-dreams':()=>import('./compiled/cocteau-dreams.mjs'),
};
export type ThirdBatchId=keyof typeof loaders;
export async function loadReviewedStage(id:ThirdBatchId):Promise<(host:ReviewedHost)=>void>{return (await loaders[id]()).createStage();}
