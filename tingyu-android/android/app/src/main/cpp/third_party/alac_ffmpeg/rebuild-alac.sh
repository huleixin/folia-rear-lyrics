#!/usr/bin/env bash
# Rebuild pinned ALAC-only libraries from official FFmpeg release sources.
set -euo pipefail
if [ "$#" -lt 3 ]; then
  echo "Usage: $0 <NDK root> <ffmpeg-6.1.7.tar.xz> <output dir> [abi ...]" >&2; exit 2
fi
ndk=$(cd "$1" && pwd); archive=$(cd "$(dirname "$2")" && pwd)/$(basename "$2"); mkdir -p "$3"; out=$(cd "$3" && pwd); shift 3
case "$(uname -s)" in
  MINGW*|MSYS*|CYGWIN*) host=windows-x86_64; exe=.exe;;
  Linux*) host=linux-x86_64; exe=;;
  Darwin*) host=darwin-x86_64; exe=;;
  *) echo "Unsupported host" >&2; exit 2;;
esac
[ -d "$ndk/toolchains/llvm/prebuilt/$host/bin" ] || { echo "Invalid NDK root" >&2; exit 2; }
if command -v sha256sum >/dev/null; then sum=$(sha256sum "$archive" | cut -d' ' -f1); else sum=$(shasum -a 256 "$archive" | cut -d' ' -f1); fi
[ "$sum" = bda602e66efa78163a8c6d3280b984f75e680d6fe4d521761fa8d72c816e2e08 ] || { echo "FFmpeg archive SHA256 mismatch" >&2; exit 3; }
# Optional GPG authentication when the distributed signature and official public key are available.
if [ -f "$archive.asc" ] && [ -f "$(dirname "$archive")/ffmpeg-devel.asc" ]; then
  mkdir -p "$out/gpg"; chmod 700 "$out/gpg"; gpg --homedir "$out/gpg" --batch --import "$(dirname "$archive")/ffmpeg-devel.asc"
  gpg --homedir "$out/gpg" --batch --status-fd 1 --verify "$archive.asc" "$archive" | grep -q 'VALIDSIG FCF986EA15E6E293A5644F10B4322F04D67658D8 '
fi
[ "$#" -gt 0 ] || set -- arm64-v8a armeabi-v7a x86 x86_64
mkdir -p "$out/src"; tar -xf "$archive" -C "$out/src"
src="$out/src/ffmpeg-6.1.7"; llvm="$ndk/toolchains/llvm/prebuilt/$host/bin"
for abi in "$@"; do
  case "$abi" in
    arm64-v8a) arch=aarch64; target=aarch64-linux-android24;;
    armeabi-v7a) arch=arm; target=armv7a-linux-androideabi24;;
    x86) arch=x86; target=i686-linux-android24;;
    x86_64) arch=x86_64; target=x86_64-linux-android24;;
    *) echo "Unknown ABI: $abi" >&2; exit 2;;
  esac
  mkdir -p "$out/build/$abi"; cd "$out/build/$abi"
  "$src/configure" --target-os=android --arch="$arch" --enable-cross-compile \
      --cc="$llvm/clang$exe --target=$target" --cxx="$llvm/clang++$exe --target=$target" \
      --ar="$llvm/llvm-ar$exe" --ranlib="$llvm/llvm-ranlib$exe" --nm="$llvm/llvm-nm$exe" --strip="$llvm/llvm-strip$exe" \
      --disable-asm --disable-everything --disable-doc --disable-programs --disable-network \
      --disable-avdevice --disable-avformat --disable-avfilter --disable-swscale --disable-postproc --disable-swresample \
      --disable-autodetect --enable-decoder=alac --enable-static --disable-shared --enable-pic \
      --prefix="$out/install/$abi" >configure.out 2>&1
  grep -q '^License: LGPL version 2.1 or later$' configure.out
  grep -A1 '^Enabled decoders:$' configure.out | grep -qx alac
  make -j"${JOBS:-4}" >make.out 2>&1; make install >>make.out 2>&1
  echo "Built $abi: $out/install/$abi"
done
