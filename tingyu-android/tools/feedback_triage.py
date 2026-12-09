"""Conservative evidence keys for the private feedback index."""
import hashlib
import json
import re

# tools/feedback_triage.py
LX = r"洛雪|\blx(?:[-_ ]?music)?\b"
LX_ACTION = r"音源|自定义源|导入|脚本|解析|兼容|播放失败|无法播放|更新失效|install|import|script|resolve"
SYNTHETIC = re.compile(r"^(?:synthetic(?:[-_ ]test)?|feedback-acceptance|feedback-smoke|local-smoke)(?:[-_ ]\d+)?$", re.I)
SYMBOL = re.compile(r"[\w.$:+ -]{1,80}\Z")
KNOWN_PROVIDER = {"lx", "lxmusic", "lx-custom", "netease", "qq", "kugou", "kuwo", "bodian", "qishui", "local", "cache", "navidrome"}
GENERIC = "上次运行发生异常，请描述当时的情况。"


def metadata(row):
    value = row.get("metadata") or {}
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except ValueError:
            return {}
    return value if isinstance(value, dict) else {}


def is_synthetic(row):
    meta = metadata(row)
    return any(SYNTHETIC.fullmatch(str(value or "")) for value in
               (row.get("version"), row.get("model"), meta.get("model")))


def group_key(*parts):
    return "FB-" + hashlib.sha256(json.dumps(parts, ensure_ascii=False).encode()).hexdigest()[:24]


def stack_signature(crash):
    stack = crash.get("stack", "")
    if not isinstance(stack, str) or not stack:
        return None
    methods = re.findall(r"\bat ((?:io\.github\.huleixin\.tingyu\.|android\.app\.ActivityThread\.)[\w.$]+)\(", stack)
    app = [re.sub(r"\$\d+(?=\.|$)", "", m) for m in methods if m.startswith("io.github.")]
    system = next((m.rsplit(".", 1)[-1] for m in methods if m.startswith("android.") and "Exception" in m), "")
    kind = crash.get("type") or system
    if not app or not isinstance(kind, str) or not SYMBOL.fullmatch(kind):
        return None
    # Line numbers and build versions change across releases. Keep actionable call sites.
    return kind, tuple(app[:3])


def classify(row, log):
    category = row["category"]
    text = " ".join(str(row.get(k) or "") for k in ("description", "steps"))
    default_description = str(row.get("description") or "").strip() in ("", "闪退", GENERIC)
    feature = str(metadata(row).get("feature") or "")
    if is_synthetic(row):
        return "synthetic", "P3", group_key("synthetic", row["id"]), "fixture"

    events = log.get("events", []) if log else []
    crashes = log.get("crashes", []) if log else []
    stack = next((sig for crash in reversed(crashes) if (sig := stack_signature(crash))), None)
    scoped = []
    for event in events:
        if event.get("l") not in ("error", "warn"):
            continue
        fields = event.get("f") or {}
        if not isinstance(fields, dict):
            continue
        provider = str(fields.get("provider") or "").lower()
        name = str(event.get("e") or "")
        module = str(event.get("m") or "")
        code = str(fields.get("errorType") or fields.get("code") or fields.get("reason") or "")
        if provider in KNOWN_PROVIDER and SYMBOL.fullmatch(name) and SYMBOL.fullmatch(module):
            scoped.append((provider, module, name, code if SYMBOL.fullmatch(code) else ""))
    providers = {event[0] for event in scoped if event[1] in ("media3", "source", "playback")}
    lx_providers = {"lx", "lxmusic", "lx-custom"}
    lx_text = re.search(LX, text, re.I) and re.search(LX_ACTION, text, re.I)
    lx_stack = stack and any(".lx." in entry or "LxScript" in entry for entry in stack[1])
    lx_only = bool(providers & lx_providers) and not (providers - lx_providers)
    if lx_text or lx_stack or (lx_only and category in ("playback", "stutter", "crash")):
        return "lx", "P1" if category in ("playback", "crash") else "P2", group_key("lx", row["issue_id"]), "lx_scope"

    if category == "other" and re.search(r"功能建议|希望增加|建议新增|能否增加|feature request", text, re.I):
        return "suggestion", "P3", group_key("suggestion", row["issue_id"]), "user_request"

    # A generic upload can include stale errors from unrelated providers. An app stack
    # has priority over such events, including a background LX initialization event.
    if stack and (category == "crash" or default_description):
        return "bug", "P0", group_key("stack", *stack), stack[0]

    priority = {"crash": "P0", "playback": "P1", "stutter": "P1"}.get(category, "P2")
    if category == "display" and row.get("severity") == "low":
        priority = "P3"
    if scoped and not (default_description or category == "other"):
        unique = set(scoped)
        if len(unique) == 1 and scoped[0][3]:
            return "investigate", priority, group_key("event", category, *scoped[0]), "scoped_event"

    # Server fingerprints that fall back to a broad event can merge different causes.
    # Preserve the server fingerprint as evidence, but require a scoped key to auto-merge.
    reason = "lx_signal_unconfirmed" if "lx-" in feature.lower() else "insufficient_evidence"
    return "investigate", priority, group_key("unconfirmed", row["id"]), reason
