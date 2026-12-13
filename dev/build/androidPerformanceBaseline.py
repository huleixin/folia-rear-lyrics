"""Run reproducible release-device UI samples and compare matching baselines."""
import argparse
import json
import re
import statistics
import subprocess
import time
import xml.etree.ElementTree as ET
from pathlib import Path

APP = "io.github.huleixin.tingyu"
ACTIVITY = APP + "/.MainActivity"
DEFAULT_PATHS = ("cold", "returnToForeground", "library", "search", "settings")
PATH_METRICS = {
    "cold": ("totalMs",),
    "returnToForeground": ("totalMs",),
    "library": ("p95Ms", "totalPssKb"),
    "search": ("p95Ms",),
    "settings": ("p95Ms", "totalPssKb"),
    "appearance": ("p95Ms", "p99Ms", "totalPssKb"),
    "lyricsStageSettings": ("p95Ms", "p99Ms", "totalPssKb"),
    "lyricAnimationSettings": ("p95Ms", "p99Ms", "totalPssKb"),
}
PROTOCOL = "release-app-window-gfxinfo-v2"
ROUTES = {
    "library": (("资料库", "Library"), ("歌单", "收藏", "本地音乐", "Local music", "Playlists")),
    "search": (("搜索", "Search"), ("搜索历史", "搜索音乐", "搜索歌曲", "Search history", "Search music")),
    "settings": (("设置", "选项", "Settings"), ("版本与更新", "播放与队列", "Playback & queue", "Quality & effects")),
    "appearance": (("外观与交互", "Appearance & interaction", "外观"), ("界面主题", "底栏样式", "主题模式", "App theme", "Theme mode", "Dock style", "Glacier", "冰川")),
    "lyricsStageSettings": (("歌词与舞台", "Lyrics & stage"), ("歌词舞台行为", "Lyric stage behavior")),
    "lyricAnimationSettings": (("歌词动画样式", "Lyrics Animation Adjust"),
                              ("实时预览", "LIVE PREVIEW", "Live preview", "舞台样式与字体", "Stage style and typography")),
}


def adb(args, *command, timeout=40):
    result = subprocess.run([args.adb, "-s", args.serial, *command],
                            capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout)
    if result.returncode != 0:
        raise RuntimeError("adb " + " ".join(command[:3]) + " failed")
    return result.stdout.strip()


def hierarchy(args, *, page_only=False):
    remote = "/sdcard/tingyu-performance-baseline.xml"
    adb(args, "shell", "rm", "-f", remote)
    adb(args, "shell", "uiautomator", "dump", remote)
    root = ET.fromstring(adb(args, "exec-out", "cat", remote))
    if page_only:
        for group in root.iter("node"):
            for child in list(group):
                if child.get("content-desc") in {"Music navigation", "音乐导航"}:
                    group.remove(child)
    return root.iter("node")


def target(args, labels):
    for node in hierarchy(args):
        if (node.get("text") not in labels and node.get("content-desc") not in labels):
            continue
        bounds = [int(v) for v in re.findall(r"\d+", node.get("bounds", ""))]
        if len(bounds) == 4 and bounds[0] != bounds[2] and bounds[1] != bounds[3]:
            return (bounds[0]+bounds[2])//2, (bounds[1]+bounds[3])//2


def click(args, *labels, optional=False):
    point = target(args, labels)
    if point:
        adb(args, "shell", "input", "tap", *map(str, point))
        return True
    if not optional:
        raise RuntimeError("Accessibility target not present: " + "/".join(labels))
    return False


def launch(args, state):
    if state == "COLD":
        adb(args, "shell", "am", "force-stop", APP)
    else:
        adb(args, "shell", "input", "keyevent", "KEYCODE_HOME")
    result = adb(args, "shell", "am", "start", "-W", "-n", ACTIVITY)
    match = re.search(r"TotalTime:\s*(\d+)", result)
    observed = re.search(r"LaunchState:\s*(\w+)", result)
    return dict(totalMs=int(match[1]) if match else None,
                launchState=observed[1] if observed else None, requested=state)


def frames(args):
    text = adb(args, "shell", "dumpsys", "gfxinfo", APP)
    def extract(name):
        match = re.search(r"(?m)^" + name + r":\s*(\d+)", text)
        return int(match[1]) if match else None
    result = {f"p{p}Ms": extract(f"{p}th percentile") for p in (50, 90, 95, 99)}
    result.update(frameCount=extract("Total frames rendered"), deadlineMisses=extract("Number Frame deadline missed"))
    original = adb(args, "shell", "dumpsys", "meminfo", APP)
    pss = re.search(r"TOTAL PSS:\s*(\d+)", original)
    result["totalPssKb"] = int(pss[1]) if pss else None
    return result


