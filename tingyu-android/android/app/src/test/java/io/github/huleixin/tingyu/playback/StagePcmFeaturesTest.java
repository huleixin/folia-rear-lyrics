package io.github.huleixin.tingyu.playback;

import androidx.media3.common.C;
import androidx.media3.common.audio.AudioProcessor;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.Test;
import static org.junit.Assert.*;

public final class StagePcmFeaturesTest {
    @Test public void realPcmMeasuresDistinctTempiAndPreservesEveryOutputByte() throws Exception {
        StagePcmFeatures.Result slow = runInput(44100, 80, 0.24, true);
        StagePcmFeatures.Result fast = runInput(48000, 150, 0.72, true);
        assertNotNull(slow.bpm());
        assertNotNull(fast.bpm());
        assertEquals(80.0, slow.bpm(), 4);
        assertEquals(150.0, fast.bpm(), 5);
        assertTrue(fast.energy() > slow.energy());
    }

    @Test public void fractionalTempoRemainsFundamentalWithoutDoublingAnActuallySlowSong() throws Exception {
        assertEquals(102,runInput(48000,102,.72,true).bpm(),4);
        assertEquals(51,runInput(48000,51,.72,true).bpm(),3);
        StagePcmFeatures stage = new StagePcmFeatures(48000);
        for(int chunk=0;chunk<110;chunk++){
            ByteBuffer pcm=ByteBuffer.allocateDirect(4800*4).order(ByteOrder.LITTLE_ENDIAN);
            for(int frame=0;frame<4800;frame++){
                double t=(chunk*4800+frame)/48000.0, accent=Math.exp(-12*(t%(60.0/102)));
                double wave=.84*Math.sin(2*Math.PI*70*t)+.12*Math.sin(2*Math.PI*540*t)+.03*Math.sin(2*Math.PI*3190*t);
                short sample=(short)(32767*.73*(.32+.68*accent)*wave);
                pcm.putShort(sample).putShort((short)-sample);
            }
            pcm.flip();
            stage.read(pcm,2,C.ENCODING_PCM_16BIT);
        }
        assertNotNull(stage.finish().bpm());
        assertEquals(102,stage.finish().bpm(),4);
    }
    @Test public void silenceAndAperiodicConstantSignalAreNotTreatedAsSongsWithTempo() throws Exception {
        StagePcmFeatures.Result quiet = runInput(44100, 0, 0, false);
        assertNull(quiet.bpm());
        assertNull(quiet.energy());
        StagePcmFeatures.Result tone = runInput(48000, 0, .35, false);
        assertNull(tone.bpm());
        assertNotNull(tone.energy());
    }

    @Test public void disabledCaptureAndUsbMirrorDoNotAnalyze() throws Exception {
        PlaybackSpectrumProcessor processor=new PlaybackSpectrumProcessor(bins->{});
        PlaybackSpectrumProcessor usb=new PlaybackSpectrumProcessor(bins->{});
        LinkedBlockingQueue<StagePcmFeatures.Result> emitted=new LinkedBlockingQueue<>();
        try {
            processor.setMirror(usb);
            processor.setStageFeaturesListener(emitted::offer);
            usb.configure(new AudioProcessor.AudioFormat(44100,2,C.ENCODING_PCM_16BIT));usb.flush();
            feed(usb,44100,120,.5,false);
            assertNull(emitted.poll(40,TimeUnit.MILLISECONDS));
            processor.setStageFeaturesListener(null);
            processor.configure(new AudioProcessor.AudioFormat(44100,2,C.ENCODING_PCM_16BIT));processor.flush();
            feed(processor,44100,120,.5,false);
            assertNull(emitted.poll(40,TimeUnit.MILLISECONDS));
        } finally {processor.close();}
    }

    @Test public void approximateBandsRespondToDifferentTonesWithoutStereoCancellation() {
        StagePcmFeatures.Result bass = measureTone(70);
        StagePcmFeatures.Result body = measureTone(700);
        StagePcmFeatures.Result air = measureTone(3000);
        assertTrue(bass.low() > body.low() * 2);
        assertTrue(body.mid() > bass.mid() && body.mid() > air.mid());
        assertTrue(air.high() > body.high() * 2);
        assertTrue(Math.abs(bass.low() + bass.mid() + bass.high() - 1) < .00001);
        assertNull(bass.bpm());
    }

    @Test public void liveGeometryInputsDistinguishSameRmsBassBodyAndAirFromSilence() {
        var low = liveTone(70, .22);
        var mid = liveTone(700, .22);
        var high = liveTone(3000, .22);
        var silence = liveTone(700, 0);
        assertEquals(low.rms(), high.rms(), .02);
        assertTrue(low.low() > mid.low() + .14 && low.low() > high.low() + .20);
        assertTrue(mid.mid() > low.mid() + .14);
        assertTrue(high.high() > mid.high() + .12);
        assertEquals(0, silence.low() + silence.mid() + silence.high() + silence.transientEnergy(), 0);
    }

