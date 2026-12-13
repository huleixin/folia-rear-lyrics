package io.github.huleixin.tingyu.playback;

import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.DataSource;
import androidx.media3.datasource.DataSpec;
import android.net.Uri;
import io.github.huleixin.tingyu.LocalAudioServer;
import java.io.File;
import java.io.ByteArrayOutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.Arrays;
import java.util.UUID;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

// android/app/src/androidTest/java/io/github/huleixin/tingyu/playback/AudioCacheDataSourceDeviceTest.java
@RunWith(AndroidJUnit4.class)
public class AudioCacheDataSourceDeviceTest {
    @Test public void offlineCacheAcrossProcessRestart() throws Exception {
        // Run this method twice with -e cacheRestartPhase write and then read in separate instrumentations.
        String phase=InstrumentationRegistry.getArguments().getString("cacheRestartPhase");
        org.junit.Assume.assumeTrue("write".equals(phase)||"read".equals(phase));
        android.content.Context context=InstrumentationRegistry.getInstrumentation().getTargetContext();
        AudioCacheStore store=AudioCacheStore.get(context);
        String key="test-restart-encrypted-audio-96khz";
        byte[] original=hiResFlac();
        if("write".equals(phase)) {
            boolean wifiOnly=store.wifiOnly();
            try {
                store.invalidate(key);
                store.configure(new org.json.JSONObject().put("wifiOnly",false));
                String remote="https://example.invalid/"+key;
                store.bind(remote,key,"mock",2000,"hires",true);
                AudioCacheStore.Sink sink=store.open(remote,0,original.length,"audio/flac","restart-test");
                assertNotNull(sink);
                sink.write(original,0,65536);
                sink.write(original,65536,original.length-65536);
                sink.close();
                assertTrue(store.awaitWrites());
                assertTrue(store.isComplete(key));
            } finally { store.configure(new org.json.JSONObject().put("wifiOnly",wifiOnly)); }
            return;
        }
        try {
            String url=store.playbackUrl(key);
            assertNotNull(url);
            DataSource source=new DefaultDataSource.Factory(context).createDataSource();
            try {
                long offset=65520;
                assertEquals(original.length-offset,source.open(new DataSpec.Builder().setUri(Uri.parse(url)).setPosition(offset).build()));
                ByteArrayOutputStream received=new ByteArrayOutputStream();
                byte[] buffer=new byte[1024];
                for(int count;(count=source.read(buffer,0,buffer.length))!=-1;)received.write(buffer,0,count);
                assertArrayEquals(Arrays.copyOfRange(original,(int)offset,original.length),received.toByteArray());
            } finally { source.close(); }
        } finally { store.invalidate(key); }
    }

    @Test public void loopbackProxyHidesUpstreamCredentialsAndSeparatesAuthorization() throws Exception {
        android.content.Context context=InstrumentationRegistry.getInstrumentation().getTargetContext();
        LocalAudioServer server=LocalAudioServer.shared(context);
        String upstream="https://example.invalid/fixture?token=test-only";
        java.util.Map<String,String> first=java.util.Collections.singletonMap("Authorization","fixture-a");
        java.util.Map<String,String> second=java.util.Collections.singletonMap("Authorization","fixture-b");
        String local=server.registerResolvedAudio(upstream,true,first);
        assertTrue(Uri.parse(local).getLastPathSegment().matches("[a-f0-9-]{36}"));
        assertEquals(local,server.registerResolvedAudio(upstream,true,first));
        assertNotEquals(local,server.registerResolvedAudio(upstream,true,second));
    }

    @Test public void media3SeeksEncryptedStagingViaPrivatePlaybackUrl()throws Exception{
        android.content.Context context=InstrumentationRegistry.getInstrumentation().getTargetContext();
        File root=new File(context.getCacheDir(),"audio-bridge-v1");
        AudioCacheStaging stage=new AudioCacheStaging(root);byte[] original=new byte[70000];
        for(int i=0;i<original.length;i++)original[i]=(byte)(i%251);
        String token=stage.begin(original.length);
        stage.append(token,0,Arrays.copyOfRange(original,0,65536));
        stage.append(token,65536,Arrays.copyOfRange(original,65536,original.length));
        File file=stage.finish(token);
        assertEquals(EncryptedAudioFile.diskSize(original.length),file.length());
        String url=LocalAudioServer.shared(context).registerStagedAudio(file);
        DataSource source=new DefaultDataSource.Factory(context).createDataSource();
        try{
            HttpURLConnection foreign=(HttpURLConnection)new URL(url).openConnection();
            try {
                foreign.setRequestProperty("Origin","https://example.invalid");
                assertEquals(403,foreign.getResponseCode());
            } finally { foreign.disconnect(); }
            int position=65000;
            assertEquals(original.length-position,source.open(new DataSpec.Builder().setUri(Uri.parse(url)).setPosition(position).build()));
            byte[] bytes=new byte[4096];
            for(int offset=0;offset<bytes.length;) {
                int count=source.read(bytes,offset,bytes.length-offset);
                assertTrue(count>0);
                offset+=count;
            }
            assertArrayEquals(Arrays.copyOfRange(original,position,position+bytes.length),bytes);
        }finally{source.close();stage.release(token);}
        assertFalse(file.exists());
    }

