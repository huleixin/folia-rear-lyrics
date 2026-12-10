package io.github.huleixin.tingyu;

import android.net.Uri;
import android.os.SystemClock;
import org.json.JSONObject;
import java.util.Arrays;

/** Bounded native MAML receipts. None of these fields measures a physical display frame. */
final class ThemeAodReport {
    static JSONObject decode(Uri uri)throws Exception {
        String event=choice(uri,"event",null,"start","end","property","watchdog","fallback","probe-start","probe-property","probe-end","probe-layout","cover-bound","settle");
        String engine=choice(uri,"engine","legacy","legacy","lyrics-keyframe","probe-keyframe","probe-folme","ambient");
        String source=choice(uri,"source","tick","tick","provider-row","enter-aod","lifecycle");
        String reason=choice(uri,"reason","none","none","bootstrap","seek-or-resume","wrapped","paused","timeout","complete","interrupted");
        String build=uri.getQueryParameter("build"),row=uri.getQueryParameter("row");
        if(build==null||!build.matches("[A-Za-z0-9.-]{1,100}")||row!=null&&!row.matches("[0-9]{1,20}:-?[0-9]{1,10}"))throw new IllegalArgumentException("AOD report identity bounds");
        return new JSONObject().put("event",event).put("engine",engine).put("source",source).put("reason",reason).put("build",build).put("row",row==null?"":row)
            .put("phase",number(uri,"phase",0,0,1.01)).put("x",number(uri,"x",0,-4096,8192)).put("y",number(uri,"y",0,-4096,8192))
            .put("triggers",(int)number(uri,"triggers",0,0,9999999)).put("requestedFps",number(uri,"requestedFps",0,0,30))
            .put("themeTime",number(uri,"time",0,0,1e15)).put("receivedElapsedMs",SystemClock.elapsedRealtime())
            .put("frameSubmission","unavailable").put("physicalFrame","unverified");
    }
    private static double number(Uri uri,String key,double fallback,double min,double max){String raw=uri.getQueryParameter(key);double n=raw==null?fallback:Double.parseDouble(raw);if(!Double.isFinite(n)||n<min||n>max)throw new IllegalArgumentException("AOD report numeric bounds");return n;}
    private static String choice(Uri uri,String key,String fallback,String... allowed){String s=uri.getQueryParameter(key);if(s==null)s=fallback;if(s==null||!Arrays.asList(allowed).contains(s))throw new IllegalArgumentException("AOD report enum bounds");return s;}
}
