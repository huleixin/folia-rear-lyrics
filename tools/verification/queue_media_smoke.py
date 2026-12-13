"""Black-box MediaSession smoke on a dedicated Android emulator, never a user's device.
Seed seven generated WAV+LRC pairs: python queue_media_smoke.py SERIAL fixture
Use the app's local music folder TYQA_QUEUE, sequential play from Q01.
With Q01 playing: python queue_media_smoke.py SERIAL run --report OUTPUT.json
Only generated metadata is retained; no credentials or app-library dump is exported.
"""
import argparse
import json
import math
import os
from pathlib import Path
import re
import struct
import subprocess
import sys
import tempfile
import time
import wave

PKG = "io.github.huleixin.tingyu"
FOLDER = "/sdcard/Music/TYQA_QUEUE"
cli = argparse.ArgumentParser(description=__doc__)
cli.add_argument("serial")
cli.add_argument("operation", choices=["fixture", "run"])
cli.add_argument("--adb", default=os.environ.get("ADB", "adb"))
cli.add_argument("--report", type=Path)
cli.add_argument("--auto", action="store_true", help="wait for two real EOSs in background")
args = cli.parse_args()
if not re.fullmatch(r"emulator-\d+", args.serial):
    sys.exit("Dedicated emulator required; refusing physical or network device.")

def adb(*tokens, timeout=30):
    return subprocess.run([args.adb, "-s", args.serial, *tokens], check=True,
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout
                          ).stdout.decode("utf-8", "replace")

if adb("shell", "getprop", "ro.kernel.qemu").strip() != "1":
    sys.exit("Serial is not a verified emulator.")

def fixture():
    adb("shell", "mkdir", "-p", FOLDER)
    with tempfile.TemporaryDirectory() as directory:
        staging = Path(directory) / "TYQA_QUEUE"
        staging.mkdir()
        for i in range(1, 8):
            name = "TYQA_Q%02d" % i
            wav = staging / (name + ".wav")
            lrc = wav.with_suffix(".lrc")
            with wave.open(str(wav), "wb") as out:
                out.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
                sec = b"".join(struct.pack("<h", int(100 * math.sin(2 * math.pi * (200+i*25)*j/16000))) for j in range(16000))
                for _ in range(65):
                    out.writeframesraw(sec)
            lrc.write_text("[00:00.00]%s START\n[00:02.00]%s VERSE\n" % (name,name), encoding="utf-8")
        adb("push", str(staging), "/sdcard/Music/", timeout=90)
        for wav in sorted(staging.glob("*.wav")):
            adb("shell","am","broadcast","-a","android.intent.action.MEDIA_SCANNER_SCAN_FILE","-d","file://"+FOLDER+"/"+wav.name)
    print("Seven generated WAV/LRC pairs available in "+FOLDER)

def state():
    raw = adb("shell","dumpsys","media_session")
    # Android versions label records differently. Scope to this exact session owner
    # and only inspect its metadata, never the notification history or queue titles.
    blocks=re.split(r"(?m)^\s*(?:package|packageName)=", raw)
    for section in blocks[1:]:
        if section.splitlines()[0].strip() != PKG:
            continue
        line = re.search(r"(?mi)^\s*metadata:[^\n]*", section)
        if not line:
            continue
        meta = re.search(r"TYQA_Q(0[1-7])(?=\b|[._])", line[0])
        if not meta:
            desc = re.match(r"\s*(?:description|desc)=[^\n]*",section[line.end():])
            if desc: meta = re.search(r"TYQA_Q(0[1-7])(?=\b|[._])",desc[0])
        if not meta:
            continue
        playback = re.search(r"(?mi)^\s*state=PlaybackState\s*\{([^\n]+)", section)
        pos = re.search(r"\bposition=(-?\d+)", playback[1]) if playback else None
        return int(meta[1]), int(pos[1]) if pos else None
    return None,None

def main():
    events=[]
    def record(stage,expected,timeout=8):
        end=time.monotonic()+timeout
        observed,ms=None,None
        while time.monotonic()<end:
            observed,ms=state()
            if observed==expected:
                events.append(dict(stage=stage,expected=expected,observed=observed,positionMs=ms));return
            time.sleep(.2)
        events.append(dict(stage=stage,expected=expected,observed=observed,positionMs=ms))
        raise RuntimeError("%s: expected generated Q%02d, observed %s"%(stage,expected,observed))
    def key(button):
        adb("shell","cmd","media_session","dispatch",button)
    try:
        record("fixture playing",1)
        adb("shell","input","keyevent","KEYCODE_HOME")
        for i in range(2,8):
            key("next");record("sequential next",i)
        for i in range(6,0,-1):
            key("previous");record("sequential previous",i)
        for b,i in [("next",2),("previous",1),("next",2)]:
            key(b);record("alternate "+b,i)
        adb("shell","cmd media_session dispatch next; cmd media_session dispatch next; cmd media_session dispatch next")
        record("burst next x3",5)
        adb("shell","cmd media_session dispatch previous; cmd media_session dispatch previous; cmd media_session dispatch previous")
        record("burst previous x3",2)
        if args.auto:
            for i in [3,4]:
                record("background natural EOS",i,75)
            key("previous");record("previous after two EOS",3)
            key("next");record("next after two EOS",4)
        adb("shell","am","start","-n",PKG+"/.MainActivity")
        record("foreground native metadata",4 if args.auto else 2)
    finally:
        output=json.dumps(dict(serial=args.serial,events=events),ensure_ascii=False,indent=2)
        if args.report:args.report.write_text(output,encoding="utf-8")
        print(output)

if __name__ == "__main__":
    if args.operation == "fixture": fixture()
    else: main()