    @Test public void streamingAndExplicitOfflineWritesCommitIdenticalHiResBytes() throws Exception {
        android.content.Context context=InstrumentationRegistry.getInstrumentation().getTargetContext();
        AudioCacheStore store=AudioCacheStore.get(context);
        boolean enabled=store.enabled(), wifiOnly=store.wifiOnly();
        String stem="device-test-"+UUID.randomUUID();
        try {
            store.configure(new org.json.JSONObject().put("wifiOnly",false));
            for (boolean download : new boolean[]{false,true}) {
                byte[] audio=download?hiResFlac():hiResWave();
                store.configure(new org.json.JSONObject().put("enabled",!download));
                String key=stem+"-"+download, url="https://example.invalid/"+key;
                store.bind(url,key,"mock",2000,"hires",download);
                AudioCacheStore.Sink sink=store.open(url,0,audio.length,download?"audio/flac":"audio/wav","test");
                assertNotNull(sink);
                for(int offset=0;offset<audio.length;offset+=EncryptedAudioFile.CHUNK) {
                    sink.write(audio,offset,Math.min(EncryptedAudioFile.CHUNK,audio.length-offset));
                }
                sink.close();
                assertTrue(store.awaitWrites());
                File file=store.lookup(key);
                assertNotNull(file);
                assertEquals(EncryptedAudioFile.diskSize(audio.length),file.length());
                assertTrue(file.getCanonicalPath().startsWith(context.getNoBackupFilesDir().getCanonicalPath()));
                try(AudioCacheStore.OpenAudio opened=AudioCacheStore.openEncrypted(file)) {
                    ByteArrayOutputStream received=new ByteArrayOutputStream();
                    byte[] buffer=new byte[66000];
                    for(int count;(count=opened.stream.read(buffer))!=-1;)received.write(buffer,0,count);
                    assertArrayEquals(audio,received.toByteArray());
                }
                assertEquals(download?96000:192000,store.info(key).optInt("sampleRate"));
                assertNotNull(store.playbackUrl(key));
                store.invalidate(key);
                assertNull(store.lookup(key));
            }
        } finally {
            store.invalidate(stem+"-false");
            store.invalidate(stem+"-true");
            store.configure(new org.json.JSONObject().put("enabled",enabled).put("wifiOnly",wifiOnly));
        }
    }

    private static byte[] hiResFlac() throws Exception {
        // Synthetic two-second 997 Hz tone, encoded as 96 kHz FLAC for the Android decoder test.
        try(java.io.InputStream stream=InstrumentationRegistry.getInstrumentation().getContext().getAssets().open("audio-cache-96khz.flac")) {
            ByteArrayOutputStream bytes=new ByteArrayOutputStream();
            byte[] buffer=new byte[8192];
            for(int count;(count=stream.read(buffer))!=-1;) bytes.write(buffer,0,count);
            return bytes.toByteArray();
        }
    }

    @Test public void migratesLegacyAudioAndStripsUnnecessaryMetadata() throws Exception {
        android.content.Context context=InstrumentationRegistry.getInstrumentation().getTargetContext();
        AudioCacheStore store=AudioCacheStore.get(context);
        long deadline=android.os.SystemClock.elapsedRealtime()+10000;
        while(store.migrating()&&android.os.SystemClock.elapsedRealtime()<deadline) Thread.sleep(20);
        assertFalse(store.migrating());
        String key="migration-test-"+UUID.randomUUID(), id=AudioCacheStore.hash(key);
        File legacy=new File(context.getFilesDir(),"audio-offline-v1");
        assertTrue(legacy.isDirectory()||legacy.mkdirs());
        File audio=new File(legacy,id+".audio"), metadata=new File(legacy,id+".json");
        byte[] original=hiResWave();
        try {
            try(java.io.FileOutputStream output=new java.io.FileOutputStream(audio)){output.write(original);}
            org.json.JSONObject legacyMetadata=new org.json.JSONObject().put("key",key).put("size",original.length)
                .put("mime","audio/wav").put("durationMs",2000)
                .put("actualSource",new org.json.JSONObject().put("providerId","mock")
                    .put("url","https://example.invalid/private").put("token","test-sentinel").toString());
            try(java.io.FileOutputStream output=new java.io.FileOutputStream(metadata)){
                output.write(legacyMetadata.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));
            }
            java.lang.reflect.Method migrate=AudioCacheStore.class.getDeclaredMethod("migrateLegacy");
            migrate.setAccessible(true);
            migrate.invoke(store);
            assertFalse(audio.exists());
            assertFalse(metadata.exists());
            assertNotNull(store.lookup(key));
            assertFalse(store.info(key).toString().contains("test-sentinel"));
            try(AudioCacheStore.OpenAudio secured=AudioCacheStore.openEncrypted(store.lookup(key))) {
                assertEquals(original.length,secured.size);
                long offset=EncryptedAudioFile.CHUNK-17;
                assertEquals(offset,secured.stream.skip(offset));
                byte[] bytes=new byte[65];
                assertEquals(bytes.length,secured.stream.read(bytes));
                assertArrayEquals(Arrays.copyOfRange(original,(int)offset,(int)offset+bytes.length),bytes);
            }
        } finally {
            audio.delete();
            metadata.delete();
            store.invalidate(key);
        }
    }

    private static byte[] hiResWave() {
        int rate=192000, seconds=2, bytes=rate*seconds*3;
        ByteBuffer wav=ByteBuffer.allocate(44+bytes).order(ByteOrder.LITTLE_ENDIAN);
        wav.put(new byte[]{'R','I','F','F'}).putInt(36+bytes).put(new byte[]{'W','A','V','E','f','m','t',' '});
        wav.putInt(16).putShort((short)1).putShort((short)1).putInt(rate).putInt(rate*3);
        wav.putShort((short)3).putShort((short)24).put(new byte[]{'d','a','t','a'}).putInt(bytes);
        for (int i=0;i<bytes;i++)wav.put((byte)(i%251));
        return wav.array();
    }
}
