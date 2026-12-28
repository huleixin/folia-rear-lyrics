import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyPublicAssetRanges} from './verifiedPublicDownload.mjs';
const data=Buffer.alloc(5*1024*1024+73);for(let i=0;i<data.length;i++)data[i]=i%251;
const hash=createHash('sha256').update(data).digest('hex'),url='https://example.com/release.zip';
function fixture(mode='valid'){
 return async(_url,{headers:{Range}})=>{
   const [,a,b]=/^bytes=(\d+)-(\d+)$/.exec(Range).map(Number), slice=Buffer.from(data.subarray(a,b+1));
   if(mode==='corrupt')slice[0]^=1;
   if(mode==='short')return new Response(slice.subarray(0,-1),{status:206,headers:{'content-range':`bytes ${a}-${b}/${data.length}`}});
   return new Response(slice,{status:mode==='ignore'?200:206,headers:{'content-range':`bytes ${a}-${b}/${mode==='wrong-total'?data.length+1:data.length}`}});
 };
}
test('verifies all actual ordered ranges and exact terminal remainder',async()=>{const r=await verifyPublicAssetRanges(url,data.length,hash,{fetcher:fixture(),workers:3});assert.equal(r.rangeCount,3);assert.equal(r.sha256,hash);assert.equal(r.sizeBytes,data.length);});
for(const mode of ['short','wrong-total','ignore','corrupt'])test('rejects '+mode,async()=>{await assert.rejects(verifyPublicAssetRanges(url,data.length,hash,{fetcher:fixture(mode),workers:3}));});
test('rejects credentials and bearer-ticket URLs',async()=>{await assert.rejects(verifyPublicAssetRanges(url+'?token=bad',data.length,hash));await assert.rejects(verifyPublicAssetRanges('http://example.com/x',data.length,hash));});
