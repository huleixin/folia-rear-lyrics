package io.github.huleixin.tingyu.playback;

import static org.junit.Assert.*;

import androidx.media3.common.PlaybackException;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class Playback1004AndDiagnosticsTest {

    @Test
    public void urlRefreshPolicyRejects1004AndLocalTracks() {
        assertFalse(UrlRefreshPolicy.canRefreshOnRetry(PlaybackSkipPolicy.CODE_FAILED_RUNTIME_CHECK, "online:netease:123"));
        assertFalse(UrlRefreshPolicy.canRefreshOnRetry(PlaybackSkipPolicy.CODE_AUDIO_TRACK_INIT_FAILED, "online:netease:123"));
        assertFalse(UrlRefreshPolicy.canRefreshOnRetry(PlaybackSkipPolicy.CODE_AUDIO_TRACK_WRITE_FAILED, "online:netease:123"));
        assertFalse(UrlRefreshPolicy.canRefreshOnRetry(PlaybackSkipPolicy.CODE_DECODING_FAILED, "online:netease:123"));
        assertFalse(UrlRefreshPolicy.canRefreshOnRetry(PlaybackSkipPolicy.CODE_IO_BAD_HTTP_STATUS, "local:android-media-1000165822"));
        assertTrue(UrlRefreshPolicy.canRefreshOnRetry(PlaybackSkipPolicy.CODE_IO_BAD_HTTP_STATUS, "online:netease:123"));
        assertTrue(UrlRefreshPolicy.canRefreshOnRetry(PlaybackSkipPolicy.CODE_IO_NETWORK_CONNECTION_TIMEOUT, "online:qq:456"));
    }

    @Test
    public void playbackSkipPolicyBounds1004WithoutAuthSuspendOrInfiniteRetry() {
        assertEquals(PlaybackSkipPolicy.Kind.UNKNOWN, PlaybackSkipPolicy.classify(PlaybackSkipPolicy.CODE_FAILED_RUNTIME_CHECK, 0));

        PlaybackSkipPolicy.Facts first = new PlaybackSkipPolicy.Facts(
            PlaybackSkipPolicy.CODE_FAILED_RUNTIME_CHECK, 0, 0,
            NativePlaylist.Mode.SEQUENCE, false, false, true, false, true);
        assertEquals(PlaybackSkipPolicy.Action.RETRY_SAME, PlaybackSkipPolicy.decide(first).action);

        PlaybackSkipPolicy.Facts exhausted = new PlaybackSkipPolicy.Facts(
            PlaybackSkipPolicy.CODE_FAILED_RUNTIME_CHECK, PlaybackSkipPolicy.MAX_RETRY_PER_TRACK, 0,
            NativePlaylist.Mode.SEQUENCE, false, false, true, false, true);
        assertEquals(PlaybackSkipPolicy.Action.SKIP_NEXT, PlaybackSkipPolicy.decide(exhausted).action);
    }

    @Test
    public void exceptionDetailsCapturesFullCauseChainAndScrubsSensitiveTokens() {
        IllegalArgumentException root = new IllegalArgumentException(
            "bad sink https://secret.example.com/audio.flac?token=abc123&key=xyz");
        IllegalStateException wrapper = new IllegalStateException("AudioSink runtime failure", root);
        PlaybackException pe = new PlaybackException(
            "Unexpected runtime error", wrapper, PlaybackException.ERROR_CODE_FAILED_RUNTIME_CHECK);

        PlaybackExceptionDetails.Details details = PlaybackExceptionDetails.describe(pe);
        assertEquals("PlaybackException", details.exceptionClass);
        assertTrue(details.causeChain.contains("IllegalStateException"));
        assertTrue(details.causeChain.contains("IllegalArgumentException"));
        assertTrue(details.causeChain.contains("<url>"));
        assertFalse(details.causeChain.contains("secret.example.com"));
        assertFalse(details.causeChain.contains("abc123"));
        assertTrue(details.failingCheck.contains("IllegalArgumentException"));
        assertFalse(details.stackTop.isEmpty());
    }
}
