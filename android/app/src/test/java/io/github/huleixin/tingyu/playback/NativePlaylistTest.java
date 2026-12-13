package io.github.huleixin.tingyu.playback;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.List;

import org.junit.Before;
import org.junit.Test;

/** 逻辑歌单与"下一首是谁"的推进规则。全部是纯逻辑，不碰 Android。 */
public class NativePlaylistTest {

    private static NativePlaylist.Track track(String index) {
        return new NativePlaylist.Track("song-" + index, "qq", "mid-" + index,
            "T" + index, "A", "B", 100_000L, "", "");
    }

    private static List<NativePlaylist.Track> list(int count) {
        List<NativePlaylist.Track> tracks = new ArrayList<>();
        for (int i = 0; i < count; i++) tracks.add(track(String.valueOf(i)));
        return tracks;
    }

    @Before
    public void reset() {
        NativePlaylist.resetForTest();
    }

    @Test
    public void anEmptyLedgerCannotClaimThePlaylistEnded() {
        NativePlaylist.get().replace(list(0), NativePlaylist.Mode.SEQUENCE, false, 0L, "test");
        assertFalse("an empty ledger must not be read as 'finished'",
            NativePlaylist.get().canDecide("song-0"));
        assertEquals(NativePlaylist.Outcome.END, NativePlaylist.get().advance("song-0").outcome);
    }

    @Test
    public void aSequenceWalksForwardAndOnlyEndsAtTheRealEnd() {
        NativePlaylist.get().replace(list(3), NativePlaylist.Mode.SEQUENCE, false, 0L, "test");
        NativePlaylist.Step first = NativePlaylist.get().advance("song-0");
        assertEquals(NativePlaylist.Outcome.ADVANCE, first.outcome);
        assertEquals("song-1", first.track.songKey);
        NativePlaylist.Step second = NativePlaylist.get().advance("song-1");
        assertEquals("song-2", second.track.songKey);
        NativePlaylist.Step last = NativePlaylist.get().advance("song-2");
        assertEquals("only the real end may say END", NativePlaylist.Outcome.END, last.outcome);
    }

    @Test
    public void listLoopWrapsInsteadOfEnding() {
        NativePlaylist.get().replace(list(3), NativePlaylist.Mode.LOOP_ALL, true, 0L, "test");
        NativePlaylist.Step wrapped = NativePlaylist.get().advance("song-2");
        assertEquals(NativePlaylist.Outcome.ADVANCE, wrapped.outcome);
        assertEquals("song-0", wrapped.track.songKey);
    }

    @Test
    public void repeatOneNeverAdvances() {
        NativePlaylist.get().replace(list(3), NativePlaylist.Mode.REPEAT_ONE, false, 0L, "test");
        NativePlaylist.Step step = NativePlaylist.get().advance("song-1");
        assertEquals(NativePlaylist.Outcome.REPEAT_CURRENT, step.outcome);
        assertEquals("song-1", step.track.songKey);
    }

    @Test
    public void shuffleFollowsTheOrderJsHandedOverAndWrapsWhenLooping() {
        List<NativePlaylist.Track> tracks = new ArrayList<>();
        for (int i : new int[] { 4, 1, 9, 2, 7 }) tracks.add(track(String.valueOf(i)));
        NativePlaylist.get().replace(tracks, NativePlaylist.Mode.SHUFFLE, true, 0L, "test");
        assertEquals("song-1", NativePlaylist.get().advance("song-4").track.songKey);
        assertEquals("song-9", NativePlaylist.get().advance("song-1").track.songKey);
        assertEquals("wrapped shuffle uses the same forecast as prefetch",
            NativePlaylist.get().lookahead("song-7", 1).songKey, NativePlaylist.get().advance("song-7").track.songKey);
    }

    @Test
    public void shuffleWithoutLoopEndsAtTheTail() {
        List<NativePlaylist.Track> tracks = new ArrayList<>();
        for (int i : new int[] { 4, 1, 9 }) tracks.add(track(String.valueOf(i)));
        NativePlaylist.get().replace(tracks, NativePlaylist.Mode.SHUFFLE, false, 0L, "test");
        assertEquals(NativePlaylist.Outcome.END, NativePlaylist.get().advance("song-9").outcome);
    }

