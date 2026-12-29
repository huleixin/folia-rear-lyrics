package io.github.huleixin.tingyu.playback;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;
import java.io.File;
import java.nio.file.Files;
import static org.junit.Assert.*;

// android/app/src/test/java/io/github/huleixin/tingyu/playback/PlaybackSnapshotStoreTest.java
public class PlaybackSnapshotStoreTest {
    @Rule public TemporaryFolder temp=new TemporaryFolder();
    private JSONObject snapshot(int count,int current,boolean random) throws Exception {
        JSONArray rows=new JSONArray(),order=new JSONArray();
        for(int i=0;i<count;i++)rows.put(new JSONObject().put("songKey","online:qq:"+i).put("song",new JSONObject().put("id",i).put("name","T"+i)));
        for(int i=0;i<count;i++)order.put("online:qq:"+(random?count-1-i:i));
        return new JSONObject().put("v",1).put("queue",rows).put("order",order).put("currentKey",count==0?"":"online:qq:"+current)
            .put("positionMs",0).put("mode",random?"shuffle":"all").put("cleared",count==0)
            .put("origin",new JSONObject().put("playlistId","collection-100"));
    }
    @Test public void processDeathRestores100SongsAnd38thPositionWithoutReordering() throws Exception {
        File dir=temp.newFolder();PlaybackSnapshotStore store=new PlaybackSnapshotStore(dir);
        JSONObject original=snapshot(100,37,true);store.save(original,0,"");
        byte[] queueBytes=Files.readAllBytes(new File(dir,"queue.json").toPath());
        store.checkpoint("online:qq:37",123456,false,"shuffle",false);
        assertArrayEquals(queueBytes,Files.readAllBytes(new File(dir,"queue.json").toPath()));
        JSONObject recovered=new PlaybackSnapshotStore(dir).read();assertEquals("restored",recovered.getString("status"));
        JSONObject value=recovered.getJSONObject("snapshot");assertEquals(100,value.getJSONArray("queue").length());
        assertEquals("online:qq:37",value.getString("currentKey"));assertEquals(123456,value.getLong("positionMs"));
        assertEquals(original.getJSONArray("order").toString(),value.getJSONArray("order").toString());
        assertEquals("collection-100",value.getJSONObject("origin").getString("playlistId"));
    }
    @Test public void actualNativeTrackAndPauseReplaceTheOldJavascriptCursor() throws Exception {
        File dir=temp.newFolder();PlaybackSnapshotStore store=new PlaybackSnapshotStore(dir);
        store.save(snapshot(100,0,false),0,"");store.checkpoint("online:qq:37",81818,true,"one",false);
        JSONObject value=new PlaybackSnapshotStore(dir).read().getJSONObject("snapshot");
        assertEquals("online:qq:37",value.getString("currentKey"));assertTrue(value.getBoolean("wasPaused"));assertEquals("one",value.getString("mode"));
        try{store.save(snapshot(100,0,false),1,"online:qq:37");fail();}catch(java.io.IOException expected){assertEquals("stale-js-current",expected.getMessage());}
        assertEquals(81818,store.read().getJSONObject("snapshot").getLong("positionMs"));
    }
    @Test public void rejectsStaleRevisionDuplicatesAndFutureWritesWithoutLosingGoodData() throws Exception {
        PlaybackSnapshotStore store=new PlaybackSnapshotStore(temp.newFolder());store.save(snapshot(100,37,false),0,"");
        try{store.save(snapshot(2,0,false),0,"");fail();}catch(java.io.IOException expected){assertEquals("stale-revision",expected.getMessage());}
        JSONObject invalid=snapshot(2,0,false);invalid.getJSONArray("queue").put(invalid.getJSONArray("queue").get(0));
        try{store.save(invalid,1,"");fail();}catch(java.io.IOException expected){assertEquals("invalid-queue",expected.getMessage());}
        try{store.save(snapshot(2,0,false).put("v",99),1,"");fail();}catch(java.io.IOException expected){assertEquals("invalid-queue",expected.getMessage());}
        assertEquals(100,store.read().getJSONObject("snapshot").getJSONArray("queue").length());
    }
    @Test public void corruptPrimaryFallsBackAndBrokenAllCopiesAreSafe() throws Exception {
        File dir=temp.newFolder();PlaybackSnapshotStore store=new PlaybackSnapshotStore(dir);
        store.save(snapshot(100,37,false),0,"");store.save(snapshot(100,38,false),1,"");
        Files.writeString(new File(dir,"queue.json").toPath(),"{broken");
        assertEquals("online:qq:37",new PlaybackSnapshotStore(dir).read().getJSONObject("snapshot").getString("currentKey"));
        Files.writeString(new File(dir,"queue.bak").toPath(),"{broken");
        assertEquals("corrupt",new PlaybackSnapshotStore(dir).read().getString("status"));
    }
    @Test public void savingAfterBackupRecoveryDoesNotReplaceGoodBackupWithCorruptPrimary() throws Exception {
        File dir=temp.newFolder();PlaybackSnapshotStore store=new PlaybackSnapshotStore(dir);store.save(snapshot(100,37,false),0,"");store.save(snapshot(100,38,false),1,"");
        Files.writeString(new File(dir,"queue.json").toPath(),"{broken");
        PlaybackSnapshotStore recovered=new PlaybackSnapshotStore(dir);recovered.save(snapshot(100,39,false),1,"");
        Files.writeString(new File(dir,"queue.json").toPath(),"{broken-again");
        assertEquals("online:qq:37",new PlaybackSnapshotStore(dir).read().getJSONObject("snapshot").getString("currentKey"));
    }
    @Test public void syntacticallyValidButMissingSchemaAlsoFallsBackToLastGoodQueue() throws Exception {
        File dir=temp.newFolder();PlaybackSnapshotStore store=new PlaybackSnapshotStore(dir);store.save(snapshot(100,37,false),0,"");store.save(snapshot(100,38,false),1,"");
        Files.writeString(new File(dir,"queue.json").toPath(),"{}");
        assertEquals("online:qq:37",new PlaybackSnapshotStore(dir).read().getJSONObject("snapshot").getString("currentKey"));
    }
    @Test public void unsupportedFormatIsNotMistakenForLegacyEmptyState() throws Exception {
        File dir=temp.newFolder();Files.writeString(new File(dir,"queue.json").toPath(),snapshot(2,0,false).put("v",99).toString());
        assertEquals("unsupported",new PlaybackSnapshotStore(dir).read().getString("status"));
    }
    @Test public void clearTombstonePreventsResurrectionFromTheOldBackup() throws Exception {
        File dir=temp.newFolder();PlaybackSnapshotStore store=new PlaybackSnapshotStore(dir);store.save(snapshot(100,37,false),0,"");
        store.save(snapshot(0,0,false),1,"online:qq:37");store.checkpoint("online:qq:37",5000,false,"all",false);
        Files.writeString(new File(dir,"queue.json").toPath(),"{broken");
        PlaybackSnapshotStore restarted=new PlaybackSnapshotStore(dir);assertEquals("cleared",restarted.read().getString("status"));
        assertEquals(2,restarted.revision());restarted.save(snapshot(3,1,false),2,"");
        assertEquals("restored",new PlaybackSnapshotStore(dir).read().getString("status"));
    }
    @Test public void explicitStopSurvivesPauseSeekAndCursorCorruptionUntilRealPlay() throws Exception {
        File dir=temp.newFolder();PlaybackSnapshotStore store=new PlaybackSnapshotStore(dir);store.save(snapshot(3,1,false),0,"");
        store.checkpoint("online:qq:1",0,true,"all",true);store.checkpoint("online:qq:1",0,true,"all",false);
        Files.writeString(new File(dir,"cursor.json").toPath(),"{broken");Files.writeString(new File(dir,"cursor.bak").toPath(),"{broken");
        PlaybackSnapshotStore restarted=new PlaybackSnapshotStore(dir);assertEquals("stopped",restarted.read().getString("status"));
        restarted.checkpoint("online:qq:1",100,false,"all",false);
        assertEquals("restored",new PlaybackSnapshotStore(dir).read().getString("status"));
    }
    @Test public void delayedJsSaveCannotReplaceDeterminedNativeShuffleOrder() throws Exception {
        File dir=temp.newFolder();PlaybackSnapshotStore store=new PlaybackSnapshotStore(dir);JSONObject value=snapshot(5,2,true);
        store.nativeOrder(new JSONArray("[\"online:qq:2\",\"online:qq:4\",\"online:qq:0\"]"),"shuffle");store.save(value,0,"online:qq:2");
        JSONObject result=new PlaybackSnapshotStore(dir).read().getJSONObject("snapshot");
        assertEquals("[\"online:qq:3\",\"online:qq:1\",\"online:qq:2\",\"online:qq:4\",\"online:qq:0\"]",result.getJSONArray("order").toString());
        store.checkpoint("online:qq:2",7000,true,"shuffle",false);store.mode("one");
        assertEquals("one",new PlaybackSnapshotStore(dir).read().getJSONObject("snapshot").getString("mode"));
    }

