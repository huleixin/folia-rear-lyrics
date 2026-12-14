package io.github.huleixin.tingyu.chrome;

/** Samples display refresh-mode changes on the monotonic clock used by FrameMetrics. */
final class FrameRefreshHistory {
    private static final int CAPACITY = 32;
    private final long[] at = new long[CAPACITY], period = new long[CAPACITY];
    private int cursor, size;
    synchronized void record(long whenNs,long displayIntervalNs) {
        if(whenNs<=0)return;
        if(size>0){int latest=(cursor+CAPACITY-1)%CAPACITY;if(whenNs<at[latest])return;if(period[latest]==displayIntervalNs)return;}
        at[cursor]=whenNs;period[cursor]=Math.max(0,displayIntervalNs);
        cursor=(cursor+1)%CAPACITY;size=Math.min(size+1,CAPACITY);
    }
    synchronized long intervalFor(long intendedNs) {
        if(size==0)return 0;
        // Old API without an intended-VSync timestamp can only use an unchanged
        // observed refresh mode. Do not pair an old delayed callback with a new mode.
        if(intendedNs<=0)return size==1?period[(cursor+CAPACITY-1)%CAPACITY]:0;
        for(int offset=1;offset<=size;offset++){
            int i=(cursor+CAPACITY-offset)%CAPACITY;
            if(at[i]<=intendedNs)return period[i];
        }
        return 0;
    }
}
