"""Collect local, matched Android recordings without changing system settings or account data."""
import argparse
import json
import re
from pathlib import Path
import shutil
import subprocess
import sys
import uuid

from androidPerformanceBaseline import APP, adb

ROUTES = {
    "appearance": "设置首页 ↔ 外观与交互",
    "accounts": "平台账号 ↔ 登录方式（不要输入凭据或确认授权）",
    "details": "推荐 → 搜索 → 资料库 → 集合详情 → 返回",
    "playlist": "资料库 ↔ 歌单",
    "player": "极简播放器 ↔ 歌词舞台",
    "stageSettings": "歌词舞台 ↔ 设置子页面",
    "editor": "设置 → 歌词与舞台 → 舞台样式与字体 → 返回",
    "tabs": "播放器 → 资料库 → 设置 → 推荐",
}


def collect(args):
    out = Path(args.output).resolve()
    out.mkdir(parents=True, exist_ok=False)
    package = adb(args, "shell", "dumpsys", "package", APP)
    if "versionName=" not in package:
        raise RuntimeError("找不到手机版应用")
    if args.iterations < 1 or len(args.routes) != len(set(args.routes)):
        raise ValueError("轮数必须为正，路径不可重复")
    meta = {"fixture": args.fixture, "plannedIterations": args.iterations, "device": {},
            "routes": args.routes, "seconds": args.seconds, "rssSampling": args.rss}
    meta["device"]["size"] = adb(args, "shell", "wm", "size")
    meta["device"]["density"] = adb(args, "shell", "wm", "density")
    meta["device"]["batterySaver"] = adb(args, "shell", "settings", "get", "global", "low_power")
    provider = adb(args, "shell", "dumpsys", "-t", "5", "webviewupdate")
    meta["device"]["webView"] = next((s.strip() for s in provider.splitlines() if "Current WebView package" in s), None)
    for name in ("ro.product.model", "ro.build.version.sdk", "ro.kernel.qemu"):
        meta["device"][name] = adb(args, "shell", "getprop", name).strip()
    meta["app"] = [s.strip() for s in package.splitlines() if "versionName=" in s or "versionCode=" in s][:2]
    for name in ("animator_duration_scale", "transition_animation_scale", "window_animation_scale"):
        meta[name] = adb(args, "shell", "settings", "get", "global", name).strip()
    meta["display"] = [s.strip() for s in adb(args, "shell", "dumpsys", "display").splitlines()
                       if "mActiveModeId" in s or "mRefreshRate=" in s or "mActiveSfDisplayMode" in s][:8]
    (out / "environment.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), "utf-8")
    if args.match:
        baseline = json.loads((Path(args.match) / "environment.json").read_text("utf-8"))
        def conditions(info):
            values = {k: v for k, v in info.items() if k not in ("app", "display")}
            hz = re.search(r"mActiveSfDisplayMode=.*?peakRefreshRate=([\d.]+)", "\n".join(info["display"]))
            if not hz:
                raise RuntimeError("未能读取活动刷新率，无法自动核准对照环境")
            values["activeHz"] = round(float(hz[1]), 2)
            return values
        a, b = conditions(baseline), conditions(meta)
        changes = sorted(k for k in a.keys() | b.keys() if a.get(k) != b.get(k))
        if changes:
            raise RuntimeError("采集条件不一致，请还原后重测 " + ", ".join(changes))
    if args.automatic:
        subprocess.run([sys.executable, str(Path(__file__).with_name("androidPerformanceBaseline.py")),
                        "collect", "--adb", args.adb, "--serial", args.serial, "--iterations", str(args.iterations),
                        "--output", str(out / "automation.json"), "--fixture", args.fixture, "--paths",
                        "cold", "returnToForeground", "library", "search", "settings", "appearance",
                        "lyricsStageSettings", "lyricAnimationSettings"], check=True)
    for route in args.routes:
        print(ROUTES[route], "请每轮走同一操作，包含返回取消和确认。录屏仅保存在本机。")
        input(f"停在起点后按回车，连续操作 {args.iterations} 轮，采集时长 {args.seconds} 秒。")
        key = "ty-" + uuid.uuid4().hex
        video = "/sdcard/" + key + ".mp4"
        trace = "/data/misc/perfetto-traces/" + key + ".pftrace"
        def snapshot(kind):
            for cmd in ("gfxinfo", "meminfo"):
                extra = ["framestats"] if cmd == "gfxinfo" else []
                (out / f"{route}-{kind}-{cmd}.txt").write_text(
                    adb(args, "shell", "dumpsys", cmd, APP, *extra), "utf-8")
        snapshot("before")
        adb(args, "shell", "dumpsys", "gfxinfo", APP, "reset")
        base = [args.adb, "-s", args.serial, "shell"]
        config = ('buffers: { size_kb: 32768 fill_policy: RING_BUFFER }\n'
                  'data_sources: { config { name: "android.surfaceflinger.frametimeline" } }\n'
                  'data_sources: { config { name: "linux.ftrace" ftrace_config { '
                  'atrace_categories: "gfx" atrace_categories: "view" atrace_categories: "input" '
                  'atrace_apps: "' + APP + '" } } }\nduration_ms: ' + str(args.seconds * 1000))
        if args.rss:
            config += ('\ndata_sources: { config { name: "linux.process_stats" process_stats_config { '
                       'scan_all_processes_on_start: true proc_stats_poll_ms: 500 } } }')
        perf = subprocess.Popen(base + ["perfetto", "--txt", "-c", "-", "-o", trace], stdin=subprocess.PIPE)
        perf.stdin.write(config.encode())
        perf.stdin.close()
        capture = subprocess.Popen(base + ["screenrecord", "--time-limit", str(args.seconds), video])
        print("已开始", ROUTES[route], flush=True)
        try:
            for process in (perf, capture):
                if process.wait(timeout=args.seconds + 45):
                    raise RuntimeError(f"{route} 采集失败，检查设备对 Perfetto 或录屏的支持")
        finally:
            for process in (perf, capture):
                if process.poll() is None:
                    process.terminate()
                    process.wait(timeout=10)
        snapshot("after")
        for remote, ext in ((trace, ".pftrace"), (video, ".mp4")):
            adb(args, "pull", remote, str(out / (route + ext)), timeout=120)
            if not (out / (route + ext)).stat().st_size:
                raise RuntimeError("空录制文件 " + route + ext)
            adb(args, "shell", "rm", "-f", remote)
        if shutil.which("ffmpeg"):
            subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(out / (route + ".mp4")),
                            "-vf", "setpts=2*PTS", "-an", str(out / (route + "-half.mp4"))], check=True)
        actual = input("填写实际完成轮数及观察到的异常，未记录时留空 ").strip()
        (out / (route + ".txt")).write_text(actual, "utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--adb", default="adb")
    parser.add_argument("--serial", required=True)
    parser.add_argument("--fixture", required=True, help="记录主题、播放状态、动效倍率、刷新率与数据集")
    parser.add_argument("--output", required=True)
    parser.add_argument("--iterations", type=int, default=10)
    parser.add_argument("--seconds", type=int, choices=range(15, 181), default=90, metavar="15-180")
    parser.add_argument("--match", help="已有采集目录，比较场景、设备配置、活动刷新率、倍率等，允许应用版本变化")
    parser.add_argument("--rss", action="store_true", help="每 500 ms 采样进程驻留内存，与 PSS 区分")
    parser.add_argument("--automatic", action="store_true", help="先调用已有的冷启动和自动化基线脚本")
    parser.add_argument("--routes", nargs="+", choices=ROUTES, default=list(ROUTES))
    collect(parser.parse_args())