    @Test public void completeNativeRoundSurvivesMidRoundSaveAndColdRestore() throws Exception {
        File dir=temp.newFolder();PlaybackSnapshotStore store=new PlaybackSnapshotStore(dir);
        JSONObject value=snapshot(5,2,true);
        JSONArray order=new JSONArray().put("online:qq:4").put("online:qq:1").put("online:qq:2").put("online:qq:0").put("online:qq:3");
        store.nativeOrder(order,"shuffle",true,"online:qq:2");store.save(value,0,"online:qq:2");
        store.checkpoint("online:qq:0",12000,false,"shuffle",false);
        JSONObject result=new PlaybackSnapshotStore(dir).read().getJSONObject("snapshot");
        assertEquals(order.toString(),result.getJSONArray("order").toString());
        assertEquals("online:qq:0",result.getString("currentKey"));
        assertEquals(12000,result.getInt("positionMs"));
    }
    @Test public void stopBeforeFirstQueueCommitRejectsAnInFlightOldSave() throws Exception {
        File dir=temp.newFolder();PlaybackSnapshotStore store=new PlaybackSnapshotStore(dir);
        store.checkpoint("online:qq:1",0,true,"all",true);
        assertEquals("cleared",new PlaybackSnapshotStore(dir).read().getString("status"));
        try{store.save(snapshot(2,1,false),0,"online:qq:1");fail();}catch(java.io.IOException expected){assertEquals("stale-revision",expected.getMessage());}
    }
    @Test public void shuffleLoopFlagPersistsOnNativeModeChange() throws Exception {
        File dir=temp.newFolder();PlaybackSnapshotStore store=new PlaybackSnapshotStore(dir);store.save(snapshot(3,1,false),0,"");
        store.mode("shuffle",false);JSONObject result=new PlaybackSnapshotStore(dir).read().getJSONObject("snapshot");
        assertEquals("shuffle",result.getString("mode"));assertEquals("off",result.getString("loopMode"));
    }
    @Test public void wrongQueueCursorAndUncommittedTempCannotOverwriteCurrent() throws Exception {
        File dir=temp.newFolder();PlaybackSnapshotStore store=new PlaybackSnapshotStore(dir);store.save(snapshot(2,1,false),0,"");
        store.checkpoint("online:qq:1",12000,false,"all",false);store.save(snapshot(2,0,false),1,"");
        Files.writeString(new File(dir,"queue.tmp").toPath(),snapshot(20,9,true).toString());
        JSONObject recovered=new PlaybackSnapshotStore(dir).read().getJSONObject("snapshot");assertEquals("online:qq:0",recovered.getString("currentKey"));assertEquals(0,recovered.getLong("positionMs"));
    }
    private String beginPaged(PlaybackSnapshotStore store,JSONObject value,long revision)throws Exception{
        JSONObject header=new JSONObject(value.toString());int count=header.getJSONArray("queue").length();
        header.remove("queue");header.remove("order");
        return store.beginWrite(header,revision,count);
    }
    private void appendPaged(PlaybackSnapshotStore store,String token,JSONObject value,int offset,int count)throws Exception{
        JSONArray rows=new JSONArray(),order=new JSONArray();
        for(int i=offset;i<offset+count;i++){rows.put(value.getJSONArray("queue").get(i));order.put(value.getJSONArray("order").get(i));}
        store.appendWrite(token,offset,rows,order);
    }
    @Test public void largeQueuePagesPreserveAllRowsShuffleAndNativeCursorAcrossColdRestart()throws Exception{
        for(int count:new int[]{509,1000,5000}){
            File dir=temp.newFolder();PlaybackSnapshotStore store=new PlaybackSnapshotStore(dir);
            JSONObject value=snapshot(count,count-25,true).put("loopMode","off");
            String token=beginPaged(store,value,0);
            for(int i=0;i<count;i+=128)appendPaged(store,token,value,i,Math.min(128,count-i));
            // Partial uploads are never visible or written as a queue.
            assertEquals("empty",store.read().getString("status"));
            assertFalse(new File(dir,"queue.json").exists());
            assertEquals(1,store.commitWrite(token,"online:qq:"+(count-25),null));
            byte[] committed=Files.readAllBytes(new File(dir,"queue.json").toPath());
            assertTrue(store.checkpoint("online:qq:"+(count-24),98765,false,"shuffle",false));
            assertArrayEquals(committed,Files.readAllBytes(new File(dir,"queue.json").toPath()));

            PlaybackSnapshotStore restarted=new PlaybackSnapshotStore(dir);
            JSONObject header=restarted.readHeader();
            assertEquals(count,header.getJSONObject("paged").getInt("total"));
            assertEquals(0,header.getJSONObject("snapshot").getJSONArray("queue").length());
            assertEquals("online:qq:"+(count-24),header.getJSONObject("snapshot").getString("currentKey"));
            assertEquals(98765,header.getJSONObject("snapshot").getLong("positionMs"));
            assertEquals("off",header.getJSONObject("snapshot").getString("loopMode"));
            JSONArray rows=new JSONArray(),order=new JSONArray();
            for(int offset=0;offset<count;){
                JSONObject page=restarted.readPage(header.getJSONObject("paged").getLong("epoch"),offset);
                assertEquals(offset,page.getInt("offset"));JSONArray r=page.getJSONArray("rows"),o=page.getJSONArray("order");
                assertEquals(r.length(),o.length());assertTrue(r.length()>0&&r.length()<=128);
                assertTrue(page.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8).length<=256*1024+256);
                for(int i=0;i<r.length();i++){rows.put(r.get(i));order.put(o.get(i));}offset+=r.length();
            }
            assertEquals(value.getJSONArray("queue").toString(),rows.toString());
            assertEquals(value.getJSONArray("order").toString(),order.toString());
        }
    }
    @Test public void legacyVersionOneSnapshotRetainsLargeQueueThroughNewPagedReadAndSave()throws Exception{
        File dir=temp.newFolder();PlaybackSnapshotStore store=new PlaybackSnapshotStore(dir);
        JSONObject old=snapshot(509,420,false);store.save(old,0,"");
        PlaybackSnapshotStore upgraded=new PlaybackSnapshotStore(dir);
        JSONObject header=upgraded.readHeader();assertEquals(509,header.getJSONObject("paged").getInt("total"));
        assertEquals("online:qq:420",header.getJSONObject("snapshot").getString("currentKey"));
        String token=beginPaged(upgraded,old,1);
        for(int i=0;i<509;i+=128)appendPaged(upgraded,token,old,i,Math.min(128,509-i));
        upgraded.commitWrite(token,"online:qq:420",null);
        assertEquals(509,new PlaybackSnapshotStore(dir).read().getJSONObject("snapshot").getJSONArray("queue").length());
    }
    @Test public void partialOrStalePagedCommitNeverReplacesValidQueueAndExplicitRemovalWins()throws Exception{
        File dir=temp.newFolder();PlaybackSnapshotStore store=new PlaybackSnapshotStore(dir);JSONObject original=snapshot(509,20,true);
        store.save(original,0,"");
        String stale=beginPaged(store,original,1);appendPaged(store,stale,original,0,128);
        try{store.commitWrite(stale,"online:qq:20",null);fail("incomplete commit");}catch(java.io.IOException expected){assertEquals("incomplete-transfer",expected.getMessage());}
        assertEquals(509,new PlaybackSnapshotStore(dir).read().getJSONObject("snapshot").getJSONArray("queue").length());
        JSONObject deleted=snapshot(508,20,true);store.save(deleted,1,"online:qq:20");
        try{store.commitWrite(stale,"online:qq:20",null);fail("stale commit");}catch(java.io.IOException expected){}
        assertEquals(508,new PlaybackSnapshotStore(dir).read().getJSONObject("snapshot").getJSONArray("queue").length());
        String clear=beginPaged(store,snapshot(0,0,false),2);
        assertEquals(3,store.commitWrite(clear,"online:qq:20",null));
        assertEquals("cleared",new PlaybackSnapshotStore(dir).read().getString("status"));
    }
    @Test public void pageEpochRejectsOldOrderAfterNativeShuffleChangeOrQueueDeletion()throws Exception{
        PlaybackSnapshotStore store=new PlaybackSnapshotStore(temp.newFolder());JSONObject value=snapshot(509,20,true);
        store.save(value,0,"");long epoch=store.readHeader().getJSONObject("paged").getLong("epoch");
        assertEquals(128,store.readPage(epoch,0).getJSONArray("rows").length());
        store.nativeOrder(new JSONArray().put("online:qq:20").put("online:qq:19"),"shuffle",true,"online:qq:20");
        try{store.readPage(epoch,128);fail("stale order");}catch(java.io.IOException expected){assertEquals("queue-page-stale",expected.getMessage());}
        long fresh=store.readHeader().getJSONObject("paged").getLong("epoch");
        store.save(snapshot(508,20,true),1,"online:qq:20");
        try{store.readPage(fresh,128);fail("stale page");}catch(java.io.IOException expected){assertEquals("queue-page-stale",expected.getMessage());}
    }
}
