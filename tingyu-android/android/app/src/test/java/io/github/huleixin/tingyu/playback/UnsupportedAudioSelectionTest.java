package io.github.huleixin.tingyu.playback;

import androidx.media3.common.C;
import androidx.media3.common.Format;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.TrackGroup;
import androidx.media3.common.Tracks;
import java.util.List;
import org.junit.Test;
import static org.junit.Assert.*;

@org.junit.runner.RunWith(org.robolectric.RobolectricTestRunner.class)
@org.robolectric.annotation.Config(manifest=org.robolectric.annotation.Config.NONE,sdk=35)
public class UnsupportedAudioSelectionTest {
    static Tracks tracks(String mime,int capability,boolean selected){
        TrackGroup group=new TrackGroup(new Format.Builder().setSampleMimeType(mime).build());
        return new Tracks(List.of(new Tracks.Group(group,false,new int[]{capability},new boolean[]{selected})));
    }
    @Test public void unsupportedAlacTrackIsNotSuccessfulPlayback(){
        assertTrue(UnsupportedAudioSelection.knownUnplayable(tracks(MimeTypes.AUDIO_ALAC,C.FORMAT_UNSUPPORTED_SUBTYPE,false)));
    }
    @Test public void emptySelectionWhilePreparingIsNotAnError(){
        assertFalse(UnsupportedAudioSelection.knownUnplayable(Tracks.EMPTY));
    }
    @Test public void actualSilentTrackAndValidUnselectedTrackAreNotAnError(){
        assertFalse(UnsupportedAudioSelection.knownUnplayable(tracks(MimeTypes.AUDIO_AAC,C.FORMAT_HANDLED,true)));
        assertFalse(UnsupportedAudioSelection.knownUnplayable(tracks(MimeTypes.AUDIO_AAC,C.FORMAT_HANDLED,false)));
        assertFalse(UnsupportedAudioSelection.knownUnplayable(tracks(MimeTypes.AUDIO_AAC,C.FORMAT_EXCEEDS_CAPABILITIES,false)));
    }
    @Test public void videoOnlyMediaIsNotAnUnsupportedAudioTrack(){
        assertFalse(UnsupportedAudioSelection.knownUnplayable(tracks(MimeTypes.VIDEO_H264,C.FORMAT_HANDLED,true)));
    }
}
