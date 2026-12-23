// Android normalizes the imported loop markers. Change only the repetition metadata
// for a one-shot presentation, keeping frame data and GIF/WebP decoder timing intact.
export function singleAnimation(raw:ArrayBuffer,mime:string):ArrayBuffer {
    const bytes=new Uint8Array(raw);
    if(mime==='image/gif' && bytes.length>=32){
        const offset=13+((bytes[10]&128)?3*(2<<(bytes[10]&7)):0);
        const marker=bytes.subarray(offset,offset+19);
        if(marker.length===19 && marker[0]===0x21 && marker[1]===0xff &&
            marker[2]===11 && String.fromCharCode(...marker.subarray(3,14))==='NETSCAPE2.0'){
            const single=new Uint8Array(bytes.length-19);
            single.set(bytes.subarray(0,offset));
            single.set(bytes.subarray(offset+19),offset);
            return single.buffer;
        }
    }
    if(mime==='image/webp'){
        const view=new DataView(raw);
        for(let offset=12;offset<=bytes.length-8;){
            const size=view.getUint32(offset+4,true);
            const data=offset+8;
            if(data+size>bytes.length)break;
            if(size>=6 && String.fromCharCode(...bytes.subarray(offset,offset+4))==='ANIM'){
                view.setUint16(data+4,1,true);
                break;
            }
            offset=data+size+(size&1);
        }
    }
    return raw;
}
