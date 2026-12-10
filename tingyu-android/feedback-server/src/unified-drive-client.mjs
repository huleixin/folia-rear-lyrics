// Unified workspace uses the production Drive dashboard flows and product-specific API.
export async function driveApplication(embedded = null) {
  const get = (id) => document.getElementById(id);
  const root = embedded?.root || get("drive-shell"),
    content = embedded?.root || get("drive-content"),
    loading = get("drive-loading");
  if (!embedded) {
  let session;
  try {
    const result = await fetch("/api/admin/session", {
      credentials: "same-origin",
    });
    if (result.status === 401) {
      location.replace("/admin?next=drive");
      return;
    }
    if (!result.ok) throw Error();
    session = await result.json();
    if (!session.driveAccess) {
      location.replace("/admin?next=drive");
      return;
    }
  } catch {
    loading.textContent = "无法验证会话，请刷新重试。";
    return;
  }
  loading.hidden = true;
  get("console-product").onchange = () => location.assign("/admin");
  const theme = get("theme-mode");
  function updateTheme(value) {
    if (value === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = value;
  }
  try {
    theme.value = sessionStorage.getItem("ty_console_theme") || "system";
  } catch {}
  updateTheme(theme.value);
  theme.onchange = () => {
    updateTheme(theme.value);
    try {
      sessionStorage.setItem("ty_console_theme", theme.value);
    } catch {}
  };
  }
  const showMessage = (text) => {
    if (embedded) { if (!embedded.signal.aborted) embedded.onMessage?.(text); return; }
    const box = get("drive-message");
    box.textContent = text;
    box.hidden = !text;
  };
  const classes = {
    panel: "card",
    button: "btn-secondary",
    "button-primary": "btn-primary",
    "button-danger": "btn-danger",
    "table-wrap": "table-scroll",
    "metric-grid": "kpi-grid kpi-grid-4",
    metric: "kpi-card",
    good: "badge-ok",
    danger: "badge-danger",
    warn: "badge-warn",
  };
  const el = (tag, text, parent, cls = "") => {
    const n = document.createElement(tag);
    if (cls)
      n.className = cls
        .split(/\s+/)
        .filter((c) => c !== "button" || !cls.includes("button-"))
        .map((c) => classes[c] || c)
        .join(" ");
    if (tag === "table") n.classList.add("data-table");
    if (text != null) n.textContent = text;
    if (parent) parent.append(n);
    if (tag === "td")
      n.dataset.label =
        parent.closest("table")?.tHead?.rows[0]?.cells[n.cellIndex]
          ?.textContent || "";
    return n;
  };

  const navItems = [
    ["overview", "运营概览"],
    ["licenses", "卡密管理"],
    ["devices", "激活设备"],
    ["releases", "版本管理"],
    ["publish", "版本发布"],
    ["policy", "更新策略"],
    ["nodes", "下载节点"],
    ["audit", "发布记录"],
    ["feedback", "用户反馈"],
    ["announcements", "公告管理"],
    ["grants", "内测授权"],
  ];
  const labels = Object.fromEntries(navItems);
  const state = {
    view: "overview",
    licensePage: 1,
    licenseQuery: "",
    licenseKind: "",
    authorizationChannel: "",
    validityType: "",
    licenseStatus: "",
    feedbackQuery: "",
    feedbackChannel: "",
    announcementTab: "edit",
  };
  const make = (tag, text, parent, cls) => el(tag, text, parent, cls);
  const btn = (text, parent, action, variant = "") => {
    const b = make("button", text, parent, "button " + variant);
    b.type = "button";
    if (action) b.addEventListener("click", action);
    return b;
  };
  const badge = (text, tone = "") => {
    const n = make("span", text, undefined, "badge " + tone);
    return n;
  };
  const formatDate = (value) =>
    value
      ? new Date(value).toLocaleString("zh-CN", {
          dateStyle: "medium",
          timeStyle: "short",
        })
      : "—";
  const formatDay = (value) =>
    value ? new Date(value).toLocaleDateString("zh-CN") : "永久有效";
  const empty = (parent, text) => make("div", text, parent, "empty");
  const panel = (parent, cls = "panel") =>
    make("section", undefined, parent, cls);
  const field = (parent, caption, input) => {
    const wrap = make("div", undefined, parent, "field");
    const l = make("label", caption, wrap);
    l.append(input);
    return input;
  };
  const input = (placeholder = "", type = "text") => {
    const n = document.createElement("input");
    n.type = type;
    n.placeholder = placeholder;
    return n;
  };
  const select = (items, value) => {
    const n = document.createElement("select");
    for (const [v, t] of items) {
      const o = document.createElement("option");
      o.value = v;
      o.textContent = t;
      n.append(o);
    }
    n.value = value ?? items[0]?.[0] ?? "";
    return n;
  };
  const table = (parent, headings) => {
    const wrap = make("div", undefined, parent, "table-wrap");
    const t = make("table", undefined, wrap);
    const head = make("thead", undefined, t),
      tr = make("tr", undefined, head);
    for (const title of headings) make("th", title, tr);
    return make("tbody", undefined, t);
  };
  const row = (body, values) => {
    const tr = make("tr", undefined, body);
    for (const value of values) {
      const td = make("td", undefined, tr);
      if (value instanceof Node) td.append(value);
      else td.textContent = value ?? "—";
    }
    return tr;
  };
  const dialog = (title, content, actions = []) => {
    const box = make("dialog", undefined, embedded ? root : document.body, "dialog");
    box.setAttribute("aria-label", title);
    make("h2", "听屿 Drive · " + title, box);
    if (typeof content === "string") make("p", content, box);
    else box.append(content);
    const foot = make("div", undefined, box, "form-actions");
    box.addEventListener("close", () => box.remove());
    const prevent = (e) => e.preventDefault();
    for (const [text, fn, kind, stay] of actions)
      btn(
        text,
        foot,
        async () => {
          const buttons = [...foot.querySelectorAll("button")];
          buttons.forEach((b) => (b.disabled = true));
          box.addEventListener("cancel", prevent);
          try {
            const result = await fn?.();
            if (!stay && result !== false) box.close();
          } catch (error) {
            showMessage(error?.message || "操作失败，请重试");
          } finally {
            buttons.forEach((b) => (b.disabled = false));
            box.removeEventListener("cancel", prevent);
          }
        },
        kind
      );
    box.showModal();
    return box;
  };
  const confirmed = (
    title,
    detail,
    action,
    danger = false,
    label = "确认操作"
  ) =>
    dialog(title, detail, [
      ["取消", null, ""],
      [label, action, danger ? "button-danger" : "button-primary"],
    ]);
  const guard = (fn) => async (e) => {
    try {
      await fn(e);
      return true;
    } catch (err) {
      showMessage(err?.message || "请求失败，请稍后重试");
      return false;
    }
  };
  const copyValue = async (field, success) => {
    try {
      await navigator.clipboard.writeText(field.value);
      showMessage(success);
    } catch {
      field.focus();
      field.select();
      showMessage("自动复制不可用，已选中内容供手动复制");
    }
  };
  const api = async (path, opts = {}) => {
    if (embedded?.signal.aborted) throw new DOMException("页面已切换", "AbortError");
    const r = await fetch("/api/admin/" + path, {
      ...opts,
      ...((embedded && (!opts.method || opts.method === "GET")) ? {signal:embedded.signal} : {}),
      credentials: "same-origin",
      headers: {
        ...(String(path).startsWith("drive/")?{"X-Tingyu-Product":"drive"}:{}),
        ...(opts.body instanceof ArrayBuffer
          ? {}
          : { "Content-Type": "application/json" }),
        ...(opts.headers || {}),
      },
    });
    const d = (r.headers.get("content-type") || "").includes("json")
      ? await r.json()
      : {};
    if (!r.ok) throw Error(d.error || "HTTP " + r.status);
    return d;
  };
  const cachedReads = new Map();
  function read(path, ttl = 60000) {
    const old = cachedReads.get(path);
    if (old && Date.now() < old.until) return old.request;
    const entry = { until: Date.now() + ttl, request: api(path) };
    cachedReads.set(path, entry);
    void entry.request.catch(() => {
      if (cachedReads.get(path) === entry) cachedReads.delete(path);
    });
    return entry.request;
  }
  const refresh = () => {
    cachedReads.clear();
    return render(state.view);
  };
  let renderNumber = 0;
  if (!embedded) {
  for (const b of document.querySelectorAll("[data-drive-view]"))
    b.onclick = () => render(b.dataset.driveView);
  get("refresh").onclick = () => refresh();
  get("logout").onclick = guard(async () => {
    const r = await fetch("/api/admin/logout", { method: "POST" });
    if (!r.ok) throw Error("退出失败");
    location.replace("/admin");
  });
  }
  function heading(title, subtitle = "") {
    const h = make("div", undefined, content, "page-heading");
    const copy = make("div", undefined, h);
    make("h1", title, copy);
    if (subtitle) make("p", subtitle, copy);
  }
  function showActive(id) {
    state.view = id;
    if (!embedded) get("drive-crumb").textContent = labels[id];
    showMessage("");
    if (embedded) return;
    for (const b of document.querySelectorAll("[data-drive-view]"))
      b.setAttribute(
        "aria-current",
        b.dataset.driveView === id ? "page" : "false"
      );
  }
  async function render(id) {
    if (embedded?.signal.aborted) return;
    const number = ++renderNumber;
    showActive(id);
    content.replaceChildren();
    content.setAttribute("aria-busy", "true");
    heading(
      embedded ? "听屿 Drive" : labels[id],
      {
        overview: "基于 Drive 现有服务数据，按接口统计口径汇总。",
        devices: "查看 Drive 授权设备、绑定历史和占用状态。",
        licenses: "管理授权卡密、有效期、设备上限与授权记录。",
        releases: "查看实际版本、安装包和发布状态。",
        publish: "登记正式或内测候选，上传校验后由本机可信工具发布。",
        policy: "查看当前有效的独立更新渠道与真实规则。",
        nodes: "按版本和渠道查看实际下载节点及验证结果。",
        audit: "查看已记录的版本发布、撤回及审核操作。",
        feedback: "查看用户反馈及随反馈提交的诊断日志。",
        announcements: "编辑公告草稿、预览内容并单独确认发布。",
        grants: "管理 Drive 私有内测访问授权。",
      }[id]
    );
    const pane = make("div", undefined, content, "view is-active");
    const loading = make("p", "正在读取…", pane, "help");
    loading.setAttribute("role", "status");
    try {
      if (id === "overview") await overview(pane);
      else if (id === "licenses") await licenses(pane);
      else if (id === "devices") await devices(pane);
      else if (id === "releases" || id === "publish") await releases(pane,id);
      else if (["policy","nodes","audit"].includes(id)) await releaseOps(pane,id);
      else if (id === "feedback") await feedback(pane);
      else if (id === "announcements") await announcements(pane);
      else await grants(pane);
    } catch (err) {
      const p = panel(pane, "panel panel-pad");
      make("strong", "数据暂时无法加载", p);
      make("p", err?.message || "请求失败，请稍后重试。", p, "help");
      btn(
        "重试",
        p,
        guard(() => render(id)),
        "button-primary"
      );
    } finally {
      loading.remove();
      if (number === renderNumber) content.removeAttribute("aria-busy");
    }
  }

  async function overview(host) {
    const data = await read("drive/overview");
    const feedbackRows = data.feedback || [],
      stats = data.stats || [],
      releases = data.releases || [];
    const totalFeedback = feedbackRows.reduce(
        (n, x) => n + Number(x.count || 0),
        0
      ),
      openFeedback = feedbackRows
        .filter((x) => x.status === "open")
        .reduce((n, x) => n + Number(x.count || 0), 0),
      launches = stats
        .filter((x) => x.event === "launch")
        .reduce((n, x) => n + Number(x.count || 0), 0),
      downloads = stats
        .filter((x) => x.event === "download")
        .reduce((n, x) => n + Number(x.count || 0), 0);
    const metrics = make("div", undefined, host, "metric-grid");
    for (const [name, value, note] of [
      ["反馈记录", totalFeedback, "当前保留的 Drive 反馈"],
      ["待跟进", openFeedback, "状态为 open 的反馈"],
      ["近 30 日启动", launches, "按匿名设备去重的汇总事件"],
      ["近 30 日下载", downloads, "按匿名设备去重的汇总事件"],
    ]) {
      const m = make("div", undefined, metrics, "metric");
      make("span", name, m, "metric-label");
      make("strong", String(value), m, "metric-value");
      make("span", note, m, "metric-foot");
    }
    const sec = make("section", undefined, host, "section");
    const sh = make("div", undefined, sec, "section-head");
    make("h2", "近 30 日匿名事件", sh);
    make("span", "服务端日汇总 · 不代表次数或独立用户数", sh, "section-note");
    const card = panel(sec, "panel");
    const list = make("div", undefined, card, "event-list");
    const eventNames = {
      launch: "应用启动",
      policy_check: "更新策略检查",
      download: "下载事件",
    };
    const pairs = stats.map((x) => ({
      label:
        (x.channel === "private_beta" ? "内测" : "正式") +
        " · " +
        (eventNames[x.event] || x.event),
      value: Number(x.count || 0),
    }));
    const max = Math.max(1, ...pairs.map((x) => x.value));
    if (!pairs.length) empty(list, "近 30 日暂无匿名事件汇总");
    for (const item of pairs) {
      const r = make("div", undefined, list, "event-row");
      make("span", item.label, r, "event-name");
      const track = make("div", undefined, r, "event-track");
      const bar = make("div", undefined, track, "event-bar");
      bar.style.width =
        Math.max(0, Math.min(100, (item.value / max) * 100)) + "%";
      make("strong", String(item.value), r, "event-count");
    }
    const trend = make("details", undefined, sec, "trend panel");
    make("summary", "查看每日趋势（UTC）", trend);
    let chart;
    trend.addEventListener(
      "toggle",
      guard(async () => {
        if (!trend.open || chart) return;
        chart = make("div", undefined, trend, "trend-content");
        const loading = make("p", "正在读取每日统计…", chart, "help");
        try {
          const { items = [] } = await read("drive/stats", 120000),
            cutoff = Math.floor(Date.now() / 86400000) - 30,
            recent = items.filter((x) => x.day >= cutoff);
          if (!recent.length) {
            empty(chart, "近 30 天暂无每日统计");
            return;
          }
          const event = select(
              [
                ["launch", "应用启动"],
                ["policy_check", "更新策略检查"],
                ["download", "下载事件"],
              ],
              "launch"
            ),
            channel = select(
              [
                ["stable", "正式版"],
                ["private_beta", "私有内测"],
              ],
              "stable"
            ),
            filters = make("div", undefined, chart, "toolbar");
          field(filters, "事件", event);
          field(filters, "渠道", channel);
          const plot = make("div", undefined, chart, "trend-plot"),
            details = make("details", undefined, chart, "trend-table");
          make("summary", "查看每日明细", details);
          const body = table(details, ["日期（UTC）", "去重数"]),
            date = (day) => new Date(day * 86400000).toISOString().slice(5, 10);
          function draw() {
            const counts = new Map(
              recent
                .filter(
                  (x) => x.event === event.value && x.channel === channel.value
                )
                .map((x) => [x.day, Number(x.count)])
            );
            plot.replaceChildren();
            body.replaceChildren();
            const max = Math.max(1, ...counts.values());
            for (let day = cutoff; day <= cutoff + 30; day++) {
              const n = counts.get(day) || 0,
                slot = make("div", undefined, plot, "trend-slot");
              slot.title = date(day) + "：" + n;
              const bar = make("div", undefined, slot, "trend-bar");
              bar.style.height = n ? Math.max(2, (n / max) * 100) + "%" : "0";
              row(body, [date(day), String(n)]);
            }
          }
          event.addEventListener("change", draw);
          channel.addEventListener("change", draw);
          draw();
        } catch (err) {
          chart.remove();
          chart = null;
          trend.open = false;
          throw err;
        } finally {
          loading.remove();
        }
      })
    );
    const rel = make("section", undefined, host, "section");
    const rh = make("div", undefined, rel, "section-head");
    make("h2", "最近版本", rh);
    make(
      "span",
      `接口最多返回 ${releases.length} 条版本记录`,
      rh,
      "section-note"
    );
    const tb = table(panel(rel), ["版本", "渠道", "版本码", "创建时间"]);
    if (!releases.length) empty(tb.parentElement.parentElement, "暂无版本记录");
    for (const x of releases.slice(0, 6))
      row(tb, [
        x.version_name,
        x.channel === "private_beta" ? "私有内测" : "正式",
        String(x.version_code),
        formatDate(x.created_at),
      ]);
  }

  async function licenses(host) {
    const formPanel = panel(host, "panel form-panel");
    make("h2", "生成卡密", formPanel);
    const form = make("form", undefined, formPanel);
    const grid = make("div", undefined, form, "field-grid");
    make("p", "产品：听屿 Drive · 权益：车机版单设备授权默认永久。正式授权和应用内测升级资格分别管理。",formPanel,"help");
    const auth = field(grid,"授权渠道",select([["formal","正式授权"],["beta","内测授权"]],"formal"));
    const validity = field(grid,"有效期限",select([["permanent","永久"],["limited","限时"]],"permanent"));
    auth.setAttribute("aria-label","授权渠道");validity.setAttribute("aria-label","有效期限");
    const kind=()=>auth.value==="beta"?"beta":validity.value==="permanent"?"permanent":"limited";
    const explanation=make("p","",form,"help");
    const qty = field(grid, "生成数量（1–200）", input("1", "number"));
    qty.min = "1";
    qty.max = "200";
    qty.value = "1";
    const days = field(grid, "有效天数", input("30", "number"));
    days.min = "1";
    days.max = "36500";
    days.value = "30";
    const cap = field(grid, "设备上限", input("1", "number"));
    cap.min = "1";
    cap.max = "100";
    cap.value = "1";
    const note = field(grid, "备注", input("批次用途或领取人"));
    note.maxLength = 500;
    const updateDuration = () => {
      const beta=auth.value==="beta";
      validity.options[0].disabled=beta;
      if(beta)validity.value="limited";
      days.disabled = validity.value === "permanent";
      days.required = !days.disabled;
      days.closest(".field").hidden=days.disabled;
      if(days.disabled)days.value="";
      else if(!days.value)days.value="30";
      explanation.textContent=beta?"现行内测卡仅支持限时授权，不等同私有内测升级邀请。":"正式卡可以是永久或限时授权；既有授权规则与卡密格式不变。";
    };
    auth.addEventListener("change", updateDuration);
    validity.addEventListener("change", updateDuration);
    updateDuration();
    const actions = make("div", undefined, form, "form-actions");
    const submit = make(
      "button",
      "生成 Drive 卡密",
      actions,
      "button button-primary"
    );
    submit.type = "submit";
    make(
      "p",
      "卡密明文仅在生成后显示一次。请立即复制并妥善保存。",
      form,
      "help"
    );
    form.addEventListener(
      "submit",
      guard(async (e) => {
        e.preventDefault();
        if(!Number.isInteger(Number(qty.value))||Number(qty.value)<1||Number(qty.value)>200||!Number.isInteger(Number(cap.value))||Number(cap.value)<1||Number(cap.value)>100||(!days.disabled&&(!Number.isInteger(Number(days.value))||Number(days.value)<1||Number(days.value)>36500)))throw Error("请核对卡密数量、设备上限以及真实有效天数。");
        if (!confirm("听屿 Drive：确认生成 "+qty.value+" 张 "+(auth.value==="beta"?"内测":"正式")+" / "+(validity.value==="permanent"?"永久":days.value+"天")+" 授权卡密，设备上限 "+cap.value+" 台？")) return;
        submit.disabled = true;
        try {
          const result = await api("drive/licenses", {
            method: "POST",
            body: JSON.stringify({
              product:'drive',kind: kind(),authorizationChannel:auth.value,validityType:validity.value,
              quantity: Number(qty.value),
              ...(kind()==="permanent"?{}:{durationDays:Number(days.value)}),
              deviceCap: Number(cap.value),
              note: note.value,
            }),
          });
          const box = document.createElement("textarea");
          box.readOnly = true;
          box.rows = Math.min(12, result.codes?.length || 1);
          box.value = (result.codes || []).map((x) => x.code).join("\n");
          box.setAttribute("aria-label", "新生成卡密；仅显示一次");
          const copy = async () => {
            box.focus();
            box.select();
            try {
              await navigator.clipboard.writeText(box.value);
              showMessage("卡密已复制，请保存到安全位置");
            } catch {
              showMessage("自动复制不可用，卡密已选中，可手动复制");
            }
          };
          const act = document.createElement("div");
          act.className = "form-actions";
          btn("复制全部卡密", act, copy, "button-primary");
          dialog("卡密已生成 · 仅显示一次", box, [
            ["完成", () => void loadRows(), "button-primary"],
          ]);
          document.querySelector(".dialog")?.append(act);
          form.reset();
          qty.value = "1";
          days.value = "30";
          cap.value = "1";
          updateDuration();
          await loadRows();
        } finally {
          submit.disabled = false;
        }
      })
    );
    const listPanel = panel(host, "panel panel-pad");
    const toolbar = make("div", undefined, listPanel, "toolbar");
    const query = input("搜索备注、批次 ID、卡密尾号", "search");
    query.value = state.licenseQuery;
    query.maxLength = 100;
    query.setAttribute("aria-label", "搜索卡密");
    const filterKind = select(
      [
        ["", "全部类型"],
        ["permanent", "永久"],
        ["limited", "限时"],
        ["beta", "内测"],
      ],
      state.licenseKind
    );
    const filterStatus = select(
      [
        ["", "全部状态"],
        ["active", "有效"],
        ["disabled", "已禁用"],
        ["expired", "已过期"],
      ],
      state.licenseStatus
    );
    const filterAuth=select([["","全部授权渠道"],["formal","正式授权"],["beta","内测授权"]],state.authorizationChannel);
    const filterValidity=select([["","全部期限"],["permanent","永久"],["limited","限时"]],state.validityType);
    filterAuth.setAttribute("aria-label","授权渠道筛选");filterValidity.setAttribute("aria-label","授权期限筛选");
    filterKind.setAttribute("aria-label", "卡密类型筛选");
    filterStatus.setAttribute("aria-label", "卡密状态筛选");
    const searchBtn = btn(
      "搜索",
      toolbar,
      guard(async () => {
        state.licenseQuery = query.value.trim();
        state.licenseKind = filterKind.value;state.authorizationChannel=filterAuth.value;state.validityType=filterValidity.value;
        state.licenseStatus = filterStatus.value;
        state.licensePage = 1;
        await loadRows();
      }),
      "button-primary"
    );
    query.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        searchBtn.click();
      }
    });
    toolbar.prepend(query, filterAuth, filterValidity, filterKind, filterStatus);
    const tableHost = make("div", undefined, listPanel);
    const pager = make("div", undefined, listPanel, "pager");
    let rowRequest = 0;
    async function loadRows() {
      const request = ++rowRequest;
      const q = new URLSearchParams({
        page: String(state.licensePage),
        limit: "25",
      });
      if (state.licenseQuery) q.set("q", state.licenseQuery);
      if (state.licenseKind) q.set("kind", state.licenseKind);
      if(state.authorizationChannel)q.set("authorizationChannel",state.authorizationChannel);if(state.validityType)q.set("validityType",state.validityType);
      if (state.licenseStatus) q.set("status", state.licenseStatus);
      const d = await api("drive/licenses?" + q);
      if (request !== rowRequest) return;
      tableHost.replaceChildren();
      const body = table(tableHost, [
        "卡密",
        "状态",
        "批次",
        "设备占用",
        "有效期",
        "备注",
        "操作",
      ]);
      if (!d.items?.length)
        empty(body.parentElement.parentElement, "没有匹配的卡密");
      for (const x of d.items || []) {
        const status = x.disabled
          ? ["已禁用", "danger"]
          : x.expires_at && x.expires_at <= Date.now()
          ? ["已过期", "warn"]
          : ["可用", "good"];
        const actions = document.createElement("div");
        actions.className = "record-actions";
        btn(x.disabled ? "恢复" : "禁用", actions, () =>
          confirmed(
            x.disabled ? "恢复卡密" : "禁用卡密",
            x.disabled
              ? "尾号 " + x.code_hint + "：恢复后可在有效期内用于 Drive 激活。"
              : "尾号 " +
                  x.code_hint +
                  "：禁用后将拒绝新的激活与在线授权校验。当前占用 " +
                  x.active_devices +
                  " 个设备名额。",
            guard(async () => {
              await api(
                "drive/licenses/" +
                  x.id +
                  "/" +
                  (x.disabled ? "enable" : "disable"),
                { method: "POST", body: "{}" }
              );
              await loadRows();
            }),
            !x.disabled,
            x.disabled ? "确认恢复" : "确认禁用"
          )
        );
        btn("编辑备注", actions, () => {
          const inp = input("卡密备注");
          inp.value = x.note || "";
          inp.maxLength = 500;
          const wrap = document.createElement("div");
          wrap.className = "field";
          field(wrap, "卡密备注", inp);
          dialog("修改卡密备注", wrap, [
            ["取消", null, ""],
            [
              "保存备注",
              guard(async () => {
                await api("drive/licenses/" + x.id + "/note", {
                  method: "POST",
                  body: JSON.stringify({ note: inp.value }),
                });
                await loadRows();
              }),
              "button-primary",
            ],
          ]);
        });
        btn(
          "授权记录",
          actions,
          guard(async () => {
            const d = await api("drive/licenses/" + x.id + "/audit");
            const pre = document.createElement("pre");
            pre.textContent =
              (d.items || [])
                .map(
                  (y) =>
                    formatDate(y.created_at) +
                    " · " +
                    y.action +
                    " · " +
                    y.actor
                )
                .join("\n") || "暂无授权记录";
            dialog("卡密授权记录 · 尾号 " + x.code_hint, pre, [
              ["关闭", null, ""],
            ]);
          })
        );
        const kindName =
          { permanent: "永久", limited: "限时", beta: "内测" }[x.kind] ||
          x.kind;
        const ident = document.createElement("div");
        make("strong", "尾号 " + x.code_hint, ident, "license-hint");
        make("small", "听屿 Drive · "+(x.kind==="beta"?"内测授权":"正式授权")+" · "+kindName, ident, "section-note");
        ident.append(driveRecoverySummary(x));
        const batch = document.createElement("span");
        batch.textContent = x.batch_id?.slice(0, 8) || "—";
        if (x.batch_id) batch.title = x.batch_id;
        row(body, [
          ident,
          badge(...status),
          batch,
          `${x.active_devices || 0} / ${x.device_cap}`,
          x.expires_at ? formatDay(x.expires_at) : "永久有效",
          x.note || "—",
          actions,
        ]);
      }
      const pages = Math.max(1, Math.ceil((d.total || 0) / (d.limit || 25)));
      pager.textContent = `共 ${d.total || 0} 条 · 第 ${
        d.page || 1
      } / ${pages} 页`;
      const prev = btn(
        "上一页",
        pager,
        guard(async () => {
          if (state.licensePage > 1) {
            state.licensePage--;
            await loadRows();
          }
        })
      );
      prev.disabled = (d.page || 1) <= 1;
      const next = btn(
        "下一页",
        pager,
        guard(async () => {
          if (state.licensePage < pages) {
            state.licensePage++;
            await loadRows();
          }
        })
      );
      next.disabled = (d.page || 1) >= pages;
    }
    await loadRows();
  }

  function driveRecoverySummary(record) {
        const statusLabel={active:"已配置、可用",released:"已解绑，可合法恢复",consumed:"已使用",historical_unverifiable:"历史解绑，当前无法验证",revoked:"不可用"};
        const kinds={permanent:"永久授权",limited:"限时授权",beta:"内测授权"};
        const recoverLabels={success:"恢复成功",denied:"已拒绝",failed:"恢复失败",ok:"成功",error:"失败"};
        const reasonLabels={recovered:"授权恢复完成",device_limit_reached:"设备名额已满",device_key_mismatch:"设备身份不匹配",license_disabled:"授权已禁用",license_expired:"授权已过期",recovery_consumed:"恢复码已使用",recovery_conflict:"恢复发生冲突",historical_unverifiable:"历史解绑无法验证",verified:"授权校验通过",issued_after_manual_verification:"人工核验后发放新码",device_limit:"设备名额已满",license_unavailable:"授权当前不可用",recovery_mismatch:"恢复凭据不匹配",released:"已释放旧设备绑定"};
        const safe=(dict,key,fallback="未能确认")=>Object.prototype.hasOwnProperty.call(dict,key)?dict[key]:fallback;
        const summary=make("div",undefined,undefined,"record-meta");
        make("p","听屿 Drive · "+safe(kinds,record.kind||record.license_kind||record.entitlement,"权益类型未提供"),summary);
        make("p","最近解绑："+((record.unbound_at||record.last_unbound_at)?formatDate(record.unbound_at||record.last_unbound_at):"暂无记录"),summary);
        make("p","恢复码状态："+safe(statusLabel,record.recovery_state),summary);
        const rec=record.recent_recovery;
        const eventLabels={recover:"恢复尝试",prepare:"恢复准备",unbind:"解绑",admin_rebind:"人工换绑"};
        make("p","最近恢复："+(rec?.createdAt?formatDate(rec.createdAt)+" · "+safe(eventLabels,rec.action,"恢复相关记录"):"暂无记录"),summary);
        if(rec?.createdAt)make("p","结果："+safe(recoverLabels,rec.result)+" · 原因："+safe(reasonLabels,rec.reason),summary);
        return summary;
  }

  async function devices(host) {
    const wrap = panel(host),
      toolbar = make("form", undefined, wrap, "toolbar"),
      q = input("绑定编号、卡密编号或尾号", "search");
    q.setAttribute("aria-label", "搜索 Drive 设备");
    toolbar.append(q);
    const go = make("button", "搜索", toolbar, "button button-primary");
    go.type = "submit";
    const target = make("div", undefined, wrap),
      pager = make("div", undefined, wrap, "pager");
    let page = 1,
      serial = 0;
    async function load() {
      const ticket = ++serial;
      const d = await api(
        "drive/devices?" + new URLSearchParams({ page, q: q.value.trim() })
      );
      if (ticket !== serial) return;
      target.replaceChildren();
      pager.replaceChildren();
      const body = table(target, [
        "绑定编号",
        "卡密尾号",
        "绑定日期",
        "最近更新",
        "状态",
        "恢复与绑定",
        "操作",
      ]);
      for (const b of d.items) {
        const summary=driveRecoverySummary(b);
        const actions = document.createElement("div");
        actions.className = "record-actions";
        const operations=!b.unbound_at?[["unbind","解绑"],["rebind","换绑"]]:b.recovery_state==="historical_unverifiable"?[["rebind","核验后人工恢复"]]:[];
        for (const [verb, caption] of operations) {
            btn(
              caption,
              actions,
              () =>
                confirmed(
                  caption + "设备",
                  caption +
                    " Drive 绑定 " +
                    b.id +
                    "，卡密尾号 " +
                    b.code_hint +
                    (verb==="rebind"?"？仅可在已独立核验用户身份、真实购买、对应历史绑定以及有效授权后操作；服务端将再次核验座位和权益。确认已完成核验？":"？"),
                  guard(async () => {
                    if(verb==="rebind"&&!navigator.clipboard?.writeText)throw Error("此浏览器无法安全复制新的恢复码，请使用支持剪贴板的 HTTPS 管理页面。");
                    const r = await api(
                      "drive/licenses/" + b.license_id + "/" + verb,
                      {
                        method: "POST",
                        body: JSON.stringify({ bindingId: b.id, ...(verb==="rebind"?{confirm:true,verifiedPurchase:true}:{}) }),
                      }
                    );
                    if (r.recoveryCode) {
                      let code=r.recoveryCode,copied=false;delete r.recoveryCode;
                      const value=document.createElement("div");
                      make("p","已生成新恢复码，仅供已核验授权的本人安全交付；页面不显示完整码。关闭后无法重新取得本次返回的新码。",value);
                      const message=make("p","尚未复制",value,"muted");message.setAttribute("role","status");
                      const box=dialog("换绑恢复码 · 一次性安全交付",value,[
                        ["复制新恢复码",async()=>{try{await navigator.clipboard.writeText(code);copied=true;message.textContent="已复制。请安全交付授权本人。";}catch{message.textContent="无法访问剪贴板，请允许访问后重试。";}},"button-primary",true],
                        ["关闭",()=>copied||confirm("新恢复码尚未复制，确认关闭？"),""],
                      ]);
                      box.addEventListener("cancel",e=>{if(!copied&&!confirm("新恢复码尚未复制，确认关闭？"))e.preventDefault()});
                      box.addEventListener("close",()=>{code="";},{once:true});
                    }
                    await load();
                  }),
                  true
                ),
              "button-danger"
            );
          }
        row(body, [
          b.id,
          b.code_hint,
          formatDate(b.bound_at),
          formatDate(b.updated_at),
          b.unbound_at ? "已解绑" : "已激活",
          summary,
          actions,
        ]);
      }
      if (!d.items.length) empty(target, "没有匹配的 Drive 设备");
      make("span", "共 " + d.total + " 条 · 第 " + page + " 页", pager);
      btn(
        "上一页",
        pager,
        guard(async () => {
          page--;
          await load();
        })
      ).disabled = page <= 1;
      btn(
        "下一页",
        pager,
        guard(async () => {
          page++;
          await load();
        })
      ).disabled = page * d.limit >= d.total;
    }
    toolbar.onsubmit = guard(async (e) => {
      e.preventDefault();
      page = 1;
      await load();
    });
    await load();
  }
  async function releases(host,view=state.view) {
    const formPanel = panel(host, "panel form-panel");
    formPanel.hidden=view!=="publish";
    make("h2", "创建版本草稿", formPanel);
    const form = make("form", undefined, formPanel);
    const grid = make("div", undefined, form, "field-grid");
    const channel = field(
      grid,
      "发布渠道",
      select(
        [
          ["private_beta", "私有内测"],
          ["stable", "正式稳定"],
        ],
        "private_beta"
      )
    );
    const publicUrl = field(
      grid,
      "正式 APK 下载地址",
      input("https://", "url")
    );
    publicUrl.closest(".field").hidden = true;
    channel.onchange = () => {
      publicUrl.required = channel.value === "stable";
      publicUrl.closest(".field").hidden = !publicUrl.required;
    };
    const version = field(grid, "版本号", input("例如 0.4.4"));
    version.required = true;
    const code = field(grid, "versionCode", input("版本码", "number"));
    code.min = "1";
    code.required = true;
    const commit = field(grid, "源码 commit SHA", input("40 位 commit SHA"));
    commit.maxLength = 64;
    commit.required = true;
    const cert = field(grid, "APK 签名证书 SHA-256", input("证书 SHA-256"));
    cert.required = true;
    const file = field(grid, "APK 文件", input("", "file"));
    file.accept = ".apk,application/vnd.android.package-archive";
    file.required = true;
    const notes = field(grid, "更新说明", document.createElement("textarea"));
    notes.required = true;
    notes.maxLength = 8000;
    const actions = make("div", undefined, form, "form-actions");
    const submit = make(
      "button",
      "Drive · 登记 APK 草稿",
      actions,
      "button button-primary"
    );
    submit.type = "submit";
    make(
      "p",
      "私有内测 APK 上传至 Drive。正式渠道使用已分发的 HTTPS 下载地址，并由所选 APK 计算大小和摘要。",
      form,
      "help"
    );
    form.addEventListener(
      "submit",
      guard(async (e) => {
        e.preventDefault();
        const f = file.files?.[0];
        if (!f) throw Error("请选择 APK 文件");
        submit.disabled = true;
        try {
          const bytes = await f.arrayBuffer();
          const sha = Array.from(
            new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
            (b) => b.toString(16).padStart(2, "0")
          ).join("");
          const draft = await api("drive/releases", {
            method: "POST",
            body: JSON.stringify({
              channel: channel.value,
              downloadUrl:
                channel.value === "stable" ? publicUrl.value.trim() : undefined,
              versionName: version.value.trim(),
              versionCode: Number(code.value),
              sha256: sha,
              apkCertSha256: cert.value
                .replaceAll(":", "")
                .trim()
                .toLowerCase(),
              apkSizeBytes: f.size,
              gitCommit: commit.value.trim(),
              releaseNotes: notes.value.trim(),
            }),
          });
          if (channel.value === "private_beta")
            await api("drive/releases/" + draft.id + "/apk", {
              method: "PUT",
              headers: {
                "Content-Type": "application/vnd.android.package-archive",
              },
              body: bytes,
            });
          cachedReads.delete("drive/overview");
          showMessage(
            channel.value === "private_beta"
              ? "Drive APK 已上传并校验"
              : "Drive 正式渠道草稿已登记"
          );
          if (state.view === "publish") await render("publish");
        } finally {
          submit.disabled = false;
        }
      })
    );
    const data = await api("drive/releases"), list = panel(host, "panel record-list");
    const filters=make("div",undefined,list,"toolbar");
    const channelFilter=select([["","全部渠道"],["stable","正式版"],["private_beta","私有内测"]],"");channelFilter.setAttribute("aria-label","版本发布渠道筛选");filters.append(channelFilter);
    const records=make("div",undefined,list);channelFilter.onchange=()=>{Array.from(records.children).forEach(row=>row.hidden=!!channelFilter.value&&!!row.dataset.channel&&row.dataset.channel!==channelFilter.value)};
    const items=(data.items||[]).filter(x=>view!=="publish"||x.status!=="published");
    if (!items.length) empty(records, view==="publish"?"暂无待处理版本草稿":"暂无 Drive 版本记录");
    if(view==="releases"&&!items.some(x=>x.channel==="stable"&&x.status==="published"))make("p","正式渠道尚未发布正式版本。内测发布不影响正式渠道。",list,"help");
    for (const x of items) {
      const rec = make("article", undefined, records, "record");rec.dataset.channel=x.channel;
      const title = make("div", undefined, rec, "record-title");
      make("strong", "听屿 Drive " + x.version_name, title);
      title.append(badge(x.channel === "private_beta" ? "私有内测" : "正式"));
      title.append(badge(({draft:"草稿",published:"已发布",withdrawn:"已撤回",verified:"已验证",ready:"待发布"})[x.status]||"状态未识别", x.status === "published" ? "good" : "warn"));
      make(
        "div",
        `versionCode ${x.version_code} · ${formatDate(x.created_at)} · ${
          x.apk_size_bytes
            ? Math.round(x.apk_size_bytes / 1024 / 1024) + " MB"
            : "—"
        }`,
        rec,
        "record-meta"
      );
      make("div", "SHA-256 · " + (x.apk_sha256 || "—"), rec, "record-meta");
      const actions = make("div", undefined, rec, "record-actions");
      if (view==="publish" && x.channel === "private_beta" && x.status !== "published") {
        btn("重新上传 Drive APK",actions,()=>{
          const apk=input("","file");apk.accept=".apk";apk.setAttribute("aria-label","Drive APK");
          dialog("补传 APK · "+x.version_name,apk,[["取消",null,""],["上传并校验",guard(async()=>{
            const file=apk.files[0];if(!file)throw Error("请选择 APK");
            if(file.size!==x.apk_size_bytes)throw Error("文件大小与此草稿不一致");
            await api("drive/releases/"+x.id+"/apk",{method:"PUT",headers:{"Content-Type":"application/vnd.android.package-archive"},body:file});
            showMessage("Drive APK 草稿已上传并通过完整性校验；最终发布待本机实际签名核验");
          }),"button-primary"]]);
        });
      }
      if (x.status !== "published") make("p", "最终发布需使用本机 Drive CLI 验签实际 APK 后签发策略。", actions, "muted");
      if (view==="releases" && x.channel === "private_beta" && x.status === "published")
        btn(
          "生成 15 分钟下载链接",
          actions,
          guard(async () => {
            const r = await api("drive/releases/" + x.id + "/download-link", {
              method: "POST",
              body: "{}",
            });
            const box = document.createElement("div");
            box.className = "field";
            const url = input("", "url");
            url.value = r.url;
            url.readOnly = true;
            field(box, "限时下载链接", url);
            const link = document.createElement("a");
            link.href = r.url;
            link.target = "_blank";
            link.rel = "noopener";
            link.textContent = "打开下载链接";
            box.append(link);
            dialog("限时下载链接 · 15 分钟有效", box, [
              ["关闭", null, ""],
              [
                "复制链接",
                () => copyValue(url, "下载链接已复制"),
                "button-primary",
                true,
              ],
            ]);
          }),
          ""
        );
    }
  }

  async function feedback(host) {
    const toolbar = make("div", undefined, host, "toolbar");
    const q = input("搜索反馈描述或编号", "search");
    q.value = state.feedbackQuery;
    q.setAttribute("aria-label", "搜索反馈");
    const channel = select(
      [
        ["", "全部渠道"],
        ["stable", "正式版"],
        ["private_beta", "私有内测"],
      ],
      state.feedbackChannel
    );
    channel.setAttribute("aria-label", "反馈渠道筛选");
    toolbar.append(q, channel);
    btn(
      "搜索",
      toolbar,
      guard(async () => {
        state.feedbackQuery = q.value.trim().toLowerCase();
        state.feedbackChannel = channel.value;
        await load();
      }),
      "button-primary"
    );
    q.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        toolbar.querySelector("button").click();
      }
    });
    make(
      "p",
      "按渠道读取最新 100 条；描述与编号搜索仅匹配已读取记录。",
      host,
      "help list-note"
    );
    const list = panel(host, "panel record-list");
    let sequence = 0;
    async function load() {
      const request = ++sequence;
      const d = await read(
        "drive/feedback?limit=100" +
          (state.feedbackChannel ? "&channel=" + state.feedbackChannel : "")
      );
      if (request !== sequence) return;
      const items = (d.items || []).filter(
        (x) =>
          (!state.feedbackChannel || x.channel === state.feedbackChannel) &&
          (!state.feedbackQuery ||
            (x.id + " " + x.description)
              .toLowerCase()
              .includes(state.feedbackQuery))
      );
      list.replaceChildren();
      if (!items.length) empty(list, "暂无匹配的反馈");
      for (const x of items) {
        const rec = make("article", undefined, list, "record");
        const title = make("div", undefined, rec, "record-title");
        make("strong", x.id, title);
        title.append(badge(x.channel === "private_beta" ? "内测" : "正式"));
        title.append(
          badge(
            { open: "待跟进", resolved: "已解决", ignored: "已忽略" }[
              x.status
            ] || x.status,
            x.status === "open" ? "warn" : "good"
          )
        );
        make("p", x.description, rec, "record-meta");
        make(
          "div",
          `版本码 ${x.version_code} · ${x.category} · ${formatDate(
            x.created_at
          )}`,
          rec,
          "record-meta"
        );
        const actions = make("div", undefined, rec, "record-actions");
        if (x.log_sha256)
          btn(
            "查看诊断日志",
            actions,
            guard(async () => {
              const r = await fetch(
                "/api/admin/drive/feedback/" + x.id + "/log",
                { credentials: "same-origin" }
              );
              if (!r.ok)
                throw Error("诊断日志读取失败（HTTP " + r.status + ")");
              const raw = await r.text();
              const pre = document.createElement("pre");
              try {
                pre.textContent = JSON.stringify(JSON.parse(raw), null, 2);
              } catch {
                pre.textContent = raw;
              }
              dialog("诊断日志 · " + x.id, pre, [["关闭", null, ""]]);
            })
          );
        else make("span", "未附带诊断日志", actions, "section-note");
      }
    }
    await load();
  }

  async function announcements(host) {
    const formPanel = panel(host, "panel form-panel");
    make("h2", "新建公告", formPanel);
    const form = make("form", undefined, formPanel);
    const grid = make("div", undefined, form, "field-grid");
    const channel = field(
      grid,
      "发布渠道",
      select(
        [
          ["private_beta", "私有内测"],
          ["stable", "正式版"],
        ],
        "private_beta"
      )
    );
    const presentation=field(grid,"展示方式",select([["banner","横幅"],["dialog","弹窗"]],"banner"));
    const title = field(grid, "公告标题", input("填写简短明确的标题"));
    title.required = true;
    title.maxLength = 120;
    const body = field(grid, "公告正文", document.createElement("textarea"));
    body.placeholder = "纯文本公告内容";
    body.maxLength = 5000;
    body.required = true;
    const actions = make("div", undefined, form, "form-actions");
    const submit = make("button", "保存草稿", actions, "button button-primary");
    submit.type = "submit";
    btn("预览", actions, () => {
      const box = document.createElement("div");
      make("strong", title.value || "公告标题", box);
      const text = make("p", body.value || "公告正文预览", box);
      text.style.whiteSpace = "pre-wrap";
      text.style.marginTop = "10px";
      dialog(
        "公告预览 · " + (channel.value === "stable" ? "正式版" : "私有内测"),
        box,
        [["返回编辑", null, "button-primary"]]
      );
    });
    form.addEventListener(
      "submit",
      guard(async (e) => {
        e.preventDefault();
        submit.disabled = true;
        try {
          await api("drive/announcements", {
            method: "POST",
            body: JSON.stringify({
              channel: channel.value,
              presentation:presentation.value,
              title: title.value,
              body: body.value,
            }),
          });
          showMessage("公告草稿已保存");
          form.reset();
          channel.value = "private_beta";
          await loadList();
        } finally {
          submit.disabled = false;
        }
      })
    );
    const list = panel(host, "panel record-list");
    async function loadList() {
      const d = await api("drive/announcements");
      list.replaceChildren();
      if (!d.items?.length) empty(list, "暂无公告");
      for (const x of d.items || []) {
        const rec = make("article", undefined, list, "record");
        const head = make("div", undefined, rec, "record-title");
        make("strong", x.title, head);
        head.append(badge(x.channel === "stable" ? "正式版" : "内测"));
        head.append(badge(x.presentation==="dialog"?"弹窗":"横幅"));
        head.append(
          badge(
            { draft: "草稿", published: "已发布", withdrawn: "已撤回" }[
              x.state
            ] || x.state,
            x.state === "published"
              ? "good"
              : x.state === "draft"
              ? "warn"
              : "danger"
          )
        );
        make("p", x.body, rec, "record-meta");
        make("div", formatDate(x.updated_at), rec, "record-meta");
        const rowActions = make("div", undefined, rec, "record-actions");
        btn("编辑 Drive 公告",rowActions,()=>{
          const editor=document.createElement("div");editor.className="field-grid";
          const newTitle=field(editor,"标题",input());newTitle.value=x.title;newTitle.maxLength=120;
          const content=field(editor,"正文",document.createElement("textarea"));content.value=x.body;content.maxLength=5000;
          const display=field(editor,"展示方式",select([["banner","横幅"],["dialog","弹窗"]],x.presentation||"banner"));
          const target=field(editor,"接收范围",select([["stable","正式版"],["private_beta","私有内测"]],x.channel));target.disabled=x.state!=="draft";
          dialog("编辑 Drive 公告",editor,[["取消",null,""],["保存 Drive 公告",guard(async()=>{
            if(!newTitle.value.trim()||!content.value.trim())throw Error("标题与正文不能为空");
            if(x.state==="published"&&!confirm("修改已发布 Drive 公告后将在现有受众中生效。确认修改？"))return false;
            await api("drive/announcements/"+x.id,{method:"PATCH",body:JSON.stringify({title:newTitle.value.trim(),body:content.value.trim(),presentation:display.value,...(x.state==="draft"?{channel:target.value}:{}),expectedUpdatedAt:x.updated_at})});
            await loadList();
          }),"button-primary"]]);
        });
        if (x.state !== "published")
          btn(
            x.state === "withdrawn" ? "重新发布" : "发布公告",
            rowActions,
            () =>
              confirmed(
                "发布公告？",
                `将向「${
                  x.channel === "stable" ? "正式版" : "私有内测"
                }」客户端发送公告“${x.title}”。确认前请核对标题与正文。`,
                guard(async () => {
                  await api("drive/announcements/" + x.id, {
                    method: "PATCH",
                    body: JSON.stringify({ state: "published",expectedUpdatedAt:x.updated_at }),
                  });
                  showMessage("公告已发布");
                  await loadList();
                }),
                true
              ),
            "button-primary"
          );
        if (x.state === "published")
          btn(
            "撤回公告",
            rowActions,
            () =>
              confirmed(
                "撤回已发布公告？",
                "撤回后客户端将不再获取此公告。确认撤回？",
                guard(async () => {
                  await api("drive/announcements/" + x.id, {
                    method: "PATCH",
                    body: JSON.stringify({ state: "withdrawn",expectedUpdatedAt:x.updated_at }),
                  });
                  await loadList();
                }),
                true
              ),
            "button-danger"
          );
      }
    }
    await loadList();
  }

  async function releaseOps(host,view) {
    const key={policy:"policies",nodes:"nodes",audit:"history",grants:"beta"}[view],title={policy:"更新策略",nodes:"下载节点",audit:"操作与发布记录",grants:"当前私有内测渠道"}[view];
    const wrap=panel(host), toolbar=make("div",undefined,wrap,"toolbar");
    make("h2",title,toolbar);
    const channel=select([["","全部渠道"],["stable","正式版"],["private_beta","私有内测"]],view==="grants"?"private_beta":"");
    channel.setAttribute("aria-label","Drive 更新渠道");if(view!=="grants")toolbar.append(channel);
    const content=make("div",undefined,wrap), pager=make("div",undefined,wrap,"pager");
    const channelLabel=x=>({stable:"正式版",private_beta:"私有内测"}[x]||"未记录渠道");
    const safe=v=>v===null||v===undefined||v===""?"未提供":String(v);
    const stateLabel=x=>({published:"已发布",withdrawn:"已撤回",active:"生效",verified:"已验证",available:"可用",missing:"暂无",unavailable:"无法读取",success:"成功",failed:"失败",draft:"草稿",ready:"待发布",ok:"正常",pending:"待处理",activate_policy:"激活更新策略",recorded:"已记录",publish:"发布",withdraw:"撤回",revoked:"已撤销",not_published:"尚未发布",configured:"已配置"}[x]||safe(x));
    const yn=x=>x==null?"未提供":x===true||x===1?"是":"否";
    let page=1,seq=0;const load=async()=>{
      const ticket=++seq;content.replaceChildren();make("p","正在读取…",content,"help");
      try{
        const d=await api("unified/release-ops?"+new URLSearchParams({product:"drive",view:key,page:String(page),pageSize:"20",channel:channel.value}));
        if(ticket!==seq||embedded?.signal.aborted)return;content.replaceChildren();pager.replaceChildren();
        const source=d.sources?.drive;
        if(source?.channelStates?.stable==="not_published"&&view!=="grants")make("p","正式渠道尚未发布，不代表服务异常。",content,"help");
        if(source?.note)make("p",String(source.note),content,"help");
        if(source&&!["ok","available","success"].includes(source.status))make("p","Drive 数据暂无法读取；不会将缺失值显示为 0。",content,"help");
        const items=(d.items||[]).filter(r=>r.product==="drive");
        if(!items.length)empty(content,source&&!["ok","available","success"].includes(source.status)?"暂无法读取数据":channel.value==="stable"?"正式渠道尚无相关记录":"暂无相关记录");
        for(const row of items){
          const rec=make("article",undefined,content,"record"),head=make("div",undefined,rec,"record-title");
          make("strong","听屿 Drive · "+channelLabel(row.channel),head);
          const kv=(k,v)=>make("p",k+"："+safe(v),rec,"record-meta");
          if(row.versionName!=null||row.versionCode!=null)kv("版本",safe(row.versionName)+" ("+safe(row.versionCode)+")");
          if(key==="policies"||key==="beta"){kv("更新开关",yn(row.updateEnabled));kv("强制更新",yn(row.forceUpdate));kv("最低支持版本",row.minSupportedVersionCode);kv("策略修订",row.policyRevision);if(row.policyAction)kv("策略操作",stateLabel(row.policyAction));if(key==="beta"){kv("当前渠道",row.policyAvailable===false?"尚未发布":row.policyAvailable===true?(row.updateEnabled===false?"已发布，更新关闭":"已发布，渠道可用"):"状态未能确认");kv("最近发布时间",row.publishedAt?formatDate(row.publishedAt):null);kv("策略更新时间",row.updatedAt?formatDate(row.updatedAt):null);kv("有效设备绑定",row.eligibleBindings);kv("有效邀请授权",row.activeGrants);kv("显式绑定授权",row.explicitBindingGrants);}}
          if(key==="nodes"){kv("节点",row.label||row.nodeType);kv("下载地址",row.address);kv("状态",stateLabel(row.status));kv("验证",yn(row.verified));kv("验证时间",row.verifiedAt?formatDate(row.verifiedAt):null);if(row.sizeBytes!=null)kv("APK 大小",Math.round(row.sizeBytes/1024/1024)+" MB");if(row.sha256)kv("SHA-256",row.sha256);if(row.httpStatus!=null)kv("最后记录 HTTP 状态",row.httpStatus);if(row.addressRedacted)kv("地址说明","签名参数和凭据已隐藏");}
          if(key==="history"){kv("操作",stateLabel(row.action));kv("时间",row.createdAt||row.timestamp?formatDate(row.createdAt||row.timestamp):null);kv("结果",stateLabel(row.result));kv("策略修订",row.revision??row.policyRevision);if(row.actorRole)kv("操作者角色",row.actorRole);}
        }
        const total=d.total;if(Number.isFinite(total)){make("span","第 "+page+" 页 · 共 "+total+" 条",pager);btn("上一页",pager,()=>{page--;load()}).disabled=page<=1;btn("下一页",pager,()=>{page++;load()}).disabled=page*20>=total}
      }catch(e){if(ticket!==seq||embedded?.signal.aborted)return;content.replaceChildren();make("p","Drive "+title+"暂时无法读取。",content,"help");btn("重试",content,load)}
    };
    channel.onchange=()=>{page=1;load()};btn("刷新",toolbar,load);
    if(view==="policy"||view==="nodes")make("p","变更更新策略、正式下载分发或最终发布仍须遵守现有可信本机验签与管理流程，页面不绕过签名校验。",wrap,"help");
    await load();
  }
  async function grants(host) {
    await releaseOps(host,"grants");
    const formPanel = panel(host, "panel form-panel");
    make("h2", "创建私有内测授权", formPanel);
    const form = make("form", undefined, formPanel);
    const grid = make("div", undefined, form, "field-grid");
    const name = field(grid, "授权备注", input("受邀人或用途"));
    name.required = true;
    name.maxLength = 80;
    const days = field(grid, "有效天数（1–365）", input("30", "number"));
    days.min = "1";
    days.max = "365";
    days.value = "30";
    const actions = make("div", undefined, form, "form-actions");
    const submit = make(
      "button",
      "Drive · 生成一次性授权码",
      actions,
      "button button-primary"
    );
    submit.type = "submit";
    make(
      "p",
      "授权码只显示一次。撤销后，持有该授权码的用户将无法继续访问内测资源。",
      form,
      "help"
    );
    form.addEventListener(
      "submit",
      guard(async (e) => {
        e.preventDefault();
        submit.disabled = true;
        try {
          const d = await api("drive/beta/grants", {
            method: "POST",
            body: JSON.stringify({
              label: name.value,
              days: Number(days.value),
            }),
          });
          const code = document.createElement("textarea");
          code.readOnly = true;
          code.value = d.token;
          code.setAttribute("aria-label", "一次性内测授权码");
          dialog("授权码已生成 · 仅显示一次", code, [
            ["关闭", null, "button-primary"],
            ["复制授权码", () => copyValue(code, "授权码已复制"), "", true],
          ]);
          form.reset();
          days.value = "30";
          await loadList();
        } finally {
          submit.disabled = false;
        }
      })
    );
    const list = panel(host, "panel record-list");
    async function loadList() {
      const d = await api("drive/beta/grants");
      list.replaceChildren();
      if (!d.items?.length) empty(list, "暂无内测授权");
      for (const x of d.items || []) {
        const rec = make("article", undefined, list, "record");
        const head = make("div", undefined, rec, "record-title");
        make("strong", x.label, head);
        head.append(
          badge(
            x.revoked_at
              ? "已撤销"
              : x.expires_at <= Date.now()
              ? "已过期"
              : "有效",
            x.revoked_at
              ? "danger"
              : x.expires_at <= Date.now()
              ? "warn"
              : "good"
          )
        );
        make(
          "div",
          `创建于 ${formatDate(x.created_at)} · 到期于 ${formatDate(
            x.expires_at
          )}`,
          rec,
          "record-meta"
        );
        if (!x.revoked_at && x.expires_at > Date.now())
          btn(
            "撤销授权",
            make("div", undefined, rec, "record-actions"),
            () =>
              confirmed(
                "撤销内测授权？",
                `撤销「${x.label}」后，此授权码将立即失效。确认撤销？`,
                guard(async () => {
                  await api("drive/beta/grants/" + x.id + "/revoke", {
                    method: "POST",
                    body: "{}",
                  });
                  await loadList();
                }),
                true
              ),
            "button-danger"
          );
      }
    }
    await loadList();
  }

  if (!embedded) document.title = "听屿 Drive 管理";
  root.hidden = false;
  await render(embedded?.view || "overview");
}
