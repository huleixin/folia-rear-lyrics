// @vitest-environment jsdom
import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import {inspectLxScript} from '@/services/lxSource/inspection';
const fixture=vi.hoisted(()=>({check:vi.fn(),read:vi.fn()}));
vi.mock('@/services/lxSource/management',()=>({checkLxScript:fixture.check}));
vi.mock('@/services/lxSource/scriptFiles',()=>({readLxScriptCode:fixture.read}));
const script={id:'inspection',name:'Controlled',version:'1',code:'fixture',description:'',author:'',homepage:'',capabilities:{}};
beforeEach(()=>{vi.useFakeTimers();fixture.read.mockReset().mockResolvedValue('/** @name Controlled */\nconst test=true;');fixture.check.mockReset().mockResolvedValue({capabilities:{tx:{qualitys:['128k']}}});});
afterEach(()=>vi.useRealTimers());
it('reports only actual initialization and declarations, never inventing network or playback success',async()=>{
    const one=inspectLxScript(script),two=inspectLxScript(script);expect(two).toBe(one);
    const result=await one;expect(fixture.check).toHaveBeenCalledTimes(1);
    expect(result.items.map(i=>i.result)).toEqual(['success','success','success','not-tested','not-tested','not-applicable']);
});
it('keeps independent integrity and initialization failures and distinguishes security errors',async()=>{
    fixture.check.mockRejectedValue(Error('UnknownHostException LX egress blocked (non-public address)'));
    const result=await inspectLxScript(script);expect(result.items[0].result).toBe('success');
    expect(result.items[1]).toMatchObject({result:'failed',detail:'音源连接触发网络安全限制。'});
    expect(result.items[2].result).toBe('not-tested');
});
it('times out a nonresponsive native bridge and can inspect again',async()=>{
    fixture.check.mockImplementation(()=>new Promise(()=>{}));
    const request=inspectLxScript(script);await vi.advanceTimersByTimeAsync(12000);
    expect((await request).items[1]).toMatchObject({result:'not-tested',detail:'快速检查超时，未判定音源失效，可稍后重试'});
    fixture.check.mockResolvedValue({capabilities:{tx:{}}});expect((await inspectLxScript(script)).items[1].result).toBe('success');
});
it('cancels even while storage is pending without claiming completed initialization',async()=>{
    fixture.read.mockImplementation(()=>new Promise(()=>{}));const cancel=new AbortController();
    const request=inspectLxScript(script,cancel.signal);cancel.abort();
    expect((await request).items[0].result).toBe('cancelled');expect(fixture.check).not.toHaveBeenCalled();
});
