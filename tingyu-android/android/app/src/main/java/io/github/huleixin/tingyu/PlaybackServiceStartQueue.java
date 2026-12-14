package io.github.huleixin.tingyu;

// android/app/src/main/java/io/github/huleixin/tingyu/PlaybackServiceStartQueue.java
/** One pending cold-start command. Only the Android main thread owns this queue. */
final class PlaybackServiceStartQueue<T> {
    private T pending;

    void begin(T first) {
        pending = first;
    }

    boolean replacePending(T latest) {
        if (pending == null) return false;
        pending = latest;
        return true;
    }

    T take() {
        T latest = pending;
        pending = null;
        return latest;
    }
}
