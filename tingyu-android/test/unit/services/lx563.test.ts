import {expect,it} from 'vitest';
import {buildLxMusicInfo,recordingAttempts} from '@/services/lxSource/musicInfo';
import {lxQualityAttempts, type LxQuality} from '@/services/lxSource/contract';
import type {SongResult} from '@/types';

const tiers:LxQuality[]=['128k','320k','flac'];
for(const n of [1,2,3]) it('matches LX mobile tx tier count '+n,()=>{
    const declared=tiers.slice(0,n);
    const song={id:42,name:'Fixture',artists:[],album:{id:1,name:''},durationMs:1000,
        sourceRef:{kind:'online',providerId:'qq',mediaId:'m',providerData:{songId:42,mediaMid:'f',
            _qualitys:Object.fromEntries(declared.map(type=>[type,{type}]))}}} as SongResult;
    const info=buildLxMusicInfo(song,'tx',{name:'fixture',qualitys:tiers});
    const attempts=recordingAttempts(lxQualityAttempts('lossless',tiers,true),info._types,true);
    console.log('tx',n,Object.keys(info._types),attempts[0]);
    expect(attempts[0]).toBe(declared[n-1]);
    expect(Object.keys(info._types)).toEqual(declared);
});

import {parseLxScript} from '@/services/lxSource/contract';
import {listLxArchive} from '@/services/lxSource/archive';
import {zipSync,strToU8} from 'fflate';

it('does not force an unknown tier or quietly downgrade explicit requests',()=>{
    expect(recordingAttempts(['flac','128k'],{},true)).toEqual(['flac','128k']);
    expect(recordingAttempts(['flac'],{'128k':{}},false)).toEqual(['flac']);
    expect(recordingAttempts(['hires','flac','128k'],{'128k':{}},true)).toEqual(['hires','128k']);
});
it('lists text candidates without running any of them and keeps the original bytes',async()=>{
    const code='\ufeff  /** @version 1 */\nthrow Error("never run")';
    const raw=strToU8(code);
    const files=await listLxArchive(zipSync({'dir/a.js':raw,'b.js.txt':raw,'source':raw,'doc.txt':strToU8('notes')}));
    expect(files.map(f=>f.name)).toEqual(['dir/a.js','b.js.txt','source']);
    expect(files[0].text).toBe(code);
    expect(parseLxScript(code).name).not.toBe(parseLxScript(code).name);
    expect(parseLxScript(code).code).toBe(code);
    await expect(listLxArchive(zipSync({'../a.js':raw}))).rejects.toThrow('路径');
    await expect(listLxArchive(zipSync({'a.txt':zipSync({'inner':raw})}))).rejects.toThrow('嵌套');
    await expect(listLxArchive(zipSync(Object.fromEntries(Array.from({length:65},(_,i)=>[i,raw]))))).rejects.toThrow('64');
    const forged=zipSync({'huge.js':new Uint8Array(5400000)});
    await expect(listLxArchive(forged)).rejects.toThrow('体积');
    new DataView(forged.buffer).setUint32(forged.length-22-46-7+24,1,true);
    await expect(listLxArchive(forged)).rejects.toThrow('实际');
});
