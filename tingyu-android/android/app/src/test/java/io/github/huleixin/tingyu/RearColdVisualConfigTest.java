package io.github.huleixin.tingyu;

import org.json.JSONObject;
import org.junit.Test;
import static org.junit.Assert.*;

public class RearColdVisualConfigTest {
    private JSONObject owner() throws Exception{
        return new JSONObject().put("engine","media3").put("songKey","current").put("epoch","current#7")
            .put("outputSessionId","lease-current").put("title","Current native song").put("artist","Native artist");
    }

    @Test public void persistsAppearanceOnlyAndDropsNestedSensitiveContent() throws Exception{
        JSONObject raw=new JSONObject().put("visualizerMode","machi").put("lyricsFontScale",1.25)
            .put("playbackSongKey","OLD").put("lyrics","SECRET").put("coverUrl","https://secret.example/token")
            .put("uploadedFont","font-secret").put("randomVisualizer",new JSONObject().put("seed","private"))
            .put("theme",new JSONObject().put("backgroundColor","#112233").put("primaryColor","https://secret.example/key")
                .put("fontStyle","url(secret)")).put("background",new JSONObject().put("mode","url").put("url","SECRET"));
        JSONObject clean=RearColdVisualConfig.appearance(raw);
        assertEquals("machi",clean.optString("visualizerMode"));
        assertEquals(1.25,clean.optDouble("lyricsFontScale"),.001);
        assertEquals("#112233",clean.getJSONObject("theme").getString("backgroundColor"));
        assertFalse(clean.has("playbackSongKey"));assertFalse(clean.has("lyrics"));assertFalse(clean.has("coverUrl"));
        assertFalse(clean.has("uploadedFont"));assertFalse(clean.has("randomVisualizer"));
        assertFalse(clean.toString().contains("secret"));assertFalse(clean.toString().contains("SECRET"));
        assertEquals("latent",clean.getJSONObject("background").getString("mode"));
    }

    @Test public void onlyRealNativeOwnerCanHydrateWithoutFrontend() throws Exception{
        JSONObject o=owner(),saved=new JSONObject().put("visualizerMode","workshop-spoof-fixed").put("playbackEpoch","old");
        JSONObject cold=RearColdVisualConfig.build(o,false,null,saved);
        assertTrue(RearFixedConfigProjection.mainTrackActive(cold));
        assertEquals("current",cold.getString("playbackSongKey"));assertEquals("current#7",cold.getString("playbackEpoch"));
        assertEquals("lease-current",cold.getString("playbackSessionId"));assertEquals("Current native song",cold.getJSONObject("song").getString("name"));
        assertEquals("classic",cold.getString("visualizerMode"));assertTrue(cold.isNull("lyrics"));assertTrue(cold.isNull("coverUrl"));
        assertNull(RearColdVisualConfig.build(o,true,null,saved));
        for(String key:new String[]{"songKey","epoch","outputSessionId"})
            assertNull(RearColdVisualConfig.build(new JSONObject(o.toString()).put(key,""),false,null,saved));
        assertNull(RearColdVisualConfig.build(new JSONObject(o.toString()).put("engine","compatible"),false,null,saved));
        assertNull(RearColdVisualConfig.build(new JSONObject(o.toString()).put("engine","none"),false,null,saved));
        assertNotNull(RearColdVisualConfig.build(o,false,null,null));
    }

    @Test public void coldAppearanceRetainsOnlyValidatedIndependentRandomSettings() throws Exception {
        JSONObject raw=new JSONObject().put("visualizerMode","hanabi").put("randomVisualizer",new JSONObject()
            .put("enabled",true).put("modes",new org.json.JSONArray().put("hanabi").put("ext:local.bad").put("classic"))
            .put("seed","rear-123:rear").put("initialSongKey","private song id").put("outputSessionId","private output")
            .put("workshopOnly",true).put("workshopExtensionIds",new org.json.JSONArray().put("ext:tingyu.cinerama").put("ext:tingyu.cinerama").put("file:SECRET")));
        JSONObject cold=RearColdVisualConfig.build(owner(),false,null,raw);
        JSONObject policy=cold.getJSONObject("randomVisualizer");
        assertEquals("rear-123:rear",policy.getString("seed"));assertTrue(policy.getBoolean("workshopOnly"));
        assertEquals(2,policy.getJSONArray("modes").length());assertEquals("ext:tingyu.cinerama",policy.getJSONArray("workshopExtensionIds").getString(0));
        assertEquals(1,policy.getJSONArray("workshopExtensionIds").length());
        assertFalse(policy.has("initialSongKey"));assertFalse(policy.has("outputSessionId"));assertFalse(policy.toString().contains("SECRET"));
    }
    @Test public void currentExplicitFrontendStateAlwaysWins() throws Exception{
        for(JSONObject cfg:new JSONObject[]{
            new JSONObject().put("activePlaybackContext","stage").put("hasTrack",true),
            new JSONObject().put("activePlaybackContext","main").put("hasTrack",false),
            new JSONObject().put("activePlaybackContext","main").put("hasTrack",true)})
            assertNull(RearColdVisualConfig.build(owner(),false,cfg,new JSONObject()));
    }

    @Test public void fallbackCannotAuthorizeFixedStageByItself() throws Exception{
        JSONObject cold=RearColdVisualConfig.build(owner(),false,null,null);
        assertEquals("classic",RearFixedConfigProjection.deliver(cold,null).getString("visualizerMode"));
        assertEquals("classic",RearFixedConfigProjection.deliver(cold,"workshop-spoof-fixed").getString("visualizerMode"));
        assertEquals("workshop-moonfall-fixed",RearFixedConfigProjection.deliver(cold,"workshop-moonfall-fixed").getString("visualizerMode"));
    }
}
