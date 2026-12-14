package io.github.huleixin.tingyu.coloros;

import org.junit.Test;
import static org.junit.Assert.*;

// android/app/src/test/java/io/github/huleixin/tingyu/coloros/LyricInfoPublicationTest.java
public class LyricInfoPublicationTest {
    @Test public void clearingSameTrackPublishesAnExplicitEmptyTimeline() {
        ColorOsLyricBridge.setPending("{\"lyric\":\"first\"}", false, "song-one");
        assertEquals("{\"lyric\":\"first\"}", ColorOsLyricBridge.metadataLyricInfoFor("song-one"));
        assertTrue(ColorOsLyricBridge.clear());
        assertFalse(ColorOsLyricBridge.clear());
        assertEquals("{\"lyricType\":0,\"lyric\":\"\",\"noLyric\":true}", ColorOsLyricBridge.metadataLyricInfoFor("song-one"));
        assertNull(ColorOsLyricBridge.metadataLyricInfoFor(null));
        assertNull(ColorOsLyricBridge.metadataLyricInfoFor(""));
    }
    @Test public void neverCarriesPreviousTrackLyricsToAnotherMediaId() {
        ColorOsLyricBridge.clear();
        assertTrue(ColorOsLyricBridge.setPending("{\"lyric\":\"first\"}", true, "song-one"));
        assertNotNull(ColorOsLyricBridge.lyricInfoFor("song-one"));
        assertNull(ColorOsLyricBridge.lyricInfoFor("song-two"));
        assertFalse(ColorOsLyricBridge.hasTranslationFor("song-two"));
        ColorOsLyricBridge.clear();
        assertNull(ColorOsLyricBridge.lyricInfoFor("song-one"));
    }
    @Test public void duplicatePayloadDoesNotScheduleMetadataRefresh() {
        ColorOsLyricBridge.clear();
        assertTrue(ColorOsLyricBridge.setPending("{}", false, "song"));
        assertFalse(ColorOsLyricBridge.setPending("{}", false, "song"));
        assertTrue(ColorOsLyricBridge.setPending("{}", true, "song"));
    }
    @Test(expected = IllegalArgumentException.class) public void rejectsOversizedNativeBridgeInput() {
        ColorOsLyricBridge.setPending("x".repeat(200001), false, "song");
    }

    /**
     * The island used to go blank for the rest of a background session: the WebView cleared on
     * every track change, so the timeline primed for the next track was dropped too. A timeline
     * for another song must survive, and a song we simply have not heard about must read as
     * "pending" - not as "no lyrics", which is what made the consumer give up.
     */
    @Test public void anUnheardTrackIsPendingRatherThanConfirmedEmpty() {
        ColorOsLyricBridge.clear();
        ColorOsLyricBridge.setPending("{\"lyric\":\"current\"}", false, "song-one");
        assertEquals("pending", ColorOsLyricBridge.stateOf("song-two"));
        // Nothing is written for it: omitting the field is honest, an explicit empty is a claim.
        assertNull(ColorOsLyricBridge.metadataLyricInfoFor("song-two"));
        assertEquals("ready", ColorOsLyricBridge.stateOf("song-one"));
    }

    @Test public void aPrimedNextTrackTakesOverWithoutWaitingForJs() {
        ColorOsLyricBridge.clear();
        ColorOsLyricBridge.setPending("{\"lyric\":\"current\"}", false, "song-one");
        ColorOsLyricBridge.setPending("{\"lyric\":\"next\"}", false, "song-two");
        // Media3 auto-advances: the service asks for song-two's timeline, which is already here.
        assertEquals("{\"lyric\":\"next\"}", ColorOsLyricBridge.metadataLyricInfoFor("song-two"));
        assertEquals("{\"lyric\":\"current\"}", ColorOsLyricBridge.metadataLyricInfoFor("song-one"));
    }

    @Test public void clearingOneTrackKeepsThePrimedNeighbour() {
        ColorOsLyricBridge.clear();
        ColorOsLyricBridge.setPending("{\"lyric\":\"current\"}", false, "song-one");
        ColorOsLyricBridge.setPending("{\"lyric\":\"next\"}", false, "song-two");
        assertTrue(ColorOsLyricBridge.clearSong("song-one"));
        // This song is now definitively empty...
        assertEquals("{\"lyricType\":0,\"lyric\":\"\",\"noLyric\":true}", ColorOsLyricBridge.metadataLyricInfoFor("song-one"));
        // ...and the track already prepared for the next boundary still plays with lyrics.
        assertEquals("{\"lyric\":\"next\"}", ColorOsLyricBridge.metadataLyricInfoFor("song-two"));
    }

    @Test public void theCacheStaysBounded() {
        ColorOsLyricBridge.clear();
        // 容量 16：一次长连播（当前曲 + 一整轮预置窗口）之内不该掉词，之后必须有界。
        for (int i = 0; i < 20; i++) ColorOsLyricBridge.setPending("{\"lyric\":\"" + i + "\"}", false, "song-" + i);
        assertEquals("pending", ColorOsLyricBridge.stateOf("song-0"));
        assertEquals("ready", ColorOsLyricBridge.stateOf("song-19"));
        assertEquals(16, ColorOsLyricBridge.cachedCount());
        ColorOsLyricBridge.clear();
    }

