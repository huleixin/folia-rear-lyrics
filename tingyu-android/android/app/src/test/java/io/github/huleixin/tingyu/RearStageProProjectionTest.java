package io.github.huleixin.tingyu;

import org.json.JSONObject;
import org.junit.Test;
import static org.junit.Assert.*;

public class RearStageProProjectionTest {
    private static JSONObject song(String song, String epoch, String session) throws Exception {
        return new JSONObject().put("songKey", song).put("epoch", epoch)
            .put("outputSessionId", session).put("engine", "media3");
    }

    private static JSONObject selection(String key, String epoch, String session, String mode) throws Exception {
        return new JSONObject().put("trackId", key).put("epoch", epoch).put("outputSessionId", session).put("stage", mode);
    }

    @Test public void sameProviderTrackStillRejectsOldEpochAndRetiredOutput() throws Exception {
        JSONObject secondPlay = song("online:qq:A", "epoch-3", "lease-2");
        assertNull(RearStageProProjection.validated(selection("online:qq:A", "epoch-1", "lease-2", "machi"), secondPlay, false));
        assertNull(RearStageProProjection.validated(selection("online:qq:A", "epoch-3", "lease-1", "machi"), secondPlay, false));
        assertNull(RearStageProProjection.validated(selection("online:netease:A", "epoch-3", "lease-2", "machi"), secondPlay, false));
        assertNull(RearStageProProjection.validated(selection("online:qq:A", "epoch-3", "lease-2", "unknown"), secondPlay, false));
        assertNotNull(RearStageProProjection.validated(selection("online:qq:A", "epoch-3", "lease-2", "machi"), secondPlay, false));
    }

    @Test public void oldThemeDoesNotSeeTheTuningStageItCannotRender() throws Exception {
        JSONObject track = song("A", "epoch", "lease");
        JSONObject tune = selection("A", "epoch", "lease", "tune");
        assertNotNull(RearStageProProjection.validated(tune, track, false));
        assertNull(RearStageProProjection.validated(tune, track, true));
        assertNotNull(RearStageProProjection.validated(selection("A", "epoch", "lease", "monet"), track, true));
        assertFalse(RearStageProProjection.allowedStyles(true,false).contains("tune"));
        assertTrue(RearStageProProjection.allowedStyles(true,true).contains("tune"));
        assertTrue(RearStageProProjection.allowedStyles(false,false,false).contains("miro"));
        assertFalse(RearStageProProjection.allowedStyles(true,true,false).contains("miro"));
        assertTrue(RearStageProProjection.allowedStyles(true,true,true).contains("miro"));
        JSONObject miro=selection("A","epoch","lease","miro");
        assertNotNull(RearStageProProjection.validated(miro,track,false,false,false));
        assertNull(RearStageProProjection.validated(miro,track,true,true,false));
        assertNotNull(RearStageProProjection.validated(miro,track,true,true,true));
        assertFalse(RearStageProProjection.supportsNativeModulation(true));
        assertTrue(RearStageProProjection.supportsNativeModulation(false));
        assertNotNull(RearStageProProjection.validated(tune, track, true, true));
        assertNull(RearStageProProjection.validated(tune, track, true, false));
        assertNull(RearStageProProjection.validated(tune, song("A","other","lease"), true, true));
        assertNull(RearStageProProjection.validated(selection("A","epoch","lease","ext:cloudy.huanjing"),track,true,true));
    }

    @Test public void staticThemeOverridesOnlyKnownFieldsAndNeverRaisesEcoCost() throws Exception {
        JSONObject original = new JSONObject().put("cameraSpeed", .7).put("glowIntensity", .5).put("other", 34);
        JSONObject config = new JSONObject().put("visualizerTunings", new JSONObject().put("fume", original));
        JSONObject pro = selection("A", "epoch", "lease", "fume").put("params",
            new JSONObject().put("cameraSpeed", 1.5).put("glowIntensity", -5).put("unexpected", 100));
        JSONObject schema = new JSONObject().put("fume", new JSONObject()
            .put("cameraSpeed",new JSONObject().put("min",.55).put("default",1).put("max",1.5))
            .put("glowIntensity",new JSONObject().put("min",0).put("default",1).put("max",1.5)));
        RearStageProProjection.applyThemeTuning(config, pro, true, schema);
        JSONObject result = config.getJSONObject("visualizerTunings").getJSONObject("fume");
        assertEquals(1, result.getDouble("cameraSpeed"), 0);
        assertEquals(0, result.getDouble("glowIntensity"), 0);
        assertEquals(34, result.getInt("other"));
        assertFalse(result.has("unexpected"));
        assertEquals(.7, original.getDouble("cameraSpeed"), .001);
    }

    @Test public void newTrackOrVisualValueInvalidatesProjectionButNotUnrelatedUiRevision() throws Exception {
        JSONObject first=selection("A", "epoch", "lease", "classic")
            .put("params",new JSONObject().put("breathingFloatMultiplier",.8));
        JSONObject sameVisual=new JSONObject(first.toString()).put("revision",2);
        assertEquals(RearStageProProjection.stamp(first), RearStageProProjection.stamp(sameVisual));
        sameVisual.put("epoch","epoch-2");
        assertNotEquals(RearStageProProjection.stamp(first), RearStageProProjection.stamp(sameVisual));
        sameVisual.put("epoch","epoch").getJSONObject("params").put("breathingFloatMultiplier",1);
        assertNotEquals(RearStageProProjection.stamp(first), RearStageProProjection.stamp(sameVisual));
    }
    @Test public void invalidatesOnlyForRealDecisionAndStrengthNotRetiredProposalsOrAudio() throws Exception {
        JSONObject receipt=selection("A","epoch","lease","hanabi").put("generation",3);
        String baseline=RearStageProProjection.sceneStamp(receipt);
        receipt.put("music",new JSONObject().put("sequence",99));
        assertEquals(baseline,RearStageProProjection.sceneStamp(receipt));
        receipt.put("sceneProposal",new JSONObject().put("id",11).put("style","still"));
        assertEquals(baseline,RearStageProProjection.sceneStamp(receipt));
        receipt.put("spectrumStrength","strong");
        String changed=RearStageProProjection.sceneStamp(receipt);
        assertNotEquals(baseline,changed);
        receipt.put("sceneId",11).put("stage","still");
        assertNotEquals(changed,RearStageProProjection.sceneStamp(receipt));
    }

    @Test public void nativeCaptureAgeStopsStalledOrOutOfOrderPulses() throws Exception {
        JSONObject pulse = new JSONObject().put("observedElapsedMs", 1000L).put("ageMs", 0L);
        JSONObject receipt = new JSONObject().put("music", pulse);
        RearStageProProjection.refreshMusicAge(receipt, 1240L);
        assertEquals(240L, pulse.getLong("ageMs"));
        RearStageProProjection.refreshMusicAge(receipt, 1451L);
        assertFalse(receipt.has("music"));
        receipt.put("music", pulse);
        RearStageProProjection.refreshMusicAge(receipt, 999L);
        assertFalse(receipt.has("music"));
        receipt.put("music", new JSONObject().put("ageMs", 0L));
        RearStageProProjection.refreshMusicAge(receipt, 1250L);
        assertFalse(receipt.has("music"));
    }
}
