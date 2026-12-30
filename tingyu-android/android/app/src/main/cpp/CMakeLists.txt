# Tiny native shim: one raw USBDEVFS_IOCTL/USBDEVFS_DISCONNECT call that Android's public
# UsbDeviceConnection API doesn't expose on its own (see usb_native.cpp for why it's needed).
cmake_minimum_required(VERSION 3.22.1)

project("usbnative") # becomes "libusbnative.so"

add_library(${CMAKE_PROJECT_NAME} SHARED
        usb_native.cpp
)

target_link_libraries(${CMAKE_PROJECT_NAME}
        log
)

# Arm Memory Tagging Extension (MTE), debug-only diagnostic instrumentation for catching heap/
# stack memory-safety bugs (use-after-free, buffer overflow) in this file's raw USBDEVFS ioctl/
# URB handling on a real MTE-capable device (e.g. Pixel 8+). Sync mode trades speed for a precise
# fault report (exact address + alloc/dealloc stacks) -- see
# https://developer.android.com/ndk/guides/arm-mte. AArch64-only flag, and only meaningful for a
# Debug build (AGP sets CMAKE_BUILD_TYPE to match the Android build variant automatically) -- a
# release build, or any other ABI, is left untouched.
if(CMAKE_BUILD_TYPE STREQUAL "Debug" AND ANDROID_ABI STREQUAL "arm64-v8a")
    target_compile_options(${CMAKE_PROJECT_NAME} PRIVATE
            -fsanitize=memtag -fno-omit-frame-pointer -march=armv8-a+memtag)
    target_link_options(${CMAKE_PROJECT_NAME} PRIVATE
            -fsanitize=memtag -fsanitize-memtag-mode=sync -march=armv8-a+memtag)
endif()

# The ALAC decoder is isolated from the USB JNI library and uses a pinned
# ALAC-only LGPL FFmpeg static build. No compressed-audio path is added for
# AAC, FLAC, MP3, WAV, etc.; existing platform renderers keep precedence.
set(ALAC_FFMPEG_DIR "${CMAKE_CURRENT_SOURCE_DIR}/third_party/alac_ffmpeg/prebuilt/${ANDROID_ABI}")
if(NOT EXISTS "${ALAC_FFMPEG_DIR}/lib/libavcodec.a" OR NOT EXISTS "${ALAC_FFMPEG_DIR}/lib/libavutil.a")
    message(FATAL_ERROR "Missing reproducible ALAC FFmpeg build for ${ANDROID_ABI}")
endif()
add_library(tingyu_avcodec STATIC IMPORTED)
set_target_properties(tingyu_avcodec PROPERTIES IMPORTED_LOCATION "${ALAC_FFMPEG_DIR}/lib/libavcodec.a")
add_library(tingyu_avutil STATIC IMPORTED)
set_target_properties(tingyu_avutil PROPERTIES IMPORTED_LOCATION "${ALAC_FFMPEG_DIR}/lib/libavutil.a")
add_library(tingyu_alac SHARED tingyu_alac.cpp)
target_include_directories(tingyu_alac PRIVATE "${ALAC_FFMPEG_DIR}/include")
target_link_libraries(tingyu_alac PRIVATE tingyu_avcodec tingyu_avutil log m)
# Prevent exporting vendored symbols or interposing the platform codec libraries.
target_link_options(tingyu_alac PRIVATE "-Wl,--exclude-libs,ALL" "-Wl,-z,max-page-size=16384")

# APK binary patch decoder, pinned HDiffPatch v5.1.3 MIT; platform zlib only.
# Exact target hash and signature are independently verified before installation.
add_library(tingyu_apk_delta SHARED
    tingyu_apk_delta.c
    third_party/hdiffpatch/libHDiffPatch/HPatch/patch.c)
target_compile_definitions(tingyu_apk_delta PRIVATE
    _IS_USED_MULTITHREAD=0 _IS_NEED_CACHE_OLD_BY_COVERS=0 _IS_NEED_CACHE_OLD_ALL=0
    _IS_RUN_MEM_SAFE_CHECK=1 _CompressPlugin_zlib=1 _IS_NEED_DEFAULT_ChecksumPlugin=0)
target_compile_options(tingyu_apk_delta PRIVATE -fvisibility=hidden)
target_link_libraries(tingyu_apk_delta PRIVATE z log)
target_link_options(tingyu_apk_delta PRIVATE "-Wl,-z,max-page-size=16384")
