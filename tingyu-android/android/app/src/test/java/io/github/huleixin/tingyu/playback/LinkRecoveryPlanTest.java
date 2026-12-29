package io.github.huleixin.tingyu.playback;

import org.junit.Test;
import static org.junit.Assert.*;

public class LinkRecoveryPlanTest {
    @Test public void freshHiResThenEveryLowerTierOnce(){
        LinkRecoveryPlan plan=new LinkRecoveryPlan("qq","hires");
        assertEquals("hires",plan.next());assertEquals(200L,plan.delayMs());
        assertEquals("lossless",plan.next());assertEquals(400L,plan.delayMs());
        assertEquals("high",plan.next());assertEquals("standard",plan.next());
        assertEquals("aac",plan.next());assertTrue(plan.exhausted());assertEquals("",plan.next());
        assertEquals(800L,plan.delayMs());
    }
    @Test public void backupOfferOnlyOnceAfterLadder(){
        LinkRecoveryPlan plan=new LinkRecoveryPlan("qq","standard");plan.next();plan.next();
        assertTrue(plan.exhausted());assertTrue(plan.offerBackupOnce());assertFalse(plan.offerBackupOnce());
    }
    @Test public void firstFreshSuccessRequiresNoDowngrade(){
        LinkRecoveryPlan plan=new LinkRecoveryPlan("qq","hires");
        assertEquals("hires",plan.next());plan.adopted("hires");
        assertEquals(1,plan.attempts());assertEquals("hires",plan.current());
    }
    @Test public void providerNegotiationDoesNotReRequestAlreadyPassedQuality(){
        LinkRecoveryPlan plan=new LinkRecoveryPlan("qq","master");
        assertEquals("master",plan.next());plan.adopted("high");
        assertEquals("standard",plan.next());assertEquals("aac",plan.next());assertTrue(plan.exhausted());
    }
    @Test public void independentSongsDoNotChangePreference(){
        String original=QualityPreference.get();
        LinkRecoveryPlan a=new LinkRecoveryPlan("qq","hires");a.next();a.next();
        LinkRecoveryPlan b=new LinkRecoveryPlan("qq","hires");assertEquals("hires",b.next());
        assertEquals(original,QualityPreference.get());
    }
    @Test public void neteaseUsesNativeLevelsAndDoesNotGuessUnknown(){
        LinkRecoveryPlan plan=new LinkRecoveryPlan("netease","lossless");
        assertEquals("lossless",plan.next());assertEquals("exhigh",plan.next());
        assertEquals("standard",plan.next());assertTrue(plan.exhausted());
        assertFalse(new LinkRecoveryPlan("lx","hires").supported());
        assertFalse(new LinkRecoveryPlan("qq","").supported());
    }
    @Test public void onlyDefiniteLinkOpenFailuresEnterPlan(){
        assertTrue(LinkRecoveryPlan.matches(2004,404));assertTrue(LinkRecoveryPlan.matches(2004,410));
        for(int status:new int[]{0,401,403,429,500,502})assertFalse(LinkRecoveryPlan.matches(2004,status));
        assertFalse(LinkRecoveryPlan.matches(2005,404));assertFalse(LinkRecoveryPlan.matches(4001,404));
    }
}
