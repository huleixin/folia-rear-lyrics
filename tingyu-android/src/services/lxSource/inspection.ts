import {parseLxScript, lxScriptRevision, type LxScript} from './contract';
import {readLxScriptCode} from './scriptFiles';
import {checkLxScript} from './management';
import {classifyLx, lxUserMessage, noteLx} from './diagnostics';

export type InspectionResult = 'success'|'failed'|'not-tested'|'not-applicable'|'cancelled';
export interface LxInspection {
    at:number;
    running?:boolean;
    items:{id:string;title:string;result:InspectionResult;detail:string}[];
}
const inflight=new Map<string,Promise<LxInspection>>();
function bounded<T>(work:Promise<T>,signal:AbortSignal):Promise<T>{
    if(signal.aborted)return Promise.reject(signal.reason);
    return new Promise((resolve,reject)=>{
        const cancel=()=>reject(signal.reason);signal.addEventListener('abort',cancel,{once:true});
        work.then(resolve,reject).finally(()=>signal.removeEventListener('abort',cancel));
    });
}
/** No authorized test recording is bundled. Never turn initialization into a playback claim. */
export function inspectLxScript(script:LxScript,signal?:AbortSignal):Promise<LxInspection> {
    const key=script.id+':'+lxScriptRevision(script);
    const existing=inflight.get(key);if(existing)return existing;
    const work=run(script,signal).finally(()=>inflight.delete(key));inflight.set(key,work);return work;
}
async function run(script:LxScript,signal?:AbortSignal):Promise<LxInspection> {
    const items:LxInspection['items']=[
        {id:'integrity',title:'脚本完整性与基本格式',result:'not-tested',detail:'尚未检查'},
        {id:'initialization',title:'沙箱初始化',result:'not-tested',detail:'尚未检查'},
        {id:'capabilities',title:'声明的平台与音质',result:'not-tested',detail:'尚未检查'},
        {id:'network',title:'独立网络连接',result:'not-tested',detail:'没有配置可独立检测的授权服务地址'},
        {id:'audio',title:'实际音频资源请求',result:'not-tested',detail:'没有合适的授权测试录音；未请求歌曲资源'},
        {id:'readable',title:'实际音频可读取性',result:'not-applicable',detail:'未取得测试音频；实际播放能力未验证'},
    ];
    const controller=new AbortController();
    const cancel=()=>controller.abort(new DOMException('已取消检查','AbortError'));
    signal?.addEventListener('abort',cancel,{once:true});if(signal?.aborted)cancel();
    const timer=setTimeout(()=>controller.abort(new Error('音源检查超时')),12_000);
    let stage=0;
    const abort=()=>{if(controller.signal.aborted)throw controller.signal.reason;};
    try {
        abort();const code=await bounded(readLxScriptCode(script),controller.signal);abort();parseLxScript(code);
        items[0]={...items[0],result:'success',detail:'脚本存在，大小与头部格式符合导入规则'};
        stage=1;
        const checked=await bounded(checkLxScript(script,undefined,{signal:controller.signal,timeoutMs:12_000}),controller.signal);abort();
        items[1]={...items[1],result:'success',detail:'隔离运行环境完成初始化'};
        items[2]={...items[2],result:'success',detail:`声明 ${Object.keys(checked.capabilities).length} 个平台；声明不代表可播放`};
    }catch(error){
        const cancelled=(error as Error)?.name==='AbortError';
        const expired=classifyLx(error)==='timeout'||(!cancelled&&controller.signal.aborted);
        items[stage]={...items[stage],result:cancelled?'cancelled':expired?'not-tested':'failed',
            detail:cancelled?'用户已取消':expired?'快速检查超时，未判定音源失效，可稍后重试':lxUserMessage(error)};
        noteLx('inspection',classifyLx(error),`script=${script.id} stage=${items[stage].id} result=${items[stage].result}`);
    }finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);}
    return {at:Date.now(),items};
}