    @Test
    public void backgroundShuffleKeepsAllSongsAcrossFreshRounds() {
        NativePlaylist playlist=NativePlaylist.get();
        playlist.replace(list(10), NativePlaylist.Mode.SHUFFLE, true, 0L, "test");
        String current="song-0",previous="";
        playlist.observeCurrent(current);
        for(int round=0;round<5;round++) {
            java.util.Set<String> heard=new java.util.HashSet<>();
            for(int i=0;i<10;i++) {
                assertFalse(current.equals(previous));assertTrue(heard.add(current));
                String forecast=playlist.lookahead(current,1).songKey;
                assertEquals(forecast,playlist.advance(current).track.songKey);
                assertEquals(forecast,playlist.advance(current).track.songKey);
                previous=current;current=forecast;playlist.observeCurrent(current);
            }
            assertEquals(10,heard.size());assertEquals(10,playlist.size());
        }
    }

    @Test
    public void thirtyBoundariesResolveWithoutAskingTheWebView() {
        NativePlaylist.get().replace(list(31), NativePlaylist.Mode.SEQUENCE, false, 0L, "test");
        String current = "song-0";
        for (int i = 1; i <= 30; i++) {
            NativePlaylist.Step step = NativePlaylist.get().advance(current);
            assertEquals("boundary " + i, NativePlaylist.Outcome.ADVANCE, step.outcome);
            assertEquals("song-" + i, step.track.songKey);
            current = step.track.songKey;
        }
        assertEquals("the 31st boundary is the real end",
            NativePlaylist.Outcome.END, NativePlaylist.get().advance(current).outcome);
    }

    @Test public void cycleMatchesTheWebUtf16Vector() {
        java.util.List<NativePlaylist.Track> input=new java.util.ArrayList<>();
        for(String key:new String[]{"online:qq:1","local:海浪🎵","online:netease:3","local:4","online:qq:5"})
            input.add(new NativePlaylist.Track(key,"","","","","",0,"",""));
        java.util.List<String> actual=new java.util.ArrayList<>();
        for(NativePlaylist.Track t:ShuffleCycle.next(input))actual.add(t.songKey);
        assertEquals(java.util.Arrays.asList("online:netease:3","local:4","online:qq:5","online:qq:1","local:海浪🎵"),actual);
    }

    @Test public void skippedFirstCandidateStillCommitsTheNextRound() {
        NativePlaylist playlist=NativePlaylist.get();
        playlist.replace(list(10),NativePlaylist.Mode.SHUFFLE,true,0,"test");
        playlist.observeCurrent("song-9");
        String second=playlist.lookahead("song-9",2).songKey;
        if(second.equals("song-9"))second=playlist.lookahead("song-9",3).songKey;
        assertTrue(playlist.observeCurrent(second,true));
        assertTrue(playlist.indexOf(second)>0);assertEquals(10,playlist.size());
    }

    @Test
    public void aReplacedPlaylistInvalidatesAnswersFromThePreviousOne() {
        long first = NativePlaylist.get().replace(list(5), NativePlaylist.Mode.SEQUENCE, false, 0L, "test");
        NativePlaylist.Step step = NativePlaylist.get().advance("song-0");
        long second = NativePlaylist.get().replace(list(5), NativePlaylist.Mode.SEQUENCE, false, 0L, "test");
        assertTrue("a new sync must move the generation", second > first);
        assertTrue("an answer from the previous generation is stale", step.generation != second);
    }

    @Test
    public void changingTheModeAlsoInvalidatesInFlightResolutions() {
        long first = NativePlaylist.get().replace(list(5), NativePlaylist.Mode.SEQUENCE, false, 0L, "test");
        long second = NativePlaylist.get().setMode(NativePlaylist.Mode.REPEAT_ONE, false);
        assertTrue(second > first);
    }

    @Test
    public void lookaheadSkipsAheadWithoutMovingTheCursor() {
        NativePlaylist.get().replace(list(10), NativePlaylist.Mode.SEQUENCE, false, 0L, "test");
        assertEquals("song-3", NativePlaylist.get().lookahead("song-0", 3).songKey);
        assertEquals("lookahead must not consume the step",
            "song-1", NativePlaylist.get().advance("song-0").track.songKey);
        assertNull(NativePlaylist.get().lookahead("song-0", 99));
    }

    @Test
    public void anUnknownCurrentSongIsNotAPlaylistEnd() {
        NativePlaylist.get().replace(list(5), NativePlaylist.Mode.SEQUENCE, false, 0L, "test");
        assertFalse("native cannot decide when it does not know what is playing",
            NativePlaylist.get().canDecide("some-other-song"));
        assertEquals(0, NativePlaylist.get().remainingAfter("some-other-song"));
        assertEquals(4, NativePlaylist.get().remainingAfter("song-0"));
    }

    @Test
    public void theSnapshotNeverCarriesUrlsOrTitles() {
        NativePlaylist.get().replace(list(2), NativePlaylist.Mode.LOOP_ALL, true, 0L, "test");
        String snapshot = NativePlaylist.get().snapshot().toString();
        assertFalse(snapshot.contains("http"));
        assertFalse(snapshot.contains("T0"));
        assertTrue(snapshot.contains("\"size\":2"));
        assertNotNull(NativePlaylist.get().at(1));
    }

