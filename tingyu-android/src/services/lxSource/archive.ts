import {Inflate} from 'fflate';
import {LX_MAX_SCRIPT_BYTES} from './contract';
import type {LxFile} from './importFile';

const crcTable=Uint32Array.from({length:256},(_,index)=>{
    let n=index;
    for(let i=0;i<8;i++)n=n&1?(n>>>1)^0xedb88320:n>>>1;
    return n;
});

// Inspect in memory. Never extract paths to disk or execute unselected entries.
export async function listLxArchive(bytes:Uint8Array,signal?:AbortSignal):Promise<LxFile[]> {
    if(bytes.length>LX_MAX_SCRIPT_BYTES)throw Error('ZIP 压缩包不能超过 5 MiB');
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const invalid=()=>Error('ZIP 结构损坏或使用了不支持的压缩方式');
    const u16=(i:number)=>view.getUint16(i,true),u32=(i:number)=>view.getUint32(i,true);
    let end=bytes.length-22;
    while(end>=0&&end>=bytes.length-65557&&u32(end)!==0x06054b50)end--;
    if(end<0||end<bytes.length-65557||end+22+u16(end+20)!==bytes.length||u32(end+4)!==0)throw invalid();
    const count=u16(end+10),directory=u32(end+16);
    if(count>64)throw Error('ZIP 最多允许 64 个条目');
    if(count!==u16(end+8)||directory+u32(end+12)!==end)throw invalid();
    const files:LxFile[]=[],seen=new Set<string>();
    const decode=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
    let cursor=directory,total=0,nextYield=performance.now()+10;
    for(let i=0;i<count;i++){
        if(cursor+46>end||u32(cursor)!==0x02014b50)throw invalid();
        const method=u16(cursor+10),offset=u32(cursor+42),size=u32(cursor+20),expected=u32(cursor+24);
        const length=u16(cursor+28),crc=u32(cursor+16);
        if((u16(cursor+8)&1)||![0,8].includes(method)||offset+30>directory||u32(offset)!==0x04034b50
            ||u16(offset+8)!==method||u16(offset+26)!==length||length>512||cursor+46+length>end)throw invalid();
        const raw=bytes.subarray(cursor+46,cursor+46+length);
        const start=offset+30+length+u16(offset+28);
        if(start+size>directory||raw.some((v,j)=>bytes[offset+30+j]!==v))throw invalid();
        const name=decode.decode(raw).normalize('NFC');
        if(!name||/^[\\/]|[\\:\x00-\x1f]|(?:^|\/)\.{1,2}(?:\/|$)|\/\//.test(name)
            ||(u16(cursor+40)&0xf000)===0xa000)throw Error('ZIP 包含不安全的路径');
        if(seen.has(name.toLowerCase()))throw Error('ZIP 存在重复路径');
        seen.add(name.toLowerCase());
        cursor+=46+length+u16(cursor+30)+u16(cursor+32);
        if(/\.(zip|7z|rar|tar|gz|apk|jar)$/i.test(name))throw Error('ZIP 不支持嵌套压缩包');
        if(expected>LX_MAX_SCRIPT_BYTES||total+expected>2*LX_MAX_SCRIPT_BYTES)throw Error('ZIP 解压体积超限');
        const chunks:Uint8Array[]=[];
        let actual=0,sum=0xffffffff;
        const accept=(data:Uint8Array)=>{
            actual+=data.length;total+=data.length;
            if(actual>expected||actual>LX_MAX_SCRIPT_BYTES||total>2*LX_MAX_SCRIPT_BYTES)throw Error('ZIP 实际解压体积超限');
            for(const b of data)sum=(sum>>>8)^crcTable[(sum^b)&255];
            chunks.push(data);
        };
        const stream=method===8?new Inflate(accept):null;
        for(let j=0;j<size;j+=2048){
            if(performance.now()>=nextYield){await new Promise(r=>setTimeout(r,0));nextYield=performance.now()+10;}
            if(signal?.aborted)throw new DOMException('已取消导入','AbortError');
            const part=bytes.subarray(start+j,start+Math.min(j+2048,size));
            if(stream)stream.push(part,j+2048>=size);else accept(part);
        }
        if(actual!==expected||((sum^0xffffffff)>>>0)!==crc)throw invalid();
        const data=new Uint8Array(actual);
        let at=0;
        for(const chunk of chunks){data.set(chunk,at);at+=chunk.length;}
        if((data[0]===80&&data[1]===75)||(data[0]===31&&data[1]===139)
           ||(data[0]===55&&data[1]===122)||(data[0]===82&&data[1]===97&&data[2]===114&&data[3]===33))
            throw Error('ZIP 不支持嵌套压缩包');
        const leaf=name.split('/').pop();
        if(!leaf||leaf.startsWith('.')||(leaf.includes('.')&&!/\.(?:js|txt)$/i.test(leaf)))continue;
        try{
            const text=decode.decode(data);
            if(/^\s*\/\*/.test(text))files.push({name,text});
        }catch{/* Non-UTF8 metadata is not a script. */}
    }
    if(cursor!==end)throw invalid();
    if(!files.length)throw Error('ZIP 未发现带脚本头的 JS 或文本候选');
    return files;
}
