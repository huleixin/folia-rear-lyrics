// Bounded HDIFFSF20/zlib patch application. The upstream decoder is MIT-licensed,
// compiled from source and never invoked until Kotlin checks the signed patch SHA-256.
#include <jni.h>
#include <errno.h>
#include <fcntl.h>
#include <stdlib.h>
#include <stdint.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>
#include "third_party/hdiffpatch/libHDiffPatch/HPatch/patch.h"
#include "third_party/hdiffpatch/decompress_plugin_demo.h"

#define MAX_APK_BYTES (512ULL * 1024 * 1024)
#define MAX_PATCH_BYTES (32ULL * 1024 * 1024)
#define MAX_STEP_BYTES (512ULL * 1024)
#define PATCH_CACHE_BYTES (4 * 1024 * 1024)

typedef struct { int fd; hpatch_StreamPos_t written; } FdState;

static hpatch_BOOL read_file(const hpatch_TStreamInput* stream, hpatch_StreamPos_t pos,
                             unsigned char* data, unsigned char* end) {
    FdState* state = (FdState*)stream->streamImport;
    size_t remaining = (size_t)(end-data);
    if (pos > stream->streamSize || remaining > stream->streamSize-pos) return hpatch_FALSE;
    while (remaining) {
        ssize_t n = pread(state->fd, data, remaining, (off_t)pos);
        if (n < 0 && errno == EINTR) continue;
        if (n <= 0) return hpatch_FALSE;
        pos += (size_t)n; data += n; remaining -= (size_t)n;
    }
    return hpatch_TRUE;
}

static hpatch_BOOL write_file(const hpatch_TStreamOutput* stream, hpatch_StreamPos_t pos,
                              const unsigned char* data, const unsigned char* end) {
    FdState* state = (FdState*)stream->streamImport;
    size_t remaining = (size_t)(end-data);
    if (pos != state->written || pos > stream->streamSize || remaining > stream->streamSize-pos) return hpatch_FALSE;
    while (remaining) {
        ssize_t n = write(state->fd, data, remaining);
        if (n < 0 && errno == EINTR) continue;
        if (n <= 0) return hpatch_FALSE;
        state->written += (size_t)n; data += n; remaining -= (size_t)n;
    }
    return hpatch_TRUE;
}

static int open_regular(const char* path, jlong expected_size) {
    if (!path || expected_size <= 0) return -1;
    int fd = open(path, O_RDONLY | O_CLOEXEC | O_NOFOLLOW);
    if (fd < 0) return -1;
    struct stat st;
    if (fstat(fd, &st) != 0 || !S_ISREG(st.st_mode) || st.st_size != expected_size) {
        close(fd); return -1;
    }
    return fd;
}

static jint apply_bounded(const char* old_path, const char* patch_path, const char* output_path,
                          jlong old_size, jlong patch_size, jlong target_size) {
    if (old_size <= 0 || (uint64_t)old_size > MAX_APK_BYTES ||
        patch_size <= 0 || (uint64_t)patch_size > MAX_PATCH_BYTES ||
        target_size <= 0 || (uint64_t)target_size > MAX_APK_BYTES) return 1;
    int error=2, output_created=0;
    unsigned char* cache=NULL;
    FdState old_state={-1,0}, patch_state={-1,0}, out_state={-1,0};
    old_state.fd=open_regular(old_path,old_size);
    patch_state.fd=open_regular(patch_path,patch_size);
    if (old_state.fd<0 || patch_state.fd<0) goto cleanup;
    hpatch_TStreamInput old_input={&old_state,(hpatch_StreamPos_t)old_size,read_file,NULL};
    hpatch_TStreamInput patch_input={&patch_state,(hpatch_StreamPos_t)patch_size,read_file,NULL};
    hpatch_singleCompressedDiffInfo info;
    memset(&info,0,sizeof(info));
    // Format, bounds, and compression mode checked before allocating or creating a file.
    if (!getSingleCompressedDiffInfo(&info,&patch_input,0) ||
        info.oldDataSize != (hpatch_StreamPos_t)old_size ||
        info.newDataSize != (hpatch_StreamPos_t)target_size ||
        info.stepMemSize > MAX_STEP_BYTES || info.coverCount > (hpatch_StreamPos_t)target_size ||
        info.uncompressedSize > (hpatch_StreamPos_t)target_size*4+MAX_STEP_BYTES ||
        info.diffDataPos > (hpatch_StreamPos_t)patch_size ||
        (info.compressedSize ? info.compressedSize : info.uncompressedSize) !=
            (hpatch_StreamPos_t)patch_size-info.diffDataPos ||
        strcmp(info.compressType,"zlib") != 0 || info.compressedSize == 0) { error=3; goto cleanup; }
    size_t cache_size=PATCH_CACHE_BYTES + (size_t)info.stepMemSize;
    cache=(unsigned char*)malloc(cache_size);
    if (!cache) { error=4; goto cleanup; }
    if (!output_path) goto cleanup;
    out_state.fd=open(output_path,O_WRONLY|O_CREAT|O_EXCL|O_CLOEXEC|O_NOFOLLOW,0600);
    if (out_state.fd<0) goto cleanup;
    output_created=1;
    hpatch_TStreamOutput output={&out_state,(hpatch_StreamPos_t)target_size,NULL,write_file};
    // One thread, no full-old-file cache, no alternate formats or codecs.
    hpatch_TDecompress decoder=zlibDecompressPlugin;
    if (!patch_single_compressed_diff(&output,&old_input,&patch_input,info.diffDataPos,
        info.uncompressedSize,info.compressedSize,&decoder,info.coverCount,(hpatch_size_t)info.stepMemSize,
        cache,cache+cache_size,NULL,1) || out_state.written != (hpatch_StreamPos_t)target_size) {
        error=5; goto cleanup;
    }
    if (fsync(out_state.fd)!=0) { error=6; goto cleanup; }
    error=0;
cleanup:
    if (out_state.fd>=0 && close(out_state.fd)!=0 && error==0) error=6;
    if (old_state.fd>=0) close(old_state.fd);
    if (patch_state.fd>=0) close(patch_state.fd);
    free(cache);
    if (error!=0 && output_created) unlink(output_path);
    return error;
}

JNIEXPORT jint JNICALL Java_io_github_huleixin_tingyu_update_DeltaNative_apply(
    JNIEnv* env,jobject self,jstring old_path,jstring patch_path,jstring output_path,
    jlong old_size,jlong patch_size,jlong target_size) {
    (void)self;
    if (!old_path || !patch_path || !output_path) return 1;
    const char* old_c=(*env)->GetStringUTFChars(env,old_path,NULL);
    const char* patch_c=(*env)->GetStringUTFChars(env,patch_path,NULL);
    const char* out_c=(*env)->GetStringUTFChars(env,output_path,NULL);
    jint result=(old_c && patch_c && out_c) ? apply_bounded(old_c,patch_c,out_c,old_size,patch_size,target_size) : 1;
    if (out_c) (*env)->ReleaseStringUTFChars(env,output_path,out_c);
    if (patch_c) (*env)->ReleaseStringUTFChars(env,patch_path,patch_c);
    if (old_c) (*env)->ReleaseStringUTFChars(env,old_path,old_c);
    return result;
}
