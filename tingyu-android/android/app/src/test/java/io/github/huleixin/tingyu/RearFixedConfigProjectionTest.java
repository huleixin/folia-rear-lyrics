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
 @Test public void exactApprovedModeRebindsOnlyDeliveredCopyToRealNativeOwner()throws Exception{
  JSONObject original=new JSONObject().put("activePlaybackContext","main").put("hasTrack",true).put("visualizerMode","classic")
   .put("playbackSongKey","old-song").put("playbackEpoch","old-epoch").put("playbackSessionId","old-session")
   .put("song",new JSONObject().put("name","Old fixture")).put("coverUrl","old-cover").put("lyrics",new JSONObject().put("lines",new JSONArray().put("old fixture")))
   .put("theme",new JSONObject().put("primaryColor","#ffffff"));
  JSONObject owner=new JSONObject().put("engine","media3").put("songKey","new-song").put("epoch","new-epoch").put("outputSessionId","new-session").put("title","Native now").put("artist","New artist");
  JSONObject fixed=RearFixedConfigProjection.deliverForOwner(original,"workshop-iron-time-v2-fixed",owner,false);
  assertEquals("workshop-iron-time-v2-fixed",fixed.getString("visualizerMode"));
  assertEquals("new-song",fixed.getString("playbackSongKey"));assertEquals("new-epoch",fixed.getString("playbackEpoch"));assertEquals("new-session",fixed.getString("playbackSessionId"));
  assertEquals("Native now",fixed.getJSONObject("song").getString("name"));assertTrue(fixed.isNull("lyrics"));assertTrue(fixed.isNull("coverUrl"));
  assertEquals("old-song",original.getString("playbackSongKey"));assertEquals("old-cover",original.getString("coverUrl"));assertFalse(original.isNull("lyrics"));
  assertEquals("#ffffff",fixed.getJSONObject("theme").getString("primaryColor"));
  JSONObject same=RearFixedConfigProjection.deliverForOwner(new JSONObject(original.toString()).put("playbackSongKey","new-song").put("playbackEpoch","new-epoch").put("playbackSessionId","new-session"),"workshop-iron-time-v2-fixed",owner,false);
  assertFalse(same.isNull("lyrics")); // exact current owner; preserve its normal supplied lyric data
  for(JSONObject invalid:new JSONObject[]{new JSONObject(owner.toString()).put("engine","compatible"),new JSONObject(owner.toString()).put("epoch","")})
   assertEquals("classic",RearFixedConfigProjection.deliverForOwner(original,"workshop-iron-time-v2-fixed",invalid,false).getString("visualizerMode"));
  assertEquals("classic",RearFixedConfigProjection.deliverForOwner(original,"workshop-iron-time-v2-fixed",owner,true).getString("visualizerMode"));
  for(JSONObject current:new JSONObject[]{new JSONObject(original.toString()).put("hasTrack",false),new JSONObject(original.toString()).put("activePlaybackContext","stage"),new JSONObject(original.toString()).put("staticMode",true)})
   assertEquals("classic",RearFixedConfigProjection.deliverForOwner(current,"workshop-iron-time-v2-fixed",owner,false).getString("visualizerMode"));
  assertEquals("classic",RearFixedConfigProjection.deliverForOwner(original,"workshop-spoof-fixed",owner,false).getString("visualizerMode"));
 }
 @Test public void unchangedFixedStyleStillIssuesNewRevisionForNativeOwner()throws Exception{
  JSONObject a=new JSONObject().put("songKey","a").put("epoch","e1").put("outputSessionId","s");
  JSONObject b=new JSONObject(a.toString()).put("epoch","e2");
  String mode="workshop-iron-time-v2-fixed";
  assertTrue(RearFixedConfigProjection.changed(RearFixedConfigProjection.fixedStamp(mode,a),RearFixedConfigProjection.fixedStamp(mode,b)));
  assertFalse(RearFixedConfigProjection.changed(RearFixedConfigProjection.fixedStamp(mode,a),RearFixedConfigProjection.fixedStamp(mode,a)));
 }
 @Test public void firstVisualRecoveryNeverWaitsForUnsupportedOrExplicitNonMainPlayback()throws Exception{
  JSONObject base=new JSONObject().put("activePlaybackContext","main").put("hasTrack",true);
  JSONObject owner=new JSONObject().put("engine","media3").put("songKey","song").put("epoch","epoch").put("outputSessionId","lease");
  assertTrue(RearFixedConfigProjection.firstVisualMayWait(base,owner,false));
  assertTrue(RearFixedConfigProjection.firstVisualMayWait(base,new JSONObject().put("engine","none"),false));
  assertTrue(RearFixedConfigProjection.firstVisualMayWait(base,new JSONObject().put("engine","handoff"),false));
  assertFalse(RearFixedConfigProjection.firstVisualMayWait(base,new JSONObject().put("engine","compatible"),false));
  assertFalse(RearFixedConfigProjection.firstVisualMayWait(base,owner,true));
  assertFalse(RearFixedConfigProjection.firstVisualMayWait(new JSONObject(base.toString()).put("staticMode",true),owner,false));
  assertFalse(RearFixedConfigProjection.firstVisualMayWait(new JSONObject(base.toString()).put("hasTrack",false),owner,false));
  assertFalse(RearFixedConfigProjection.firstVisualMayWait(new JSONObject(base.toString()).put("activePlaybackContext","stage"),owner,false));
 }
 @Test public void firstConfigGateTracksHostLeaseAndNewReaderNeverInheritsUnverifiedFirstFrame(){
  RearFixedConfigProjection.FirstConfigGate gate=new RearFixedConfigProjection.FirstConfigGate();
  gate.open("host1");assertTrue(gate.isFirst("host1",-1));assertTrue(gate.isFirst("host1",8));
  gate.delivered("other");assertTrue(gate.isFirst("host1",8));
  gate.delivered("host1");assertFalse(gate.isFirst("host1",8));assertTrue(gate.isFirst("host1",-1));
  gate.open("host2");assertFalse(gate.isFirst("host1",-1));assertTrue(gate.isFirst("host2",8));
  gate.delivered("host1");assertTrue(gate.isFirst("host2",8));
 }
}

