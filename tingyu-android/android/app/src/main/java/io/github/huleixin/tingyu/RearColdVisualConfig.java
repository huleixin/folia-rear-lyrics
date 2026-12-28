package io.github.huleixin.tingyu;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONObject;
import org.json.JSONArray;
import java.util.LinkedHashSet;
import java.util.Arrays;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;

/** App-owned recovery of a bounded, non-sensitive appearance only. Never persists a playback
 * lease, track, lyrics, image/URL, uploaded font, resource descriptor, credentials or entitlement. */
final class RearColdVisualConfig {
    private static final String FILE="rear_cold_visual_v1", KEY="appearance";
    private static final ExecutorService IO=Executors.newSingleThreadExecutor(r->{Thread t=new Thread(r,"rear-visual-state");t.setDaemon(true);return t;});
    private static volatile Context app;
    private static volatile String savedAppearance;
    private static volatile boolean loaded;
    private RearColdVisualConfig() {}

    static synchronized void prepare(Context context) {
        if(app!=null)return;
        app=context.getApplicationContext();
        IO.execute(()->{
            try {
                String raw=app.getSharedPreferences(FILE,Context.MODE_PRIVATE).getString(KEY,null);
                if(raw!=null&&raw.length()<=12*1024)savedAppearance=appearance(new JSONObject(raw)).toString();
            }catch(Exception ignored){savedAppearance=null;}
            finally{loaded=true;RearHostUpdates.changed();}
        });
    }
    static boolean enabled(){
        Context c=app;
        if(c==null||!loaded)return false;
        SharedPreferences p=c.getSharedPreferences("rear_lyrics",Context.MODE_PRIVATE);
        return p.getBoolean("auto_enabled",false)&&Arrays.asList("lsp","shizuku","theme").contains(p.getString("backend","shizuku"));
    }
    static void remember(Context context,JSONObject current){
        if(current==null||!"main".equals(current.optString("activePlaybackContext")))return;
        prepare(context);
        final String clean;
        try{clean=appearance(current).toString();}catch(Exception ignored){return;}
        if(clean.equals(savedAppearance))return;
        IO.execute(()->{
            if(clean.equals(savedAppearance))return;
            try{
                if(app.getSharedPreferences(FILE,Context.MODE_PRIVATE).edit().putString(KEY,clean).commit())savedAppearance=clean;
            }catch(Exception ignored){}
        });
    }
    // Persist only the user-selected, bounded random preference, never its last-song
    // receipt/initialSongKey, owner, selection generation, descriptor or entitlement.
    private static final java.util.Set<String> BUILTINS=new LinkedHashSet<>(Arrays.asList(
        "classic","cadenza","partita","fume","claddagh","cappella","tilt","diorama","monet","pendolo",
        "sonnet","tempera","lumiere","hanabi","nebbia","machi","metaphor","tune","miro","still"));
    static JSONObject randomPreference(JSONObject raw)throws Exception{
        if(raw==null||!Boolean.TRUE.equals(raw.opt("enabled")))return null;
        JSONArray modes=raw.optJSONArray("modes");
        LinkedHashSet<String> valid=new LinkedHashSet<>();
        if(modes!=null)for(int i=0;i<Math.min(64,modes.length());i++){
            String m=modes.optString(i);if(BUILTINS.contains(m))valid.add(m);
        }
        if(valid.isEmpty())return null;
        String seed=raw.optString("seed");
        if(!seed.matches("[A-Za-z0-9_.:-]{1,160}"))seed="rear-cold:rear";
        JSONObject clean=new JSONObject().put("enabled",true).put("modes",new JSONArray(valid)).put("seed",seed);
        if(Boolean.TRUE.equals(raw.opt("workshopDefaultAll")))clean.put("workshopDefaultAll",true);
        JSONArray extension=raw.optJSONArray("workshopExtensionIds");
        if(extension!=null){
            LinkedHashSet<String> ids=new LinkedHashSet<>();
            for(int i=0;i<Math.min(64,extension.length());i++){
                String id=extension.optString(i);
                if(id.length()<=96&&id.matches("ext:[a-z][a-z0-9]*(?:[.][a-z][a-z0-9-]*){1,5}"))ids.add(id);
            }
            clean.put("workshopExtensionIds",new JSONArray(ids));
        }
        if(Boolean.TRUE.equals(raw.opt("workshopOnly")))clean.put("workshopOnly",true);
        return clean;
    }
    /** Explicit editor updates also persist while the rear renderer is asleep/disabled.
     * Merge on the existing serialized IO queue; do not create a live playback receipt. */
    static java.util.concurrent.CompletableFuture<Boolean> rememberRandomPreference(Context context,JSONObject policy,String visualizerMode){
        java.util.concurrent.CompletableFuture<Boolean> done=new java.util.concurrent.CompletableFuture<>();
        prepare(context);
        final JSONObject clean;
        try{clean=randomPreference(policy);}catch(Exception rejected){done.complete(false);return done;}
        IO.execute(()->{
            try{
                JSONObject next=savedAppearance==null?appearance(new JSONObject()):new JSONObject(savedAppearance);
                if(BUILTINS.contains(visualizerMode))next.put("visualizerMode",visualizerMode);
                if(clean==null)next.remove("randomVisualizer");else next.put("randomVisualizer",clean);
                String wire=appearance(next).toString();
                if(wire.equals(savedAppearance)){done.complete(true);return;}
                boolean saved=app.getSharedPreferences(FILE,Context.MODE_PRIVATE).edit().putString(KEY,wire).commit();
                if(saved){savedAppearance=wire;RearHostUpdates.changed();}
                done.complete(saved);
            }catch(Exception ignored){done.complete(false);}
        });
        return done;
    }
    private static void flag(JSONObject from,JSONObject to,String key,boolean fallback)throws Exception{
        Object value=from.opt(key);to.put(key,value instanceof Boolean?value:fallback);
    }
    private static void num(JSONObject from,JSONObject to,String key,double min,double max,double fallback)throws Exception{
        Object raw=from.opt(key);double value=raw instanceof Number?((Number)raw).doubleValue():fallback;
        to.put(key,Double.isFinite(value)&&value>=min&&value<=max?value:fallback);
    }
    private static void choice(JSONObject from,JSONObject to,String key,String fallback,String... allowed)throws Exception{
        String value=from.optString(key);to.put(key,Arrays.asList(allowed).contains(value)?value:fallback);
    }
    private static JSONObject theme(JSONObject raw)throws Exception{
        if(raw==null)raw=new JSONObject();
        JSONObject out=new JSONObject().put("name","Rear recovery");
        String[] keys={"backgroundColor","primaryColor","accentColor","secondaryColor"};
        String[] defaults={"#09090B","#F4F4F5","#F4F4F5","#71717A"};
        for(int i=0;i<keys.length;i++){
            String v=raw.optString(keys[i]);out.put(keys[i],v.matches("#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?")?v:defaults[i]);
        }
        choice(raw,out,"fontStyle","sans","sans","serif","mono");
        choice(raw,out,"animationIntensity","normal","calm","normal","chaotic");
        return out;
    }
    static JSONObject appearance(JSONObject raw)throws Exception{
        JSONObject out=new JSONObject();
        choice(raw,out,"visualizerMode","classic","classic","cadenza","partita","fume","claddagh","cappella","tilt","diorama","monet","pendolo","sonnet","tempera","lumiere","hanabi","nebbia","machi","metaphor","tune","miro","still");
        out.put("theme",theme(raw.optJSONObject("theme"))).put("subtitleTheme",theme(raw.optJSONObject("subtitleTheme")));
        flag(raw,out,"isDaylight",false);flag(raw,out,"staticMode",false);flag(raw,out,"rearTapControls",false);
        flag(raw,out,"hideTranslationSubtitle",false);flag(raw,out,"showSubtitleTranslation",true);
        flag(raw,out,"showHarmonySubtitle",true);flag(raw,out,"subtitleOverlayBackground",false);
        num(raw,out,"lyricsFontScale",.5,2,1);num(raw,out,"subtitleFontScale",.5,2,1);num(raw,out,"visualizerOpacity",0,1,1);num(raw,out,"subtitleOverlayOpacity",0,1,.6);
        Object frameRate=raw.opt("visualizerFrameRate");
        if("off".equals(frameRate))out.put("visualizerFrameRate","off");
        else if(frameRate instanceof Number&&Arrays.asList(30d,60d,90d,120d).contains(((Number)frameRate).doubleValue()))out.put("visualizerFrameRate",((Number)frameRate).intValue());
        else out.put("visualizerFrameRate",30);
        choice(raw,out,"rearQuality","auto","auto","max","eco");
        choice(raw,out,"subtitleContentMode","translation","translation","romanization","none","both");
        JSONObject bg=raw.optJSONObject("background");
        if(bg==null)bg=new JSONObject();
        JSONObject cleanBg=new JSONObject().put("mode","latent");flag(bg,cleanBg,"transparent",false);
        out.put("background",cleanBg);
        // Miro settings contain only booleans and a bounded color mix. Preserve its cold-start
        // appearance without storing any media, artwork, user content or entitlement data.
        JSONObject tunings=raw.optJSONObject("visualizerTunings"),miro=tunings==null?null:tunings.optJSONObject("miro");
        if(miro!=null){
            JSONObject cleanMiro=new JSONObject();
            flag(miro,cleanMiro,"snowNight",false);flag(miro,cleanMiro,"swapTranslation",false);
            flag(miro,cleanMiro,"transparent",false);flag(miro,cleanMiro,"keywordColors",true);
            num(miro,cleanMiro,"themeColorMix",0,1,1);
            if(cleanMiro.optBoolean("transparent"))cleanMiro.put("snowNight",false);
            out.put("visualizerTunings",new JSONObject().put("miro",cleanMiro));
        }
        JSONObject random=randomPreference(raw.optJSONObject("randomVisualizer"));
        if(random!=null)out.put("randomVisualizer",random);
        return out;
    }
    static boolean realOwner(JSONObject track,boolean standby){
        if(track==null||standby||!"media3".equals(track.optString("engine")))return false;
        for(String key:new String[]{"songKey","outputSessionId","epoch"}){
            String value=track.optString(key);if(value.isEmpty()||value.length()>512)return false;
        }
        return true;
    }
    static JSONObject build(JSONObject track,boolean standby,JSONObject live,JSONObject stored)throws Exception{
        // Any currently published frontend config, even stage/no-track, has priority.
        if(live!=null||!realOwner(track,standby))return null;
        String songKey=track.getString("songKey");
        // No historical song content is loaded. Only current native identity/metadata is used.
        JSONObject result=appearance(stored==null?new JSONObject():stored);
        String title=track.optString("title");String artist=track.optString("artist");
        return result.put("activePlaybackContext","main").put("stageSource",JSONObject.NULL).put("hasTrack",true)
            .put("song",new JSONObject().put("id",songKey).put("name",title.substring(0,Math.min(title.length(),512))))
            .put("songArtist",artist.substring(0,Math.min(artist.length(),512))).put("songAlbum",JSONObject.NULL)
            .put("coverUrl",JSONObject.NULL).put("lyrics",JSONObject.NULL)
            .put("playbackSongKey",songKey).put("playbackEpoch",track.getString("epoch")).put("playbackSessionId",track.getString("outputSessionId"))
            .put("visualAssetsReady",true).put("seed",songKey).put("updatedAt",0);
    }
    static JSONObject candidate(JSONObject track,JSONObject live){
        if(!enabled())return null;
        try{return build(track,RearNativeTrack.standbyFor(track.optString("songKey")),live,savedAppearance==null?null:new JSONObject(savedAppearance));}
        catch(Exception ignored){return null;}
    }
}
