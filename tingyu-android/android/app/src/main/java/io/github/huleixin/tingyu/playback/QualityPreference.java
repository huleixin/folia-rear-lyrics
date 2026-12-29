package io.github.huleixin.tingyu.playback;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import org.json.JSONObject;
import java.util.Set;
import java.util.Arrays;
import java.util.HashSet;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Consumer;

/** Process-wide requested online quality. Its profile follows the active network, not the UI lifecycle. */
public final class QualityPreference {
    private static final Set<String> VALID=new HashSet<>(Arrays.asList("standard","high","lossless","flac24bit","hires","master","jyeffect","atmos","atmos_plus","atmos_master","sky","vivid","qq_premium","dolby"));
    private static final String STORE="tingyu-quality-profiles", KEY="profiles";
    private static volatile String value="high", activeNetwork="mobile";
    private static volatile JSONObject profiles;
    private static Context context;
    private static ConnectivityManager manager;
    private static ConnectivityManager.NetworkCallback callback;
    private static final CopyOnWriteArrayList<Consumer<String>> listeners=new CopyOnWriteArrayList<>();
    private QualityPreference(){throw new AssertionError();}
    static synchronized void initialize(Context ctx) {
        if(context!=null||ctx==null)return;
        context=ctx.getApplicationContext();
        try{
            String saved=context.getSharedPreferences(STORE,Context.MODE_PRIVATE).getString(KEY,null);
            if(saved!=null)profiles=sanitized(new JSONObject(saved));
        }catch(Exception ignored){}
        manager=(ConnectivityManager)context.getSystemService(Context.CONNECTIVITY_SERVICE);
        activeNetwork=readNetwork();
        if(manager!=null){
            callback=new ConnectivityManager.NetworkCallback(){
                @Override public void onAvailable(Network n){refreshNetwork();}
                @Override public void onLost(Network n){refreshNetwork();}
                @Override public void onCapabilitiesChanged(Network n,NetworkCapabilities c){refreshNetwork();}
            };
            try{manager.registerDefaultNetworkCallback(callback);}catch(RuntimeException ignored){callback=null;}
        }
    }
    static String classifyNetwork(boolean wifi,boolean ethernet,boolean notMetered) {
        return notMetered&&(wifi||ethernet)?"wifi":"mobile";
    }
    private static String readNetwork(){
        try{
            Network n=manager==null?null:manager.getActiveNetwork();
            NetworkCapabilities c=n==null?null:manager.getNetworkCapabilities(n);
            if(c!=null)return classifyNetwork(c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI),
                c.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET),c.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED));
        }catch(RuntimeException ignored){}
        return "mobile";
    }
    private static synchronized void refreshNetwork(){
        String next=readNetwork();
        if(activeNetwork.equals(next))return;
        activeNetwork=next;
        if(profiles!=null)NativeAudioEngine.qualityPolicyChanged();
        for(Consumer<String> listener:listeners)listener.accept(next);
    }
    public static String network(){if(manager!=null)refreshNetwork();return activeNetwork;}
    static void addListener(Consumer<String> listener){listeners.addIfAbsent(listener);}
    static void removeListener(Consumer<String> listener){listeners.remove(listener);}
    public static boolean valid(String q){return VALID.contains(q);}
    private static JSONObject sanitized(JSONObject source){
        JSONObject result=new JSONObject();
        try {
            for(String net:new String[]{"wifi","mobile"}){
                JSONObject row=source.optJSONObject(net);
                if(row==null||!valid(row.optString("default")))return null;
                JSONObject providers=new JSONObject(), requested=row.optJSONObject("providers");
                if(requested!=null)for(String provider:new String[]{"qq","netease","kugou","bodian","qishui","kuwo","migu"}){
                    String q=requested.optString(provider);
                    if(valid(q))providers.put(provider,q);
                }
                result.put(net,new JSONObject().put("default",row.optString("default")).put("providers",providers));
            }
        }catch(Exception ignored){return null;}
        return result;
    }
    static synchronized boolean setProfiles(JSONObject data){
        JSONObject next=data==null?null:sanitized(data);
        if(next==null)return false;
        if(profiles!=null&&profiles.toString().equals(next.toString()))return true;
        profiles=next;
        if(context!=null)context.getSharedPreferences(STORE,Context.MODE_PRIVATE).edit().putString(KEY,next.toString()).apply();
        NativeAudioEngine.qualityPolicyChanged();
        return true;
    }
    public static void set(String quality){if(valid(quality))value=quality;}
    static String resolve(JSONObject p,String network,String provider,String fallback){
        JSONObject selected=p==null?null:p.optJSONObject(network);
        if(selected==null)return fallback;
        JSONObject perProvider=selected.optJSONObject("providers");
        String q=perProvider==null||provider==null?"":perProvider.optString(provider);
        return valid(q)?q:selected.optString("default",fallback);
    }
    public static String get(){return get((String)null);}
    public static String get(NativePlaylist.Track track){return get(track==null?null:track.providerId);}
    public static String get(String provider){return resolve(profiles,network(),provider,value);}
    public static boolean hasProfiles(){return profiles!=null;}
    public static synchronized void resetForTest(){
        if(manager!=null&&callback!=null)try{manager.unregisterNetworkCallback(callback);}catch(Exception ignored){}
        context=null;manager=null;callback=null;profiles=null;value="high";activeNetwork="mobile";listeners.clear();
    }
}