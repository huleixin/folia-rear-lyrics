package io.github.huleixin.tingyu.resolver;
import org.junit.Test;
import static org.junit.Assert.*;
import java.util.*;
import io.github.huleixin.tingyu.lx.LxFailureInfo;
public class LxRelayAttemptTest {
    @Test public void fifthCandidateRunsAndSuccessStopsTheNativeChain(){
        List<String> order=Arrays.asList("","b","c","d","e","f");List<String> tried=new ArrayList<>();
        SourceResolution result=LxNativeResolver.attemptScripts(order,"a",null,System.nanoTime()+20_000_000_000L,(id,deadline)->{
            tried.add(id);return id.equals("e")?SourceResolution.ok("https://controlled.example/audio","high",1):SourceResolution.failure("音源连接触发网络安全限制");
        });
        assertTrue(result.ok());assertEquals(Arrays.asList("","b","c","d","e"),tried);assertEquals("",order.get(0));
    }
    @Test public void deadlineCancellationAndFailedScriptAreRespected(){
        List<String> tried=new ArrayList<>();
        LxNativeResolver.attemptScripts(Arrays.asList("","b"),"a","a",System.nanoTime()+1_000_000_000L,(id,d)->{tried.add(id);return SourceResolution.failure("DNS解析失败");});
        assertEquals(Collections.singletonList("b"),tried);
        tried.clear();LxNativeResolver.attemptScripts(Arrays.asList("","b"),"a",null,System.nanoTime()-1,(id,d)->{tried.add(id);return null;});
        assertTrue(tried.isEmpty());
    }
    @Test public void securityIsNotDnsAndSensitiveFailureDataStaysOutOfDiagnostics(){
        assertEquals("security",LxFailureInfo.category("UnknownHostException LX egress blocked (non-public address)"));
        assertEquals("dns",LxFailureInfo.category("UnknownHostException unresolved"));
        assertFalse(LxFailureInfo.safeDetail("http://secret.example/audio?token=private Cookie=private").contains("private"));
        assertFalse(LxFailureInfo.safeDetail("sessionid=private").contains("private"));
        assertEquals("音源连接触发网络安全限制",LxFailureInfo.userMessage("LX egress blocked"));
    }
}
