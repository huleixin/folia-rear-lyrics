package io.github.huleixin.tingyu;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import androidx.test.core.app.ApplicationProvider;
import org.json.JSONObject;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import java.io.File;
import java.nio.file.Files;
import java.security.MessageDigest;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=35)
public class ThemeRearPackageSaverTest {
    private Context context;private File target,source;private byte[] payload;
    @Before public void prepare()throws Exception {
        context=ApplicationProvider.getApplicationContext();
        File folder=new File(context.getFilesDir(),"rear-theme-packages");folder.mkdirs();
        java.io.ByteArrayOutputStream bytes=new java.io.ByteArrayOutputStream();
        try(java.util.zip.ZipOutputStream zip=new java.util.zip.ZipOutputStream(bytes)){
            for(String entry:new String[]{"manifest.xml","theme-resource.json"}){zip.putNextEntry(new java.util.zip.ZipEntry(entry));zip.write("fixture".getBytes(java.nio.charset.StandardCharsets.UTF_8));zip.closeEntry();}
            byte[] padding=new byte[2048];new java.util.Random(588).nextBytes(padding);zip.putNextEntry(new java.util.zip.ZipEntry("fixture-data.bin"));zip.write(padding);zip.closeEntry();
        }
        payload=bytes.toByteArray();
        StringBuilder hash=new StringBuilder();for(byte b:MessageDigest.getInstance("SHA-256").digest(payload))hash.append(String.format("%02x",b&255));
        source=new File(folder,hash+".zip");Files.write(source.toPath(),payload);
        JSONObject meta=new JSONObject().put("channel","stable").put("themeVersion","1.1.1").put("themeBuildId","tingyu-theme-1.1.1-123456789abc-maml").put("protocolVersion",2).put("minVersionCode",454).put("downloadUrl","https://cnb.cool/tingyu-2026/releases/-/releases/download/theme-v1.1.1/tingyu-theme-1.1.1.zip").put("fileSize",payload.length).put("sha256",hash.toString());
        for(String name:new String[]{"cached","previous"}){java.lang.reflect.Field field=ThemeRearPackages.class.getDeclaredField(name);field.setAccessible(true);field.set(null,meta);}
        java.lang.reflect.Field loaded=ThemeRearPackages.class.getDeclaredField("loaded");loaded.setAccessible(true);loaded.setBoolean(null,true);
        target=new File(context.getCacheDir(),"chosen-theme.zip");Files.deleteIfExists(target.toPath());
    }
    @After public void reset()throws Exception {
        for(String name:new String[]{"cached","previous","latest"}){java.lang.reflect.Field f=ThemeRearPackages.class.getDeclaredField(name);f.setAccessible(true);f.set(null,null);}
        java.lang.reflect.Field f=ThemeRearPackages.class.getDeclaredField("loaded");f.setAccessible(true);f.setBoolean(null,false);
    }
    @Test public void chooserRequestsUserSelectedZipDestination(){
        Intent i=ThemeRearPackageSaver.destination("听屿背屏主题.zip");
        assertEquals(Intent.ACTION_CREATE_DOCUMENT,i.getAction());assertEquals("application/zip",i.getType());assertTrue(i.hasCategory(Intent.CATEGORY_OPENABLE));assertEquals("听屿背屏主题.zip",i.getStringExtra(Intent.EXTRA_TITLE));
    }
    @Test public void saveWritesTheVerifiedCacheToTheChosenDestination()throws Exception {
        assertTrue(ThemeRearPackageSaver.save(context,Uri.fromFile(target),false,false).getBoolean("saved"));
        assertArrayEquals(payload,Files.readAllBytes(target.toPath()));
    }
    @Test public void corruptCacheFailsBeforeOpeningDestination()throws Exception {
        Files.write(source.toPath(),new byte[]{0});
        assertThrows(Exception.class,()->ThemeRearPackageSaver.save(context,Uri.fromFile(target),false,false));assertFalse(target.exists());
    }
    private JSONObject cachedMeta()throws Exception{java.lang.reflect.Field f=ThemeRearPackages.class.getDeclaredField("cached");f.setAccessible(true);return (JSONObject)f.get(null);}
    @Test public void privateCacheWithoutEligibilityFailsBeforeOpeningDestination()throws Exception {
        cachedMeta().put("channel","private_beta");
        assertThrows(java.io.IOException.class,()->ThemeRearPackageSaver.save(context,Uri.fromFile(target),false,false));assertFalse(target.exists());assertTrue(source.exists());
        JSONObject forged=new JSONObject(cachedMeta().toString()).put("channel","stable");
        assertThrows(java.io.IOException.class,()->ThemeRearPackages.exportFile(context,forged));assertTrue(source.exists());
    }
    @Test public void unknownCacheChannelFailsClosed()throws Exception {
        cachedMeta().remove("channel");assertThrows(java.io.IOException.class,()->ThemeRearPackageSaver.save(context,Uri.fromFile(target),false,false));assertFalse(target.exists());
    }
}
