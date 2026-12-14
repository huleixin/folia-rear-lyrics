import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const dir=resolve(__dirname,'../../../public/assets/mobile-home');
describe('bundled home artwork',()=>{
    for(const stem of ['new-releases','daily-30','guess-you-like']){
        it(`${stem} uses the original full-resolution lossless WebP and no duplicate PNG`,()=>{
            const data=readFileSync(resolve(dir,stem+'.webp'));
            expect(data.subarray(0,4).toString()).toBe('RIFF');
            expect(data.subarray(8,12).toString()).toBe('WEBP');
            // The packed VP8L header is the decoded lossless image extent, not just CSS dimensions.
            expect(data.subarray(12,16).toString()).toBe('VP8L');
            expect(data[20]).toBe(0x2f);
            const bits=data.readUInt32LE(21);
            expect([(bits&0x3fff)+1,((bits>>>14)&0x3fff)+1]).toEqual([1400,1200]);
            expect(existsSync(resolve(dir,stem+'.png'))).toBe(false);
        });
    }
});
