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
        if(mainTrackActive(normal)&&("workshop-scene-shift-fixed".equals(approvedMode)||"workshop-pixel-journey-fixed".equals(approvedMode)||"workshop-moonfall-fixed".equals(approvedMode)||"workshop-sweet-lyrics-fixed".equals(approvedMode)||"workshop-hz52-fixed".equals(approvedMode)||"workshop-iron-time-fixed".equals(approvedMode)||"workshop-word-tide-fixed".equals(approvedMode)||"workshop-vinyl-fixed".equals(approvedMode)||"workshop-hz52-v2-fixed".equals(approvedMode)||"workshop-iron-time-v2-fixed".equals(approvedMode)||"workshop-word-tide-v2-fixed".equals(approvedMode)||"workshop-vinyl-v2-fixed".equals(approvedMode)||"workshop-cinerama-fixed".equals(approvedMode)||"workshop-huayu-fixed".equals(approvedMode)||"workshop-wave-light-fixed".equals(approvedMode)||"workshop-visualizer-jump-fixed".equals(approvedMode)||"workshop-zhaixing-fixed".equals(approvedMode)||"workshop-cocteau-dreams-fixed".equals(approvedMode)||"workshop-letterpress-fixed".equals(approvedMode)||"workshop-stellar-stub-fixed".equals(approvedMode)||"workshop-sandglint-fixed".equals(approvedMode)||"workshop-lizi-665-color-gazette-fixed".equals(approvedMode)||"workshop-lizi-663-spring-verse-fixed".equals(approvedMode)||"workshop-lizi-664-deep-specimen-fixed".equals(approvedMode))){
            out.put("visualizerMode",approvedMode);
            // Do not modify saved config. The existing ordinary override is already selected natively.
            out.remove("randomVisualizer");out.remove("randomVisualizerSelectedMode");out.remove("randomVisualizerSongKey");
        }
        return out;
    }
    /**
     * LSP's ordinary renderer receipt must describe the same admitted Media3 owner as this
     * snapshot. A sleeping foreground WebView may still contain the previous song's config;
     * bind only an already-approved fixed mode's delivered copy, never the persisted config.
     */
    static JSONObject deliverForOwner(JSONObject normal,String approvedMode,JSONObject track,boolean standby)throws Exception{
        if(!mainTrackActive(normal)||normal.optBoolean("staticMode")||!RearColdVisualConfig.realOwner(track,standby))
            return deliver(normal,null);
        JSONObject out=deliver(normal,approvedMode);
        if(out==null||approvedMode==null||!approvedMode.equals(out.optString("visualizerMode"))||!spoofed(approvedMode))return out;
        String song=track.getString("songKey"),epoch=track.getString("epoch"),session=track.getString("outputSessionId");
        boolean matches=song.equals(out.optString("playbackSongKey"))&&epoch.equals(out.optString("playbackEpoch"))&&session.equals(out.optString("playbackSessionId"));
        if(!matches){
            String title=track.optString("title"),artist=track.optString("artist");
            out.put("playbackSongKey",song).put("playbackEpoch",epoch).put("playbackSessionId",session)
                .put("song",new JSONObject().put("id",song).put("name",title.substring(0,Math.min(512,title.length()))))
                .put("songArtist",artist.substring(0,Math.min(512,artist.length()))).put("songAlbum",JSONObject.NULL)
                .put("coverUrl",JSONObject.NULL).put("lyrics",JSONObject.NULL).put("seed",song);
            out.remove("rearWorkshopStage");out.remove("rearStageProSelection");
        }
        return out;
    }
    /** Used under the rear-state monitor. A native card can own both an outer
     * wallpaper document and a freshly-created inner lyrics document. Each
     * reader with no accepted revision must get a verified first choice. */
    static final class FirstConfigGate {
        private String session="";
        private boolean delivered;
        void open(String next){if(!session.equals(next)){session=next;delivered=false;}}
        boolean isFirst(String current,int knownRevision){return session.equals(current)&&(!delivered||knownRevision<0);}
        void delivered(String current){if(session.equals(current))delivered=true;}
    }
    /** Only a legitimate first main-playback visual can wait for native restoration.
     * Compatible output and explicit no-track/stage/static are terminal for this scope. */
    static boolean firstVisualMayWait(JSONObject current,JSONObject track,boolean standby){
        if(!mainTrackActive(current)||current.optBoolean("staticMode")||track==null||standby)return false;
        String engine=track.optString("engine");
        return RearColdVisualConfig.realOwner(track,false)||"none".equals(engine)||"handoff".equals(engine);
    }
    /** A same-style song change must issue a fresh config receipt for the new native owner. */
    static String fixedStamp(String mode,JSONObject track){
        if(mode==null||track==null)return null;
        return new JSONArray().put(mode).put(track.optString("songKey")).put(track.optString("epoch")).put(track.optString("outputSessionId")).toString();
    }
    /** The existing ordinary app UI remains authoritative; repeated config publishes do not clear. */
    static boolean ordinaryModeChanged(JSONObject before,JSONObject after){
        if(before==null||after==null)return false;
        JSONObject policy=after.optJSONObject("randomVisualizer");if(policy!=null&&policy.optBoolean("enabled"))return false;
        String previous=before.optString("visualizerMode"),next=after.optString("visualizerMode");
        return !previous.equals(next)&&java.util.Arrays.asList("classic","cadenza","partita","fume","claddagh","cappella","tilt","diorama","monet","pendolo","sonnet","tempera","lumiere","hanabi","nebbia","machi","metaphor","tune","miro","still").contains(next);
    }
    /** A revision changes on a fixed override activation/deactivation, independent from old config revision. */
    static boolean changed(String before,String after){return !java.util.Objects.equals(before,after);}
}
