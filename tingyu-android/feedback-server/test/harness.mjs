import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import worker from '../src/index.mjs';
import {sanitizeFeedback} from '../../src/services/feedback/schema.mjs';
import {signed} from '../src/security.mjs';

// Real SQLite SQL/transactions plus a conditional, fault-injectable R2 adapter; not a cloud test.
export function fixture({ includeStagePro = true } = {}){
  const sql=new DatabaseSync(':memory:');
  const migrations = [
    '../migrations/0001_feedback.sql',
    '../migrations/0002_metrics.sql',
    '../migrations/0003_release_console.sql',
    '../migrations/0004_telemetry_and_downloads.sql',
    '../migrations/0005_private_beta.sql',
    '../migrations/0006_beta_promote.sql',
    '../migrations/0006_ai_tuner.sql',
    '../migrations/0007_pro_cards_and_ai.sql',
    '../migrations/0008_announcements_and_dual_node.sql',
    '../migrations/0008_pro_admin_enhancements.sql',
    '../migrations/0009_announcement_image_visibility.sql',
    '../migrations/0010_listening_telemetry.sql',
    '../migrations/0011_pro_promo_campaigns.sql',
    '../migrations/0012_listening_plays_and_rollups.sql',
    '../migrations/0013_pro_promo_preview.sql',
    '../migrations/0014_hifi_pro_entitlements.sql',
    '../migrations/0015_community_groups.sql',
    '../migrations/0016_rear_quality.sql',
    '../migrations/0017_pro_products.sql',
    '../migrations/0018_rear_quality_card_combinations.sql',
    '../migrations/0019_pro_recovery_consistency.sql',
    ...(includeStagePro ? ['../migrations/0020_stage_pro.sql'] : []),
    '../migrations/0021_stage_workshop_stable.sql',
    '../migrations/0022_stage_workshop_mobile_preview.sql',
    '../migrations/0023_stage_workshop_stable_v2.sql',
    '../migrations/0024_release_delta_objects.sql',
    '../migrations/0025_pro_device_binding.sql',
  ];
  sql.exec('PRAGMA foreign_keys=ON;'+migrations.map(m=>readFileSync(new URL(m,import.meta.url),'utf8')).join('\n'));
  sql.exec("UPDATE settings SET value='true' WHERE key='uploads_enabled'");
  let failFinalize=false;const objects=new Map();
  let etag = 0;
  const DB={
    queries: [],
    prepare(query){
      this.queries.push(query);
      let args=[];
      return {
        bind(...a){args=a;return this;},
        async first(){return sql.prepare(query).get(...args)??null;},
        async all(){return {results:sql.prepare(query).all(...args)};},
        execute(){
          if(failFinalize&&query.includes("SET phase='ready'")){failFinalize=false;throw Error('injected');}
          const stmt = sql.prepare(query);
          const trimmed = query.trim().toUpperCase();
          if (/\bRETURNING\b/.test(trimmed)) {
            const row = stmt.get(...args) ?? null;
            return { results: row ? [row] : [], meta: { changes: row ? 1 : 0 } };
          }
          const r=stmt.run(...args);
          return {meta:{changes:Number(r.changes)}};
        },
        async run(){return this.execute();}
      };
    },
    async batch(items){sql.exec('BEGIN');try{const out=items.map(i=>i.execute());sql.exec('COMMIT');return out;}catch(e){sql.exec('ROLLBACK');throw e;}}
  };
  const bucket={
    failPut:false,
    failDelete:false,
    async put(key,body,{onlyIf}={}){
      if(this.failPut)throw Error('injected');
      const current = objects.get(key);
      if(onlyIf?.etagDoesNotMatch === '*' && current) return null;
      if(onlyIf?.etagMatches && onlyIf.etagMatches !== current?.etag) return null;
      const item = {body:Buffer.from(body),uploaded:new Date(),etag:String(++etag)};
      objects.set(key,item);
      return {etag:item.etag};
    },
    async get(key,opts){
      const o=objects.get(key);
      if(!o)return null;
      if(opts?.range){
        const {offset=0,length=o.body.byteLength}=opts.range;
        return {body:new Uint8Array(o.body).slice(offset,offset+length),arrayBuffer:async()=>new Uint8Array(o.body).slice(offset,offset+length).buffer};
      }
      return {etag:o.etag,body:new Uint8Array(o.body),arrayBuffer:async()=>new Uint8Array(o.body).buffer,json:async()=>JSON.parse(o.body.toString())};
    },
    async head(key){const o=objects.get(key);return o?{size:o.body.byteLength,etag:o.etag}:null;},
    async delete(key){if(this.failDelete)throw Error('injected');objects.delete(key);},
    async list({prefix,cursor,limit}){const all=[...objects].filter(([k])=>k.startsWith(prefix)&&(!cursor||k>cursor)).sort(([a],[b])=>a<b?-1:a>b?1:0);const page=all.slice(0,limit);return {objects:page.map(([key,o])=>({key,uploaded:o.uploaded})),truncated:all.length>limit,cursor:page.at(-1)?.[0]};}
  };
  const env={DB,LOGS_BUCKET:bucket,FEEDBACK_READ_TOKEN:'test-read-only-not-a-secret',FEEDBACK_ADMIN_TOKEN:'test-admin-only-not-a-secret',UPLOADS_ENABLED:'true',POW_BITS:'16',DAILY_UPLOAD_LIMIT:'100',STORAGE_LIMIT_BYTES:'268435456'};
  const call=(path,options={})=>worker.fetch(new Request('https://test.invalid'+path,options),env);
  return {env,sql,objects,bucket,call,failFinalize:()=>{failFinalize=true;}};
}
export const payload=(overrides={})=>sanitizeFeedback({category:'playback',description:'测试播放失败',steps:'点击播放',metadata:{version:'1.5.40',versionCode:255,commit:'fe7cf39',model:'test-model',os:'14'},diagnostics:{events:[{t:Date.now(),m:'audio',l:'error',e:'load-error',f:{errorCode:42,channel:'native'}}]},...overrides});
let nonce=0;
export async function submission(f,body=payload(),options={}){
  const token=await signed({kind:'pow',bits:16,nonce:String(++nonce),exp:Date.now()+600000},f.env.FEEDBACK_ADMIN_TOKEN);
  let proof=0;while(!createHash('sha256').update(token+':'+proof).digest('hex').startsWith('0000'))proof++;
  const headers={'Content-Type':'application/json','Idempotency-Key':String(nonce).padStart(64,'0'),'X-Feedback-Status-Token':'a'.repeat(64),'X-Feedback-Challenge':token,'X-Feedback-Proof':String(proof),...options.headers};
  return {request:{method:'POST',headers,body:typeof body==='string'?body:JSON.stringify(body)},headers};
}
export const read={Authorization:'Bearer test-read-only-not-a-secret'};
export const admin={Authorization:'Bearer test-admin-only-not-a-secret'};
