package io.github.huleixin.tingyu;

import org.json.JSONArray;
import org.json.JSONObject;

/** Pure ordinary-mode projection for the local experiment. No LSP-specific schema extension. */
final class RearFixedConfigProjection {
    private RearFixedConfigProjection(){}
    static boolean spoofed(String value){return value!=null&&value.startsWith("workshop-")&&value.endsWith("-fixed");}
    static JSONObject sanitize(JSONObject raw,String previous){
        if(raw==null)return null;
        try {
            String prior=previous==null||previous.isEmpty()||spoofed(previous)?"classic":previous;
            JSONObject originalPolicy=raw.optJSONObject("randomVisualizer");JSONArray originalModes=originalPolicy==null?null:originalPolicy.optJSONArray("modes");boolean dirty=spoofed(raw.optString("visualizerMode"))||spoofed(raw.optString("randomVisualizerSelectedMode"));
            if(originalModes!=null)for(int i=0;i<originalModes.length();i++)if(spoofed(originalModes.optString(i)))dirty=true;
            if(!dirty)return raw;
            JSONObject out=new JSONObject(raw.toString());
            if(spoofed(out.optString("visualizerMode")))out.put("visualizerMode",prior);
            if(spoofed(out.optString("randomVisualizerSelectedMode")))out.remove("randomVisualizerSelectedMode");
            JSONObject policy=out.optJSONObject("randomVisualizer");
            if(policy!=null){
                JSONArray modes=policy.optJSONArray("modes");
                if(modes!=null){
                    JSONArray clean=new JSONArray();for(int i=0;i<modes.length();i++){Object mode=modes.opt(i);if(!(mode instanceof String)||!spoofed((String)mode))clean.put(mode);}
                    if(clean.length()!=modes.length())policy.put("modes",clean);
                }
            }
            return out;
        }catch(Exception ignored){return null;}
    }
    static boolean mainTrackActive(JSONObject config){return config!=null&&"main".equals(config.optString("activePlaybackContext"))&&Boolean.TRUE.equals(config.opt("hasTrack"));}
    static JSONObject deliver(JSONObject normal,String approvedMode)throws Exception{
        JSONObject sanitized=sanitize(normal,"classic");
        if(sanitized==null)return null;JSONObject out=new JSONObject(sanitized.toString());
        if(mainTrackActive(normal)&&("workshop-scene-shift-fixed".equals(approvedMode)||"workshop-pixel-journey-fixed".equals(approvedMode)||"workshop-moonfall-fixed".equals(approvedMode)||"workshop-sweet-lyrics-fixed".equals(approvedMode)||"workshop-hz52-fixed".equals(approvedMode)||"workshop-iron-time-fixed".equals(approvedMode)||"workshop-word-tide-fixed".equals(approvedMode)||"workshop-vinyl-fixed".equals(approvedMode)||"workshop-hz52-v2-fixed".equals(approvedMode)||"workshop-iron-time-v2-fixed".equals(approvedMode)||"workshop-word-tide-v2-fixed".equals(approvedMode)||"workshop-vinyl-v2-fixed".equals(approvedMode))){
            out.put("visualizerMode",approvedMode);
            // Do not modify saved config. The existing ordinary override is already selected natively.
            out.remove("randomVisualizer");out.remove("randomVisualizerSelectedMode");out.remove("randomVisualizerSongKey");
        }
        return out;
    }
    /** The existing ordinary app UI remains authoritative; repeated config publishes do not clear. */
    static boolean ordinaryModeChanged(JSONObject before,JSONObject after){
        if(before==null||after==null)return false;
        JSONObject policy=after.optJSONObject("randomVisualizer");if(policy!=null&&policy.optBoolean("enabled"))return false;
        String previous=before.optString("visualizerMode"),next=after.optString("visualizerMode");
        return !previous.equals(next)&&java.util.Arrays.asList("classic","cadenza","partita","fume","claddagh","cappella","tilt","diorama","monet","pendolo","sonnet","tempera","lumiere","hanabi","nebbia","machi","metaphor","tune","still").contains(next);
    }
    /** A revision changes on a fixed override activation/deactivation, independent from old config revision. */
    static boolean changed(String before,String after){return !java.util.Objects.equals(before,after);}
}