    @Test public void manualPreviousSurvivesAutoAdvanceWithoutBrowserSync() {
        NativePlaylist p = NativePlaylist.get();
        p.replace(list(8), NativePlaylist.Mode.SEQUENCE, false, 0, "test");
        for (int i = 0; i < 7; i++) p.observeCurrent("song-" + i, true);
        assertEquals("song-5", p.manualTarget("song-6", true).songKey);
        assertEquals("song-4", p.manualTarget("song-5", true).songKey);
        assertEquals("song-6", p.manualTarget("song-5", false).songKey);
        assertNull(p.manualTarget("song-0", true));
    }
    @Test public void manualRepeatOneNavigationRetainsAdjacentTrackSemantics() {
        NativePlaylist p = NativePlaylist.get();
        p.replace(list(3), NativePlaylist.Mode.REPEAT_ONE, false, 0, "test");
        assertEquals("song-0", p.manualTarget("song-1", true).songKey);
        assertEquals("song-2", p.manualTarget("song-1", false).songKey);
        assertEquals(NativePlaylist.Outcome.REPEAT_CURRENT, p.advance("song-1").outcome);
    }
    @Test public void manualLoopBoundaryWrapsAndShuffleRetainsActualHistory() {
        NativePlaylist p = NativePlaylist.get();
        p.replace(list(3), NativePlaylist.Mode.LOOP_ALL, true, 0, "test");
        assertEquals("song-2", p.manualTarget("song-0", true).songKey);
        p.replace(list(5), NativePlaylist.Mode.SHUFFLE, false, 0, "test");
        p.observeCurrent("song-1", true); p.observeCurrent("song-4", true); p.observeCurrent("song-2", true);
        assertEquals("song-4", p.manualTarget("song-2", true).songKey);
        p.observeCurrent("song-4", false);
        assertEquals("song-1", p.manualTarget("song-4", true).songKey);
        assertEquals("song-2", p.manualTarget("song-4", false).songKey);
    }
    @Test public void previousDoesNotCommitAnUnrelatedForecastShuffleRound() {
        NativePlaylist p = NativePlaylist.get();
        p.replace(list(5), NativePlaylist.Mode.SHUFFLE, true, 0, "test");
        String forecast = p.advance("song-4").track.songKey;
        p.observeCurrent(forecast, true);
        p.observeCurrent("song-4", true);
        String order = p.orderKeys().toString();
        assertFalse(p.observeCurrent(forecast, false, true));
        assertEquals(order, p.orderKeys().toString());
    }

    @Test public void shuffleAtBeginningNeverInventsPlayedSongsFromTheForecast() {
        NativePlaylist p = NativePlaylist.get();
        p.replace(list(8), NativePlaylist.Mode.SHUFFLE, true, 0, "test");
        p.observeCurrent("song-5", true);
        assertNull("unplayed shuffled prefix is not previous history", p.manualTarget("song-5", true));
    }

    @Test public void fullLogicalQueueIsIndependentOfTheTwoItemPlaybackWindow() {
        NativePlaylist p = NativePlaylist.get();
        p.replace(list(9), NativePlaylist.Mode.SEQUENCE, false, 0, "test");
        String key = "song-0";
        p.observeCurrent(key);
        for (int i = 1; i <= 3; i++) { // background auto-advance, no browser
            key = p.advance(key).track.songKey;
            p.observeCurrent(key);
        }
        for (int i = 4; i <= 8; i++) {
            key = p.manualTarget(key, false).songKey;
            assertEquals("song-" + i, key); p.observeCurrent(key, false);
        }
        for (int i = 7; i >= 0; i--) {
            key = p.manualTarget(key, true).songKey;
            assertEquals("song-" + i, key); p.observeCurrent(key, false, true);
        }
        for (int i = 0; i < 8; i++) {
            String next = p.manualTarget(key, false).songKey;
            p.observeCurrent(next, false);
            assertEquals(key, p.manualTarget(next, true).songKey);
            p.observeCurrent(key, false, true);
            key = p.manualTarget(key, false).songKey; p.observeCurrent(key, false);
        }
    }

