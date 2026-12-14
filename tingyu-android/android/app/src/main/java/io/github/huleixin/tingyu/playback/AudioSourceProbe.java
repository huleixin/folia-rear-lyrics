package io.github.huleixin.tingyu.playback;

import android.content.Context;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.Tracks;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;
import java.util.Collections;

// android/app/src/main/java/io/github/huleixin/tingyu/playback/AudioSourceProbe.java
/** Prepares an inactive player so a failed quality change cannot replace the active decoder. */
public final class AudioSourceProbe {
    private final Handler main = new Handler(Looper.getMainLooper());
    private ExoPlayer player;
    private PluginCall pending;
    private final Runnable timeout = () -> finish(null, "timeout");

    public void prepare(Context context, PluginCall call) {
        Uri uri = Uri.parse(call.getString("url", ""));
        if (!("https".equalsIgnoreCase(uri.getScheme()) || "http".equalsIgnoreCase(uri.getScheme())) || uri.getHost() == null) {
            call.reject("Invalid audio source");
            return;
        }
        main.post(() -> {
            finish(null, "cancelled");
            pending = call;
            try {
                DefaultHttpDataSource.Factory upstream = new DefaultHttpDataSource.Factory()
                    .setUserAgent(NativeAudioDeck.STREAM_USER_AGENT)
                    .setDefaultRequestProperties(Collections.singletonMap("Referer", "https://y.qq.com/"))
                    .setConnectTimeoutMs(7000)
                    .setReadTimeoutMs(8000);
                player = new ExoPlayer.Builder(context)
                    .setMediaSourceFactory(new DefaultMediaSourceFactory(upstream))
                    .build();
                ExoPlayer candidate = player;
                candidate.setAudioAttributes(NativeAudioDeck.ATTRIBUTES, false);
                candidate.setPlayWhenReady(false);
                candidate.setVolume(0);
                candidate.addListener(new Player.Listener() {
                    @Override public void onPlaybackStateChanged(int state) {
                        if (candidate != player || state != Player.STATE_READY) return;
                        for (Tracks.Group group : candidate.getCurrentTracks().getGroups()) {
                            if (group.getType() != C.TRACK_TYPE_AUDIO) continue;
                            for (int index = 0; index < group.length; index++) {
                                if (!group.isTrackSelected(index) || !group.isTrackSupported(index)) continue;
                                JSObject format = SourceAudioFormat.fromSelectedTrack(group.getTrackFormat(index));
                                long duration = candidate.getDuration();
                                if (format != null) {
                                    finish(new JSObject().put("format", format).put("duration", duration > 0 ? duration / 1000.0 : null), null);
                                    return;
                                }
                            }
                        }
                        finish(null, "format");
                    }
                    @Override public void onPlayerError(PlaybackException error) {
                        if (candidate != player) return;
                        finish(null, error.errorCode >= 4000 && error.errorCode < 5000 ? "format" : "request");
                    }
                });
                main.postDelayed(timeout, 12000);
                candidate.setMediaItem(MediaItem.fromUri(uri));
                candidate.prepare();
            } catch (RuntimeException error) {
                finish(null, "request");
            }
        });
    }

    public void close() {
        main.post(() -> finish(null, "cancelled"));
    }

    private void finish(JSObject result, String error) {
        main.removeCallbacks(timeout);
        ExoPlayer candidate = player;
        PluginCall call = pending;
        player = null;
        pending = null;
        if (candidate != null) candidate.release();
        if (call == null) return;
        call.resolve(result != null ? result : new JSObject().put("error", error));
    }
}
