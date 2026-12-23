package io.github.huleixin.tingyu;
import org.json.*;
import org.junit.Test;
import static org.junit.Assert.*;
public class RearFixedConfigProjectionTest {
 @Test public void spoofCannotActivateAndSavedFallbackSurvives() throws Exception{
  JSONObject raw=new JSONObject().put("visualizerMode","workshop-moonfall-fixed").put("randomVisualizer",new JSONObject().put("modes",new JSONArray().put("classic").put("workshop-pixel-journey-fixed"))).put("randomVisualizerSelectedMode","workshop-unknown-fixed");
  JSONObject safe=RearFixedConfigProjection.sanitize(raw,"tune");
  assertEquals("tune",safe.getString("visualizerMode"));assertFalse(safe.has("randomVisualizerSelectedMode"));assertEquals(1,safe.getJSONObject("randomVisualizer").getJSONArray("modes").length());
  assertEquals("workshop-moonfall-fixed",raw.getString("visualizerMode"));
  assertEquals("classic",RearFixedConfigProjection.deliver(raw,null).getString("visualizerMode"));
  assertEquals("classic",RearFixedConfigProjection.deliver(raw,"workshop-unknown-fixed").getString("visualizerMode"));
 }
 @Test public void ordinaryExplicitModeWinsButRepeatedConfigOrRawSpoofDoesNotClear()throws Exception{
  JSONObject prior=new JSONObject().put("visualizerMode","classic");
  assertFalse(RearFixedConfigProjection.ordinaryModeChanged(prior,new JSONObject().put("visualizerMode","classic").put("cover","new")));
  assertFalse(RearFixedConfigProjection.ordinaryModeChanged(prior,RearFixedConfigProjection.sanitize(new JSONObject().put("visualizerMode","workshop-scene-shift-fixed"),"classic")));
  assertFalse(RearFixedConfigProjection.ordinaryModeChanged(prior,new JSONObject().put("visualizerMode","unknown")));
  assertTrue(RearFixedConfigProjection.ordinaryModeChanged(prior,new JSONObject().put("visualizerMode","tune")));
  assertFalse(RearFixedConfigProjection.ordinaryModeChanged(prior,new JSONObject().put("visualizerMode","tune").put("randomVisualizer",new JSONObject().put("enabled",true))));
 }
 @Test public void onlyActualMainPlaybackWithBooleanTrackMayProject()throws Exception{
  JSONObject base=new JSONObject().put("visualizerMode","classic").put("randomVisualizer",new JSONObject().put("enabled",true));
  assertFalse(RearFixedConfigProjection.mainTrackActive(null));
  assertFalse(RearFixedConfigProjection.mainTrackActive(base));
  for(JSONObject invalid:new JSONObject[]{
    new JSONObject(base.toString()).put("activePlaybackContext","stage").put("hasTrack",true),
    new JSONObject(base.toString()).put("activePlaybackContext","main"),
    new JSONObject(base.toString()).put("activePlaybackContext","main").put("hasTrack",false),
    new JSONObject(base.toString()).put("activePlaybackContext","main").put("hasTrack","true"),
    new JSONObject(base.toString()).put("hasTrack",true)
  }){
     assertFalse(RearFixedConfigProjection.mainTrackActive(invalid));
     JSONObject ordinary=RearFixedConfigProjection.deliver(invalid,"workshop-scene-shift-fixed");
     assertEquals("classic",ordinary.getString("visualizerMode"));assertTrue(ordinary.has("randomVisualizer"));assertEquals(invalid.toString(),ordinary.toString());
  }
  JSONObject actual=new JSONObject(base.toString()).put("activePlaybackContext","main").put("hasTrack",true);
  assertTrue(RearFixedConfigProjection.mainTrackActive(actual));
  assertEquals("workshop-scene-shift-fixed",RearFixedConfigProjection.deliver(actual,"workshop-scene-shift-fixed").getString("visualizerMode"));
 }
 @Test public void exactApprovedProjectionOnlyTouchesCopyAndOrdinaryMode() throws Exception{
  JSONObject normal=new JSONObject().put("activePlaybackContext","main").put("hasTrack",true).put("visualizerMode","classic").put("randomVisualizer",new JSONObject().put("enabled",true)).put("randomVisualizerSelectedMode","tune").put("randomVisualizerSongKey","song").put("visualizerTunings",new JSONObject().put("classic",new JSONObject().put("size",1)));
  JSONObject fixed=RearFixedConfigProjection.deliver(normal,"workshop-scene-shift-fixed");
  assertEquals("workshop-scene-shift-fixed",fixed.getString("visualizerMode"));assertFalse(fixed.has("randomVisualizer"));assertFalse(fixed.has("randomVisualizerSelectedMode"));assertFalse(fixed.has("randomVisualizerSongKey"));
  assertTrue(fixed.has("visualizerTunings"));assertTrue(normal.has("randomVisualizer"));assertEquals("classic",normal.getString("visualizerMode"));
  JSONObject fallback=RearFixedConfigProjection.deliver(normal,null);
  assertEquals(normal.toString(),fallback.toString());assertTrue(fallback.has("randomVisualizer"));
  assertTrue(RearFixedConfigProjection.changed(null,"workshop-scene-shift-fixed"));assertTrue(RearFixedConfigProjection.changed("workshop-scene-shift-fixed",null));assertFalse(RearFixedConfigProjection.changed(null,null));assertFalse(RearFixedConfigProjection.changed("workshop-scene-shift-fixed","workshop-scene-shift-fixed"));
 }
}

