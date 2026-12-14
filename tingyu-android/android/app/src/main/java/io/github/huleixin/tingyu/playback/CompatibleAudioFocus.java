package io.github.huleixin.tingyu.playback;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;
import android.os.SystemClock;

import com.getcapacitor.JSObject;

import io.github.huleixin.tingyu.FoliaNativePlugin;

// android/app/src/main/java/io/github/huleixin/tingyu/playback/CompatibleAudioFocus.java
/**
 * Owns Android audio focus for compatible (WebView HTMLAudio) playback so the OS and OEM
 * background managers see an active music focus holder with USAGE_MEDIA / CONTENT_TYPE_MUSIC.
 */
public final class CompatibleAudioFocus {
    private static final AudioAttributes MEDIA_ATTRS = new AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_MEDIA)
        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
        .build();

    private static CompatibleAudioFocus instance;

    public static synchronized CompatibleAudioFocus get(Context context) {
        if (instance == null) {
            instance = new CompatibleAudioFocus(context.getApplicationContext());
        }
        return instance;
    }

    public static synchronized CompatibleAudioFocus getIfPresent() {
        return instance;
    }

    private final AudioManager audioManager;
    private volatile boolean allowSimultaneous = false;
    private volatile boolean playingWanted = false;
    private volatile boolean hasFocus = false;
    private volatile boolean pausedByTransientLoss = false;
    private volatile String focusState = "none";
    private volatile int lastRequestResult = -1;
    private volatile int changeCount = 0;
    private volatile long lastChangeAtElapsed = 0L;
    private final AudioFocusRequest focusRequest;

    private final AudioManager.OnAudioFocusChangeListener focusListener = focusChange -> {
        changeCount++;
        lastChangeAtElapsed = SystemClock.elapsedRealtime();
        switch (focusChange) {
            case AudioManager.AUDIOFOCUS_GAIN -> {
                hasFocus = true;
                focusState = "granted";
                if (pausedByTransientLoss && !allowSimultaneous) {
                    pausedByTransientLoss = false;
                    PlaybackDiagnostics.note("compatible-focus", new JSObject()
                        .put("state", "gain-resume"));
                    FoliaNativePlugin.dispatchMediaAction("play");
                }
            }
            case AudioManager.AUDIOFOCUS_LOSS -> {
                hasFocus = false;
                pausedByTransientLoss = false;
                focusState = "loss";
                if (!allowSimultaneous && playingWanted) {
                    playingWanted = false;
                    abandonFocusInternal();
                    PlaybackDiagnostics.note("compatible-focus", new JSObject()
                        .put("state", "loss-pause"));
                    FoliaNativePlugin.dispatchMediaAction("pause");
                }
            }
            case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> {
                hasFocus = false;
                focusState = "loss_transient";
                if (!allowSimultaneous && playingWanted) {
                    pausedByTransientLoss = true;
                    PlaybackDiagnostics.note("compatible-focus", new JSObject()
                        .put("state", "transient-pause"));
                    FoliaNativePlugin.dispatchMediaAction("pause");
                }
            }
            case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK -> {
                focusState = "duck";
            }
            default -> {
                focusState = "other_" + focusChange;
            }
        }
    };

    private CompatibleAudioFocus(Context context) {
        this.audioManager = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            this.focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(MEDIA_ATTRS)
                .setAcceptsDelayedFocusGain(true)
                .setWillPauseWhenDucked(false)
                .setOnAudioFocusChangeListener(focusListener)
                .build();
        } else {
            this.focusRequest = null;
        }
    }

    public synchronized void setAllowSimultaneous(boolean allow) {
        this.allowSimultaneous = allow;
        if (allow) {
            pausedByTransientLoss = false;
            abandonFocusInternal();
            focusState = "simultaneous";
        } else if (playingWanted && !hasFocus) {
            requestFocusInternal();
        }
    }

    public synchronized void setPlaying(boolean active) {
        this.playingWanted = active;
        if (!active) {
            // Preserve the transient focus listener while interrupted by an incoming call or alert
            // so AUDIOFOCUS_GAIN still arrives and resumes playback afterward.
            if (pausedByTransientLoss) {
                hasFocus = false;
                return;
            }
            abandonFocusInternal();
            if (!allowSimultaneous) {
                focusState = "released";
            }
            return;
        }
        pausedByTransientLoss = false;
        if (allowSimultaneous) {
            focusState = "simultaneous";
            return;
        }
        if (!hasFocus) {
            requestFocusInternal();
        }
    }

    public synchronized void release() {
        playingWanted = false;
        pausedByTransientLoss = false;
        abandonFocusInternal();
        focusState = allowSimultaneous ? "simultaneous" : "released";
    }

    private void requestFocusInternal() {
        if (audioManager == null) {
            focusState = "no_audio_mgr";
            return;
        }
        int result;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && focusRequest != null) {
            result = audioManager.requestAudioFocus(focusRequest);
        } else {
            result = audioManager.requestAudioFocus(
                focusListener,
                AudioManager.STREAM_MUSIC,
                AudioManager.AUDIOFOCUS_GAIN
            );
        }
        lastRequestResult = result;
        lastChangeAtElapsed = SystemClock.elapsedRealtime();
        if (result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) {
            hasFocus = true;
            focusState = "granted";
        } else if (result == AudioManager.AUDIOFOCUS_REQUEST_DELAYED) {
            hasFocus = false;
            focusState = "delayed";
        } else {
            hasFocus = false;
            focusState = "failed_" + result;
        }
        PlaybackDiagnostics.note("compatible-focus", new JSObject()
            .put("state", focusState)
            .put("result", result));
    }

    private void abandonFocusInternal() {
        if (audioManager == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && focusRequest != null) {
            audioManager.abandonAudioFocusRequest(focusRequest);
        } else {
            audioManager.abandonAudioFocus(focusListener);
        }
        hasFocus = false;
        lastChangeAtElapsed = SystemClock.elapsedRealtime();
    }

    public String stateForDiagnostics() {
        return focusState;
    }

    public boolean isSimultaneousAllowed() {
        return allowSimultaneous;
    }

    public boolean isFocusHeld() {
        return hasFocus;
    }

    public int lastResult() {
        return lastRequestResult;
    }

    public int changeCount() {
        return changeCount;
    }

    public long lastChangeElapsedMs() {
        return lastChangeAtElapsed;
    }
}
