// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { useLxSourceStore } from '@/stores/useLxSourceStore';
import { withLxRuntime } from '@/services/lxSource/session';
import { classifyLx, lxUserMessage } from '@/services/lxSource/diagnostics';

// lxSessionRecovery.test.ts: UI lifetime and bounded recreation of a reclaimed native runtime.
const fixture=vi.hoisted(()=>({create:vi.fn()}));
vi.mock('@/services/lxSource/client',()=>({createLxPlaybackRuntime:fixture.create}));
const original=useLxSourceStore.getState();
afterEach(()=>{useLxSourceStore.setState({...original,revision:useLxSourceStore.getState().revision+1});vi.useRealTimers();vi.resetAllMocks();});
it('recreates a closed runtime once and closing management does not close playback',async()=>{
    vi.useFakeTimers();
    const script={id:'recovery',name:'Controlled',code:'// controlled',version:'1',description:'',author:'',homepage:'',capabilities:{}};
    useLxSourceStore.setState({scripts:[script],extensionEnabled:true,activeId:script.id,revision:original.revision+1,open:true});
    let closed=false;
    const first={get isClosed(){return closed;},stop:vi.fn(),request:vi.fn(async()=>{closed=true;throw Error('音源沙箱已关闭');})};
    const second={isClosed:false,stop:vi.fn(),request:vi.fn(async()=> 'authorized-fixture')};
    fixture.create.mockReturnValueOnce(first).mockReturnValueOnce(second);
    expect(await withLxRuntime(async runtime=>runtime.request({}),script)).toBe('authorized-fixture');
    useLxSourceStore.getState().close();
    expect(second.stop).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(second.stop).toHaveBeenCalledTimes(1);
    expect(fixture.create).toHaveBeenCalledTimes(2);
});
it('classifies a security rejection wrapped in UnknownHostException before DNS',()=>{
    const failure=Error('LX HTTP UnknownHostException: LX egress blocked (non-public address)');
    expect(classifyLx(failure)).toBe('security');
    expect(lxUserMessage(failure)).toBe('音源连接触发网络安全限制。');
    expect(classifyLx(Error('UnknownHostException: unavailable'))).toBe('dns');
});
