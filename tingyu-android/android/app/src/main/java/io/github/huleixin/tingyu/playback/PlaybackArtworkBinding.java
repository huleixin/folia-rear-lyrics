package io.github.huleixin.tingyu.playback;

/** Main-thread artwork ownership; worker completions use an immutable per-selection identity. */
public final class PlaybackArtworkBinding {
    public static final class Track {
        public final String songKey;
        public final String url;

        private Track(String songKey, String url) {
            this.songKey = songKey;
            this.url = url;
        }

        public String cacheKey() {
            return songKey.isEmpty() ? "url:" + url : songKey;
        }

        public boolean acceptsNativeResult(String key, String candidateUrl) {
            return songKey.equals(key) && !candidateUrl.isEmpty()
                && (url.isEmpty() || url.equals(candidateUrl));
        }
    }

    private volatile Track current = new Track("", "");

    public Track current() {
        return current;
    }

    public Track bind(String songKey, String url) {
        Track previous = current;
        if (!previous.songKey.equals(songKey) || !previous.url.equals(url)) {
            current = new Track(songKey, url);
        }
        return current;
    }

    public boolean owns(Track request) {
        return current == request;
    }
}
