package io.github.huleixin.tingyu.resolver;

import android.content.Context;
import java.io.IOException;
import org.json.JSONObject;
import io.github.huleixin.tingyu.LocalAudioServer;
import io.github.huleixin.tingyu.playback.NativePlaylist;
import io.github.huleixin.tingyu.playback.PlaybackDiagnostics;

/** Resolves a device-library handle without relying on a Capacitor plugin or renderer. */
final class AndroidLocalResolver implements SourceResolver {
    @Override public String id() { return "local:android-media"; }
    @Override public boolean supports(String providerId) { return "local".equals(providerId); }

    static String audioRef(NativePlaylist.Track track) {
        if (!"local".equals(track.providerId) || track.mediaId.isEmpty()
                || !track.songKey.equals("local:" + track.mediaId)) return "";
        try {
            return new JSONObject(track.providerData).optString("localAudioRef", "");
        } catch (org.json.JSONException ignored) {
            return "";
        }
    }

    @Override public SourceResolution resolve(NativePlaylist.Track track, String quality) {
        String ref = audioRef(track);
        if (ref.isEmpty()) return SourceResolution.unsupported("no Android local audio handle");
        Context context = PlaybackDiagnostics.contextOrNull();
        if (context == null) return SourceResolution.failure("local context unavailable");
        try {
            return SourceResolution.okDirect(LocalAudioServer.shared(context).resolveLocalAudio(ref), "",
                System.currentTimeMillis());
        } catch (SecurityException denied) {
            return SourceResolution.unsupported("local read permission unavailable");
        } catch (IOException unavailable) {
            return SourceResolution.unsupported("local audio unavailable");
        }
    }
}
