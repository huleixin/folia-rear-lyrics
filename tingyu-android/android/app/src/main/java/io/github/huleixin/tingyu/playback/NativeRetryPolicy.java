package io.github.huleixin.tingyu.playback;

// android/app/src/main/java/io/github/huleixin/tingyu/playback/NativeRetryPolicy.java
/** Preserve decoder ownership on transient connections, never retry auth/HTTP/format failures blindly. */
final class NativeRetryPolicy {
    static boolean canRetry(int code,int attempts){return attempts<2&&(code==2001||code==2002);}
    static long rateLimitDelay(long retryAfterMs,boolean alreadyRetried){
        if(alreadyRetried||retryAfterMs>120_000L)return -1L;
        return Math.max(5_000L,retryAfterMs);
    }
    static long retryAfterMs(String value,long wallTimeMs){
        if(value==null)return 0L;
        try{
            long seconds=Long.parseLong(value.trim());
            if(seconds>Long.MAX_VALUE/1000L)return Long.MAX_VALUE;
            return Math.max(0L,seconds)*1000L;
        }catch(NumberFormatException ignored){
            java.text.SimpleDateFormat date=new java.text.SimpleDateFormat("EEE, dd MMM yyyy HH:mm:ss z",java.util.Locale.US);
            date.setLenient(false);
            try{return Math.max(0L,date.parse(value.trim()).getTime()-wallTimeMs);}
            catch(java.text.ParseException invalid){return 0L;}
        }
    }
    private NativeRetryPolicy(){}
}