    private static StagePcmFeatures.Pulse liveTone(int hz, double amplitude) {
        var analyzer = new StagePcmFeatures(48000);
        StagePcmFeatures.Pulse last = null;
        for (int chunk = 0; chunk < 30; chunk++) {
            analyzer.read(toneChunk(hz, 48000, chunk * 4800, 4800, amplitude), 2, C.ENCODING_PCM_16BIT, false, true);
            var pulse = analyzer.takePulse();
            if (pulse != null) last = pulse;
        }
        assertNotNull(last);
        return last;
    }

    @Test public void quietLoudAndReturningSectionsHaveMeasuredEnergyAndTransients() {
        StagePcmFeatures probe = new StagePcmFeatures(48000);
        StagePcmFeatures.Pulse quiet = null, loud = null, returnQuiet = null, strongestBeat = null;
        for (int i = 0; i < 110; i++) {
            double amplitude = i >= 37 && i < 81 ? .40 : .012;
            ByteBuffer data = toneChunk(90,48000,i * 4800,4800,amplitude);
            probe.read(data, 2, C.ENCODING_PCM_16BIT, true, true);
            StagePcmFeatures.Pulse pulse = probe.takePulse();
            if (pulse == null) continue;
            if (i == 30) quiet = pulse;
            if (i == 65) loud = pulse;
            if (i == 100) returnQuiet = pulse;
            if (strongestBeat == null || pulse.transientEnergy() > strongestBeat.transientEnergy()) strongestBeat = pulse;
        }
        assertNotNull(quiet);
        assertNotNull(loud);
        assertNotNull(returnQuiet);
        assertNotNull(strongestBeat);
        assertTrue(loud.rms() > quiet.rms() + .3);
        assertTrue(loud.low() > quiet.low() + .3);
        assertTrue(loud.shortEnergy() > quiet.shortEnergy() + .3);
        assertTrue(returnQuiet.rms() < loud.rms() * .2);
        assertTrue(returnQuiet.longEnergy() > returnQuiet.shortEnergy()); // slow release, not an RMS alias.
        assertTrue(strongestBeat.transientEnergy() > .7);
        assertTrue(probe.finish().dynamicRange() > .55);
    }

    @Test public void pulseCapturePreservesPcmAndCarriesFlushGeneration() throws Exception {
        java.util.concurrent.atomic.AtomicLong fakeClock = new java.util.concurrent.atomic.AtomicLong(1);
        PlaybackSpectrumProcessor processor = new PlaybackSpectrumProcessor(bins -> fail("No stage FFT"), fakeClock::get);
        LinkedBlockingQueue<Long> generations = new LinkedBlockingQueue<>();
        try {
            processor.configure(new AudioProcessor.AudioFormat(48000, 2, C.ENCODING_PCM_16BIT));
            processor.flush();
            processor.setStageFeaturesObserver(null, (pulse, token) -> generations.offer(token));
            long old = processor.stageAnalysisGeneration();
            feedForPulse(processor, fakeClock);
            assertEquals(Long.valueOf(old), generations.poll(2, TimeUnit.SECONDS));
            processor.flush();
            long next = processor.stageAnalysisGeneration();
            assertTrue(next > old);
            feedForPulse(processor, fakeClock);
            assertEquals(Long.valueOf(next), generations.poll(2, TimeUnit.SECONDS));
        } finally { processor.close(); }
    }

    @Test public void queuedPulseFromPreviousObserverCannotReachTheNewSong() throws Exception {
        java.util.concurrent.atomic.AtomicLong fakeClock = new java.util.concurrent.atomic.AtomicLong(1);
        java.util.concurrent.CountDownLatch oldEntered = new java.util.concurrent.CountDownLatch(1);
        java.util.concurrent.CountDownLatch unblock = new java.util.concurrent.CountDownLatch(1);
        java.util.concurrent.atomic.AtomicInteger deliveries = new java.util.concurrent.atomic.AtomicInteger();
        LinkedBlockingQueue<Long> accepted = new LinkedBlockingQueue<>();
        PlaybackSpectrumProcessor processor = new PlaybackSpectrumProcessor(bins -> fail("No stage FFT"), fakeClock::get);
        try {
            processor.configure(new AudioProcessor.AudioFormat(48000,2,C.ENCODING_PCM_16BIT));
            processor.flush();
            processor.setStageFeaturesObserver(null,(pulse,token)->{
                deliveries.incrementAndGet();
                oldEntered.countDown();
                try { unblock.await(2,TimeUnit.SECONDS); }
                catch(InterruptedException e) { Thread.currentThread().interrupt(); }
            });
            feedForPulse(processor,fakeClock);
            assertTrue(oldEntered.await(2,TimeUnit.SECONDS));
            feedForPulse(processor,fakeClock); // An old pulse is waiting behind the blocked worker.
            processor.flush();
            processor.setStageFeaturesObserver(null,(pulse,token)->accepted.offer(token));
            feedForPulse(processor,fakeClock);
            unblock.countDown();
            assertEquals(Long.valueOf(processor.stageAnalysisGeneration()),accepted.poll(2,TimeUnit.SECONDS));
            assertEquals(1,deliveries.get());
        } finally { unblock.countDown();processor.close(); }
    }
    @Test public void delayedWorkerPreservesObservationTimeNotDeliveryTime() throws Exception {
        var now = new java.util.concurrent.atomic.AtomicLong(1);
        var entered = new java.util.concurrent.CountDownLatch(1);
        var unblock = new java.util.concurrent.CountDownLatch(1);
        var delivered = new LinkedBlockingQueue<Long>();
        var processor = new PlaybackSpectrumProcessor(bins -> fail("No stage FFT"),now::get);
        try {
            processor.configure(new AudioProcessor.AudioFormat(48000,2,C.ENCODING_PCM_16BIT));
            processor.flush();
            processor.setTimedStageFeaturesObserver(null,(pulse,token,observedAt)->{
                if (entered.getCount() > 0) {
                    entered.countDown();
                    try { unblock.await(2,TimeUnit.SECONDS); }
                    catch(InterruptedException e){ Thread.currentThread().interrupt(); }
                }
                delivered.offer(observedAt);
            });
            feedForPulse(processor,now);
            assertTrue(entered.await(2,TimeUnit.SECONDS));
            feedForPulse(processor,now);
            now.set(900);
            unblock.countDown();
            assertEquals(Long.valueOf(101),delivered.poll(2,TimeUnit.SECONDS));
            assertEquals(Long.valueOf(201),delivered.poll(2,TimeUnit.SECONDS));
        } finally { unblock.countDown(); processor.close(); }
    }

