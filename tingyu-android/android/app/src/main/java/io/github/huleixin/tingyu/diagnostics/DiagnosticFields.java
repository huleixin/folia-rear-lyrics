package io.github.huleixin.tingyu.diagnostics;

import org.json.JSONObject;

import java.util.Iterator;
import java.util.Locale;

// android/app/src/main/java/io/github/huleixin/tingyu/diagnostics/DiagnosticFields.java
/**
 * 事件字段的白名单过滤器（纯 JVM，可单测）。
 *
 * <p>诊断日志最大的隐私风险不是「写了密码」，而是调用方顺手把整份响应体塞进 fields：
 * 里面可能有账号、Cookie、完整歌词、音频地址。这里只放行标量，并把键名命中敏感词的字段
 * 整条丢掉 —— 宁可少一条上下文，也不让用户的私人数据离开设备。
 */
public final class DiagnosticFields {
    public static final int MAX_VALUE_CHARS = 240;
    static final int MAX_KEY_CHARS = 32;

    private DiagnosticFields() {}

    /** 只保留 String / Number / Boolean；对象、数组、null 一律丢弃。 */
    public static JSONObject sanitize(JSONObject fields) {
        if (fields == null) return null;
        JSONObject out = new JSONObject();
        Iterator<String> keys = fields.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            if (key == null || key.isEmpty() || isSensitiveKey(key)) continue;
            Object value = fields.opt(key);
            try {
                if (value == null || value == JSONObject.NULL) continue;
                if (value instanceof Boolean || value instanceof Number) {
                    out.put(limit(key, MAX_KEY_CHARS), value);
                } else if (value instanceof String) {
                    out.put(limit(key, MAX_KEY_CHARS), limit((String) value, MAX_VALUE_CHARS));
                }
                // 其它类型（JSONObject / JSONArray / 集合）直接丢弃。
            } catch (Exception ignored) {
                // 单个字段失败不影响其它字段。
            }
        }
        return out;
    }

    private static final String WORKSHOP_FRAME = "workshop-scene-shift-frame";
    private static final String WORKSHOP_FAILED = "workshop-scene-shift-failed";
    private static final String WORKSHOP_HOST = "workshop-front-host";

    /** Only these known Workshop events have a typed, privacy-minimal extension schema. */
    public static boolean isWorkshopDiagnosticEvent(String module, String name) {
        return ("ui".equals(module) || "rear".equals(module)) &&isWorkshopDiagnosticName(name);
    }

    public static boolean isWorkshopDiagnosticName(String name){return oneOf(name,WORKSHOP_FRAME,WORKSHOP_FAILED,WORKSHOP_HOST);}

    /** Rebuild a Workshop WebView event from the closed native envelope, rather than trusting incoming JSONL. */
    public static JSONObject sanitizeWorkshopEnvelope(JSONObject raw,String session,long now) throws Exception {
        String module=raw.optString("m"),name=raw.optString("e");
        if(!isWorkshopDiagnosticEvent(module,name))return null;
        JSONObject out=new JSONObject();Object value=raw.opt("t");
        long at=integer(value,1,4000000000000L)?((Number)value).longValue():now;
        out.put("t",at);if(session!=null&&session.matches("(?i)[a-f0-9]{8}"))out.put("s",session);
        out.put("m",module);String level=raw.optString("l");out.put("l",oneOf(level,"debug","info","warn","error","fatal")?level:"info");out.put("e",name);
        JSONObject f=sanitizeWorkshopFields(module,name,raw.optJSONObject("f"));if(f.length()>0)out.put("f",f);
        return out;
    }

    public static JSONObject sanitizeWorkshopFields(String module, String name, JSONObject f) {
        JSONObject out = new JSONObject();
        if (!isWorkshopDiagnosticEvent(module, name) || f == null) return out;
        try {
            Object id=f.opt("id");
            if (oneOf(id, "ext:cloudy.huanjing", "ext:zilux.pixel-journey", "ext:folium.moonfall", "ext:wjk.sweet-lyrics", "ext:tingyu.hz52", "ext:tingyu.iron-time", "ext:tingyu.word-tide", "ext:tingyu.vinyl") &&
                (WORKSHOP_HOST.equals(name)||"ext:cloudy.huanjing".equals(id))) out.put("id",id);
            copyInteger(out,f,"version",1,1000000);
            copyEnum(out,f,"target","front","rear"); copyEnum(out,f,"host","player","settings-preview","rear");
            copyEnum(out,f,"scope","manual","song"); copyEnum(out,f,"nativeRoute","stage","settings","home","library","search","player","unknown");
            if(WORKSHOP_FRAME.equals(name)) copyEnum(out,f,"phase","no-lyrics","prelude","lyrics","paper-no-lyrics","paper-prelude","paper-lyrics","transparent-no-lyrics","transparent-prelude","transparent-interlude","transparent-lyrics");
            if(WORKSHOP_FAILED.equals(name)) copyEnum(out,f,"phase","init","render","resize","surface","resource","first-frame","context-lost","dispose","unknown");
            if(WORKSHOP_HOST.equals(name)) copyEnum(out,f,"status","mounted","covered","disabled","descriptor-unavailable","selection-conflict","first-frame-failed","fallback","ready");
            for(String key:new String[]{"width","height","cssWidth","cssHeight"}) copyInteger(out,f,key,0,16384);
            copyInteger(out,f,"lineCount",0,20000); copyInteger(out,f,"sections",0,4096);
            Object opacity=f.opt("effectiveOpacity"); if(bounded(opacity,0,1)) out.put("effectiveOpacity",((Number)opacity).doubleValue());
            for(String key:new String[]{"preview","covered","hostEnabled","documentVisible","cssVisible","showText","hostTransparent","stageTransparent"}) if(f.opt(key) instanceof Boolean) out.put(key,f.opt(key));
            // Legacy fields were seconds. Accept only bounded actual numbers and never arbitrary lyric-shaped strings.
            copyTime(out,f,"positionMs","clock"); copyTime(out,f,"firstLineStartMs","firstLyricTime");
            if(WORKSHOP_FAILED.equals(name)) {
                Object err=f.opt("errorType"); if(err==null||err==JSONObject.NULL)err=f.opt("error");
                if(err instanceof String)out.put("errorType",oneOf(err,"Error","TypeError","RangeError","ReferenceError","SyntaxError","SecurityError","InvalidStateError","NotSupportedError","AbortError","IndexSizeError","QuotaExceededError","NetworkError","renderer-error")?err:"renderer-error");
            }
        } catch(Exception ignored) { /* Never log rejected fields or error messages. */ }
        return out;
    }
    private static boolean oneOf(Object value,String... choices) {
        if(!(value instanceof String))return false;
        for(String item:choices)if(item.equals(value))return true;return false;
    }
    private static boolean bounded(Object value,double min,double max) {
        if(!(value instanceof Number))return false; double n=((Number)value).doubleValue();return Double.isFinite(n)&&n>=min&&n<=max;
    }
    private static boolean integer(Object value,long min,long max) {
        return bounded(value,min,max)&&((Number)value).doubleValue()==Math.rint(((Number)value).doubleValue());
    }
    private static void copyInteger(JSONObject out,JSONObject f,String key,long min,long max) throws Exception {
        Object value=f.opt(key);if(integer(value,min,max))out.put(key,((Number)value).longValue());
    }
    private static void copyEnum(JSONObject out,JSONObject f,String key,String... choices) throws Exception {
        Object value=f.opt(key);if(oneOf(value,choices))out.put(key,value);
    }
    private static void copyTime(JSONObject out,JSONObject f,String canonical,String seconds) throws Exception {
        Object value=f.opt(canonical);if(integer(value,0,86400000))out.put(canonical,((Number)value).longValue());
        else if(bounded(f.opt(seconds),0,86400))out.put(canonical,Math.round(((Number)f.opt(seconds)).doubleValue()*1000));
    }

    /**
     * 敏感键判定。刻意做得宽：多丢一个 bpm、少丢一个 token，代价完全不对等。
     * 命中即整条字段不落盘。
     */
    public static boolean isSensitiveKey(String key) {
        if (key == null) return true;
        String lower = key.toLowerCase(Locale.ROOT);
        return lower.contains("token") || lower.contains("cookie") || lower.contains("password")
            || lower.contains("secret") || lower.contains("authorization") || lower.contains("uin")
            || lower.contains("phone") || lower.contains("email") || lower.contains("lyric")
            || lower.contains("path") || lower.contains("file") || lower.contains("url")
            || lower.contains("nickname") || lower.contains("account");
    }

    public static String limit(String value, int max) {
        if (value == null) return "";
        String text = value.replace('\u0000', ' ').trim();
        return text.length() <= max ? text : text.substring(0, max) + "…";
    }
}
