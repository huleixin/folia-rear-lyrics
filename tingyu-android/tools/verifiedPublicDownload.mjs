import {createHash} from 'node:crypto';
/**
 * Strict anonymous HTTPS byte-range transport for a known immutable public asset.
 * Every byte is fetched from the remote URL, in disjoint ranges. Content-Range
 * and byte counts must match before hashing every part in byte order.
 * Does not authorize private or signed download ticket URLs.
 */
export async function verifyPublicAssetRanges(url, expectedSizeBytes, expectedSha256, {fetcher=fetch, workers=16, timeoutMs=240_000, onProgress=()=>{}}={}) {
    const source=new URL(url);
    if(source.protocol!=='https:'||source.username||source.password||source.search||source.hash||!Number.isSafeInteger(expectedSizeBytes)||expectedSizeBytes<=0||expectedSizeBytes>200_000_000||!(/^[0-9a-f]{64}$/i.test(expectedSha256))) throw new Error('Invalid immutable public asset');
    if(!Number.isInteger(workers)||workers<1||workers>24)throw new Error('Invalid range concurrency');
    const chunkSize=2*1024*1024, count=Math.ceil(expectedSizeBytes/chunkSize), parts=Array(count);
    let cursor=0, received=0;
    const started=Date.now(),controller=new AbortController();
    async function worker(){
        while(true){
            const i=cursor++; if(i>=count)return;
            const start=i*chunkSize,end=Math.min(expectedSizeBytes-1,start+chunkSize-1);
            const res=await fetcher(source.href,{headers:{Range:`bytes=${start}-${end}`,'Accept-Encoding':'identity','User-Agent':'Tingyu-ReleaseCLI-FullVerifier/1.0'},cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(timeoutMs)])});
            if(res.status!==206||res.headers.get('content-range')!==`bytes ${start}-${end}/${expectedSizeBytes}`||(res.headers.get('content-type')||'').toLowerCase().includes('text/html')||(res.url&&new URL(res.url).protocol!=='https:')){await res.body?.cancel();throw new Error('Invalid public range response '+i);}
            const bytes=Buffer.from(await res.arrayBuffer()); if(bytes.length!==end-start+1)throw new Error('Public range size mismatch '+i);
            parts[i]=bytes; received+=bytes.length; onProgress(received,expectedSizeBytes);
        }
    }
    try{await Promise.all(Array.from({length:Math.min(count,workers)},()=>worker()));}catch(err){controller.abort();throw err;}
    if(received!==expectedSizeBytes||parts.some(x=>!Buffer.isBuffer(x)))throw new Error('Public ranges incomplete');
    const hash=createHash('sha256');for(const bytes of parts)hash.update(bytes);
    const sha256=hash.digest('hex');
    if(sha256!==expectedSha256.toLowerCase())throw new Error('Public ranges full SHA mismatch');
    return {accessible:true,httpStatus:206,sizeBytes:received,sha256,latencyMs:Date.now()-started,checkedAt:Date.now(),detail:'full_download_ordered_ranges_sha256_verified',rangeCount:count};
}
