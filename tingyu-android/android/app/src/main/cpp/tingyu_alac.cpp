/* ALAC-only adapter for FFmpeg, LGPL decoder library. Android Media3 owns demuxing and transport. */
#include <jni.h>
#include <cstdint>
#include <cstring>
#include <memory>
#include <new>
extern "C" {
#include <libavcodec/avcodec.h>
#include <libavutil/mem.h>
#include <libavutil/samplefmt.h>
}

namespace {
struct Decoder {
    AVCodecContext* codec = nullptr;
    AVFrame* frame = av_frame_alloc();
    AVPacket* packet = av_packet_alloc();
    int maxFrames = 0, channels = 0, rate = 0, bytesPerSample = 0;
    ~Decoder() {
        av_packet_free(&packet);
        av_frame_free(&frame);
        avcodec_free_context(&codec);
    }
};
constexpr int kMaxPacket = 4 * 1024 * 1024;

Decoder* fromHandle(jlong handle) { return reinterpret_cast<Decoder*>(static_cast<intptr_t>(handle)); }

// Signed planar or packed FFmpeg ALAC output. FFmpeg aligns 20/24-bit samples to
// the most significant bits of S32; pack the same high bits without resampling,
// clipping, dithering, or a float conversion. Android integer PCM is little endian.
bool writePcm(const Decoder& d, uint8_t* out, int capacity, int& written) {
    const AVFrame& f=*d.frame;
    if (f.nb_samples<=0 || f.nb_samples>d.maxFrames || f.ch_layout.nb_channels!=d.channels ||
        f.sample_rate!=d.rate || !f.extended_data) return false;
    const AVSampleFormat fmt=static_cast<AVSampleFormat>(f.format);
    const bool planar=av_sample_fmt_is_planar(fmt);
    const AVSampleFormat packed=av_get_packed_sample_fmt(fmt);
    const int inputBytes=packed==AV_SAMPLE_FMT_S16?2:packed==AV_SAMPLE_FMT_S32?4:0;
    if (!inputBytes || (d.bytesPerSample==2 && inputBytes!=2) || (d.bytesPerSample>2 && inputBytes!=4)) return false;
    int bytes=f.nb_samples*d.channels*d.bytesPerSample;
    if(bytes>capacity) return false;
    for(int c=0;c<(planar?d.channels:1);++c) if(!f.extended_data[c])return false;
    for(int i=0;i<f.nb_samples;++i) {
        for(int c=0;c<d.channels;++c) {
            int index=planar?i:i*d.channels+c;
            const uint8_t* src=f.extended_data[planar?c:0]+index*inputBytes;
            uint32_t sample=0;
            if(inputBytes==2) {
                uint16_t value;
                std::memcpy(&value,src,sizeof(value));sample=value;
            } else {
                std::memcpy(&sample,src,sizeof(sample));
                if(d.bytesPerSample==3)sample>>=8;
            }
            for(int b=0;b<d.bytesPerSample;++b)*out++=static_cast<uint8_t>(sample>>(b*8));
        }
    }
    written=bytes;return true;
}
} // namespace

extern "C" JNIEXPORT jlong JNICALL
Java_io_github_huleixin_tingyu_playback_AlacDecoder_initialize(JNIEnv* env,jclass,jbyteArray extra,jint frames,jint channels,jint rate,jint bytes) {
    if(!extra||env->GetArrayLength(extra)!=36||frames<=0||frames>65536||channels<1||channels>8||
       rate<8000||rate>384000||bytes<2||bytes>4)return 0;
    const AVCodec* alac=avcodec_find_decoder(AV_CODEC_ID_ALAC);
    if(!alac)return 0;
    std::unique_ptr<Decoder> d(new(std::nothrow) Decoder());
    if(!d||!d->frame||!d->packet)return 0;
    d->codec=avcodec_alloc_context3(alac);
    if(!d->codec)return 0;
    d->maxFrames=frames;d->channels=channels;d->rate=rate;d->bytesPerSample=bytes;
    d->codec->extradata=static_cast<uint8_t*>(av_mallocz(36+AV_INPUT_BUFFER_PADDING_SIZE));
    if(!d->codec->extradata)return 0;
    d->codec->extradata_size=36;
    env->GetByteArrayRegion(extra,0,36,reinterpret_cast<jbyte*>(d->codec->extradata));
    if(env->ExceptionCheck())return 0;
    d->codec->thread_count=1;
    d->codec->sample_rate=rate;
    av_channel_layout_default(&d->codec->ch_layout,channels);
    if(avcodec_open2(d->codec,alac,nullptr)<0||d->codec->ch_layout.nb_channels!=channels||d->codec->sample_rate!=rate)return 0;
    return static_cast<jlong>(reinterpret_cast<intptr_t>(d.release()));
}

extern "C" JNIEXPORT jint JNICALL
Java_io_github_huleixin_tingyu_playback_AlacDecoder_decodePacket(JNIEnv* env,jclass,jlong handle,jobject input,jint offset,jint count,jobject output,jint capacity) {
    auto* d=fromHandle(handle);
    if(!d||!input||!output||offset<0||count<=0||count>kMaxPacket||capacity<=0||
       env->GetDirectBufferCapacity(input)<static_cast<jlong>(offset)+count||
       env->GetDirectBufferCapacity(output)<capacity)return -1;
    auto* src=static_cast<const uint8_t*>(env->GetDirectBufferAddress(input));
    auto* dst=static_cast<uint8_t*>(env->GetDirectBufferAddress(output));
    if(!src||!dst)return -1;
    av_packet_unref(d->packet);
    av_frame_unref(d->frame);
    if(av_new_packet(d->packet,count)<0)return -1; // Includes required zero padding.
    std::memcpy(d->packet->data,src+offset,count);
    int sent=avcodec_send_packet(d->codec,d->packet);
    av_packet_unref(d->packet);
    if(sent<0)return -1;
    if(avcodec_receive_frame(d->codec,d->frame)<0)return -1;
    int written=0;
    bool ok=writePcm(*d,dst,capacity,written);
    av_frame_unref(d->frame);
    return ok?written:-1;
}
extern "C" JNIEXPORT void JNICALL
Java_io_github_huleixin_tingyu_playback_AlacDecoder_flushCodec(JNIEnv*,jclass,jlong handle) {
    auto* d=fromHandle(handle);if(d){avcodec_flush_buffers(d->codec);av_frame_unref(d->frame);av_packet_unref(d->packet);}
}
extern "C" JNIEXPORT void JNICALL
Java_io_github_huleixin_tingyu_playback_AlacDecoder_closeCodec(JNIEnv*,jclass,jlong handle) { delete fromHandle(handle); }
