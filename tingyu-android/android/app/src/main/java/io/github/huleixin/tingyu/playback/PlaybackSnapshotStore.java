package io.github.huleixin.tingyu.playback;

import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;

// android/app/src/main/java/io/github/huleixin/tingyu/playback/PlaybackSnapshotStore.java
/** Versioned queue and small cursor, each atomically replaced with last-good backup. No audio URLs. */
public final class PlaybackSnapshotStore {
    private static final long STORE_BYTES=32L*1024*1024;
    private static final int PAGE_BYTES=256*1024, PAGE_ROWS=128;
    private static final long TRANSFER_IDLE_MS=120_000L;
    private final File dir;
    private final Set<String> validPrimary=new HashSet<>();
    private Set<String> queueKeys=new HashSet<>();
    private JSONObject queue, cursor, intent;
    private long queueEpoch;
    private PendingWrite pending;
    private static final class PendingWrite {
        final String token=UUID.randomUUID().toString();
        final JSONObject snapshot;
        final JSONArray rows=new JSONArray(),order=new JSONArray();
        final long expected;
        final int total;
        long estimatedBytes,lastAt=System.currentTimeMillis();
        PendingWrite(JSONObject header,long expected,int total,long bytes){
            this.snapshot=header;this.expected=expected;this.total=total;estimatedBytes=bytes;
        }
    }
    private long intentRevision;
    private JSONArray nativeOrder;
    private String nativeMode,nativeLoopMode;
    private String nativeAnchor = "";
    private String state = "empty";
    PlaybackSnapshotStore(File dir) {
        this.dir=dir; dir.mkdirs();
        queue=read("queue");
        if(queue!=null) {
            if(queue.optInt("v")!=1)state="unsupported";
            else if(!valid(queue))state="corrupt";
            else {state=queue.optBoolean("cleared")?"cleared":"restored";indexQueue();}
        } else if(new File(dir,"queue.json").exists() || new File(dir,"queue.bak").exists())state="corrupt";
        cursor=read("cursor");intent=read("intent");
        intentRevision=intent==null?0:intent.optLong("revision");
        if(intent!=null&&intent.optBoolean("cleared")&&(queue==null||intentRevision>=queue.optLong("revision")))state="cleared";
    }
    public synchronized JSONObject read() throws Exception {return read(false);}
    /** A small header lets the WebView discover the full queue without one huge bridge message. */
    public synchronized JSONObject readHeader() throws Exception {return read(true);}
    private JSONObject read(boolean paged) throws Exception {
        expireTransfer();
        JSONObject out=new JSONObject().put("status",state).put("revision",revision());
        if(!"restored".equals(state))return out;
        JSONObject result;
        if(paged){
            result=new JSONObject();
            java.util.Iterator<String> fields=queue.keys();
            while(fields.hasNext()){
                String field=fields.next();
                if(!"queue".equals(field)&&!"order".equals(field))result.put(field,queue.opt(field));
            }
            result.put("queue",new JSONArray()).put("order",new JSONArray());
            out.put("paged",new JSONObject().put("total",queue.optJSONArray("queue").length()).put("epoch",queueEpoch));
        }else result=new JSONObject(queue.toString());
        if(cursor!=null && cursor.optInt("v")==1 && queue.optString("id").equals(cursor.optString("queueId"))
                && contains(cursor.optString("currentKey"))) {
            result.put("currentKey",cursor.optString("currentKey")).put("positionMs",Math.max(0,cursor.optLong("positionMs")))
                .put("mode",cursor.optString("mode",queue.optString("mode")))
                .put("stopped",cursor.optBoolean("stopped")).put("wasPaused",cursor.optBoolean("paused",true));
        }
        if(intent!=null&&intent.optBoolean("stopped")&&queue.optString("id").equals(intent.optString("queueId")))result.put("stopped",true);
        return out.put("status",result.optBoolean("stopped")?"stopped":"restored").put("snapshot",result);
    }
    public synchronized JSONObject readPage(long epoch,int offset) throws Exception {
        expireTransfer();
        if(epoch!=queueEpoch||!"restored".equals(state))throw new IOException("queue-page-stale");
        JSONArray rows=queue.optJSONArray("queue"),order=queue.optJSONArray("order");
        if(rows==null||order==null||offset<0||offset>=rows.length())throw new IOException("queue-page-offset");
        JSONArray pageRows=new JSONArray(),pageOrder=new JSONArray();
        int bytes=0;
        for(int i=offset;i<rows.length()&&i-offset<PAGE_ROWS;i++){
            JSONObject row=rows.getJSONObject(i);
            String key=order.getString(i);
            int size=byteSize(row)+byteSize(JSONObject.quote(key))+8;
            if(size>PAGE_BYTES)throw new IOException("row-budget");
            if(i>offset&&bytes+size>PAGE_BYTES)break;
            pageRows.put(row);pageOrder.put(key);bytes+=size;
        }
        return new JSONObject().put("epoch",epoch).put("total",rows.length()).put("offset",offset)
            .put("rows",pageRows).put("order",pageOrder);
    }
    public synchronized long revision(){return Math.max(intentRevision,queue==null?0:queue.optLong("revision"));}
    public synchronized boolean contains(String key) {
        return key!=null&&!key.isEmpty()&&queueKeys.contains(key);
    }
    private void indexQueue(){
        Set<String> next=new HashSet<>();
        JSONArray rows=queue==null?null:queue.optJSONArray("queue");
        if(rows!=null)for(int i=0;i<rows.length();i++){JSONObject row=rows.optJSONObject(i);if(row!=null)next.add(row.optString("songKey"));}
        queueKeys=next;
    }
    private static int byteSize(Object value){return value.toString().getBytes(StandardCharsets.UTF_8).length;}
    private void expireTransfer(){
        if(pending!=null&&System.currentTimeMillis()-pending.lastAt>TRANSFER_IDLE_MS)pending=null;
    }
    public synchronized String beginWrite(JSONObject header,long expected,int total) throws Exception {
        expireTransfer();
        if(expected!=revision())throw new IOException("stale-revision");
        if(header==null||header.optInt("v")!=1||header.has("queue")||header.has("order")||total<0
            ||header.optBoolean("cleared")!=(total==0)||byteSize(header)>PAGE_BYTES)
            throw new IOException("invalid-header");
        pending=new PendingWrite(new JSONObject(header.toString()),expected,total,byteSize(header));
        return pending.token;
    }
    private PendingWrite pendingWrite(String token) throws IOException {
        expireTransfer();
        if(pending==null||!pending.token.equals(token))throw new IOException("transfer-expired");
        if(pending.expected!=revision()){pending=null;throw new IOException("stale-revision");}
        return pending;
    }
    public synchronized void appendWrite(String token,int offset,JSONArray rows,JSONArray order) throws Exception {
        PendingWrite write=pendingWrite(token);
        if(rows==null||order==null||rows.length()==0||rows.length()>PAGE_ROWS||rows.length()!=order.length()
            ||offset!=write.rows.length()||rows.length()>write.total-offset)
            throw new IOException("invalid-page");
        long bytes=(long)byteSize(rows)+byteSize(order);
        if(bytes>PAGE_BYTES||write.estimatedBytes+bytes>STORE_BYTES)throw new IOException("snapshot-budget");
        for(int i=0;i<rows.length();i++){
            if(rows.optJSONObject(i)==null||!(order.opt(i) instanceof String))throw new IOException("invalid-page");
        }
        for(int i=0;i<rows.length();i++){write.rows.put(rows.get(i));write.order.put(order.get(i));}
        write.estimatedBytes+=bytes;write.lastAt=System.currentTimeMillis();
    }
    public synchronized long commitWrite(String token,String liveKey,JSONObject liveUpdate) throws Exception {
        PendingWrite write=pendingWrite(token);
        if(write.rows.length()!=write.total)throw new IOException("incomplete-transfer");
        // This object is entirely owned by the staging transaction; no extra full
        // JSON clone (and no partial data visible on disk) is needed at commit.
        JSONObject next=write.snapshot.put("queue",write.rows).put("order",write.order);
        if(liveUpdate!=null&&next.optString("currentKey").equals(liveKey)){
            next.put("positionMs",liveUpdate.optLong("positionMs",next.optLong("positionMs")))
                .put("capturedAt",liveUpdate.optLong("capturedAt",next.optLong("capturedAt")))
                .put("mode",liveUpdate.optString("mode",next.optString("mode")))
                .put("loopMode",liveUpdate.optString("loopMode",next.optString("loopMode")));
        }
        pending=null;
        return saveOwned(next,write.expected,liveKey);
    }
    public synchronized void abortWrite(String token){if(pending!=null&&pending.token.equals(token))pending=null;}
    public synchronized long save(JSONObject incoming,long expected,String liveKey) throws Exception {
        if(expected!=revision())throw new IOException("stale-revision");
        if(incoming==null)throw new IOException("invalid-queue");
        return saveOwned(new JSONObject(incoming.toString()),expected,liveKey);
    }
    private long saveOwned(JSONObject next,long expected,String liveKey) throws Exception {
        expireTransfer();
        if(expected!=revision())throw new IOException("stale-revision");
        if(next.optInt("v")!=1||!valid(next))throw new IOException("invalid-queue");
        if(liveKey!=null&&!liveKey.isEmpty()&&!next.optBoolean("cleared")&&!liveKey.equals(next.optString("currentKey")))
            throw new IOException("stale-js-current");
        if(nativeOrder!=null && nativeOrder.length()>0 && next.optString("currentKey").equals(nativeAnchor)
                && next.optString("mode").equals(nativeMode) && (queue==null||sameRows(queue,next)))
            next.put("order",mergeOrder(next.optJSONArray("order"),nativeOrder,next.optJSONArray("queue"))).put("loopMode",nativeLoopMode);
        next.put("v",1).put("revision",revision()+1).put("id",UUID.randomUUID().toString()).put("at",System.currentTimeMillis());
        if(liveKey!=null&&!liveKey.isEmpty()&&cursor!=null && next.optString("currentKey").equals(cursor.optString("currentKey"))&&cursor.optLong("at")>=next.optLong("capturedAt")) {
            next.put("positionMs",cursor.optLong("positionMs",0));
        }
        if(next.optBoolean("cleared")) {
            intent=new JSONObject().put("v",1).put("cleared",true).put("revision",next.optLong("revision"));
            atomic("intent",intent);intentRevision=next.optLong("revision");state="cleared";queueEpoch++;
        } else if(queue!=null && next.optString("currentKey").equals(queue.optString("currentKey")) &&
            ((cursor!=null&&cursor.optBoolean("stopped"))||(intent!=null&&intent.optBoolean("stopped"))))next.put("stopped",true);
        atomic("queue",next);
        queue=next; cursor=null; state=next.optBoolean("cleared")?"cleared":"restored";indexQueue();queueEpoch++;pending=null;
        if(!next.optBoolean("cleared")){intent=null;intentRevision=0;new File(dir,"intent.json").delete();new File(dir,"intent.bak").delete();}
        return revision();
    }
    public synchronized boolean checkpoint(String key,long position,boolean paused,String mode,boolean stopped) throws Exception {
        expireTransfer();
        if(stopped&&!contains(key)&&!"cleared".equals(state)){
            JSONObject marker=new JSONObject().put("v",1).put("cleared",true).put("revision",revision()+1);
            atomic("intent",marker);intent=marker;intentRevision=marker.optLong("revision");state="cleared";queueEpoch++;pending=null;return true;
        }
        if(!"restored".equals(state)||!contains(key))return false;
        boolean wasStopped=(cursor!=null&&cursor.optBoolean("stopped"))||(intent!=null&&intent.optBoolean("stopped"));
        stopped=stopped||(paused&&(queue.optBoolean("stopped")||(intent!=null&&intent.optBoolean("stopped")&&queue.optString("id").equals(intent.optString("queueId")))));
        JSONObject next=new JSONObject().put("v",1).put("queueId",queue.optString("id"))
            .put("currentKey",key).put("positionMs",Math.max(0,position)).put("paused",paused)
            .put("mode",mode).put("stopped",stopped).put("at",System.currentTimeMillis());
        if(stopped){intent=new JSONObject().put("v",1).put("queueId",queue.optString("id")).put("stopped",true);atomic("intent",intent);}
        atomic("cursor",next);cursor=next;
        if(wasStopped!=stopped)queueEpoch++; // do not restore a paged header superseded by an explicit stop
        if(!stopped&&!paused){intent=null;new File(dir,"intent.json").delete();new File(dir,"intent.bak").delete();}
        return true;
    }
    public synchronized void nativeOrder(JSONArray keys,String mode) throws Exception {nativeOrder(keys,mode,true);}
    public synchronized void nativeOrder(JSONArray keys,String mode,boolean loopAll) throws Exception {
        nativeOrder(keys,mode,loopAll,keys.optString(0));
    }
    public synchronized void nativeOrder(JSONArray keys,String mode,boolean loopAll,String anchor) throws Exception {
        nativeAnchor = anchor == null ? "" : anchor;
        nativeOrder=new JSONArray(keys.toString());nativeMode=mode;nativeLoopMode="shuffle".equals(mode)?(loopAll?"all":"off"):mode;
        if(!"restored".equals(state)||keys.length()==0||!contains(keys.optString(0)))return;
        JSONArray merged=mergeOrder(queue.optJSONArray("order"),keys,queue.optJSONArray("queue"));
        boolean changed=!merged.toString().equals(queue.optJSONArray("order").toString())||!mode.equals(queue.optString("mode"))||!nativeLoopMode.equals(queue.optString("loopMode"));
        if(changed){
            queue.put("order",merged).put("mode",mode).put("loopMode",nativeLoopMode);queueEpoch++;
            atomic("queue",queue);
        }
        if(cursor!=null){cursor.put("mode",mode);atomic("cursor",cursor);}
    }
    public synchronized void mode(String mode) throws Exception {mode(mode,true);}
    public synchronized void mode(String mode,boolean loopAll) throws Exception {
        nativeMode=mode;nativeLoopMode="shuffle".equals(mode)?(loopAll?"all":"off"):mode;
        if(!"restored".equals(state))return;
        if(!mode.equals(queue.optString("mode"))||!nativeLoopMode.equals(queue.optString("loopMode"))){
            queue.put("mode",mode).put("loopMode",nativeLoopMode);queueEpoch++;atomic("queue",queue);
        }
        if(cursor!=null){cursor.put("mode",mode);atomic("cursor",cursor);}
    }
    private static boolean sameRows(JSONObject a,JSONObject b) {
        JSONArray x=a.optJSONArray("queue"),y=b.optJSONArray("queue");
        if(x==null||y==null||x.length()!=y.length())return false;
        for(int i=0;i<x.length();i++)if(!x.optJSONObject(i).optString("songKey").equals(y.optJSONObject(i).optString("songKey")))return false;
        return true;
    }
    private static JSONArray mergeOrder(JSONArray old,JSONArray next,JSONArray rows) {
        Set<String> allowed=new HashSet<>(),tail=new HashSet<>(),seen=new HashSet<>();
        for(int i=0;i<rows.length();i++)allowed.add(rows.optJSONObject(i).optString("songKey"));
        for(int i=0;i<next.length();i++)tail.add(next.optString(i));
        JSONArray out=new JSONArray();
        for(int i=0;i<old.length();i++){String k=old.optString(i);if(allowed.contains(k)&&!tail.contains(k)&&seen.add(k))out.put(k);}
        for(int i=0;i<next.length();i++){String k=next.optString(i);if(allowed.contains(k)&&seen.add(k))out.put(k);}
        for(int i=0;i<rows.length();i++){String k=rows.optJSONObject(i).optString("songKey");if(seen.add(k))out.put(k);}
        return out;
    }
    private static boolean valid(JSONObject value) {
        JSONArray rows=value.optJSONArray("queue"),order=value.optJSONArray("order");
        if(rows==null||order==null)return false;
        if(value.optBoolean("cleared"))return rows.length()==0&&order.length()==0;
        Set<String> keys=new HashSet<>();
        for(int i=0;i<rows.length();i++) {
            JSONObject row=rows.optJSONObject(i);
            if(row==null||row.optString("songKey").isEmpty()||row.optJSONObject("song")==null||!keys.add(row.optString("songKey")))return false;
        }
        if(!keys.contains(value.optString("currentKey")))return false;
        Set<String> ordered=new HashSet<>();
        for(int i=0;i<order.length();i++)if(!keys.contains(order.optString(i))||!ordered.add(order.optString(i)))return false;
        return keys.equals(ordered);
    }
    private JSONObject read(String name) {
        for(String suffix:new String[]{".json",".bak"})try {
            File f=new File(dir,name+suffix);
            if(!f.isFile()||f.length()>STORE_BYTES)continue;
            ByteArrayOutputStream out=new ByteArrayOutputStream();
            try(InputStream in=new FileInputStream(f)){byte[] b=new byte[8192];int n;while((n=in.read(b))!=-1)out.write(b,0,n);}
            JSONObject result=new JSONObject(out.toString("UTF-8"));
            if("queue".equals(name)&&result.optInt("v")<=1&&(result.optInt("v")!=1||!valid(result)))continue;
            if("cursor".equals(name)&&(result.optInt("v")!=1||result.optString("queueId").isEmpty()||result.optString("currentKey").isEmpty()))continue;
            if("intent".equals(name)&&(result.optInt("v")!=1||(!result.optBoolean("cleared")&&!result.optBoolean("stopped"))))continue;
            if(".json".equals(suffix))validPrimary.add(name);
            return result;
        }catch(Exception ignored){}
        return null;
    }
    private void atomic(String name,JSONObject value) throws IOException {
        File target=new File(dir,name+".json"),temp=new File(dir,name+".tmp"),backup=new File(dir,name+".bak");
        byte[] bytes=value.toString().getBytes(StandardCharsets.UTF_8);
        if(bytes.length>STORE_BYTES)throw new IOException("snapshot-budget");
        try(FileOutputStream out=new FileOutputStream(temp)){out.write(bytes);out.getFD().sync();}
        if(target.exists()){
            // A corrupt primary must never replace the last-good backup we recovered from.
            if(!validPrimary.contains(name)&&backup.exists()){if(!target.delete())throw new IOException("invalid-primary-delete");}
            else{if(backup.exists()&&!backup.delete())throw new IOException("backup-delete");if(!target.renameTo(backup))throw new IOException("backup-rename");}
        }
        if(!temp.renameTo(target)){if(backup.exists())backup.renameTo(target);throw new IOException("atomic-rename");}
        validPrimary.add(name);
    }
}