    private static void feedForPulse(PlaybackSpectrumProcessor processor, java.util.concurrent.atomic.AtomicLong clock) {
        ByteBuffer input = toneChunk(120, 48000, 0, 48000 * 38 / 100, .34);
        ByteBuffer expected = input.duplicate();
        clock.addAndGet(100);
        processor.queueInput(input);
        assertEquals(expected, processor.getOutput());
    }

    private static StagePcmFeatures.Result measureTone(int frequency) {
        StagePcmFeatures probe = new StagePcmFeatures(48000);
        for (int i = 0; i < 110; i++) {
            double gain = .14;
            probe.read(toneChunk(frequency, 48000, i*4800, 4800, gain),2,C.ENCODING_PCM_16BIT);
        }
        return probe.finish();
    }

    private static ByteBuffer toneChunk(int frequency, int rate, int start, int count, double gain) {
        ByteBuffer data = ByteBuffer.allocateDirect(count * 4).order(ByteOrder.LITTLE_ENDIAN);
        for (int frame=0; frame<count; frame++) {
            short value = (short)(32767*gain*Math.sin(2*Math.PI*frequency*(start+frame)/rate));
            data.putShort(value).putShort((short)-value);
        }
        data.flip();
        return data;
    }
    static StagePcmFeatures.Result runInput(int rate,int bpm,double amplitude,boolean verifyOutput) throws Exception {
        PlaybackSpectrumProcessor processor=new PlaybackSpectrumProcessor(bins->fail("FFT disabled for feature-only capture"));
        LinkedBlockingQueue<StagePcmFeatures.Result> emitted=new LinkedBlockingQueue<>();
        try {
            processor.configure(new AudioProcessor.AudioFormat(rate,2,C.ENCODING_PCM_16BIT));processor.flush();
            processor.setStageFeaturesListener(emitted::offer);
            feed(processor,rate,bpm,amplitude,verifyOutput);
            StagePcmFeatures.Result observed=emitted.poll(2,TimeUnit.SECONDS);
            assertNotNull("decoded PCM should produce a bounded result",observed);
            assertNull("at most one sample window per request",emitted.poll(40,TimeUnit.MILLISECONDS));
            return observed;
        } finally {processor.close();}
    }

    private static void feed(PlaybackSpectrumProcessor processor,int rate,int bpm,double amplitude,boolean verifyOutput) {
        int written=0;
        int period=(bpm==0 ? 0 : (int)Math.round(rate * 60.0 / bpm));
        int[] sizes={511,61,1024,320};
        int chunk=0;
        while(written<11*rate){
            int count=Math.min(11*rate-written,sizes[chunk++%sizes.length]);
            ByteBuffer pcm=ByteBuffer.allocateDirect(count*4).order(ByteOrder.LITTLE_ENDIAN);
            for(int i=0;i<count;i++){
                int sample=written+i;
                double envelope=period==0?1.0:(sample%period<rate/16?1.0:.06);
                short value=(short)(32767 * amplitude * envelope * Math.sin(2 * Math.PI * 200 * sample / rate));
                pcm.putShort(value).putShort((short)-value); // anti-phase stereo is still audible.
            }
            pcm.flip();
            ByteBuffer expected=pcm.duplicate();
            processor.queueInput(pcm);
            ByteBuffer output=processor.getOutput();
            assertEquals(count*4,output.remaining());
            if(verifyOutput)assertEquals(expected,output);
            written+=count;
        }
    }
}