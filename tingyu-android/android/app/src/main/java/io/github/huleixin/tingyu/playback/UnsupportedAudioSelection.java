package io.github.huleixin.tingyu.playback;

import androidx.media3.common.C;
import androidx.media3.common.Tracks;

/** Tracks have been discovered, but none can be decoded. Not an empty initial selection or silence. */
final class UnsupportedAudioSelection {
    private UnsupportedAudioSelection(){}
    static boolean knownUnplayable(Tracks tracks) {
        return tracks!=null&&tracks.containsType(C.TRACK_TYPE_AUDIO)
            &&!tracks.isTypeSelected(C.TRACK_TYPE_AUDIO)
            &&!tracks.isTypeSupported(C.TRACK_TYPE_AUDIO,true);
    }
}