    /**
     * Priming a window of upcoming tracks must never evict the track that is playing: the
     * boundary then publishes a metadata with no lyricInfo at all, and the island goes blank at
     * exactly the moment the pre-fetched timeline was supposed to take over.
     */
    @Test public void primingTheNextWindowCannotEvictTheTrackThatIsPlaying() {
        ColorOsLyricBridge.clear();
        ColorOsLyricBridge.pin("");
        ColorOsLyricBridge.protectAhead("");
        ColorOsLyricBridge.setPending("{\"lyric\":\"current\"}", false, "playing");
        ColorOsLyricBridge.pin("playing");
        for (int i = 0; i < 20; i++) ColorOsLyricBridge.setPending("{\"lyric\":\"" + i + "\"}", false, "next-" + i);
        assertEquals("ready", ColorOsLyricBridge.stateOf("playing"));
        assertEquals("{\"lyric\":\"current\"}", ColorOsLyricBridge.metadataLyricInfoFor("playing"));
        // 缓存有界：最新的窗口留得住，被挤掉的读作 pending（可恢复），不是"没有词"。
        assertEquals("ready", ColorOsLyricBridge.stateOf("next-19"));
        assertEquals("ready", ColorOsLyricBridge.stateOf("next-10"));
        assertEquals("pending", ColorOsLyricBridge.stateOf("next-0"));
    }

    /**
     * 「紧接着要播的那一首」必须和当前曲一起被保护。
     *
     * 它是这一轮最早写进来的，也就是 LRU 的下一刀；而它恰恰是换歌那一刻唯一需要的东西。
     * 锁屏连播到第 7 首开始没词，就是它先被淘汰的结果。
     */
    @Test public void theNextTrackSurvivesTheFollowingPrimingWindow() {
        ColorOsLyricBridge.clear();
        ColorOsLyricBridge.pin("playing");
        ColorOsLyricBridge.setPending("{\"lyric\":\"current\"}", false, "playing");
        ColorOsLyricBridge.setPending("{\"lyric\":\"next\"}", false, "next");
        ColorOsLyricBridge.protectAhead("next");
        for (int i = 0; i < 20; i++) ColorOsLyricBridge.setPending("{\"lyric\":\"" + i + "\"}", false, "later-" + i);
        // 25 次写入后，只有被钉住的两首一定还在。
        assertEquals("{\"lyric\":\"next\"}", ColorOsLyricBridge.metadataLyricInfoFor("next"));
        assertEquals("{\"lyric\":\"current\"}", ColorOsLyricBridge.metadataLyricInfoFor("playing"));
        ColorOsLyricBridge.protectAhead("");
    }

    @Test public void pinningMovesWithPlaybackAndReleasesTheOldTrack() {
        ColorOsLyricBridge.clear();
        ColorOsLyricBridge.pin("");
        ColorOsLyricBridge.protectAhead("");
        ColorOsLyricBridge.setPending("{\"lyric\":\"a\"}", false, "a");
        ColorOsLyricBridge.pin("a");
        for (int i = 0; i < 8; i++) ColorOsLyricBridge.setPending("{\"lyric\":\"" + i + "\"}", false, "b" + i);
        assertEquals("ready", ColorOsLyricBridge.stateOf("a"));
        ColorOsLyricBridge.pin("b7");
        assertEquals("ready", ColorOsLyricBridge.stateOf("b7"));
        // The old track is no longer protected and may be evicted by later windows.
        for (int i = 0; i < 8; i++) ColorOsLyricBridge.setPending("{\"lyric\":\"c" + i + "\"}", false, "c" + i);
        assertEquals("ready", ColorOsLyricBridge.stateOf("b7"));
        assertEquals("pending", ColorOsLyricBridge.stateOf("a"));
    }

    /** A track we simply never heard about reads as pending, never as a confirmed empty claim. */
    @Test public void anEvictedTrackIsPendingRatherThanConfirmedEmpty() {
        ColorOsLyricBridge.clear();
        ColorOsLyricBridge.pin("");
        ColorOsLyricBridge.protectAhead("");
        for (int i = 0; i < 20; i++) ColorOsLyricBridge.setPending("{\"lyric\":\"" + i + "\"}", false, "k" + i);
        assertEquals("pending", ColorOsLyricBridge.stateOf("k0"));
        assertNull(ColorOsLyricBridge.metadataLyricInfoFor("k0"));
    }

    @Test public void detectsColorOs15And16AcrossOPlusBrandsAndHonorsAttachToggle() {
        ColorOsLyricBridge.Detection oppo15 = ColorOsLyricBridge.detectFrom(
                "OPPO", "OPPO", "OP59", "dev", "Find X8", "PKB110", "fp", 35,
                key -> "ro.build.version.oplusrom".equals(key) ? "V15.0.0" : null);
        assertTrue(oppo15.supported);
        assertEquals(15, oppo15.colorOsMajor);

        ColorOsLyricBridge.Detection onePlus16 = ColorOsLyricBridge.detectFrom(
                "OnePlus", "OnePlus", "OP", "dev", "13", "PJZ110", "fp", 36,
                key -> "ro.build.version.oplusrom".equals(key) ? "V16.0.1" : null);
        assertTrue(onePlus16.supported);
        assertEquals(16, onePlus16.colorOsMajor);

        ColorOsLyricBridge.Detection oppo14 = ColorOsLyricBridge.detectFrom(
                "OPPO", "OPPO", "OP", "dev", "X7", "PHZ110", "fp", 34,
                key -> "ro.build.version.oplusrom".equals(key) ? "V14.0.0" : null);
        assertFalse(oppo14.supported);
        assertEquals(14, oppo14.colorOsMajor);

        ColorOsLyricBridge.Detection nonOplus = ColorOsLyricBridge.detectFrom(
                "Xiaomi", "Xiaomi", "houji", "houji", "2401", "HyperOS", "fp", 35,
                key -> null);
        assertFalse(nonOplus.supported);
        assertEquals(0, nonOplus.colorOsMajor);
    }
}