def ui_route(args, labels, expected, point=None):
    if point:
        adb(args, "shell", "input", "tap", *map(str, point))
    elif not click(args, *labels, optional=True):
        return {"skip": "accessibility entry not visible"}
    time.sleep(.5)
    # Do not count an injected tap as a successful journey without observing the destination.
    if not any(node.get("text") in expected or node.get("content-desc") in expected for node in hierarchy(args, page_only=True)):
        return {"skip": "target page evidence absent"}
    return frames(args)


def lyric_animation_point(args, display_size):
    width, height = map(int, re.findall(r"(\d+)x(\d+)", display_size)[-1])
    for attempt in range(5):
        point = target(args, ROUTES["lyricAnimationSettings"][0])
        if point:
            return point
        if attempt < 4:
            x = str(width * 7 // 10)
            adb(args, "shell", "input", "swipe", x, str(height * 4 // 5), x, str(height * 2 // 5), "470")
    return None


def paths_for_changes(files):
    paths = set()
    for value in files:
        path = value.replace("\\", "/").lower()
        if any(part in path for part in ("nativepage", "chromehost", "nativechrome", "nativeshell", "navigationtiming", "performancesession", "framewindowstats", "usesettings", "/uiwarmup", "/startup", "appsplash", "mainactivity.")):
            paths.update(PATH_METRICS)
        if any(part in path for part in ("/player", "/playback", "/lyric", "/stage", "/visualizer", "coverthumbnail")):
            paths.update(("cold", "returnToForeground", "appearance", "lyricsStageSettings", "lyricAnimationSettings"))
        if any(part in path for part in ("/library", "/search", "collection")):
            paths.update(("cold", "library", "search"))
        if any(part in path for part in ("/settings", "appearance")):
            paths.update(("settings", "appearance", "lyricsStageSettings", "lyricAnimationSettings"))
    return [path for path in PATH_METRICS if path in paths]


def run(args):
    metadata = adb(args, "shell", "dumpsys", "package", APP)
    version = re.search(r"versionName=(\S+)", metadata)
    code = re.search(r"versionCode=(\d+)", metadata)
    if not version or "DEBUGGABLE" in next((line for line in metadata.splitlines() if "pkgFlags=" in line), ""):
        raise RuntimeError("Install a release APK before sampling")
    display = adb(args, "shell", "dumpsys", "-t", "8", "display")
    active_mode = re.search(r"mActiveSfDisplayMode=.*?peakRefreshRate=([\d.]+)", display)
    webview = adb(args, "shell", "dumpsys", "-t", "5", "webviewupdate")
    webview_provider = re.search(r"Current WebView package \(name, version\):\s*\(([^)]+)\)", webview)
    scenario = args.scenario
    paths = args.paths or DEFAULT_PATHS
    report = {"version": version[1], "versionCode":int(code[1]) if code else None,
        "revision":args.revision, "fixture":args.fixture, "apkSha256":args.apk_sha256,
        "paths":list(paths), "samplingProtocol":PROTOCOL, "device": {
        "serial": args.serial,
        "model": adb(args, "shell", "getprop", "ro.product.model"),
        "sdk": adb(args, "shell", "getprop", "ro.build.version.sdk"),
        "size": adb(args, "shell", "wm", "size"),
        "density": adb(args, "shell", "wm", "density"),
        "refreshSetting": adb(args, "shell", "settings", "get", "system", "peak_refresh_rate"),
        "activeDisplayHz": round(float(active_mode[1]), 2) if active_mode else None,
        "emulated": adb(args, "shell", "getprop", "ro.kernel.qemu") == "1",
    }, "scenario": scenario, "runtime": {
        "webViewProvider": webview_provider[1] if webview_provider else None,
        "batterySaver": adb(args, "shell", "settings", "get", "global", "low_power"),
    }, "iterations": []}
    for iteration in range(args.iterations):
        started = time.monotonic()
        row = {}
        cold = launch(args, "COLD")
        if "cold" in paths:
            row["cold"] = cold
        time.sleep(8 if any(path in paths for path in ("lyricsStageSettings", "lyricAnimationSettings")) else 1)
        click(args, "稍后再说", "Later", optional=True)
        if "returnToForeground" in paths:
            row["returnToForeground"] = launch(args, "RETURN_TO_FOREGROUND")
        for name in (path for path in paths if path in ROUTES):
            try:
                buttons, expected = ROUTES[name]
                if name in ("appearance", "lyricsStageSettings", "lyricAnimationSettings") and not click(args, *ROUTES["settings"][0], optional=True):
                    row[name] = {"skip": "settings entry not visible"}
                    continue
                point = None
                if name == "lyricAnimationSettings":
                    if not click(args, *ROUTES["lyricsStageSettings"][0], optional=True):
                        row[name] = {"skip": "lyrics settings entry not visible"}
                        continue
                    point = lyric_animation_point(args, report["device"]["size"])
                    if not point:
                        row[name] = {"skip": "animation settings entry not visible"}
                        continue
                adb(args, "shell", "dumpsys", "gfxinfo", APP, "reset")
                row[name] = ui_route(args, buttons, expected, point)
                adb(args, "shell", "input", "keyevent", "KEYCODE_BACK")
                if name == "lyricAnimationSettings":
                    row[name]["returnedToLyricsSettings"] = bool(target(
                        args, ROUTES["lyricsStageSettings"][1] + ROUTES["lyricAnimationSettings"][0]))
            except (RuntimeError, subprocess.TimeoutExpired, ET.ParseError) as e:
                row[name] = {"skip": str(e)}
        row["elapsedSeconds"] = round(time.monotonic() - started, 2)
        report["iterations"].append(row)
        Path(args.output).write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"Recorded {iteration + 1}/{args.iterations}", flush=True)


def compare(args):
    old, new = [json.loads(Path(p).read_bytes()) for p in (args.baseline, args.current)]
    if old["device"] != new["device"]:
        raise RuntimeError("Compare samples from the same device, size, density and refresh setting")
    if old.get("scenario", "default-navigation") != new.get("scenario", "default-navigation"):
        raise RuntimeError("Compare samples with the same theme, playback and route scenario")
    if args.strict:
        if old.get("samplingProtocol") != PROTOCOL or new.get("samplingProtocol") != PROTOCOL:
            raise RuntimeError("Both samples need the current app-window sampling protocol")
        if not old.get("fixture") or not new.get("fixture") or old["fixture"] != new["fixture"]:
            raise RuntimeError("Both samples need the same explicit fixture label")
        if not all(report.get("revision") and report.get("versionCode") for report in (old, new)):
            raise RuntimeError("Both samples need build identity and source provenance")
    for field in ("webViewProvider", "batterySaver"):
        a, b = (report.get("runtime", {}).get(field) for report in (old, new))
        if args.strict and (a is None or b is None):
            raise RuntimeError("Runtime configuration is unverified: " + field)
        if a is not None and b is not None and a != b:
            raise RuntimeError("Runtime configuration changed: " + field)
    findings = []
    for path in args.paths or DEFAULT_PATHS:
        for field in PATH_METRICS[path]:
            def values(report):
                return [r[path][field] for r in report["iterations"] if r.get(path, {}).get(field) is not None
                        and (path != "cold" or r[path].get("launchState") == "COLD")
                        and (path != "returnToForeground" or r[path].get("launchState") == "HOT")]
            before, after = values(old), values(new)
            if len(before) < 5 or len(after) < 5:
                findings.append(dict(path=path, metric=field, state="insufficient", before=len(before), after=len(after)))
                continue
            center, observed = statistics.median(before), statistics.median(after)
            deviation = statistics.median(abs(x-center) for x in before)
            threshold = max(max(before), center + 3 * deviation)
            findings.append(dict(path=path, metric=field, baseline=center, current=observed, threshold=threshold,
                                 state="regressed" if observed > threshold else "within-baseline"))
    print(json.dumps(findings, ensure_ascii=False, indent=2))
    if any(f["state"] == "regressed" for f in findings):
        return 1
    return 2 if any(f["state"] == "insufficient" for f in findings) else 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    collect = commands.add_parser("collect")
    collect.add_argument("--adb", default="adb")
    collect.add_argument("--serial", required=True)
    collect.add_argument("--iterations", type=int, default=5)
    collect.add_argument("--scenario", default="default-navigation",
                         help="Stable label for the route, theme, playback and test fixture configuration")
    collect.add_argument("--output", required=True)
    collect.add_argument("--paths", nargs="+", choices=PATH_METRICS)
    collect.add_argument("--fixture", help="Theme, playback, data-size and diagnostics fixture identifier")
    collect.add_argument("--revision", help="Git commit or archived build provenance")
    collect.add_argument("--apk-sha256", help="SHA-256 of the signed APK installed for this sample")
    diff = commands.add_parser("compare")
    diff.add_argument("baseline")
    diff.add_argument("current")
    diff.add_argument("--paths", nargs="+", choices=PATH_METRICS)
    diff.add_argument("--strict", action="store_true")
    affected = commands.add_parser("affected")
    affected.add_argument("files", nargs="*")
    args = parser.parse_args()
    if args.command == "collect":
        run(args)
    elif args.command=="compare":
        raise SystemExit(compare(args))
    else:
        print(json.dumps(paths_for_changes(args.files)))
