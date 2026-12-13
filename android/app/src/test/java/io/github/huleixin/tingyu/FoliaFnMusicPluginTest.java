package io.github.huleixin.tingyu;

import org.junit.Test;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

public class FoliaFnMusicPluginTest {
    @Test
    public void isPrivateHostAllowsOnlyPrivateAndLocalAddresses() {
        assertTrue(FoliaFnMusicPlugin.isPrivateHost("localhost"));
        assertTrue(FoliaFnMusicPlugin.isPrivateHost("nas.local"));
        assertTrue(FoliaFnMusicPlugin.isPrivateHost("127.0.0.1"));
        assertTrue(FoliaFnMusicPlugin.isPrivateHost("192.168.1.10"));
        assertTrue(FoliaFnMusicPlugin.isPrivateHost("10.0.0.5"));
        assertTrue(FoliaFnMusicPlugin.isPrivateHost("172.16.0.1"));
        assertTrue(FoliaFnMusicPlugin.isPrivateHost("172.31.255.254"));
        assertTrue(FoliaFnMusicPlugin.isPrivateHost("100.64.1.2"));

        assertFalse(FoliaFnMusicPlugin.isPrivateHost("mynas.5ddd.com"));
        assertFalse(FoliaFnMusicPlugin.isPrivateHost("mynas.fnos.net"));
        assertFalse(FoliaFnMusicPlugin.isPrivateHost("music.example.com"));
        assertFalse(FoliaFnMusicPlugin.isPrivateHost("172.32.0.1"));
        assertFalse(FoliaFnMusicPlugin.isPrivateHost("8.8.8.8"));
    }

    @Test
    public void normalizeBaseCanonicalizesValidUrlsAndRejectsUnsafeSchemes() {
        assertEquals("http://192.168.1.10:5666", FoliaFnMusicPlugin.normalizeBase("192.168.1.10:5666/"));
        assertEquals("https://nas.example.com:8443", FoliaFnMusicPlugin.normalizeBase("https://nas.example.com:8443///"));
        assertNull(FoliaFnMusicPlugin.normalizeBase(""));
        assertNull(FoliaFnMusicPlugin.normalizeBase("file:///etc/passwd"));
        assertNull(FoliaFnMusicPlugin.normalizeBase("javascript:alert(1)"));
    }
}