    @Test public void shuffleCursorDistinguishesRepeatedIdentitiesAndDelayedLastCommand() {
        NativePlaylist p = NativePlaylist.get();
        // Real listening history after two rounds; the same song can occur twice.
        List<String> heard = java.util.Arrays.asList("song-0","song-3","song-1","song-3","song-2","song-5");
        p.replace(list(8),NativePlaylist.Mode.SHUFFLE,true,0,"browser",track("2"),false,
                "song-5",heard,5);
        NativePlaylist.Position pos = null;
        for (int i=4;i>=1;i--) {
            pos=p.plan("song-5",pos,true); assertEquals(heard.get(i),pos.track.songKey);
            assertEquals(i,pos.history);
        }
        // Only the final async resolution is audible; its occurrence, not just its ID, is committed.
        p.observeCurrent(pos.track.songKey,false,true,pos);
        assertEquals(1,p.snapshot().optInt("historyCursor"));
        assertEquals("song-0",p.manualTarget("song-3",true).songKey);
        assertEquals("song-1",p.manualTarget("song-3",false).songKey);
        assertEquals("song-1",p.advance("song-3").track.songKey);
        assertEquals("song-2",p.lookahead("song-3",3).songKey);
        // Old foreground cursor cannot overwrite a now-established native history.
        p.replace(list(8),NativePlaylist.Mode.SHUFFLE,true,0,"browser",track("2"),false,
                "song-5",heard,5);
        assertEquals(1,p.snapshot().optInt("historyCursor"));
        assertTrue(p.staleSnapshot("song-5","song-3",list(8)));
        assertFalse(p.staleSnapshot("song-3","song-3",list(8)));
        for (int i=2;i<heard.size();i++) {
            pos=p.plan(heard.get(i-1),null,false);
            assertEquals(heard.get(i),pos.track.songKey);
            p.observeCurrent(pos.track.songKey,false,false,pos); assertEquals(i,p.snapshot().optInt("historyCursor"));
        }
    }

    @Test public void fastUnresolvedCommandsAdvanceThenReverseWithoutRecordingUnheardSongs() {
        NativePlaylist p = NativePlaylist.get();
        p.replace(list(9),NativePlaylist.Mode.SHUFFLE,false,0,"browser");
        p.observeCurrent("song-1");
        NativePlaylist.Position b=p.plan("song-1",null,false);
        NativePlaylist.Position c=p.plan("song-1",b,false);
        NativePlaylist.Position d=p.plan("song-1",c,false);
        assertEquals("song-4",d.track.songKey);
        NativePlaylist.Position reverse=p.plan("song-1",d,true);
        assertEquals("song-3",reverse.track.songKey);
        p.observeCurrent("song-3",false,reverse.backwards,reverse);
        assertEquals("song-1",p.manualTarget("song-3",true).songKey);
        assertEquals(2,p.snapshot().optInt("historySize"));
        assertEquals("song-4",p.manualTarget("song-3",false).songKey);
        List<NativePlaylist.Track> edited=list(9); java.util.Collections.reverse(edited);
        p.replace(edited,NativePlaylist.Mode.SHUFFLE,false,0,"browser");
        assertFalse("late resolution cannot commit against a different logical order",p.valid(d));
    }

    @Test public void anchoredPreviousIsConsumedOnceAndNeverBecomesAPingPong() {
        NativePlaylist p = NativePlaylist.get();
        p.replace(list(8),NativePlaylist.Mode.SHUFFLE,true,0,"browser",track("1"),false,
                "song-5",java.util.Collections.emptyList(),-1);
        p.observeCurrent("song-5");
        NativePlaylist.Position prev=p.plan("song-5",null,true);
        assertEquals("song-1",prev.track.songKey);
        p.observeCurrent("song-1",false,true,prev);
        assertNull(p.manualTarget("song-1",true));
        assertEquals("song-5",p.manualTarget("song-1",false).songKey);
    }

    @Test public void forwardToPreviouslyHeardSongIsANewVisitNotAnImplicitBack() {
        NativePlaylist p=NativePlaylist.get();
        p.replace(list(8),NativePlaylist.Mode.SHUFFLE,false,0,"test");
        p.observeCurrent("song-3"); p.observeCurrent("song-2"); // a real skip or round boundary
        String key="song-2";
        for(int i=3;i<8;i++) {
            NativePlaylist.Position pos=p.plan(key,null,false);
            assertEquals("song-"+i,pos.track.songKey);
            key=pos.track.songKey;
            p.observeCurrent(key,false,false,pos);
        }
    }
    @Test public void staleResultCannotCommitEvenWhenCurrentIdReturnsToSameTrack() {
        NativePlaylist p=NativePlaylist.get();
        p.replace(list(8),NativePlaylist.Mode.SHUFFLE,false,0,"test");
        p.observeCurrent("song-2");
        NativePlaylist.Position late=p.plan("song-2",null,false);
        p.observeCurrent("song-5");p.observeCurrent("song-2");
        assertFalse(p.valid(late));
    }
}
