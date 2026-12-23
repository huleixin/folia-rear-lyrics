package io.github.huleixin.tingyu;
import io.github.huleixin.tingyu.diagnostics.DiagnosticFields;
import org.json.JSONObject;
import org.junit.Test;
import static org.junit.Assert.*;

public final class WorkshopDiagnosticFieldsTest {
    @Test public void typedRendererMetadataWithoutTrackOrLyrics() throws Exception {
        JSONObject raw=new JSONObject().put("id","ext:cloudy.huanjing").put("version",2).put("target","front").put("host","settings-preview").put("preview",true).put("phase","lyrics").put("width",1080).put("height",1920).put("lineCount",42).put("firstLyricTime",2.25).put("clock",3.125).put("sections",8).put("hostTransparent",false).put("stageTransparent",true).put("cssVisible",true).put("effectiveOpacity",0.8).put("track","private-song-hash").put("lyrics","private lyrics").put("coverUrl","https://secret.invalid").put("cookie","secret").put("ref","private");
        JSONObject out=DiagnosticFields.sanitizeWorkshopFields("ui","workshop-scene-shift-frame",raw);
        assertEquals("ext:cloudy.huanjing",out.getString("id"));assertEquals(2,out.getInt("version"));assertEquals("settings-preview",out.getString("host"));assertEquals(42,out.getInt("lineCount"));assertEquals(3125,out.getInt("positionMs"));assertEquals(2250,out.getInt("firstLineStartMs"));assertTrue(out.getBoolean("stageTransparent"));assertEquals(0.8,out.getDouble("effectiveOpacity"),0.001);
        for(String k:new String[]{"track","lyrics","coverUrl","cookie","ref","clock","firstLyricTime"})assertFalse(out.has(k));
        assertEquals(out.toString(),DiagnosticFields.sanitizeWorkshopFields("ui","workshop-scene-shift-frame",out).toString());
    }
    @Test public void malformedAndPrivateFieldsAreNeverCopied() throws Exception {
        JSONObject bad=new JSONObject().put("id","ext:untrusted.private").put("version",-1).put("target","https://private.invalid").put("host","other").put("lineCount","123").put("firstLyricTime","private lyrics").put("width",999999).put("effectiveOpacity",2).put("preview",1).put("cookie","password");
        assertEquals(0,DiagnosticFields.sanitizeWorkshopFields("ui","workshop-scene-shift-frame",bad).length());
        JSONObject error=DiagnosticFields.sanitizeWorkshopFields("ui","workshop-scene-shift-failed",new JSONObject().put("id","ext:cloudy.huanjing").put("phase","render").put("error","Bearer private"));
        assertEquals("renderer-error",error.getString("errorType"));assertFalse(error.has("error"));
        JSONObject host=DiagnosticFields.sanitizeWorkshopFields("ui","workshop-front-host",new JSONObject().put("id","ext:folium.moonfall").put("host","player").put("status","mounted").put("nativeRoute","stage"));
        assertEquals("ext:folium.moonfall",host.getString("id"));assertEquals("mounted",host.getString("status"));
        assertEquals(0,DiagnosticFields.sanitizeWorkshopFields("audio","workshop-scene-shift-frame",bad).length());
    }
    @Test public void nativeWebViewEnvelopeRebuiltAndUnknownModuleRejected() throws Exception {
        JSONObject raw=new JSONObject().put("t",1700000000000L).put("m","ui").put("e","workshop-scene-shift-frame").put("l","info").put("s","private-session").put("r","song-identity").put("secret","private").put("f",new JSONObject().put("phase","prelude").put("positionMs",1000).put("track","private"));
        JSONObject safe=DiagnosticFields.sanitizeWorkshopEnvelope(raw,"abcde123",1700000005000L);
        assertEquals("abcde123",safe.getString("s"));assertEquals(1700000000000L,safe.getLong("t"));assertEquals("prelude",safe.getJSONObject("f").getString("phase"));assertEquals(1000,safe.getJSONObject("f").getInt("positionMs"));assertFalse(safe.has("r"));assertFalse(safe.has("secret"));assertFalse(safe.getJSONObject("f").has("track"));
        assertNull(DiagnosticFields.sanitizeWorkshopEnvelope(raw.put("m","audio"),"abcde123",1700000005000L));
        assertFalse(DiagnosticFields.sanitizeWorkshopEnvelope(raw.put("m","ui"),"invalid-session",1700000005000L).has("s"));
    }
    @Test public void actualPaperTransparentPhasesAndReadyReceiptRemainBounded() throws Exception {
        for(String background:new String[]{"paper","transparent"})for(String phase:new String[]{"no-lyrics","prelude","lyrics"}){
            String value=background+"-"+phase;
            JSONObject f=DiagnosticFields.sanitizeWorkshopFields("ui","workshop-scene-shift-frame",new JSONObject().put("id","ext:cloudy.huanjing").put("host","player").put("phase",value).put("covered",false));
            assertEquals(value,f.getString("phase"));assertFalse(f.getBoolean("covered"));
        }
        JSONObject host=DiagnosticFields.sanitizeWorkshopFields("ui","workshop-front-host",new JSONObject().put("id","ext:cloudy.huanjing").put("host","player").put("status","ready").put("preview",false).put("covered",true).put("nativeRoute","stage"));
        assertEquals("ready",host.getString("status"));assertTrue(host.getBoolean("covered"));
        assertEquals(0,DiagnosticFields.sanitizeWorkshopFields("ui","workshop-scene-shift-frame",new JSONObject().put("phase","paper-private-song").put("covered","true")).length());
        assertEquals(0,DiagnosticFields.sanitizeWorkshopFields("ui","workshop-front-host",new JSONObject().put("status","ready-private-song")).length());
    }
}
