import { productSwitch } from './product-switch.mjs';
import { createUnifiedController, unifiedConsoleStyle } from './unified-ui-core.mjs';
import { renderUnifiedOverview, renderUnifiedServiceStatus, unifiedOverviewStyle } from './unified-ui-overview.mjs';
import { renderUnifiedCharts, renderUnifiedVersionBars, unifiedChartStyle } from './unified-ui-charts.mjs';
import { renderUnifiedSupport } from './unified-ui-support.mjs';
import { renderUnifiedManagement } from './unified-ui-management.mjs';
import { driveApplication } from './unified-drive-client.mjs';
import { renderActivationOps, activationOpsStyle } from './unified-activation-ops.mjs';
import { productStyle } from './unified-drive.mjs';
// feedback-server/src/ui.mjs
// 听屿开发者管理中心（TINGYU · Developer Console）冰川主题响应式管理台（支持桌面 >=1200px / 平板 768-1199px / 手机 <768px + PWA）。
// 安全红线：所有外部文本仅通过 textContent / value 赋值渲染，SVG 仅通过 createElementNS 构造几何图形，绝不拼接不受信任的标记，绝不把凭据存入持久浏览器存储。

import { announcementsViewHtml, announcementsCss, announcementsClientJs } from './ui-announcements.mjs';
import { communityGroupsViewHtml, communityGroupsCss, communityGroupsClientJs } from './ui-community-groups.mjs';
import { proPromoClientJs } from './ui-pro-promo.mjs';

import { consoleIcon, consoleStyle } from './ui-design.mjs';
import { createStageWorkshopAdminView } from './ui-stage-workshop-qa.mjs';

export const adminPage = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <meta name="theme-color" content="#385B73">
  <title>听屿开发者管理中心 · TINGYU Developer Console</title>
  <link rel="manifest" href="/admin/manifest.webmanifest">
  <link rel="icon" href="/admin/icon.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="/admin/icon.svg">
  <link rel="stylesheet" href="/admin/app.css">
</head>
<body class="android-console">
  <div id="login-wrap" class="login-shell">
    <form id="login" class="card login-card">
      <div class="brand-row">
        <img src="/admin/icon.svg" alt="" width="44" height="44" class="brand-logo">
        <div>
          <h1>听屿开发者管理中心</h1>
          <p class="muted">TINGYU · Developer Console</p>
        </div>
      </div>
      <p class="muted">输入统一管理登录密码可管理两个产品。原 Android 凭据仅用于 Android。凭据仅用于换取短期受保护 HttpOnly 会话，不在前端保存。</p>
      <input type="text" name="username" value="tingyu-admin" autocomplete="username" readonly hidden>
      <input id="token" name="password" type="password" autocomplete="current-password" aria-label="登录凭据" placeholder="统一管理登录密码或 Android 凭据" required>
      <label class="check-row">
        <input id="remember-7d" type="checkbox" role="switch" checked>
        <span>7 天内免登录（受保护 HttpOnly 会话）</span>
      </label>
      <p id="login-error" class="muted field-error" hidden></p>
      <button type="submit" class="btn-primary full">登录</button>
    </form>
  </div>

  <div id="dashboard" class="console-shell" hidden>
    <aside id="sidebar" class="sidebar" aria-label="主导航">
      <div class="sidebar-brand">
        <img src="/admin/icon.svg" alt="" width="32" height="32" class="brand-logo">
        <div>
          <strong class="brand-cn">听屿管理中心</strong>
          <span class="brand-en">TINGYU · Console</span>
        </div>
      </div>
      <div class="nav-group">
        <div class="nav-group-label">工作台</div>
        <button type="button" class="nav-item active" data-view="overview">${consoleIcon('overview')}数据总览</button>
        <button type="button" class="nav-item" data-view="operations">${consoleIcon('operations')}运营统计</button>
        <button type="button" class="nav-item" data-view="analytics">${consoleIcon('analytics')}版本分析</button>
      </div>
      <div class="nav-group">
        <div class="nav-group-label">反馈</div>
        <button type="button" class="nav-item" data-view="feedback">${consoleIcon('feedback')}用户反馈</button>
        <button type="button" class="nav-item" data-view="logs">${consoleIcon('logs')}诊断日志</button>
        <button type="button" class="nav-item" data-view="issues">${consoleIcon('issues')}问题聚合</button>
      </div>
      <div class="nav-group">
        <div class="nav-group-label">版本与发布</div>
        <button type="button" class="nav-item" data-view="releases">${consoleIcon('releases')}版本管理</button>
        <button type="button" class="nav-item" data-view="publish">${consoleIcon('publish')}版本发布</button>
        <button type="button" class="nav-item" data-view="policy">${consoleIcon('policy')}更新策略</button>
        <button type="button" class="nav-item" data-view="nodes">${consoleIcon('nodes')}下载节点</button>
        <button type="button" class="nav-item" data-view="audit">${consoleIcon('audit')}发布记录</button>
        <button type="button" class="nav-item" data-view="beta">${consoleIcon('beta')}内测管理</button>
      </div>
      <div class="nav-group">
        <div class="nav-group-label">管理</div>
        <button type="button" class="nav-item" data-view="announcements">${consoleIcon('announcements')}公告管理</button>
        <button type="button" class="nav-item" data-view="community">${consoleIcon('community')}交流群管理</button>
        <button type="button" class="nav-item" data-view="stageWorkshop" data-android-only hidden>${consoleIcon('community')}舞台资源（隔离测试）</button>
        <button type="button" class="nav-item" data-view="pro">${consoleIcon('pro')}卡密与权益</button>
        <button type="button" class="nav-item" data-view="activationOps" data-drive-only hidden>${consoleIcon('security')}激活与首发运营</button>
        <button type="button" class="nav-item" data-view="devices" data-drive-only hidden>${consoleIcon('nodes')}激活设备</button>
        <button type="button" class="nav-item" data-view="ai">${consoleIcon('ai')}AI协作</button>
        <button type="button" class="nav-item" data-view="health">${consoleIcon('health')}服务状态</button>
        <button type="button" class="nav-item" data-view="security">${consoleIcon('security')}安全管理</button>
        <button type="button" class="nav-item" data-view="settings">${consoleIcon('settings')}系统设置</button>
      </div>
    </aside>

    <div class="workspace">
      <header class="topbar">
        <div class="topbar-left">
          ${productSwitch('all',true)}
          <img src="/admin/icon.svg" alt="" width="28" height="28" class="brand-logo mobile-only">
          <span id="nav-parent">工作台</span><span class="crumb-divider desktop-only" aria-hidden="true">/</span><strong id="nav-current" class="desktop-only">数据总览</strong>
        </div>
        <div class="topbar-actions">
          <select id="theme-mode" aria-label="界面主题" class="compact-select">
            <option value="system">跟随系统</option>
            <option value="light">浅色冰川</option>
            <option value="dark">深色冰川</option>
          </select>
          <button type="button" id="refresh" class="btn-secondary" aria-label="刷新" title="刷新">${consoleIcon('refresh')}<span class="desktop-only">刷新</span></button>
          <button type="button" id="logout" class="btn-secondary" aria-label="退出" title="退出">${consoleIcon('logout')}<span class="desktop-only">退出</span></button>
        </div>
      </header>

      <div id="mobile-subtabs" class="subtabs mobile-only" role="tablist"></div>
      <p id="message" class="status-banner" role="status" hidden></p>

      <main class="content">
        <div class="page-heading"><h1 id="page-title">数据总览</h1><span id="role-badge" class="badge">只读</span><div id="dashboard-title-actions" class="dashboard-title-actions" hidden></div></div>
        <div id="module-status-bar" class="card compact-bottom" role="status" hidden></div>
        <section id="scoped-operation-banner" class="scoped-operation-banner compact-bottom" hidden></section>
        <section id="view-unified" class="view-pane" hidden></section>
        <!-- 1. 数据总览（四大清晰分区：运营数据 / 数据趋势 / 用户反馈 / 版本发布及服务状态） -->
        <section id="view-overview" class="view-pane">
          <!-- 第一区域：运营数据（核心 6 卡片） -->
          <div id="overview-zone-ops" class="zone-block">
            <div class="card metric-panel">
              <div class="zone-header">
                <div>
                  <h2 class="zone-title">运营数据</h2>
                  <details class="scope-note"><summary>统计口径</summary><p id="overview-ops-note" class="muted">自 v1.5.83 起匿名使用统计默认开启（支持在设置中随时一键关闭，升级保留选择）；官方下载计数来自公开 Release 附件统计。</p></details>
                </div>
                <button type="button" id="btn-goto-operations" class="btn-secondary compact-btn">运营明细</button>
              </div>
              <div id="overview-ops-kpis" class="kpi-grid kpi-grid-6"></div>
            </div>
            <div id="overview-listening-box" class="card metric-panel">
              <div class="section-head">
                <div>
                  <h3>音乐播放统计</h3>
                  <p id="overview-listening-note" class="muted">仅汇总开启「匿名使用统计」设备的有效听歌时长与有效播放次数（绝不采集曲目、歌手或歌单）。</p>
                </div>
                <button type="button" id="btn-overview-listening-detail" class="btn-secondary compact-btn">收听明细</button>
              </div>
              <div id="overview-listening-kpis" class="kpi-grid kpi-grid-4"></div>
            </div>
          </div>

          <!-- 第二区域：数据趋势与分布 -->
          <div id="overview-zone-trends" class="card zone-card">
            <div class="section-head">
              <div>
                <h2>数据趋势与版本分布</h2>
                <p class="muted">支持按时间窗口查看活跃增长、官方下载快照、版本使用占比与系统机型分布，无历史记录的日期绝不伪造曲线。</p>
              </div>
              <div class="range-bar">
                <button type="button" class="range-pill active" data-range="7d">近7天</button>
                <button type="button" class="range-pill" data-range="today">今日</button>
                <button type="button" class="range-pill" data-range="30d">近30天</button>
                <button type="button" class="range-pill" data-range="custom">自定义</button>
              </div>
            </div>
            <div id="custom-range-row" class="custom-range-row" hidden>
              <input type="date" id="range-since" aria-label="起始日期">
              <span class="muted">至</span>
              <input type="date" id="range-until" aria-label="结束日期">
              <button type="button" id="btn-apply-range" class="btn-primary compact-btn">应用日期</button>
            </div>
            <div id="overview-charts-grid" class="charts-grid"></div>
            <div id="overview-downloads-table-wrap" class="sub-section"></div>
          </div>

          <!-- 第三区域：用户反馈（紧凑摘要 + 快速筛选工单） -->
          <div id="overview-zone-feedback" class="card zone-card">
            <div class="section-head">
              <div>
                <h2 id="feedback-section-title">用户反馈摘要与近期工单</h2>
                <p class="muted">快速预览与筛选线上真实反馈，支持直达问题聚合与私有 R2 诊断日志。</p>
              </div>
              <div class="action-row no-margin">
                <button type="button" id="btn-goto-issues" class="btn-secondary compact-btn">问题聚合</button>
                <button type="button" id="btn-goto-logs" class="btn-secondary compact-btn">诊断日志</button>
                <button type="button" id="pause" class="btn-danger compact-btn">暂停上传</button>
              </div>
            </div>
            <div id="stats" class="kpi-grid kpi-grid-4 compact-bottom"></div>
            <form id="filters" class="filter-bar">
              <label class="search-field">${consoleIcon('search')}<input type="search" name="q" placeholder="搜索反馈编号或描述" aria-label="搜索"></label>
              <select name="type" aria-label="问题类型"></select>
              <select name="status" aria-label="处理状态"></select>
              <select name="severity" aria-label="严重程度">
                <option value="">所有优先级</option>
                <option value="high">高优先级</option>
                <option value="medium">中优先级</option>
                <option value="low">低优先级</option>
              </select>
              <button type="button" id="toggle-filters" class="btn-secondary" aria-controls="advanced-filters" aria-expanded="false">更多条件</button>
              <button type="submit" class="btn-primary">筛选</button>
              <button type="button" id="reset-filters" class="btn-secondary" hidden>清除筛选</button>
              <div id="advanced-filters" class="advanced-grid" hidden>
                <label>应用版本<input name="version" placeholder="应用版本" aria-label="应用版本"></label>
                <label>设备型号<input name="model" placeholder="设备型号" aria-label="设备型号"></label>
                <label>系统版本<input name="os" placeholder="系统版本" aria-label="系统版本"></label>
                <label>开始时间<input name="since" type="datetime-local" aria-label="开始时间"></label>
                <label>结束时间<input name="until" type="datetime-local" aria-label="结束时间"></label>
              </div>
            </form>
            <div id="feedback" class="stack-list"></div>
            <button type="button" id="more" class="btn-secondary page-next" hidden>加载下一页</button>
          </div>

          <!-- 第四区域：版本发布及服务状态 -->
          <div id="overview-releases" class="zone-block"></div>
        </section>

        <!-- 1B. 运营统计（新增独立一级导航视图） -->
        <section id="view-operations" class="view-pane" hidden>
          <div class="card">
            <div class="section-head">
              <div>
                <h2>运营数据与软件内更新效果统计</h2>
                <p id="ops-scope-banner" class="muted">正在加载统计口径说明…</p>
              </div>
              <div class="action-row no-margin">
                <button type="button" id="btn-sync-downloads" class="btn-secondary compact-btn">立即同步官方下载计数</button>
              </div>
            </div>
            <div id="ops-full-kpis" class="kpi-grid"></div>
          </div>

          <div class="split-grid" id="ops-funnel-and-mirrors"></div>

          <div class="card">
            <h2>版本下载排行榜与各渠道明细</h2>
            <p class="muted">下载次数来自官方 Release .apk 附件累计值及应用内更新完成计数（已排除源码包等无关附件；下载次数 ≠ 安装人数 ≠ 独立用户数）。</p>
            <div id="ops-downloads-detail"></div>
          </div>

          <div class="card">
            <h2>版本健康与用户反馈交叉对照</h2>
            <p class="muted">按版本并列展示已授权匿名活跃设备数与全量用户反馈/闪退/播放异常情况；因活跃统计仅覆盖开启开关的设备而反馈面向全量用户，系统严格并列展示真实计数，不混算虚假百分比故障率。</p>
            <div id="ops-version-health"></div>
          </div>

          <div class="card" id="ops-listening-card"></div>

          <div class="card" id="ops-quota-card"></div>
        </section>

        <!-- 2. 诊断日志 -->
        <section id="view-logs" class="view-pane" hidden>
          <div class="card">
            <h2>日志记录</h2>
            <p class="muted">仅展示附带脱敏诊断快照的反馈记录，下载与在线预览均在服务端核对字节数与 SHA-256，不含账号 Cookie 或私钥。</p>
            <label class="search-field log-search">${consoleIcon('search')}<input type="search" id="log-search" aria-label="搜索已加载日志" placeholder="搜索已加载日志的编号、设备或描述"></label>
            <p id="log-search-empty" class="empty-state muted" hidden>已加载的日志中没有匹配项。</p>
            <div id="logs-list" class="stack-list"></div>
          </div>
        </section>

        <!-- 3. 问题聚合 -->
        <section id="view-issues" class="view-pane" hidden>
          <div class="card">
            <h2>问题聚合与修复版本追踪</h2>
            <p class="muted">按确定性异常证据指纹聚合；无法确认同根因的普通文字反馈保持独立分组，绝不强行合并。</p>
            <div id="issues" class="stack-list"></div>
          </div>
        </section>

        <!-- 4. 版本分析 -->
        <section id="view-analytics" class="view-pane" hidden>
          <div class="card">
            <h2>反馈版本、问题类型与设备环境分布</h2>
            <div id="distributions" class="split-grid"></div>
          </div>
        </section>

        <!-- 5. 版本管理 -->
        <section id="view-releases" class="view-pane" hidden>
          <div class="card">
            <div class="section-head">
              <h2>版本库</h2>
              <select id="release-channel-filter" aria-label="版本渠道筛选" class="compact-select">
                <option value="">全部渠道</option>
                <option value="stable">正式稳定通道</option>
                <option value="private_beta">私有内测通道 (private_beta)</option>
                  <option value="testing">旧公开测试迁移通道 (testing)</option>
              </select>
            </div>
            <div id="releases-list" class="stack-list"></div>
          </div>
        </section>

        <!-- 6. 版本发布工作台 -->
        <section id="view-publish" class="view-pane" hidden>
          <div id="publish-summary" class="split-grid"></div>
          <div id="beta-promote-card" class="card">
            <div class="section-head">
              <div>
                <h2>私有内测一键转正式版（云端流式发布）</h2>
                <p class="muted">直接复用已真机测试通过的私有内测 APK（零重编、零重签、不依赖本地电脑），经二次鉴权后自动完成 CNB/GitHub 双源上传、完整回验、策略签发与静态同步。</p>
              </div>
              <span id="promote-readiness-badge" class="badge">检测中</span>
            </div>
            <div class="form-grid">
              <label class="span-full">选择已发布的私有内测版本（支持选择仍有有效 APK 的任意内测版本）
                <select id="promote-beta-select"></select>
              </label>
            </div>
            <div id="promote-meta-grid" class="kpi-grid space-before"></div>
            <div id="promote-feasibility-box" class="sub-card space-before"></div>
            <form id="beta-promote-form" class="form-grid">
              <label>更新方式
                <select id="promote-force-update">
                  <option value="true">强制更新（低于最低版本将拦截）</option>
                  <option value="false">可选更新（允许用户稍后提醒）</option>
                </select>
              </label>
              <label>最低允许使用版本 (minSupportedVersionCode)
                <input id="promote-min-supported" type="number" min="1" required>
              </label>
              <div class="span-full">
                <span id="promote-impact-hint" class="badge badge-warn">影响范围：计算中</span>
              </div>
              <label class="span-full">正式版更新公告（发布前可编辑）
                <textarea id="promote-release-notes" rows="4" placeholder="填写面向普通用户的正式版更新说明…" required></textarea>
              </label>
              <label class="span-full check-row">
                <input id="promote-sync-testing" type="checkbox">
                <span>正式发布成功后，同步相同 APK 至旧版迁移通道 (testing)</span>
              </label>
              <label class="span-full check-row">
                <input id="promote-confirm-tested" type="checkbox" required>
                <span>我确认该私有内测版本已完成真机测试，且与正式发布目标完全一致</span>
              </label>
              <label class="span-full">独立发布确认密钥（二次鉴权，绝不保存在浏览器）
                <input id="promote-publish-secret" type="password" autocomplete="off" placeholder="输入独立发布管理密钥 (X-Publish-Secret)" required>
              </label>
              <div class="span-full action-row">
                <button type="submit" id="btn-start-beta-promote" class="btn-primary">转为正式版（云端一键发布）</button>
              </div>
            </form>
            <div id="promote-job-panel" class="sub-card space-before" hidden></div>
          </div>
          <div class="card">
            <h2>候选版本录入 / 审核与受控正式发布</h2>
            <p class="muted">日常开发与正式发布严格隔离：先录入或选择已上传 CNB 的候选 APK，核验下载与签名，人工审核绑定摘要后，输入独立发布确认密钥方可正式生效。</p>
            <form id="candidate-form" class="form-grid">
              <label>选择本地 APK 自动计算摘要（可选，不上传机身密钥）
                <input type="file" id="local-apk-file" accept=".apk">
              </label>
              <label>目标渠道
                <select name="channel">
                  <option value="private_beta">私有内测通道（仅授权内测设备）</option>
                  <option value="stable">正式稳定通道（全量普通用户）</option>
                </select>
              </label>
              <label>版本名称
                <input name="versionName" placeholder="例如 1.5.82" required>
              </label>
              <label>整数版本号 (versionCode)
                <input name="versionCode" type="number" min="1" placeholder="例如 298" required>
              </label>
              <label>安装包字节大小
                <input name="apkSizeBytes" type="number" min="1048576" required>
              </label>
              <label>APK SHA-256（64位十六进制）
                <input name="sha256" placeholder="64位小写十六进制摘要" required>
              </label>
              <label>源码 Git Commit
                <input name="gitCommit" placeholder="例如 4483a935">
              </label>
              <label>Release 标签
                <input name="cnbTag" placeholder="例如 v1.5.82">
              </label>
              <label class="span-full">CNB 国内主节点 HTTPS 下载直链
                <input name="cnbUrl" placeholder="https://cnb.cool/tingyu-2026/releases/-/releases/download/..." required>
              </label>
              <label class="span-full">GitHub 备用节点 HTTPS 下载直链（选填）
                <input name="githubUrl" placeholder="https://github.com/huleixin/folia-rear-lyrics/releases/download/...">
              </label>
              <label>更新方式
                <select name="forceUpdate">
                  <option value="true">强制更新（默认）</option>
                  <option value="false">可选更新（允许稍后提醒）</option>
                </select>
              </label>
              <label>最低允许使用版本 (minSupportedVersionCode)
                <input name="minSupportedVersionCode" type="number" min="1" placeholder="低于该版本号的客户端将触发强制更新" required>
              </label>
              <label class="span-full">更新公告
                <textarea name="releaseNotes" rows="5" placeholder="填写面向用户展示的真实更新内容…" required></textarea>
              </label>
              <div class="span-full action-row">
                <button type="submit" class="btn-primary">保存候选版本记录</button>
              </div>
            </form>
          </div>
          <div id="approval-workbench" class="stack-list"></div>
        </section>

        <!-- 7. 更新策略控制与紧急解除 -->
        <section id="view-policy" class="view-pane" hidden>
          <div id="policy-cards" class="stack-list"></div>
          <div class="card">
            <h2>紧急策略控制（暂停推送 / 紧急解除强制更新）</h2>
            <p class="muted">暂停推送仅停止新版本提示；紧急解除强制更新会立即递增策略序列号并将最低支持版本降回 1，使被拦截的旧版客户端重新检查后立即恢复正常使用。</p>
            <div class="form-grid">
              <label>目标渠道
                <select id="policy-ctl-channel">
                  <option value="testing">测试验证通道</option>
                  <option value="stable">正式稳定通道</option>
                </select>
              </label>
              <label>操作说明 / 紧急原因
                <input id="policy-ctl-reason" placeholder="记录审计原因（如：发现兼容异常，紧急解除限制）">
              </label>
              <label class="span-full">独立发布确认密钥
                <input id="policy-ctl-secret" type="password" autocomplete="off" placeholder="输入独立发布管理密钥以执行签名">
              </label>
              <div class="span-full action-row">
                <button type="button" id="btn-pause-channel" class="btn-secondary">暂停该渠道新版本推送</button>
                <button type="button" id="btn-unlock-channel" class="btn-danger">紧急解除强制更新限制</button>
              </div>
            </div>
          </div>
        </section>


        <!-- 7.5 内测管理（私有邀请制内测、一次性邀请码、设备绑定授权与撤销） -->
        <section id="view-beta" class="view-pane" hidden>
          <div class="card">
            <div class="section-head">
              <div>
                <h2>私有内测管理总览</h2>
                <p class="muted">公开内测已永久关闭，不提供无需邀请的公开申请入口。仅持有有效邀请码并经 Keystore 设备公钥绑定的设备可拉取私有内测策略。</p>
              </div>
              <span class="badge badge-ok">公开内测：已关闭</span>
            </div>
            <div id="beta-summary-kpis" class="kpi-grid kpi-grid-4"></div>
            <div class="action-row space-before">
              <button type="button" id="btn-pause-beta-updates" class="btn-secondary">暂停私有内测更新推送</button>
              <button type="button" id="btn-goto-promote-from-beta" class="btn-primary">私有内测一键转正式版</button>
            </div>
          </div>

          <div class="split-grid">
            <div class="card">
              <h2>生成一次性内测邀请码</h2>
              <p class="muted">邀请码明文仅在生成瞬间展示一次，服务端仅保存加盐单向散列，兑换即原子消耗。</p>
              <form id="beta-invite-form" class="form-grid">
                <label>授权身份类型
                  <select name="role" id="beta-invite-role">
                    <option value="tester">普通内测人员授权（默认5分钟有效 / 授权30天）</option>
                    <option value="developer">开发者设备授权（长期有效，直到主动撤销）</option>
                  </select>
                </label>
                <label>设备 / 人员备注
                  <input name="note" id="beta-invite-note" placeholder="如：开发者主力机 / 测试同学A">
                </label>
                <label>邀请码有效期（分钟）
                  <input name="inviteTtlMinutes" id="beta-invite-ttl" type="number" min="1" max="10080" value="5">
                </label>
                <label id="beta-auth-days-wrap">授权有效期（天，0为长期）
                  <input name="authDurationDays" id="beta-invite-days" type="number" min="0" max="3650" value="30">
                </label>
                <button type="submit" class="btn-primary span-full">生成一次性邀请码</button>
              </form>
              <div id="beta-generated-box" class="sub-card" hidden>
                <div class="row-top">
                  <strong>一次性邀请码（请立即复制，刷新后不再显示明文）</strong>
                  <button type="button" id="btn-copy-beta-code" class="btn-secondary compact-btn">一键复制</button>
                </div>
                <p id="beta-generated-code" class="invite-code"></p>
                <p id="beta-generated-meta" class="muted"></p>
              </div>
            </div>

            <div class="card">
              <h2>邀请码记录（仅脱敏展示末 4 位）</h2>
              <p class="muted">支持随时作废尚未兑换的邀请码。</p>
              <div id="beta-invites-list" class="stack-list"></div>
            </div>
          </div>

          <div class="card">
            <div class="section-head">
              <div>
                <h2>内测授权设备管理</h2>
                <p class="muted">支持修改设备备注、调整授权有效期、撤销单个设备及一键批量撤销全部普通内测资格（不影响开发者设备）。</p>
              </div>
              <button type="button" id="btn-revoke-all-testers" class="btn-danger compact-btn">批量撤销普通内测授权</button>
            </div>
            <div id="beta-devices-list" class="stack-list"></div>
          </div>
        </section>

        <!-- 8. 下载节点 -->
        <section id="view-nodes" class="view-pane" hidden>
          <div class="card">
            <div class="section-head">
              <div>
                <h2>下载节点健康度与真实二进制探测</h2>
                <p class="muted">每 30 分钟自动巡检 + 新版本发布即时探测；通过 HTTP Range: bytes=0-0 验证非网页直链、状态码与字节长度。</p>
              </div>
              <button type="button" id="btn-probe-all-nodes" class="btn-primary compact-btn">立即检测全部活跃节点</button>
            </div>
            <div id="nodes-summary-cards" class="split-grid compact-bottom"></div>
            <div id="nodes-list" class="stack-list"></div>
          </div>
        </section>

        <!-- 9. 发布记录（防篡改哈希链审计） -->
        <section id="view-audit" class="view-pane" hidden>
          <div class="card">
            <h2>不可篡改发布与策略审计日志</h2>
            <p class="muted">每条记录包含前序哈希链摘要，并由 D1 数据库触发器禁止修改或删除。</p>
            <div id="audit-list" class="stack-list"></div>
          </div>
        </section>

        <!-- 10. AI协作 -->
        <section id="view-ai" class="view-pane" hidden>
          <div class="card">
            <h2>本地 AI 协作指令中心</h2>
            <p class="muted">零付费 AI 接口依赖：直接复制标准化指令交给本地 AI 工具完成排查、构建、候选准备与校验，正式发布始终由开发者本人确认。</p>
            <div id="ai-commands" class="stack-list"></div>
          </div>
        </section>

        <!-- 10b. 听屿音效 Pro 管理（6 个子选项卡） -->
        <section id="view-pro" class="view-pane" hidden>
          <div class="card">
            <div class="section-head">
              <div>
                <h2>听屿音效 Pro · 商业化与 AI 成本控制台</h2>
                <p id="pro-billing-note" class="muted">API Key 仅存 Cloudflare Worker Secret；RMB 费用按本地 Token 记录估算仅供参考，实际免费额度请以火山方舟官方账单为准。</p>
              </div>
              <button type="button" id="btn-pro-refresh" class="btn-secondary compact-btn">刷新数据</button>
            </div>
            <div class="pro-subtabs" id="pro-subtabs">
              <button type="button" class="subtab-pill" data-protab="overview">数据总览</button>
              <button type="button" class="subtab-pill" data-protab="promo">限免活动</button>
              <button type="button" class="subtab-pill" data-protab="products">商品与购买配置</button>
              <button type="button" class="subtab-pill active" data-protab="cards">卡密管理</button>
              <button type="button" class="subtab-pill" data-protab="accounts">Pro 用户管理</button>
              <button type="button" class="subtab-pill" data-protab="requests">AI 使用记录</button>
              <button type="button" class="subtab-pill" data-protab="settings">AI 服务设置</button>
            </div>
          </div>

          <!-- 子页 1：数据总览 -->
          <div class="pro-pane" data-propane="overview" hidden>
            <div id="pro-ai-kpis" class="kpi-grid kpi-grid-4"></div>
            <div class="card">
              <h3>Token 预算使用进度与服务保护状态</h3>
              <div id="pro-budget-bars" class="stack-list"></div>
            </div>
          </div>

          <!-- 子页 1b：限免活动 -->
          <div class="pro-pane" data-propane="promo" hidden>
            <div class="card">
              <div class="section-head">
                <div>
                  <h3>听屿音效 Pro · 限量免费体验活动</h3>
                  <p id="pro-promo-gates-note" class="muted">活动默认关闭，可单独开放活动体验而不必开启正式 Pro 公测；数据全部由云端真实统计驱动。</p>
                </div>
                <div class="action-row">
                  <button type="button" id="btn-pro-toggle-promo-gate" class="btn-secondary compact-btn">切换活动 AI 门控</button>
                  <button type="button" id="btn-pro-new-promo" class="btn-primary compact-btn">+ 新建限免活动</button>
                </div>
              </div>
              <div id="pro-promos-list" class="stack-list"></div>
            </div>

            <div id="pro-promo-claims-card" class="card" hidden>
              <div class="section-head">
                <div>
                  <h3 id="pro-promo-claims-title">活动领取记录与异常处理</h3>
                  <p id="pro-promo-claims-summary" class="muted">展示脱敏领取记录、实际 AI 使用情况与异常拦截次数。</p>
                </div>
                <button type="button" id="btn-pro-close-promo-claims" class="btn-secondary compact-btn">收起记录</button>
              </div>
              <div class="toolbar-row">
                <input id="pro-promo-claims-search" placeholder="搜索账户 ID、设备型号或状态">
                <button type="button" id="btn-pro-promo-claims-search" class="btn-secondary compact-btn">筛选</button>
              </div>
              <div id="pro-promo-claims-list" class="stack-list"></div>
              <div id="pro-promo-claims-pager" class="pager-row"></div>
            </div>
          </div>

          <!-- 子页 2：卡密管理 -->
          <div class="pro-pane" data-propane="cards">
            <div class="card">
              <div class="section-head">
                <div>
                  <h3>卡密列表与批量管理</h3>
                  <p class="muted">卡密明文仅在生成时展示一次，后台仅保存 HMAC 哈希与后 4 位提示。</p>
                </div>
                <div class="action-row">
                  <button type="button" id="btn-open-create-card-modal" class="btn-primary compact-btn">+ 新建卡密</button>
                  <button type="button" id="btn-pro-cards-select-all" class="btn-secondary compact-btn">全选可操作</button>
                  <button type="button" id="btn-pro-cards-batch-disable" class="btn-secondary compact-btn">批量停用</button>
                  <button type="button" id="btn-pro-cards-batch-revoke" class="btn-danger compact-btn">批量撤销</button>
                </div>
              </div>
              <div class="seg-scroll" id="pro-cards-scope-pills" role="group" aria-label="按权益范围筛选">
                <button type="button" class="seg-pill active" data-card-scope="">全部权益</button>
                <button type="button" class="seg-pill" data-card-scope="sound_pro">音效 Pro</button>
                <button type="button" class="seg-pill" data-card-scope="hifi_pro">Hi-Fi Pro</button>
                <button type="button" class="seg-pill" data-card-scope="rear_quality">背屏画质 Pro</button>
                <button type="button" class="seg-pill" data-card-scope="stage_pro">舞台 Pro</button>
                <button type="button" class="seg-pill" data-card-scope="full_pro">全功能组合</button>
              </div>
              <div class="seg-scroll" id="pro-cards-status-pills" role="group" aria-label="按状态筛选">
                <button type="button" class="seg-pill active" data-card-status="">全部状态</button>
                <button type="button" class="seg-pill" data-card-status="active">未兑换</button>
                <button type="button" class="seg-pill" data-card-status="redeemed">已兑换</button>
                <button type="button" class="seg-pill" data-card-status="disabled">已停用</button>
                <button type="button" class="seg-pill" data-card-status="revoked">已撤销</button>
                <button type="button" class="seg-pill" data-card-status="expired">已过期</button>
              </div>
              <div class="toolbar-row">
                <input id="pro-cards-search" placeholder="搜索后 4 位 / 批次 / 备注 / 账户 ID">
                <select id="pro-cards-scope-filter" hidden aria-hidden="true">
                  <option value="">全部权益范围</option>
                  <option value="sound_pro">听屿音效 Pro</option>
                  <option value="hifi_pro">听屿 Hi-Fi Pro</option>
                  <option value="rear_quality">听屿背屏画质 Pro</option>
                  <option value="full_pro">听屿全功能 Pro</option>
                </select>
                <select id="pro-cards-auth-filter" aria-label="按授权渠道筛选"><option value="">全部授权渠道</option><option value="formal">正式授权</option><option value="beta">内测授权</option></select>
                <select id="pro-cards-validity-filter" aria-label="按期限筛选"><option value="">全部期限</option><option value="permanent">永久</option><option value="limited">限时</option><option value="quantity">AI 次数</option></select>
                <select id="pro-cards-type-filter" aria-label="按卡密类型筛选">
                  <option value="">全部类型</option>
                  <option value="trial">音效 Pro 体验卡</option>
                  <option value="monthly">音效 Pro 月卡</option>
                  <option value="yearly">音效 Pro 年卡</option>
                  <option value="lifetime">音效 Pro 永久卡</option>
                  <option value="hifi_trial">Hi-Fi Pro 体验卡</option>
                  <option value="hifi_monthly">Hi-Fi Pro 月卡</option>
                  <option value="hifi_yearly">Hi-Fi Pro 年卡</option>
                  <option value="hifi_lifetime">Hi-Fi Pro 永久卡</option>
                  <option value="full_trial">全功能 Pro 体验卡</option>
                  <option value="full_monthly">全功能 Pro 月卡</option>
                  <option value="full_yearly">全功能 Pro 年卡</option>
                  <option value="full_lifetime">全功能 Pro 永久卡</option>
                  <option value="stage_trial">舞台 Pro 体验卡</option>
                  <option value="rear_quality_lifetime">背屏画质 Pro（永久）</option>
                  <option value="ai_topup">AI 额度补充卡</option>
                  <option value="internal_test">内部测试卡</option>
                </select>
                <select id="pro-cards-status-filter" hidden aria-hidden="true">
                  <option value="">全部状态</option>
                  <option value="active">未兑换</option>
                  <option value="redeemed">已兑换</option>
                  <option value="disabled">已停用</option>
                  <option value="revoked">已撤销</option>
                  <option value="expired">已过期</option>
                </select>
                <button type="button" id="btn-pro-cards-search" class="btn-secondary compact-btn">筛选</button>
              </div>
              <div id="pro-cards-list" class="stack-list"></div>
              <div id="pro-cards-pager" class="pager-row"></div>
            </div>
          </div>

          <!-- 子页 3：Pro 用户管理 -->
          <div class="pro-pane" data-propane="accounts" hidden>
            <div class="card">
              <div class="section-head">
                <div>
                  <h3>Pro 用户与设备授权管理</h3>
                  <p class="muted">支持区分付费 Pro、体验与内部测试账户，支持额度调整、延期、设备解绑、停用/恢复与重置恢复码。</p>
                </div>
              </div>
              <div class="toolbar-row">
                <input id="pro-acc-search" placeholder="搜索账户 ID 或设备型号">
                <select id="pro-acc-filter">
                  <option value="all">全部账户</option>
                  <option value="hifi">Hi-Fi Pro 账户</option>
                  <option value="full">全功能 Pro 账户</option>
                  <option value="paid">音效 Pro 付费</option>
                  <option value="promo">限免活动</option>
                  <option value="trial">体验卡</option>
                  <option value="internal">内部测试</option>
                  <option value="suspended">已停用</option>
                </select>
                <button type="button" id="btn-pro-acc-search" class="btn-secondary compact-btn">查询</button>
              </div>
              <div id="pro-accounts-list" class="stack-list"></div>
              <div id="pro-acc-pager" class="pager-row"></div>
            </div>
          </div>

          <!-- 子页 4：AI 使用记录 -->
          <div class="pro-pane" data-propane="requests" hidden>
            <div class="card">
              <div class="section-head">
                <div>
                  <h3>云端 AI 请求与拦截记录</h3>
                  <p class="muted">完整记录真实模型调用、客户端/服务端拦截与异常结算状态，绝不记录密钥、卡密或恢复码。</p>
                </div>
              </div>
              <div class="toolbar-row">
                <input id="pro-req-search" placeholder="搜索账户 ID 或错误码">
                <select id="pro-req-status-filter">
                  <option value="">全部状态</option>
                  <option value="completed">成功</option>
                  <option value="denied">已拦截</option>
                  <option value="uncertain_billed">待核对/超时</option>
                  <option value="refunded">已退款</option>
                  <option value="palette_failed">配色失败已退次数</option>
                  <option value="failed">失败</option>
                </select>
                <select id="pro-req-actor-filter">
                  <option value="">全部身份</option>
                  <option value="internal_test">内部测试</option>
                  <option value="promo">限免活动</option>
                  <option value="pro">正式 Pro</option>
                  <option value="admin_test">管理员连通性测试</option>
                  <option value="denied">未授权拦截</option>
                </select>
                <select id="pro-req-feature-filter" aria-label="AI 功能">
                  <option value="">全部 AI 功能</option>
                  <option value="tuner">AI 调音师</option>
                  <option value="palette">AI 灵感配色</option>
                </select>
                <button type="button" id="btn-pro-req-search" class="btn-secondary compact-btn">筛选</button>
              </div>
              <div id="pro-requests-list" class="stack-list"></div>
              <div id="pro-req-pager" class="pager-row"></div>
            </div>
          </div>

          <div class="pro-pane" data-propane="products" hidden>
            <div class="card">
              <form id="pro-products-form" class="form-grid">
                <h4 class="span-full">商品与购买配置</h4>
                <label>购买联系 QQ <input id="pro-shop-qq" maxlength="16"></label>
                <div id="pro-shop-products" class="form-grid span-full"></div>
                <button type="submit" class="btn-primary span-full">保存购买配置</button>
              </form>
            </div>
          </div>

          <!-- 子页 5：AI 服务设置 -->
          <div class="pro-pane" data-propane="settings" hidden>
            <div class="card">
              <div class="section-head">
                <div>
                  <h3>豆包 AI 技术参数、预算熔断与连通性测试</h3>
                  <p id="pro-secret-status" class="muted">正在检测服务端凭据状态…</p>
                </div>
                <button type="button" id="btn-pro-test-connectivity" class="btn-secondary compact-btn">测试 AI 连通性</button>
              </div>
              <div id="pro-connectivity-result" class="sub-card" hidden></div>
              <form id="pro-ai-config-form" class="form-grid">
                <label>真实 AI 总开关
                  <select id="pro-ai-enabled">
                    <option value="false">关闭（仅本地模拟）</option>
                    <option value="true">开启</option>
                  </select>
                </label>
                <label>服务开放模式
                  <select id="pro-service-mode">
                    <option value="local_only">仅本地模拟</option>
                    <option value="internal_test">内部真实 AI 测试</option>
                    <option value="public_pro">正式 Pro 服务</option>
                  </select>
                </label>
                <label>限免活动云端 AI 开关
                  <select id="pro-promo-enabled">
                    <option value="false">关闭（默认）</option>
                    <option value="true">开启（可独立开放限免）</option>
                  </select>
                </label>
                <label>正式 Pro 云端 AI 开关
                  <select id="pro-public-enabled">
                    <option value="false">关闭（默认）</option>
                    <option value="true">开启</option>
                  </select>
                </label>
                <label>Hi-Fi Pro 独立功能开放开关
                  <select id="pro-hifi-enabled">
                    <option value="true">开启（允许激活卡密与内测体验）</option>
                    <option value="false">暂停</option>
                  </select>
                </label>
                <label>豆包模型 ID
                  <input id="pro-model-id" placeholder="例如 doubao-seed-2-1-lite-...">
                </label>
                <label>每日测试 Token 上限
                  <input id="pro-daily-token-cap" type="number" min="500">
                </label>
                <label>首轮累计 Token 上限
                  <input id="pro-round-token-cap" type="number" min="500">
                </label>
                <label>月度全局 Token 上限
                  <input id="pro-monthly-token-cap" type="number" min="1000">
                </label>
                <label>测试员每日次数上限
                  <input id="pro-tester-daily-calls" type="number" min="1">
                </label>
                <label>Pro 用户每日次数上限
                  <input id="pro-daily-calls" type="number" min="1">
                </label>
                <button type="submit" class="btn-primary">保存 AI 服务配置</button>
                <button type="button" id="btn-pro-circuit-toggle" class="btn-danger">紧急熔断开关</button>
              </form>
            </div>
          </div>

          <!-- 弹窗：新建卡密（移动端分段触控重构） -->
          <dialog id="pro-create-card-modal" aria-labelledby="pro-create-card-title">
            <div class="modal-head">
              <div>
                <h3 id="pro-create-card-title">听屿 Android · 新建卡密</h3>
                <p class="muted">拆分解锁权益、有效期、AI 次数与设备上限，支持组合卡与内测快捷预设</p>
              </div>
              <button type="button" id="btn-close-create-card-modal" class="btn-secondary compact-btn">关闭</button>
            </div>
            <form id="pro-card-batch-form" class="card-builder">
              <div class="builder-section">
                <div class="builder-title">授权渠道与权益</div>
                <p class="muted">选择正式权益、AI 次数或内部测试权益。内部测试卡与私有内测升级邀请不是同一种授权。</p>
                <div class="seg-grid-3" id="pro-card-mode-group" role="radiogroup" aria-label="发卡模式">
                  <button type="button" class="seg-pill active" data-cardmode="entitlement">正式权益 / 组合</button>
                  <button type="button" class="seg-pill" data-cardmode="ai_topup">仅 AI 次数补充卡</button>
                  <button type="button" class="seg-pill seg-pill-admin" data-cardmode="internal_test">内测权益（管理员预设）</button>
                  <button type="button" class="seg-pill seg-pill-admin" data-cardmode="stage_trial">舞台 Pro 测试卡</button>
                </div>
              </div>

              <label class="builder-section">按在售规格发卡
                <select id="pro-card-product"><option value="">手动配置</option></select>
              </label>
              <div class="builder-section" id="pro-card-perks-section">
                <div class="builder-title">解锁权益（可独立多选，同选即生成组合卡密）</div>
                <div class="perk-grid">
                  <button type="button" id="perk-sound-pro" class="perk-toggle active" aria-pressed="true">
                    <span class="perk-head"><strong>音效 Pro</strong><span class="perk-check">已选</span></span>
                    <span class="muted">官方声境鲜明模式 · 音效调优 · AI 权益入口</span>
                  </button>
                  <button type="button" id="perk-hifi-pro" class="perk-toggle" aria-pressed="false">
                    <span class="perk-head"><strong>Hi-Fi Pro</strong><span class="perk-check">未选</span></span>
                    <span class="muted">USB 独占 · Bit-Perfect · 原生采样率 · 硬件音量</span>
                  </button>
                  <button type="button" id="perk-rear-quality" class="perk-toggle" aria-pressed="false">
                    <span class="perk-head"><strong>背屏画质 Pro</strong><span class="perk-check">未选</span></span>
                    <span class="muted">手动锁定原画或省电</span>
                  </button>
                </div>
                <p id="pro-card-perks-note" class="muted builder-hint"></p>
              </div>

              <div class="builder-section" id="pro-card-validity-section">
                <div class="builder-title">权益有效期</div>
                <div class="seg-grid-4" id="pro-card-validity-group" role="radiogroup" aria-label="权益有效期">
                  <button type="button" class="seg-pill active" data-validity="trial">体验</button>
                  <button type="button" class="seg-pill" data-validity="monthly">月卡</button>
                  <button type="button" class="seg-pill" data-validity="yearly">年卡</button>
                  <button type="button" class="seg-pill" data-validity="lifetime">永久</button>
                </div>
                <div class="inline-num-row" id="pro-card-days-row">
                  <div class="chip-row" id="pro-card-day-presets">
                    <button type="button" class="chip-btn" data-days="3">3 天</button>
                    <button type="button" class="chip-btn" data-days="7">7 天</button>
                    <button type="button" class="chip-btn" data-days="15">15 天</button>
                    <button type="button" class="chip-btn" data-days="30">30 天</button>
                    <button type="button" class="chip-btn" data-days="90">90 天</button>
                    <button type="button" class="chip-btn" data-days="365">365 天</button>
                  </div>
                  <label class="inline-field">有效天数
                    <input id="pro-card-days" type="number" min="0" max="3650" value="7">
                  </label>
                </div>
              </div>

              <div class="builder-section" id="pro-card-ai-section">
                <div class="builder-title">AI 通用次数（独立配置 · AI 调音师与 AI 灵感配色共用）</div>
                <div class="inline-num-row">
                  <div class="chip-row" id="pro-card-ai-presets">
                    <button type="button" class="chip-btn" data-aicalls="0">0 次</button>
                    <button type="button" class="chip-btn" data-aicalls="5">5 次</button>
                    <button type="button" class="chip-btn" data-aicalls="10">10 次</button>
                    <button type="button" class="chip-btn" data-aicalls="30">30 次</button>
                    <button type="button" class="chip-btn" data-aicalls="100">100 次</button>
                  </div>
                  <label class="inline-field">附赠次数
                    <input id="pro-card-ai-calls" type="number" min="0" max="10000" value="0">
                  </label>
                </div>
                <p id="pro-card-ai-rule" class="muted builder-hint"></p>
              </div>

              <div class="builder-split">
                <div class="builder-section">
                  <div class="builder-title">设备上限</div>
                  <div class="chip-row" id="pro-card-dev-presets">
                    <button type="button" class="chip-btn" data-devs="1">1 台</button>
                    <button type="button" class="chip-btn" data-devs="2">2 台</button>
                    <button type="button" class="chip-btn" data-devs="3">3 台</button>
                    <button type="button" class="chip-btn" data-devs="5">5 台</button>
                  </div>
                  <input id="pro-card-max-devices" type="number" min="1" max="10" value="2" aria-label="设备上限">
                </div>
                <div class="builder-section">
                  <div class="builder-title">生成数量（1~100）</div>
                  <div class="chip-row" id="pro-card-qty-presets">
                    <button type="button" class="chip-btn" data-qty="1">1 张</button>
                    <button type="button" class="chip-btn" data-qty="5">5 张</button>
                    <button type="button" class="chip-btn" data-qty="10">10 张</button>
                    <button type="button" class="chip-btn" data-qty="20">20 张</button>
                  </div>
                  <input id="pro-card-qty" type="number" min="1" max="100" value="5" aria-label="生成数量">
                </div>
              </div>

              <div class="builder-section">
                <label>批次备注（可选）
                  <input id="pro-card-note" maxlength="80" placeholder="例如：Hi-Fi 永久批次 / 全功能年卡 / 内部测试">
                </label>
              </div>

              <div id="pro-card-preview-box" class="sub-card preview-summary-card" aria-live="polite"></div>

              <button type="submit" id="btn-submit-create-cards" class="btn-primary builder-submit">生成 Android 卡密（仅显示一次明文）</button>
            </form>
            <div id="pro-generated-box" class="sub-card space-before" hidden>
              <div class="row-top">
                <strong>新生成卡密（请立即复制或导出，关闭后无法再次查看明文）</strong>
                <div class="action-row">
                  <button type="button" id="btn-copy-pro-codes" class="btn-primary compact-btn">一键复制全部</button>
                  <button type="button" id="btn-export-pro-csv" class="btn-secondary compact-btn">导出 CSV</button>
                </div>
              </div>
              <p id="pro-generated-meta" class="muted"></p>
              <pre id="pro-generated-codes" class="muted"></pre>
            </div>
          </dialog>

          <!-- 弹窗：调整 Pro 用户 -->
          <dialog id="pro-adjust-account-modal" aria-labelledby="pro-adjust-account-title">
            <div class="modal-head">
              <h3 id="pro-adjust-account-title">调整 Pro 用户权益</h3>
              <button type="button" id="btn-close-adjust-acc-modal" class="btn-secondary compact-btn">关闭</button>
            </div>
            <p id="pro-adjust-acc-label" class="muted"></p>
            <form id="pro-adjust-acc-form" class="form-grid">
              <label>AI 次数增减（正数增加 / 负数扣减）
                <input id="pro-adj-calls-delta" type="number" value="0">
              </label>
              <label>音效 Pro 延长天数（正数顺延，0 不变）
                <input id="pro-adj-extend-days" type="number" min="0" value="0">
              </label>
              <label>音效 Pro 权益调整
                <select id="pro-adj-lifetime">
                  <option value="keep">保持当前</option>
                  <option value="true">设为永久音效 Pro</option>
                  <option value="revoke">撤销音效 Pro</option>
                </select>
              </label>
              <label>Hi-Fi Pro 权益调整
                <select id="pro-adj-hifi">
                  <option value="keep">保持当前</option>
                  <option value="lifetime">开通永久 Hi-Fi Pro</option>
                  <option value="trial30">延长 30 天 Hi-Fi Pro</option>
                  <option value="revoke">撤销 Hi-Fi Pro</option>
                </select>
              </label>
              <label>设备数量上限（1~10）
                <input id="pro-adj-max-devices" type="number" min="1" max="10" value="2">
              </label>
              <label>内部测试白名单（同时解锁音效 Pro + Hi-Fi Pro）
                <select id="pro-adj-tester">
                  <option value="false">否（正式/体验用户）</option>
                  <option value="true">是（内部测试员）</option>
                </select>
              </label>
              <button type="submit" class="btn-primary span-full">确认保存调整</button>
            </form>
          </dialog>

          <!-- 弹窗：新建/编辑限免活动 -->
          <dialog id="pro-promo-editor-modal" aria-labelledby="pro-promo-editor-title">
            <div class="modal-head">
              <h3 id="pro-promo-editor-title">新建限免活动</h3>
              <button type="button" id="btn-close-promo-editor-modal" class="btn-secondary compact-btn">关闭</button>
            </div>
            <form id="pro-promo-editor-form" class="form-grid">
              <label class="span-full">活动名称
                <input id="promo-edit-name" maxlength="80" placeholder="例如：听屿音效 Pro · 首批 7 天限免体验" required>
              </label>
              <label class="span-full">活动副标题
                <input id="promo-edit-subtitle" maxlength="120" placeholder="例如：限时免费体验 7 天高级声境与 2 次真实 AI 调音">
              </label>
              <label class="span-full">活动详细说明
                <textarea id="promo-edit-desc" rows="3" maxlength="360" placeholder="面向用户展示的活动说明"></textarea>
              </label>
              <label>限量领取人数
                <input id="promo-edit-max-claims" type="number" min="1" max="100000" value="100" required>
              </label>
              <label>每人体验天数（Pro）
                <input id="promo-edit-trial-days" type="number" min="1" max="365" value="7" required>
              </label>
              <label>每人赠送 AI 次数
                <input id="promo-edit-ai-calls" type="number" min="0" max="100" value="2" required>
              </label>
              <label>活动 Token 硬预算
                <input id="promo-edit-token-budget" type="number" min="1000" max="100000000" value="100000" required>
              </label>
              <label>领取开始时间（留空立即生效）
                <input id="promo-edit-starts-at" type="datetime-local">
              </label>
              <label>领取截止时间（留空长期有效）
                <input id="promo-edit-ends-at" type="datetime-local">
              </label>
              <div class="span-full sub-card">
                <label class="check-row">
                  <input id="promo-edit-preview-enabled" type="checkbox">
                  <span><strong>开启未发布活动真机预览</strong>（仅草稿 / 暂停态有效；普通用户完全不可见，不占名额、不发权益、不扣 AI）</span>
                </label>
                <div id="promo-preview-targets-box" hidden class="space-before">
                  <label class="check-row">
                    <input id="promo-edit-preview-internal" type="checkbox">
                    <span>允许内部测试 Pro 账号预览（即使已激活永久 Pro 也能预览入口和弹窗）</span>
                  </label>
                  <div class="space-before-sm">
                    <div class="row-top space-after-sm">
                      <strong class="small-label">指定私有内测设备预览（beta_devices，可与上面多选）：</strong>
                      <button type="button" id="btn-promo-reload-preview-devices" class="btn-secondary compact-btn">重新加载设备</button>
                    </div>
                    <div id="promo-edit-preview-devices-list" class="stack-list"></div>
                  </div>
                </div>
              </div>
              <button type="submit" class="btn-primary span-full">保存活动配置</button>
            </form>
          </dialog>

          <!-- 弹窗：后台拟真效果预览（不占名额、不发权益、不耗 AI） -->
          <dialog id="pro-promo-preview-modal" aria-labelledby="pro-promo-preview-title">
            <div class="modal-head">
              <div>
                <h3 id="pro-promo-preview-title">限免活动客户端预览</h3>
                <p class="muted">模拟「听屿音效」首页入口与活动弹窗，不会修改数据库、名额或任何 AI 额度。</p>
              </div>
              <button type="button" id="btn-close-promo-preview-modal" class="btn-secondary compact-btn">关闭</button>
            </div>
            <div id="pro-promo-preview-modes" class="range-bar compact-bottom"></div>
            <div id="pro-promo-preview-stage" class="sub-card"></div>
          </dialog>
        </section>

        ${announcementsViewHtml}

        ${communityGroupsViewHtml}

        <!-- 11. 服务状态 & 免费额度 -->
        <section id="view-health" class="view-pane" hidden>
          <div id="health-cards" class="split-grid"></div>
        </section>

        <!-- 12. 安全管理（手机一次性配对登录） -->
        <section id="view-security" class="view-pane" hidden>
          <div class="card">
            <h2>安全管理与手机远程一次性登录链接</h2>
            <p class="muted">生成 5 分钟有效、单次消费即销毁的手机端安全登录链接（URL 片段不经过服务器访问日志）。</p>
            <div class="action-row">
              <button type="button" id="btn-make-admin-pairing" class="btn-primary">生成手机管理端 5 分钟登录链接</button>
              <button type="button" id="btn-make-read-pairing" class="btn-secondary">生成只读端 5 分钟登录链接</button>
            </div>
            <pre id="pairing-output" class="code-box" hidden></pre>
          </div>
        </section>

        <!-- 13. 系统设置 -->
        <section id="view-settings" class="view-pane" hidden>
          <div class="card">
            <h2>云端反馈入口与配额保护控制</h2>
            <p class="muted">发生异常流量时可随时一键暂停公开反馈上传，不影响版本检测与后台查阅。</p>
            <div class="action-row">
              <button type="button" id="btn-enable-uploads" class="btn-primary">开启客户端反馈上传</button>
              <button type="button" id="btn-disable-uploads" class="btn-danger">暂停客户端反馈上传</button>
            </div>
          </div>
        </section>
      </main>
    </div>

    <nav class="mobile-bottom-nav mobile-only" aria-label="手机底部导航">
      <button type="button" class="mnav-btn active" data-mgroup="workbench">${consoleIcon('overview')}工作台</button>
      <button type="button" class="mnav-btn" data-mgroup="feedback">${consoleIcon('feedback')}反馈</button>
      <button type="button" class="mnav-btn" data-mgroup="releases">${consoleIcon('releases')}版本</button>
      <button type="button" class="mnav-btn" data-mgroup="system">${consoleIcon('settings')}管理</button>
    </nav>
  </div>

  <dialog id="detail" aria-labelledby="detail-title">
    <div class="dialog-head">
      <strong id="detail-title">详情</strong>
      <button type="button" id="close" class="btn-secondary">关闭</button>
    </div>
    <div id="detailbody" class="dialog-body"></div>
  </dialog>

  <script src="/admin/app.js"></script>
</body>
</html>`;

export const adminStyle = consoleStyle + productStyle + unifiedConsoleStyle + unifiedOverviewStyle + unifiedChartStyle + activationOpsStyle + `
.pro-subtabs { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.toolbar-row { display: flex; flex-wrap: wrap; gap: 8px; margin: 10px 0 12px; align-items: center; }
.toolbar-row input, .toolbar-row select { flex: 1 1 140px; min-width: 120px; }
.pager-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-top: 12px; flex-wrap: wrap; }
.modal-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 12px; }
dialog#pro-create-card-modal, dialog#pro-adjust-account-modal, dialog#pro-promo-editor-modal { max-width: 640px; width: calc(100% - 16px); border: 1px solid var(--line); border-radius: 16px; background: var(--card); color: var(--fg); padding: 16px; }
.card-builder { display: flex; flex-direction: column; gap: 12px; }
.builder-section { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 12px; background: var(--card-sub); }
.builder-title { font-size: 12.5px; font-weight: 700; color: var(--fg); }
.builder-hint { font-size: 12px; margin: 0; line-height: 1.45; }
.builder-split { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.seg-scroll { display: flex; gap: 6px; overflow-x: auto; padding: 4px 0; scrollbar-width: none; }
.seg-grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.seg-grid-4 { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.seg-pill {
  min-height: 40px; padding: 7px 10px; border-radius: 10px; border: 1px solid var(--line);
  background: var(--card); color: var(--fg); font-size: 12.5px; font-weight: 600;
  cursor: pointer; white-space: nowrap; text-align: center;
}
.seg-pill.active { background: var(--sel); color: var(--accent); border-color: var(--accent); }
.seg-pill.seg-pill-admin.active { background: var(--warn-bg); color: var(--warn); border-color: var(--warn); }
.perk-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.perk-toggle {
  display: flex; flex-direction: column; align-items: flex-start; gap: 4px; text-align: left;
  padding: 10px 12px; min-height: 68px; border-radius: 12px; border: 1.5px solid var(--line);
  background: var(--card); color: var(--fg); cursor: pointer;
}
.perk-toggle.active { border-color: var(--accent); background: var(--sel); }
.perk-toggle:disabled { opacity: 0.65; cursor: default; }
.perk-head { width: 100%; display: flex; justify-content: space-between; align-items: center; gap: 6px; font-size: 13.5px; }
.perk-check { font-size: 11px; padding: 2px 7px; border-radius: var(--control-radius); background: var(--card-sub); color: var(--muted); font-weight: 600; }
.perk-toggle.active .perk-check { background: var(--accent); color: var(--accent-ink); }
.inline-num-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.chip-row { display: flex; flex-wrap: wrap; gap: 6px; }
.chip-btn {
  min-height: 34px; padding: 4px 10px; border-radius: var(--control-radius); border: 1px solid var(--line);
  background: var(--card); color: var(--fg); font-size: 12px; cursor: pointer;
}
.chip-btn.active { border-color: var(--accent); background: var(--sel); color: var(--accent); font-weight: 600; }
.chip-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.inline-field { display: flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 600; min-width: 125px; }
.inline-field input { width: 88px; }
.preview-summary-card { border-color: var(--accent); background: var(--sel); display: flex; flex-direction: column; gap: 6px; }
.preview-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px 10px; font-size: 12.5px; }
.builder-submit { width: 100%; min-height: 46px; font-size: 14px; font-weight: 700; }
@media (max-width: 600px) {
  dialog#pro-create-card-modal, dialog#pro-adjust-account-modal { padding: 12px; max-height: 92vh; }
  .seg-grid-3 { grid-template-columns: minmax(0, 1fr); }
  .seg-grid-4 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .perk-grid, .builder-split, .preview-grid { grid-template-columns: minmax(0, 1fr); }
}

.promote-steps {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 8px;
  margin-top: 10px;
}
.promote-step {
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 8px 10px;
  background: var(--bg);
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12.5px;
}
.promote-step.done { border-color: var(--ok); background: var(--ok-bg); }
.promote-step.running { border-color: var(--warn); background: var(--warn-bg); }
.promote-step.failed { border-color: var(--danger); background: var(--danger-bg); }
.listening-meta-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 8px;
  margin: 10px 0;
}
` + announcementsCss + communityGroupsCss;

const unifiedFunctions = 'const __name = value => value;\n' + [['createStageWorkshopAdminView',createStageWorkshopAdminView],['renderActivationOps',renderActivationOps],['createUnifiedController',createUnifiedController],['renderUnifiedOverview',renderUnifiedOverview],['renderUnifiedServiceStatus',renderUnifiedServiceStatus],['renderUnifiedCharts',renderUnifiedCharts],['renderUnifiedVersionBars',renderUnifiedVersionBars],['renderUnifiedSupport',renderUnifiedSupport],['renderUnifiedManagement',renderUnifiedManagement],['driveApplication',driveApplication]].map(([name,fn])=>'const '+name+' = ('+fn.toString()+');').join('\n')+'\n';
export const adminScript = unifiedFunctions + "\n// Tingyu Developer Console runtime: textContent + createElementNS SVG only, zero persistent token storage.\nconst $ = id => document.getElementById(id);\nconst SVG_NS = 'http://www.w3.org/2000/svg';\n\nconst TYPES = {\n  playback: '播放失败', stutter: '播放卡顿', crash: '闪退', lyrics: '歌词异常',\n  display: '界面异常', rear: '背屏异常', pad: '平板适配', local: '本地音乐', other: '其他'\n};\nconst STATUSES = {\n  pending: '待处理', investigating: '排查中', verification: '待验证',\n  fixed: '已修复', unreproduced: '无法复现', closed: '已关闭'\n};\nconst STAGES = {\n  new: '新反馈', pending_confirm: '待确认', confirmed: '已确认', fixing: '修复中',\n  pending_test: '待测试', tested_ok: '测试通过', published: '已发布',\n  verified_resolved: '已验证解决', reopened: '问题复现'\n};\nconst CHANNEL_ZH = {\n  stable: '正式稳定通道',\n  private_beta: '私有内测通道',\n  testing: '旧版迁移通道（仅用于历史版本用户迁移，不分发私有内测版本）',\n  archive: '历史归档版本'\n};\nconst POLICY_ACTION_ZH = {\n  normal: '正常推送',\n  pause: '已暂停推送',\n  emergency_unlock: '紧急解除强制更新'\n};\nconst AUDIT_ACTION_ZH = {\n  prepare_candidate: '准备候选版本',\n  update_draft: '修改候选配置',\n  mark_tested: '标记测试通过',\n  approve_candidate: '审核锁定候选',\n  withdraw: '撤回候选版本',\n  verify_node: '检测下载节点',\n  publish_release: '签发版本推送',\n  pause_updates: '暂停渠道推送',\n  emergency_unlock: '紧急解除强制更新',\n  update_policy: '调整更新策略',\n  sync_static_nodes: '同步静态镜像节点',\n  beta_invite_create: '生成内测邀请码',\n  beta_invite_cancel: '取消内测邀请码',\n  beta_invite_redeem: '兑换激活内测设备',\n  beta_device_revoke: '撤销内测设备授权',\n  beta_batch_revoke_testers: '批量撤销普通内测',\n  beta_device_leave: '设备主动退出内测',\n  promote_beta_to_stable: '私有内测一键转正式版',\n  promote_job_started: '启动云端转正式版任务',\n  promote_retry_static_sync: '重试同步正式版静态节点'\n};\nconst DIST_KEY_ZH = {\n  categories: '问题类型分布',\n  statuses: '处理状态分布',\n  versions: '反馈来源版本',\n  os: 'Android 系统分布',\n  models: '反馈设备型号'\n};\nconst VIEW_TITLES = {\n  overview: '数据总览', operations: '运营统计', feedback: '用户反馈', logs: '诊断日志', issues: '问题聚合', analytics: '版本分析',\n  releases: '版本管理', announcements: '公告管理', community: '交流群管理', stageWorkshop:'舞台资源（隔离测试）', beta: '内测管理', publish: '版本发布', policy: '更新策略', nodes: '下载节点', audit: '发布记录',\n  ai: 'AI协作', pro: '卡密与权益', health: '服务状态', security: '安全管理', settings: '系统设置', activationOps:'激活与首发运营', devices:'激活设备', licenses:'卡密管理', grants:'内测授权'\n};\nconst MOBILE_GROUPS = {\n  workbench: ['overview', 'operations', 'analytics'],\n  feedback: ['feedback', 'logs', 'issues'],\n  releases: ['releases','publish','policy','nodes','audit','beta'],\n  system: ['announcements','community','stageWorkshop','pro','devices','activationOps','ai','health','security','settings']\n};\n\nlet role = 'read';\nlet remotePublishReady = false;\nlet currentView = 'overview';\nlet unifiedController = null;\nlet unifiedOwner = false;\nlet cursor = null;\nlet query = '';\nlet trendRange = '7d';\nlet customSince = '';\nlet customUntil = '';\nlet latestOverview = null;\nlet latestTelemetry = null;\nlet latestReleases = [];\nlet latestIssues = [];\nlet latestFeedbackPayload = null;\nlet listeningRange = '7d';\nlet listeningCustomSince = '';\nlet listeningCustomUntil = '';\nlet latestListeningPayload = null;\nlet latestPromotePayload = null;\nlet promotePollTimer = null;\nlet pendingSelectBetaId = '';\nconst PROMOTE_STEP_LABELS = [\n  ['queued', '1. 等待确认'],\n  ['verifying_apk', '2. 校验 APK'],\n  ['uploading_cnb', '3. 上传 CNB'],\n  ['uploading_github', '4. 上传 GitHub'],\n  ['verifying_nodes', '5. 校验下载节点'],\n  ['publishing_policy', '6. 签发正式策略'],\n  ['syncing_static', '7. 同步静态节点']\n];\n\nfunction formatReleaseStatusZh(rel) {\n  if (!rel) return '暂无记录';\n  const s = rel.status;\n  if (s === 'draft') return '待上传';\n  if (s === 'candidate') return '待校验';\n  if (s === 'testing_passed') return '待审核';\n  if (s === 'approved') return '待发布（已审核）';\n  if (s === 'published') return rel.channel === 'testing' ? '测试版已发布' : '正式版已发布';\n  if (s === 'paused') return '已暂停';\n  if (s === 'withdrawn') return '已撤回';\n  if (s === 'failed') return '发布失败';\n  return '待审核';\n}\n\nfunction nodeBadgeClass(stateCode) {\n  if (stateCode === 'healthy') return 'badge badge-ok';\n  if (stateCode === 'abnormal') return 'badge badge-danger';\n  if (stateCode === 'stale') return 'badge badge-warn';\n  return 'badge';\n}\n\nfunction el(tag, text, parent, cls) {\n  const n = document.createElement(tag);\n  if (cls) n.className = cls;\n  if (text !== undefined && text !== null) n.textContent = String(text);\n  if (parent) parent.append(n);\n  if (tag === 'td' && parent) {\n    const heading = parent.closest('table')?.tHead?.rows[0]?.cells[n.cellIndex];\n    if (heading) n.dataset.label = heading.textContent;\n  }\n  if (tag === 'strong' && parent?.classList.contains('kpi-card') && /^暂无|^等待/.test(n.textContent)) n.classList.add('unavailable');\n  return n;\n}\n\nfunction svgEl(tag, attrs = {}, parent = null) {\n  const n = document.createElementNS(SVG_NS, tag);\n  for (const [k, v] of Object.entries(attrs)) {\n    n.setAttribute(k, String(v));\n  }\n  if (parent) parent.append(n);\n  return n;\n}\n\nfunction fillSelect(select, map, includeAll) {\n  select.replaceChildren();\n  if (includeAll) el('option', '全部', select).value = '';\n  for (const [k, v] of Object.entries(map)) {\n    el('option', v, select).value = k;\n  }\n}\n\nfillSelect(document.querySelector('[name=type]'), TYPES, true);\nfillSelect(document.querySelector('[name=status]'), STATUSES, true);\ndocument.querySelector('[name=type]').options[0].text = '全部类型';\ndocument.querySelector('[name=status]').options[0].text = '全部状态';\n$('toggle-filters').onclick = () => {\n  const fields = $('advanced-filters');\n  fields.hidden = !fields.hidden;\n  $('toggle-filters').setAttribute('aria-expanded', String(!fields.hidden));\n};\n$('reset-filters').onclick = () => {\n  $('filters').reset();\n  $('filters').requestSubmit();\n};\nfunction filterLoadedLogs() {\n  const term = $('log-search').value.trim().toLowerCase();\n  const rows = $('logs-list').querySelectorAll('article');\n  let matched = 0;\n  for (const row of rows) {\n    row.hidden = !!term && !row.textContent.toLowerCase().includes(term);\n    if (!row.hidden) matched++;\n  }\n  $('log-search-empty').hidden = !rows.length || matched > 0;\n}\n$('log-search').oninput = filterLoadedLogs;\n\nfunction showMessage(text, tone = 'info') {\n  const box = $('message');\n  if (!text) { box.hidden = true; box.textContent = ''; return; }\n  box.dataset.tone = tone;\n  box.textContent = text;\n  box.hidden = false;\n}\n\nfunction guarded(fn) {\n  return async e => {\n    e?.preventDefault();\n    const control = e?.submitter || (e?.currentTarget?.tagName === 'BUTTON' ? e.currentTarget : null);\n    control?.setAttribute('aria-busy', 'true');\n    try { await fn(e); }\n    catch (err) { showMessage(err?.message || '操作失败', 'error'); }\n    finally { control?.removeAttribute('aria-busy'); }\n  };\n}\n\nfunction randomNonce() {\n  const arr = new Uint8Array(18);\n  crypto.getRandomValues(arr);\n  return Array.from(arr).map(b => b.toString(16).padStart(2, '0')).join('');\n}\n\nfunction fmtBytes(bytes) {\n  if (!bytes || bytes <= 0) return '0 B';\n  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(2) + ' MB';\n  if (bytes >= 1024) return (bytes / 1024).toFixed(1) + ' KB';\n  return bytes + ' B';\n}\n\nfunction fmtTime(ms) {\n  if (!ms) return '暂无记录';\n  return new Date(ms).toLocaleString('zh-CN', { hour12: false });\n}\n\nfunction fmtPct(val, emptyText = '暂无足够数据') {\n  if (val === null || val === undefined || Number.isNaN(Number(val))) return emptyText;\n  return Number(val).toFixed(1) + '%';\n}\n\nasync function api(path, options = {}) {\n  const ctrl = new AbortController();\n  const timeoutMs = Number(options.timeoutMs || 12000);\n  const timer = setTimeout(() => ctrl.abort(), timeoutMs);\n  try {\n    const r = await fetch('/api/admin/' + path, {\n      ...options,\n      signal: ctrl.signal,\n      headers: { 'Content-Type': 'application/json', ...((options.method && options.method !== 'GET' && path !== 'login' && path !== 'logout') ? {'X-Tingyu-Product':'android'} : {}), ...(options.headers || {}) }\n    });\n    if (!r.ok) {\n      let detail;\n      try { detail = await r.json(); } catch {}\n      const code = detail?.error || '';\n      if (code === 'invalid_purchase_group' && detail.group) {\n        const title = shopProducts.find(product => product.group === detail.group)?.title || detail.group;\n        throw Error(title + (detail.field === 'afdianUrl' ? '：请输入爱发电商品链接（支持 afdian.com 与 ifdian.net）。' : '：请检查购买状态。'));\n      }\n      if (r.status === 401) throw Error('登录已过期或凭据无效，请重新登录');\n      if (code === 'publish_signing_not_configured') throw Error('云端尚未配置独立发布签名密钥，远程正式发布暂不可用');\n      if (code === 'publish_secret_invalid') throw Error('独立发布确认密钥验证失败');\n      if (code === 'local_apk_verification_required') throw Error('最终 APK 发布需本机验签 CLI，请完成实际安装包核验后发布');\n      if (code === 'candidate_not_approved') throw Error('候选版本尚未完成审核确认，禁止直接发布');\n      if (code === 'approval_digest_mismatch_reapproval_required') throw Error('候选内容在审核后发生变更，请重新审核确认');\n      if (code === 'download_nodes_unreachable_abort_publish') throw Error('远程安装包下载校验未通过，已自动中止正式发布以保护线上用户');\n      throw Error('请求失败 (' + r.status + (code ? ': ' + code : '') + ')');\n    }\n    return await r.json();\n  } catch (err) {\n    if (err && err.name === 'AbortError') throw Error('请求超时，请检查网络或稍后重试');\n    throw err;\n  } finally {\n    clearTimeout(timer);\n  }\n}\n\nfunction switchView(view, options = {}) {\n  if(view==='stageWorkshop'&&!unifiedController?.canStageWorkshop())view='overview';\n  const mode = unifiedController?.plan(view, options.scoped, options.returnView, options.historyMode) || 'legacy';\n  document.body.dataset.operationProduct = (mode === 'legacy' || mode === 'mixed') ? 'android' : mode === 'drive-scoped' ? 'drive' : '';\n  if(mode !== 'legacy' && mode !== 'mixed') $('module-status-bar').hidden=true;\n  const navView = options.returnView || view;\n  // 'feedback' 复用 #view-overview 中的可筛选工单卡片，其余区域在 'feedback' 视图下自动隐藏\n  currentView = view;\n  $('page-title').textContent = VIEW_TITLES[view] || '工作台';\n  $('nav-current').textContent = $('page-title').textContent;\n  for (const btn of document.querySelectorAll('.nav-item')) {\n    const selected = btn.dataset.view === navView;\n    btn.classList.toggle('active', selected);\n    if (selected) {\n      btn.setAttribute('aria-current', 'page');\n      $('nav-parent').textContent = btn.closest('.nav-group').querySelector('.nav-group-label').textContent;\n    } else btn.removeAttribute('aria-current');\n  }\n  window.scrollTo(0, 0);\n  const legacyPaneId = view === 'feedback' ? 'view-overview' : 'view-' + view;\n  const activePaneId = mode === 'legacy' || mode === 'mixed' ? legacyPaneId : 'view-unified';\n  for (const pane of document.querySelectorAll('.view-pane')) {\n    pane.hidden = pane.id !== activePaneId && !(mode === 'mixed' && pane.id === 'view-unified');\n  }\n  if(mode==='mixed'){const pane=$(legacyPaneId);if(pane){const label=document.createElement('h2');label.textContent='听屿 Android';label.className='mixed-product-heading';label.dataset.mixedProductLabel='android';pane.prepend(label);}}\n  const isFeedbackOnly = view === 'feedback';\n  $('overview-zone-ops').hidden = isFeedbackOnly;\n  $('overview-zone-trends').hidden = isFeedbackOnly;\n  $('overview-releases').hidden = isFeedbackOnly;\n  $('stats').hidden = isFeedbackOnly;\n  $('feedback-section-title').textContent = isFeedbackOnly ? '全部用户反馈与多维筛选' : '用户反馈摘要与近期反馈预览（最新 3 条）';\n  if (mode === 'legacy' || mode === 'mixed') {\n    if (latestFeedbackPayload && view==='feedback') renderFeedbackItems(latestFeedbackPayload);\n    if ($('dashboard') && !$('dashboard').hidden) void loadViewModules(view, Boolean(options.force));\n  }\n  if(mode !== 'legacy' && $('dashboard') && !$('dashboard').hidden) void unifiedController.mount(Boolean(options.force));\n\n  let matchedGroup = 'workbench';\n  for (const [g, list] of Object.entries(MOBILE_GROUPS)) {\n    if (list.includes(navView)) { matchedGroup = g; break; }\n  }\n  for (const mbtn of document.querySelectorAll('.mnav-btn')) {\n    mbtn.classList.toggle('active', mbtn.dataset.mgroup === matchedGroup);\n  }\n  const sub = $('mobile-subtabs');\n  sub.replaceChildren();\n  for (const subView of MOBILE_GROUPS[matchedGroup]) {\n    if (['devices','activationOps'].includes(subView) && !unifiedOwner) continue;\n    if(subView==='stageWorkshop'&&!unifiedController?.canStageWorkshop())continue;\n    const pill = el('button', VIEW_TITLES[subView], sub, 'subtab-pill' + (subView === navView ? ' active' : ''));\n    pill.type = 'button';\n    pill.setAttribute('role','tab');\n    pill.setAttribute('aria-selected', String(subView === navView));\n    if (subView === navView) requestAnimationFrame(() => {\n      sub.scrollLeft = pill.offsetLeft - sub.offsetLeft - (sub.clientWidth - pill.offsetWidth) / 2;\n    });\n    pill.onclick = () => switchView(subView);\n  }\n}\n\nwindow.addEventListener('popstate',()=>unifiedController?.restoreHistory(false));\nfor (const btn of document.querySelectorAll('.nav-item')) {\n  btn.onclick = () => switchView(btn.dataset.view);\n}\nfor (const mbtn of document.querySelectorAll('.mnav-btn')) {\n  mbtn.onclick = () => {\n    const list = MOBILE_GROUPS[mbtn.dataset.mgroup] || ['overview'];\n    switchView(list[0]);\n  };\n}\n$('btn-goto-operations').onclick = () => switchView('operations');\nif ($('btn-overview-listening-detail')) {\n  $('btn-overview-listening-detail').onclick = () => {\n    switchView('operations');\n    setTimeout(() => $('ops-listening-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);\n  };\n}\n$('btn-goto-issues').onclick = () => switchView('issues');\n$('btn-goto-logs').onclick = () => switchView('logs');\n\n// 时间范围选择器联动\nfor (const pill of document.querySelectorAll('.range-pill')) {\n  pill.onclick = guarded(async () => {\n    const nextRange = pill.dataset.range;\n    for (const p of document.querySelectorAll('.range-pill')) {\n      p.classList.toggle('active', p === pill);\n    }\n    if (nextRange === 'custom') {\n      $('custom-range-row').hidden = false;\n      return;\n    }\n    $('custom-range-row').hidden = true;\n    trendRange = nextRange;\n    await loadTelemetryOnly();\n  });\n}\n$('btn-apply-range').onclick = guarded(async () => {\n  customSince = $('range-since').value;\n  customUntil = $('range-until').value;\n  if (!customSince || !customUntil) throw Error('请选择完整的起始与结束日期');\n  trendRange = 'custom';\n  await loadTelemetryOnly();\n});\n\n$('theme-mode').onchange = e => {\n  const v = e.target.value;\n  if (v === 'system') delete document.documentElement.dataset.theme;\n  else document.documentElement.dataset.theme = v;\n  try { sessionStorage.setItem('ty_console_theme', v); } catch {}\n};\ntry {\n  const savedTheme = sessionStorage.getItem('ty_console_theme');\n  if (savedTheme === 'light' || savedTheme === 'dark') {\n    $('theme-mode').value = savedTheme;\n    document.documentElement.dataset.theme = savedTheme;\n  }\n} catch {}\n\n$('local-apk-file').onchange = guarded(async e => {\n  const file = e.target.files?.[0];\n  if (!file) return;\n  showMessage('正在浏览器本地计算 APK SHA-256 摘要，请稍候…');\n  const buf = await file.arrayBuffer();\n  const digest = await crypto.subtle.digest('SHA-256', buf);\n  const sha = Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');\n  const form = $('candidate-form');\n  form.elements.apkSizeBytes.value = String(file.size);\n  form.elements.sha256.value = sha;\n  const verMatch = /tingyu-([0-9]+\\.[0-9]+\\.[0-9]+)-release\\.apk/i.exec(file.name);\n  if (verMatch && !form.elements.versionName.value) {\n    form.elements.versionName.value = verMatch[1];\n    form.elements.cnbTag.value = 'v' + verMatch[1];\n  }\n  showMessage('已读取本地 APK：大小 ' + fmtBytes(file.size) + '，SHA-256 为 ' + sha.slice(0, 16) + '…');\n});\n\nfunction buildLineChartSvg(container, seriesList, emptyText) {\n  const w = 480, h = 156, padL = 34, padR = 14, padT = 14, padB = 26;\n  const innerW = w - padL - padR;\n  const innerH = h - padT - padB;\n  const primary = seriesList[0]?.points || [];\n  if (!primary.length) {\n    el('p', emptyText, container, 'muted');\n    return;\n  }\n  let maxVal = 1;\n  for (const s of seriesList) {\n    for (const pt of s.points) {\n      if (pt.y !== null && pt.y > maxVal) maxVal = pt.y;\n    }\n  }\n  const svg = svgEl('svg', { viewBox: `0 0 ${w} ${h}`, class: 'svg-chart', role: 'img' }, container);\n  const divisions = Math.min(3, Math.max(1, Math.ceil(maxVal)));\n  for (let i = 0; i <= divisions; i++) {\n    const gy = padT + innerH * i / divisions;\n    svgEl('line', { x1: padL, y1: gy, x2: w - padR, y2: gy, stroke: 'var(--line)', 'stroke-dasharray': i === divisions ? '' : '3 3', 'stroke-width': 1 }, svg);\n    const tickVal = Math.round(maxVal * (1 - i / divisions));\n    const lbl = svgEl('text', { x: padL - 6, y: gy + 4, 'text-anchor': 'end', fill: 'var(--muted)', 'font-size': 10 }, svg);\n    lbl.textContent = String(tickVal);\n  }\n\n  for (const s of seriesList) {\n    const valid = s.points.map((pt, idx) => ({ ...pt, idx })).filter(pt => pt.y !== null);\n    if (!valid.length) continue;\n    const xAt = idx => primary.length === 1 ? padL + innerW / 2 : padL + (idx / (primary.length - 1)) * innerW;\n    const yAt = val => padT + innerH - (val / maxVal) * innerH;\n\n    if (valid.length >= 2 && s.area) {\n      const areaPts = [\n        `${xAt(valid[0].idx)},${padT + innerH}`,\n        ...valid.map(p => `${xAt(p.idx)},${yAt(p.y)}`),\n        `${xAt(valid[valid.length - 1].idx)},${padT + innerH}`\n      ].join(' ');\n      svgEl('polygon', { points: areaPts, fill: s.color, opacity: '0.12' }, svg);\n    }\n    if (valid.length >= 2) {\n      const linePts = valid.map(p => `${xAt(p.idx)},${yAt(p.y)}`).join(' ');\n      svgEl('polyline', { points: linePts, fill: 'none', stroke: s.color, 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, svg);\n    }\n    for (const p of valid) {\n      svgEl('circle', { cx: xAt(p.idx), cy: yAt(p.y), r: 3.4, fill: s.color }, svg);\n    }\n  }\n\n  const labelIdx = primary.length <= 5\n    ? primary.map((_, idx) => idx)\n    : [0, Math.floor((primary.length - 1) / 2), primary.length - 1];\n  for (const idx of [...new Set(labelIdx)]) {\n    const x = primary.length === 1 ? padL + innerW / 2 : padL + (idx / (primary.length - 1)) * innerW;\n    const t = svgEl('text', { x, y: h - 6, 'text-anchor': 'middle', fill: 'var(--muted)', 'font-size': 10 }, svg);\n    t.textContent = String(primary[idx].x || '').slice(5);\n  }\n}\n\nfunction buildDonutChartSvg(container, items) {\n  const wrap = el('div', undefined, container, 'donut-layout');\n  const svg = svgEl('svg', { viewBox: '0 0 120 120', class: 'donut-svg', role: 'img' }, wrap);\n  const cx = 60, cy = 60, r = 42, circ = 2 * Math.PI * r;\n  const palette = ['var(--accent)', 'var(--accent-2)', '#6C8EAD', '#C98A2C', '#7C6A96', '#4E9DA6'];\n  svgEl('circle', { cx, cy, r, fill: 'none', stroke: 'var(--line)', 'stroke-width': 16 }, svg);\n\n  const total = items.reduce((s, x) => s + Number(x.value || 0), 0);\n  const legend = el('div', undefined, wrap, 'stack-list');\n  legend.style.flex = '1';\n  legend.style.gap = '4px';\n\n  if (total <= 0) {\n    const center = svgEl('text', { x: cx, y: cy + 4, 'text-anchor': 'middle', fill: 'var(--muted)', 'font-size': 11 }, svg);\n    center.textContent = '暂无样本';\n    el('p', '等待 v1.5.82 及以上客户端开启「匿名使用统计」后自动生成版本占比。', legend, 'muted');\n    return;\n  }\n\n  let offset = 0;\n  items.slice(0, 6).forEach((it, idx) => {\n    const frac = Number(it.value || 0) / total;\n    const dash = frac * circ;\n    const color = palette[idx % palette.length];\n    svgEl('circle', {\n      cx, cy, r,\n      fill: 'none',\n      stroke: color,\n      'stroke-width': 16,\n      'stroke-dasharray': `${dash} ${circ - dash}`,\n      'stroke-dashoffset': String(-offset),\n      transform: `rotate(-90 ${cx} ${cy})`\n    }, svg);\n    offset += dash;\n\n    const row = el('div', undefined, legend, 'muted');\n    const dot = el('span', '', row, 'legend-dot');\n    dot.style.background = color;\n    row.append(document.createTextNode(`${it.label} · ${it.value} 台 (${(frac * 100).toFixed(1)}%)`));\n  });\n\n  const centerNum = svgEl('text', { x: cx, y: cy - 2, 'text-anchor': 'middle', fill: 'var(--fg)', 'font-size': 14, 'font-weight': '700' }, svg);\n  centerNum.textContent = String(total);\n  const centerSub = svgEl('text', { x: cx, y: cy + 13, 'text-anchor': 'middle', fill: 'var(--muted)', 'font-size': 9.5 }, svg);\n  centerSub.textContent = '30日活跃设备';\n}\n\nfunction renderHorizontalBars(container, rows, emptyText, altColor = false) {\n  if (!rows?.length) {\n    el('p', emptyText, container, 'muted');\n    return;\n  }\n  const maxVal = Math.max(1, ...rows.map(r => Number(r.devices ?? r.value ?? 0)));\n  const list = el('div', undefined, container, 'bar-list');\n  for (const r of rows.slice(0, 5)) {\n    const val = Number(r.devices ?? r.value ?? 0);\n    const item = el('div', undefined, list, 'bar-row');\n    const top = el('div', undefined, item, 'row-top');\n    el('span', r.label, top);\n    el('span', `${val}`, top, 'muted');\n    const track = el('div', undefined, item, 'bar-track');\n    const fill = el('div', undefined, track, 'bar-fill' + (altColor ? ' bar-fill-alt' : ''));\n    fill.style.width = `${Math.max(4, Math.round((val / maxVal) * 100))}%`;\n  }\n}\n\nfunction renderDownloadsTable(container, downloads, maxRows = 12) {\n  container.replaceChildren();\n  const versions = (downloads?.versions || []).slice(0, maxRows);\n  if (!versions.length) {\n    el('p', '暂无版本下载统计记录。可点击「同步官方下载计数」拉取最新 Release 附件统计。', container, 'muted');\n    return;\n  }\n  const scroll = el('div', undefined, container, 'table-scroll');\n  const tbl = el('table', undefined, scroll, 'data-table');\n  const thead = el('thead', undefined, tbl);\n  const hr = el('tr', undefined, thead);\n  for (const h of ['版本号', '版本类型', 'APK 安装包附件', 'GitHub 官方下载', 'CNB 官方下载', '应用内更新完成', '已知累计下载']) {\n    el('th', h, hr);\n  }\n  const tbody = el('tbody', undefined, tbl);\n  for (const v of versions) {\n    const tr = el('tr', undefined, tbody);\n    el('td', 'v' + v.versionName + (v.versionCode ? ` (${v.versionCode})` : ''), tr);\n    const chTd = el('td', undefined, tr);\n    el('span', CHANNEL_ZH[v.channel] || '正式版本', chTd, 'badge');\n    el('td', v.assetName || '-', tr, 'muted');\n    el('td', v.githubDownloads === null || v.githubDownloads === undefined ? '暂无统计数据' : String(v.githubDownloads), tr);\n    const cnbTd = el('td', undefined, tr);\n    if (v.cnbDownloads === null || v.cnbDownloads === undefined) {\n      el('span', '暂无统计数据', cnbTd, 'muted');\n    } else {\n      cnbTd.textContent = String(v.cnbDownloads);\n    }\n    const inAppSum = Number(v.inAppCnbDownloads || 0) + Number(v.inAppGithubDownloads || 0);\n    el('td', inAppSum > 0 ? `${inAppSum} (CNB ${v.inAppCnbDownloads || 0} / GH ${v.inAppGithubDownloads || 0})` : '0', tr);\n    const totalTd = el('td', undefined, tr);\n    el('strong', String(v.totalDownloads ?? 0), totalTd);\n  }\n}\n\nfunction renderTelemetrySections(tel) {\n  latestTelemetry = tel;\n  const k = tel?.kpis || {};\n  const meta = tel?.coverageMeta || {};\n  const dl = tel?.downloads || {};\n  const winMin = meta.activeWindowMinutes || 15;\n\n  $('overview-ops-note').textContent = meta.scopeNote || '自 v1.5.83 起匿名使用统计默认开启（支持随时关闭）；下载次数来自官方 Release 附件统计。';\n\n  // 第一区域：核心 6 张运营数据卡片\n  const opsKpiBox = $('overview-ops-kpis');\n  opsKpiBox.replaceChildren();\n  const top6 = [\n    [`近${winMin}分钟活跃设备`, String(k.activeRecentDevices ?? 0), '近期有效心跳 · 匿名估算'],\n    ['今日活跃设备', String(k.dauToday ?? 0), `昨日活跃 ${k.dauYesterday ?? 0} 台`],\n    ['今日新增设备', String(k.newToday ?? 0), `昨日新增 ${k.newYesterday ?? 0} 台`],\n    ['累计观测设备', String(k.totalObservedDevices ?? 0), '开启统计的安装 ID 去重'],\n    ['累计下载次数', String(dl.totalCumulativeDownloads ?? 0), `GitHub 官方 ${dl.githubOfficialTotalDownloads ?? 0} 次 · CNB ${dl.cnbOfficialTotalDownloads === null ? '暂无官方计数' : dl.cnbOfficialTotalDownloads}`],\n    [\n      '最新正式版本使用率',\n      k.latestStableSharePercent !== null && k.latestStableSharePercent !== undefined ? (k.latestStableSharePercent + '%') : '暂无活跃样本',\n      k.latestStableVersionName ? `正式版 v${k.latestStableVersionName} 活跃占比` : '等待正式版活跃样本'\n    ],\n  ];\n  for (const [title, val, sub] of top6) {\n    const c = el('div', undefined, opsKpiBox, 'card kpi-card');\n    el('span', title, c, 'muted');\n    el('strong', val, c);\n    el('span', sub, c, 'kpi-sub');\n  }\n\n  // 第二区域：2x2 趋势与分布图表\n  const chartsGrid = $('overview-charts-grid');\n  chartsGrid.replaceChildren();\n\n  // 图1：活跃与新增趋势折线图\n  const c1 = el('div', undefined, chartsGrid, 'sub-card');\n  const c1Head = el('div', undefined, c1, 'row-top');\n  el('strong', '活跃与新增设备趋势', c1Head);\n  const leg1 = el('div', undefined, c1Head, 'chart-legend');\n  const d1 = el('span', '', leg1, 'legend-dot'); d1.style.background = 'var(--accent)'; leg1.append(document.createTextNode('日活跃 '));\n  const d2 = el('span', '', leg1, 'legend-dot'); d2.style.background = 'var(--accent-2)'; leg1.append(document.createTextNode('日新增'));\n  const activePts = (tel?.trends?.dailyActiveAndNew || []);\n  buildLineChartSvg(\n    c1,\n    [\n      { color: 'var(--accent)', area: true, points: activePts.map(r => ({ x: r.day, y: Number(r.dau || 0) })) },\n      { color: 'var(--accent-2)', area: false, points: activePts.map(r => ({ x: r.day, y: Number(r.newDevices || 0) })) },\n    ],\n    '当前选定时间窗口暂无已上报的匿名活跃设备记录（不伪造启用前历史数据）。'\n  );\n  el('p', meta.startedDay ? `统计生效起点：${meta.startedDay}（此前日期无历史采集，不补造数据）` : '尚未收到首台开启「匿名使用统计」的客户端心跳上报。', c1, 'muted');\n\n  // 图2：官方下载快照趋势与节点占比对比\n  const c2 = el('div', undefined, chartsGrid, 'sub-card');\n  const c2Head = el('div', undefined, c2, 'row-top');\n  el('strong', '安装包下载趋势与节点对比', c2Head);\n  el('span', dl.todayNewDownloads === null || dl.todayNewDownloads === undefined ? '今日增量：首日建立快照基线中' : `今日新增下载：${dl.todayNewDownloads}`, c2Head, 'badge');\n  const dlPts = (dl.dailyTrend || []);\n  buildLineChartSvg(\n    c2,\n    [{ color: 'var(--accent)', area: true, points: dlPts.map(r => ({ x: r.day, y: Number(r.cumulativeDownloads || 0) })) }],\n    '每日下载快照将在首次同步官方 Release 后自动生成趋势点。'\n  );\n  const nodeCompare = el('div', undefined, c2, 'bar-list');\n  const ghCount = Number(dl.githubOfficialTotalDownloads || 0);\n  const inAppCnb = Number(dl.inAppNodeDownloads?.cnbPrimary || 0);\n  const inAppGh = Number(dl.inAppNodeDownloads?.githubBackup || 0);\n  const rRow1 = el('div', undefined, nodeCompare, 'row-top muted');\n  el('span', `GitHub 官方 Release 累计：${ghCount} 次`, rRow1);\n  el('span', `CNB 官方 Release 统计：${dl.cnbOfficialTotalDownloads === null || dl.cnbOfficialTotalDownloads === undefined ? '暂无统计数据' : (dl.cnbOfficialTotalDownloads + ' 次')}`, rRow1);\n  const rRow2 = el('div', undefined, nodeCompare, 'row-top muted');\n  el('span', `软件内更新节点实测完成：CNB 国内节点 ${inAppCnb} 次 · GitHub 备用节点 ${inAppGh} 次`, rRow2);\n  if (dl.cnbStatusNote) el('p', dl.cnbStatusNote, c2, 'muted');\n\n  // 图3：各版本活跃占比环形图\n  const c3 = el('div', undefined, chartsGrid, 'sub-card');\n  el('strong', '各版本活跃设备占比（近30日）', c3);\n  const verItems = (tel?.distributions?.byVersion || []).map(v => ({\n    label: `v${v.versionName} (${v.channel === 'testing' ? '测试' : '正式'})`,\n    value: v.devices\n  }));\n  buildDonutChartSvg(c3, verItems);\n\n  // 图4：Android 系统与设备型号分布\n  const c4 = el('div', undefined, chartsGrid, 'sub-card');\n  el('strong', 'Android 系统版本与机型分布（近30日）', c4);\n  const sysSplit = el('div', undefined, c4, 'split-grid');\n  sysSplit.style.gridTemplateColumns = 'repeat(auto-fit, minmax(170px, 1fr))';\n  const sysCol = el('div', undefined, sysSplit);\n  el('p', 'Android 系统版本', sysCol, 'muted');\n  renderHorizontalBars(sysCol, tel?.distributions?.byAndroidVersion || [], '暂无系统版本样本', false);\n  const modCol = el('div', undefined, sysSplit);\n  el('p', '设备型号前五', modCol, 'muted');\n  renderHorizontalBars(modCol, tel?.distributions?.byDeviceModel || [], '暂无设备型号样本', true);\n\n  // 总览下方各版本下载次数简表\n  const dlWrap = $('overview-downloads-table-wrap');\n  dlWrap.replaceChildren();\n  const dlHead = el('div', undefined, dlWrap, 'row-top');\n  el('h3', '各版本官方 APK 下载次数统计（前 8 个版本）', dlHead);\n  el('span', `正式版下载 ${dl.stableDownloads ?? 0} 次 · 测试版下载 ${dl.testingDownloads ?? 0} 次 · 最近同步 ${fmtTime(dl.lastSyncedAt)}`, dlHead, 'muted');\n  const dlTableMount = el('div', undefined, dlWrap);\n  renderDownloadsTable(dlTableMount, dl, 8);\n\n  // 渲染独立一级导航「运营统计」视图\n  renderDedicatedOperationsView(tel);\n}\n\nfunction renderDedicatedOperationsView(tel) {\n  const k = tel?.kpis || {};\n  const meta = tel?.coverageMeta || {};\n  const ret = tel?.retention || {};\n  const funnel = tel?.updateFunnel || {};\n  const dl = tel?.downloads || {};\n  const winMin = meta.activeWindowMinutes || 15;\n\n  $('ops-scope-banner').textContent = (meta.scopeNote || '') + ' 同时明确区分：Release 附件下载次数 ≠ 实际安装人数 ≠ 独立活跃用户数。';\n\n  const fullBox = $('ops-full-kpis');\n  fullBox.replaceChildren();\n  const latestMau = tel?.trends?.monthlyActive?.length\n    ? tel.trends.monthlyActive[tel.trends.monthlyActive.length - 1].mau\n    : k.active30d ?? 0;\n  const cards = [\n    [`近${winMin}分钟活跃`, String(k.activeRecentDevices ?? 0), '近期有效心跳设备'],\n    ['今日活跃 (DAU)', String(k.dauToday ?? 0), `昨日活跃 ${k.dauYesterday ?? 0} 台`],\n    ['近7日活跃设备', String(k.active7d ?? 0), '7日内去重匿名安装 ID'],\n    ['近30日活跃 / MAU', `${k.active30d ?? 0} / ${latestMau}`, '近30日滚动 / 当月自然月'],\n    ['今日新增设备', String(k.newToday ?? 0), `昨日新增 ${k.newYesterday ?? 0} 台`],\n    ['次日留存率', fmtPct(ret.day1?.ratePercent, '暂无足够数据'), ret.day1?.cohortDay ? `样本日 ${ret.day1.cohortDay} (${ret.day1.retained}/${ret.day1.cohortSize})` : '需满完整次日观察窗口'],\n    ['7日留存率', fmtPct(ret.day7?.ratePercent, '暂无足够数据'), ret.day7?.cohortDay ? `样本日 ${ret.day7.cohortDay} (${ret.day7.retained}/${ret.day7.cohortSize})` : '需满完整7日观察窗口'],\n    ['测试版本使用占比', fmtPct(k.testingSharePercent, '暂无活跃样本'), 'testing 通道近30日占比'],\n  ];\n  for (const [title, val, sub] of cards) {\n    const c = el('div', undefined, fullBox, 'sub-card kpi-card');\n    el('span', title, c, 'muted');\n    el('strong', val, c);\n    el('span', sub, c, 'kpi-sub');\n  }\n\n  // 更新效果与节点实测分流\n  const fmBox = $('ops-funnel-and-mirrors');\n  fmBox.replaceChildren();\n  const fCard = el('div', undefined, fmBox, 'card');\n  el('h2', '软件内更新全链路漏斗（选定时间窗口）', fCard);\n  const fRows = [\n    ['发起更新下载次数', String(funnel.downloadStarted ?? 0)],\n    ['安装包下载成功次数', `${funnel.downloadSucceeded ?? 0}（成功率：${fmtPct(funnel.downloadSuccessRatePercent, '暂无下载记录')}）`],\n    ['安装包下载失败次数', `${funnel.downloadFailed ?? 0}（失败率：${fmtPct(funnel.downloadFailureRatePercent, '暂无下载记录')}）`],\n    ['SHA-256 / 签名校验失败次数', String(funnel.verifyFailed ?? 0)],\n    ['覆盖升级后新版首次启动确认', `${funnel.installConfirmed ?? 0} 台`],\n    ['最新正式版活跃覆盖率', fmtPct(funnel.newVersionCoveragePercent, '暂无活跃样本')],\n  ];\n  for (const [lbl, v] of fRows) {\n    const r = el('div', undefined, fCard, 'row-item');\n    const top = el('div', undefined, r, 'row-top');\n    el('span', lbl, top);\n    el('strong', v, top);\n  }\n  if (funnel.installConfirmNote) el('p', funnel.installConfirmNote, fCard, 'muted');\n\n  const mCard = el('div', undefined, fmBox, 'card');\n  el('h2', '客户端下载节点实测使用明细', mCard);\n  const mirrors = funnel.byMirror || [];\n  if (!mirrors.length) {\n    el('p', '选定时间范围内暂无客户端上报的软件内更新节点事件。', mCard, 'muted');\n  } else {\n    for (const m of mirrors) {\n      const r = el('div', undefined, mCard, 'row-item');\n      const top = el('div', undefined, r, 'row-top');\n      const mName = m.mirrorId === 'cnb-primary' ? 'CNB 国内主节点' : m.mirrorId === 'github-backup' ? 'GitHub 备用节点' : m.mirrorId;\n      el('strong', mName, top);\n      const term = (m.succeeded || 0) + (m.failed || 0);\n      el('span', term > 0 ? `成功率 ${((m.succeeded / term) * 100).toFixed(1)}%` : '下载进行中', top, 'badge');\n      el('p', `发起 ${m.started || 0} 次 · 成功 ${m.succeeded || 0} 次 · 失败 ${m.failed || 0} 次`, r, 'muted');\n    }\n  }\n\n  // 全量版本下载统计表\n  renderDownloadsTable($('ops-downloads-detail'), dl, 40);\n\n  // 版本健康交叉矩阵\n  const vhBox = $('ops-version-health');\n  vhBox.replaceChildren();\n  const matrix = tel?.versionHealthMatrix || [];\n  if (!matrix.length) {\n    el('p', '暂无版本健康对照记录。', vhBox, 'muted');\n  } else {\n    const scroll = el('div', undefined, vhBox, 'table-scroll');\n    const tbl = el('table', undefined, scroll, 'data-table');\n    const thead = el('thead', undefined, tbl);\n    const hr = el('tr', undefined, thead);\n    for (const h of ['版本号', '已观测活跃设备', '反馈总数', '闪退反馈', '播放/卡顿反馈', '已修复项', '待处理项']) {\n      el('th', h, hr);\n    }\n    const tbody = el('tbody', undefined, tbl);\n    for (const row of matrix) {\n      const tr = el('tr', undefined, tbody);\n      el('td', 'v' + row.versionName, tr);\n      el('td', row.observedActiveDevices === null ? '未覆盖/0' : `${row.observedActiveDevices} 台`, tr, 'muted');\n      el('td', String(row.totalFeedback || 0), tr);\n      el('td', String(row.crashFeedback || 0), tr, row.crashFeedback > 0 ? 'badge-danger' : '');\n      el('td', String(row.playbackFeedback || 0), tr);\n      el('td', String(row.resolvedItems || 0), tr);\n      el('td', String(row.openItems || 0), tr);\n    }\n  }\n\n  // 免费额度与降频保护卡\n  const qCard = $('ops-quota-card');\n  qCard.replaceChildren();\n  el('h2', 'Cloudflare 免费额度预算与统计保护控制', qCard);\n  const used = Number(meta.dailyWritesUsed || 0);\n  const budget = Math.max(1, Number(meta.dailyWriteBudget || 40000));\n  const modeZh = meta.throttleMode === 'disabled_by_admin'\n    ? '管理员已关闭接收'\n    : meta.throttleMode === 'paused_quota_guard'\n      ? '已触发 90% 预算熔断暂停'\n      : meta.throttleMode === 'throttled_quota_guard'\n        ? '已触发 70% 预算自动降频（30分钟/次）'\n        : '正常运行（低频心跳去重）';\n  const qTop = el('div', undefined, qCard, 'row-top');\n  el('span', `今日统计 D1 写入用量：${used} / ${budget} 次（保留充足额度给软件内更新与用户反馈）`, qTop);\n  el('span', modeZh, qTop, meta.throttleMode === 'normal' ? 'badge badge-ok' : 'badge badge-warn');\n  const track = el('div', undefined, qCard, 'bar-track');\n  track.style.marginTop = '8px';\n  const fill = el('div', undefined, track, 'bar-fill');\n  fill.style.width = `${Math.min(100, Math.max(2, Math.round((used / budget) * 100)))}%`;\n\n  if (role === 'admin') {\n    const form = el('form', undefined, qCard, 'form-grid');\n    const l1 = el('label', '云端匿名统计接收开关', form);\n    const selEn = el('select', undefined, l1);\n    el('option', '开启接收（默认）', selEn).value = 'true';\n    el('option', '暂停接收一切统计上报', selEn).value = 'false';\n    selEn.value = String(meta.telemetryEnabled !== false);\n\n    const l2 = el('label', '客户端心跳上报周期（秒，300~7200）', form);\n    const inpSec = el('input', undefined, l2);\n    inpSec.type = 'number'; inpSec.min = '300'; inpSec.max = '7200';\n    inpSec.value = String(meta.baseIntervalSec || 600);\n\n    const l3 = el('label', '每日统计 D1 写入预算上限（1000~90000）', form);\n    const inpBudget = el('input', undefined, l3);\n    inpBudget.type = 'number'; inpBudget.min = '1000'; inpBudget.max = '90000';\n    inpBudget.value = String(budget);\n\n    const btnSave = el('button', '保存统计保护配置', form, 'btn-primary span-full');\n    btnSave.type = 'submit';\n    form.onsubmit = guarded(async () => {\n      await api('telemetry/config', {\n        method: 'PATCH',\n        body: JSON.stringify({\n          telemetryEnabled: selEn.value === 'true',\n          intervalSec: Number(inpSec.value),\n          dailyWriteBudget: Number(inpBudget.value),\n        }),\n      });\n      showMessage('已更新云端统计保护与心跳降频配置');\n      await loadTelemetryOnly(true);\n    });\n  }\n}\n\nfunction renderNodeCard(parent, nodeInfo) {\n  const card = el('div', undefined, parent, 'card');\n  const top = el('div', undefined, card, 'row-top');\n  el('strong', nodeInfo.label || '下载节点', top);\n  const badge = el('span', nodeInfo.stateLabel || '待配置', top, nodeBadgeClass(nodeInfo.stateCode));\n  if (nodeInfo.versionName) {\n    el('p', `关联版本：v${nodeInfo.versionName}（${CHANNEL_ZH[nodeInfo.channel] || nodeInfo.channel}）`, card, 'muted');\n  }\n  const metrics = nodeInfo.lastCheckedAt\n    ? `HTTP ${nodeInfo.httpStatus || '-'} · 耗时 ${nodeInfo.latencyMs || 0} ms · 文件大小 ${fmtBytes(nodeInfo.sizeBytes)} · SHA-256 ${nodeInfo.sha256Verified ? '完整校验通过' : 'Range 字节流校验'}`\n    : '尚未产生探测指标';\n  el('p', metrics, card, 'muted');\n  el('p', `检测说明：${nodeInfo.reason || '-'}`, card);\n  el('p', `最近检测：${fmtTime(nodeInfo.lastCheckedAt)}`, card, 'muted');\n  return { card, badge };\n}\n\nasync function triggerProbeAllNodes(triggerBtn) {\n  if (triggerBtn) {\n    triggerBtn.disabled = true;\n    triggerBtn.textContent = '检测中…';\n  }\n  try {\n    showMessage('正在实时检测 CNB 与 GitHub 下载节点并同步官方下载计数…');\n    await api('nodes/probe-all', { method: 'POST', body: '{}' });\n    await loadAll();\n    showMessage('下载节点实时检测与官方下载计数同步已完成！');\n  } finally {\n    if (triggerBtn) {\n      triggerBtn.disabled = false;\n      triggerBtn.textContent = '立即检测全部下载节点';\n    }\n  }\n}\n\nfunction renderOverview(ov) {\n  latestOverview = ov;\n  const statsBox = $('stats');\n  statsBox.replaceChildren();\n  const fb = ov.feedbackStats || {};\n  const stable = ov.stableRelease;\n  const testingRel = ov.testingRelease;\n  const cand = ov.candidateRelease;\n  const ns = ov.nodeSummary || {};\n\n  // 第三区域内部：用户反馈紧凑 4 卡\n  const fbKpis = [\n    ['待处理反馈', fb.pendingFeedback ?? 0, `今日新增 ${fb.today ?? 0} 条`],\n    ['待修复问题', fb.pendingIssues ?? 0, `高优先级 ${fb.highPriority ?? 0} 项`],\n    ['已解决问题', fb.resolvedIssues ?? 0, '关联版本已修复归档'],\n    ['累计接收反馈', fb.lifetime ?? 0, `当前保留期内 ${fb.total ?? 0} 条`],\n  ];\n  for (const [label, val, sub] of fbKpis) {\n    const c = el('div', undefined, statsBox, 'sub-card kpi-card');\n    el('span', label, c, 'muted');\n    el('strong', val, c);\n    el('span', sub, c, 'kpi-sub');\n  }\n\n  // 第四区域：版本发布及服务状态\n  const relZone = $('overview-releases');\n  relZone.replaceChildren();\n  const zHead = el('div', undefined, relZone, 'zone-header');\n  const zTitleWrap = el('div', undefined, zHead);\n  el('h2', '版本发布及服务状态', zTitleWrap, 'zone-title');\n  el('p', '严格区分线上正式版、内部测试版与待发候选版；下载节点每 30 分钟自动巡检并支持手动即时检测。', zTitleWrap, 'muted');\n  if (role === 'admin') {\n    const probeBtn = el('button', '立即检测全部下载节点', zHead, 'btn-secondary compact-btn');\n    probeBtn.type = 'button';\n    probeBtn.onclick = guarded(() => triggerProbeAllNodes(probeBtn));\n  }\n\n  // 4.1 正式版 / 测试版 / 候选版 三卡清晰并列（彻底消除测试版被显示为候选版英文状态的混淆）\n  const verGrid = el('div', undefined, relZone, 'triple-grid');\n  const stCard = el('div', undefined, verGrid, 'card');\n  const stTop = el('div', undefined, stCard, 'row-top');\n  el('span', '当前正式版本', stTop, 'muted');\n  el('span', stable ? formatReleaseStatusZh(stable) : '待发布', stTop, stable ? 'badge badge-ok' : 'badge');\n  el('strong', stable ? `v${stable.version_name} (Build ${stable.version_code})` : '暂无正式版记录', stCard).style.fontSize = '19px';\n  el('p', stable ? `发布时间：${fmtTime(stable.published_at)} · Commit ${stable.git_commit || '-'}` : '正式稳定通道尚未发布版本', stCard, 'muted');\n\n  const tsCard = el('div', undefined, verGrid, 'card');\n  const tsTop = el('div', undefined, tsCard, 'row-top');\n  el('span', '当前测试版本', tsTop, 'muted');\n  el('span', testingRel ? formatReleaseStatusZh(testingRel) : '暂无记录', tsTop, testingRel ? 'badge' : 'badge');\n  el('strong', testingRel ? `v${testingRel.version_name} (Build ${testingRel.version_code})` : '暂无测试版记录', tsCard).style.fontSize = '19px';\n  el('p', testingRel ? `发布时间：${fmtTime(testingRel.published_at)} · 仅测试通道可见` : '内部测试验证通道暂无已发布记录', tsCard, 'muted');\n\n  const cdCard = el('div', undefined, verGrid, 'card');\n  const cdTop = el('div', undefined, cdCard, 'row-top');\n  el('span', '待发候选版本', cdTop, 'muted');\n  el('span', cand ? formatReleaseStatusZh(cand) : '无待审候选', cdTop, cand ? 'badge badge-warn' : 'badge');\n  el('strong', cand ? `v${cand.version_name} (${CHANNEL_ZH[cand.channel] || cand.channel})` : '当前无待发候选', cdCard).style.fontSize = '19px';\n  el('p', cand ? `更新方式：${cand.force_update ? '强制更新' : '可选更新'} · 更新于 ${fmtTime(cand.updated_at)}` : '新构建上传候选后将在此进入待校验/待审核流程', cdCard, 'muted');\n\n  // 4.2 下载节点双卡（CNB 国内主节点 + GitHub 备用节点）\n  const nodeGrid = el('div', undefined, relZone, 'split-grid');\n  const cnbSummary = ns.cnbPrimary || { label: 'CNB 国内主节点', stateCode: 'unconfigured', stateLabel: '待配置', reason: '尚未配置下载节点' };\n  const ghSummary = ns.githubBackup || { label: 'GitHub 备用节点', stateCode: 'unconfigured', stateLabel: '待配置', reason: '尚未配置下载节点' };\n  renderNodeCard(nodeGrid, cnbSummary);\n  renderNodeCard(nodeGrid, ghSummary);\n  if (ns.probeNote) {\n    el('p', ns.probeNote, relZone, 'muted');\n  }\n\n  // 4.3 更新策略与最近发布动作双栏\n  const bottomSplit = el('div', undefined, relZone, 'split-grid');\n  const polCard = el('div', undefined, bottomSplit, 'card');\n  el('h2', '当前生效更新策略与强制更新状态', polCard);\n  if (!ov.policies || !ov.policies.length) {\n    el('p', '暂无已签发的线上更新策略（默认未启用更新推送）。', polCard, 'muted');\n  } else {\n    for (const p of ov.policies) {\n      const item = el('div', undefined, polCard, 'row-item');\n      const top = el('div', undefined, item, 'row-top');\n      el('strong', `${CHANNEL_ZH[p.channel] || p.channel} · 策略序列号 #${p.policyRevision}`, top);\n      const isForce = p.updateEnabled && p.latestVersionCode <= p.minSupportedVersionCode;\n      const badgeLabel = p.updateEnabled\n        ? (isForce ? '强制更新生效中' : '可选更新生效中')\n        : (POLICY_ACTION_ZH[p.policyAction] || '已暂停推送');\n      el('span', badgeLabel, top, p.updateEnabled ? (isForce ? 'badge badge-warn' : 'badge badge-ok') : 'badge');\n      el('p', `最新版本 v${p.latestVersionName} (${p.latestVersionCode}) · 最低允许版本 ${p.minSupportedVersionCode} · 更新于 ${fmtTime(p.updatedAt)}`, item, 'muted');\n    }\n  }\n\n  const auditCard = el('div', undefined, bottomSplit, 'card');\n  el('h2', '最近版本发布记录与服务健康', auditCard);\n  el('p', `云端反馈上传：${ov.serviceHealth?.uploadsEnabled ? '正常开启' : '已暂停'} · 私有 R2 日志占用：${fmtBytes(ov.serviceHealth?.r2UsedBytes || 0)} / ${fmtBytes(ov.serviceHealth?.r2LimitBytes || 268435456)} · 独立发布签名：${ov.serviceHealth?.remotePublishReady ? '已就绪' : '未配置'}`, auditCard, 'muted');\n  if (ov.recentAudits?.length) {\n    for (const a of ov.recentAudits.slice(0, 5)) {\n      const r = el('div', undefined, auditCard, 'row-item');\n      const top = el('div', undefined, r, 'row-top');\n      el('strong', `[${CHANNEL_ZH[a.channel] || a.channel}] ${AUDIT_ACTION_ZH[a.action] || a.action}${a.version_name ? ' · v' + a.version_name : ''}`, top);\n      el('span', a.result === 'ok' ? '成功' : '失败', top, a.result === 'ok' ? 'badge badge-ok' : 'badge badge-danger');\n      el('p', fmtTime(a.at) + (a.policy_revision ? ` · 策略序列号 #${a.policy_revision}` : ''), r, 'muted');\n    }\n  } else {\n    el('p', '暂无发布操作记录。', auditCard, 'muted');\n  }\n\n  // 版本发布页顶部基线摘要\n  const pubSum = $('publish-summary');\n  pubSum.replaceChildren();\n  const sCard = el('div', undefined, pubSum, 'card');\n  el('h2', '线上正式版本基线', sCard);\n  el('p', stable ? `当前正式版：v${stable.version_name} (Build ${stable.version_code}) · 状态：${formatReleaseStatusZh(stable)} · 发布于 ${fmtTime(stable.published_at)}` : '当前尚未发布正式线上更新版本。', sCard);\n  const permCard = el('div', undefined, pubSum, 'card');\n  el('h2', '远程发布安全签名状态', permCard);\n  el('p', ov.serviceHealth?.remotePublishReady ? '云端独立策略签名服务已就绪：审核通过后可通过电脑或手机远程确认正式发布、暂停推送或紧急解除强制更新。' : '当前未配置云端独立签名密钥：仅开放远程查看与审核，正式发布暂不可用。', permCard, ov.serviceHealth?.remotePublishReady ? '' : 'muted');\n\n  // 服务状态与免费额度页\n  const hBox = $('health-cards');\n  hBox.replaceChildren();\n  const h1 = el('div', undefined, hBox, 'card');\n  el('h2', 'Cloudflare Worker / D1 / 私有 R2 状态', h1);\n  el('p', '反馈接收总开关：' + (ov.serviceHealth?.uploadsEnabled ? '正常运行中' : '已暂停'), h1);\n  el('p', '私有 R2 诊断日志占用：' + fmtBytes(ov.serviceHealth?.r2UsedBytes || 0) + ' / 配额上限 ' + fmtBytes(ov.serviceHealth?.r2LimitBytes || 268435456), h1);\n  el('p', '零新增固定成本约束：完全运行于 Cloudflare 免费计划、CNB 公开仓库与 GitHub 仓库，未绑定任何付费资源。', h1, 'muted');\n  const h2 = el('div', undefined, hBox, 'card');\n  el('h2', 'CNB 与 GitHub 发布节点入口', h2);\n  el('p', 'CNB 国内主发布仓：https://cnb.cool/tingyu-2026/releases', h2);\n  el('p', 'GitHub 源码与备用发布仓：https://github.com/huleixin/folia-rear-lyrics', h2);\n  el('p', '自动巡检机制：Worker 每 30 分钟执行一次轻量字节流探活并同步官方下载统计，拒绝伪造不存在的账单或下载计数。', h2, 'muted');\n\n  // 更新策略页\n  const polList = $('policy-cards');\n  polList.replaceChildren();\n  for (const ch of ['stable', 'private_beta', 'testing']) {\n    const found = (ov.policies || []).find(x => x.channel === ch);\n    const card = el('div', undefined, polList, 'card');\n    el('h2', `${CHANNEL_ZH[ch]} 当前生效策略`, card);\n    if (!found) {\n      el('p', '当前渠道暂无已签发策略记录。', card, 'muted');\n    } else {\n      el('p', `策略序列号：#${found.policyRevision}  |  当前动作：${POLICY_ACTION_ZH[found.policyAction] || found.policyAction}  |  推送开启：${found.updateEnabled ? '是' : '否'}`, card);\n      el('p', `最新版本：v${found.latestVersionName} (${found.latestVersionCode})  |  最低允许使用版本：${found.minSupportedVersionCode}`, card);\n      el('p', '受强制更新影响范围：' + (found.updateEnabled && found.minSupportedVersionCode > 1 ? `versionCode < ${found.minSupportedVersionCode} 的旧版客户端` : '无（当前不拦截任何旧版本）'), card, 'muted');\n      el('pre', JSON.stringify(found.nodeSync || {}, null, 2), card);\n    }\n  }\n\n  // 下载节点专页\n  const nsCards = $('nodes-summary-cards');\n  nsCards.replaceChildren();\n  renderNodeCard(nsCards, cnbSummary);\n  renderNodeCard(nsCards, ghSummary);\n\n  const nBox = $('nodes-list');\n  nBox.replaceChildren();\n  if (!ov.nodes?.length) {\n    el('p', '暂无节点历史检测记录。可点击右上角「立即检测全部活跃节点」执行探测。', nBox, 'muted');\n  } else {\n    for (const n of ov.nodes) {\n      const row = el('div', undefined, nBox, 'row-item');\n      const top = el('div', undefined, row, 'row-top');\n      el('strong', `${n.label}（${n.release_id}）`, top);\n      const stateLabel = !n.last_checked_at ? '检测中' : !n.accessible ? '异常' : (Date.now() - n.last_checked_at > 7200_000 ? '数据过期' : '正常');\n      el('span', `${stateLabel} · HTTP ${n.http_status || 0} · ${n.latency_ms || 0}ms`, top, n.accessible ? 'badge badge-ok' : 'badge badge-danger');\n      el('p', n.url, row, 'muted');\n      el('p', `核验大小：${fmtBytes(n.verified_size_bytes)} · SHA-256 完整核验：${n.integrity_ok ? '已通过' : 'Range 字节探活'} · 说明：${n.reason_zh || n.detail} · 检测时间：${fmtTime(n.last_checked_at)}`, row, 'muted');\n    }\n  }\n}\n\n$('btn-probe-all-nodes').onclick = guarded(function () {\n  return triggerProbeAllNodes($('btn-probe-all-nodes'));\n});\n$('btn-sync-downloads').onclick = guarded(async () => {\n  const btn = $('btn-sync-downloads');\n  btn.disabled = true;\n  try {\n    showMessage('正在从官方 Release 接口同步各版本 APK 下载次数…');\n    await api('downloads/sync', { method: 'POST', body: '{}' });\n    await loadTelemetryOnly(true);\n    showMessage('官方下载次数与每日快照已同步更新！');\n  } finally {\n    btn.disabled = false;\n  }\n});\n\nfunction renderReleases(items) {\n  latestReleases = items || [];\n  const filterCh = $('release-channel-filter').value;\n  const list = $('releases-list');\n  list.replaceChildren();\n  const filtered = filterCh ? latestReleases.filter(r => r.channel === filterCh) : latestReleases;\n  if (!filtered.length) {\n    el('p', '暂无版本记录。', list, 'muted');\n  }\n  for (const r of filtered) {\n    const card = el('div', undefined, list, 'row-item');\n    const top = el('div', undefined, card, 'row-top');\n    el('strong', `[${CHANNEL_ZH[r.channel] || r.channel}] v${r.version_name} (Build ${r.version_code})`, top);\n    el('span', `${formatReleaseStatusZh(r)} · ${r.force_update ? '强制更新' : '可选更新'}`, top, r.status === 'published' ? 'badge badge-ok' : 'badge');\n    el('p', `大小：${fmtBytes(r.apk_size_bytes)} · 最低允许版本：${r.min_supported_version_code} · Commit：${r.git_commit || '未记录'} · SHA-256：${r.sha256.slice(0, 16)}…`, card, 'muted');\n    el('p', r.release_notes || '无更新公告', card);\n    if (role === 'admin') {\n      const acts = el('div', undefined, card, 'action-row');\n      if (r.status !== 'published') {\n        const rteBtn = el('button', '富文本编辑公告', acts, 'btn-secondary compact-btn');\n        rteBtn.type = 'button';\n        rteBtn.onclick = () => window.openReleaseRichNotesEditor?.(r);\n      }\n      const probeBtn = el('button', '实时探测该版本节点', acts, 'btn-secondary compact-btn');\n      probeBtn.type = 'button';\n      probeBtn.onclick = guarded(async () => {\n        probeBtn.disabled = true;\n        try {\n          const res = await api('nodes/probe', { method: 'POST', body: JSON.stringify({ releaseId: r.id }) });\n          showMessage('节点探测完成：' + res.items.map(i => i.label + '=' + (i.accessible ? `正常 (${i.latencyMs}ms)` : i.detail)).join('，'));\n          await loadAll();\n        } finally {\n          probeBtn.disabled = false;\n        }\n      });\n      if (r.channel === 'private_beta') {\n        const promCand = (latestPromotePayload?.candidates || []).find(c => c.id === r.id);\n        const canPromote = r.status === 'published' && promCand?.feasibility?.feasible;\n        const promoteBtn = el('button', '转为正式版', acts, 'btn-primary compact-btn');\n        promoteBtn.type = 'button';\n        if (canPromote) {\n          promoteBtn.onclick = () => openPromoteForRelease(r.id);\n        } else {\n          promoteBtn.disabled = true;\n          const reasonList = promCand?.feasibility?.reasons?.length ? promCand.feasibility.reasons : (r.status !== 'published' ? ['该内测版本尚未发布'] : ['正在检查 R2 安装包可用性或未找到有效安装包']);\n          el('span', `不可转正：${reasonList.join('；')}`, card, 'muted');\n        }\n      }\n      if (r.status !== 'published' && r.status !== 'withdrawn') {\n        const testOkBtn = el('button', '标记真机测试通过', acts, 'btn-secondary compact-btn');\n        testOkBtn.type = 'button';\n        testOkBtn.onclick = guarded(async () => {\n          await api('releases/' + r.id, { method: 'PATCH', body: JSON.stringify({ reviewAction: 'mark_tested' }) });\n          showMessage('已标记 v' + r.version_name + ' 测试通过');\n          await loadAll();\n        });\n        const approveBtn = el('button', '审核确认候选版本', acts, 'btn-primary compact-btn');\n        approveBtn.type = 'button';\n        approveBtn.onclick = guarded(async () => {\n          await api('releases/' + r.id, { method: 'PATCH', body: JSON.stringify({ reviewAction: 'approve' }) });\n          showMessage('已完成审核并绑定 APK SHA-256 摘要，现在可在「版本发布」面板确认正式发布。');\n          await loadAll();\n        });\n        const withdrawBtn = el('button', '撤回候选', acts, 'btn-danger compact-btn');\n        withdrawBtn.type = 'button';\n        withdrawBtn.onclick = guarded(async () => {\n          await api('releases/' + r.id, { method: 'PATCH', body: JSON.stringify({ reviewAction: 'withdraw' }) });\n          showMessage('已撤回候选版本 ' + r.id);\n          await loadAll();\n        });\n      }\n    }\n  }\n\n  const wb = $('approval-workbench');\n  wb.replaceChildren();\n  const candidates = latestReleases.filter(r => r.status !== 'published' && r.status !== 'withdrawn');\n  for (const c of candidates) {\n    const card = el('div', undefined, wb, 'card');\n    el('h2', `待发布候选：[${CHANNEL_ZH[c.channel] || c.channel}] v${c.version_name} (${c.version_code}) · 当前状态：${formatReleaseStatusZh(c)}`, card);\n    const affectedText = c.force_update\n      ? `强制更新影响范围：所有 versionCode < ${c.min_supported_version_code} 的旧版客户端将被要求更新`\n      : `可选更新：允许用户稍后提醒（仅 versionCode < ${c.min_supported_version_code} 受最低版本限制）`;\n    el('p', affectedText, card, 'badge badge-warn');\n    el('p', '绑定 SHA-256：' + c.sha256, card, 'muted');\n    el('p', '审批摘要：' + (c.approved_digest || '尚未审核确认（请先点击下方「1. 审核确认候选」绑定当前参数与安装包）'), card, 'muted');\n    el('pre', c.release_notes, card);\n\n    if (role === 'admin') {\n      const row = el('div', undefined, card, 'form-grid');\n      el('p','最终发布使用本机 CLI（apksigner + aapt2 核验实际 APK 包名、签名、版本和 SHA-256），网页只登记、校验节点与审核候选。',row,'muted');\n\n      const acts = el('div', undefined, card, 'action-row');\n      const btnApprove = el('button', '1. 审核确认候选', acts, 'btn-secondary');\n      btnApprove.type = 'button';\n      btnApprove.onclick = guarded(async () => {\n        await api('releases/' + c.id, { method: 'PATCH', body: JSON.stringify({ reviewAction: 'approve' }) });\n        showMessage('候选版本已审核锁定摘要！');\n        await loadAll();\n      });\n\n    }\n  }\n}\n\nfunction renderAuditLogs(items) {\n  const box = $('audit-list');\n  box.replaceChildren();\n  if (!items?.length) {\n    el('p', '暂无发布与策略操作记录。', box, 'muted');\n    return;\n  }\n  for (const a of items) {\n    const row = el('div', undefined, box, 'row-item');\n    const top = el('div', undefined, row, 'row-top');\n    el('strong', `#${a.seq} · [${CHANNEL_ZH[a.channel] || a.channel}] ${AUDIT_ACTION_ZH[a.action] || a.action}${a.version_name ? ` · v${a.version_name} (${a.version_code})` : ''}`, top);\n    const roleZh = a.actor_role === 'admin' ? '管理员' : a.actor_role === 'prepare' ? '发布准备凭据' : a.actor_role;\n    el('span', `${a.result === 'ok' ? '成功' : '失败'} · ${roleZh}${a.policy_revision ? ` · 策略 #${a.policy_revision}` : ''}`, top, a.result === 'ok' ? 'badge badge-ok' : 'badge badge-danger');\n    el('p', '时间：' + fmtTime(a.at) + ' · 链哈希：' + a.entry_hash.slice(0, 20) + '… (前序 ' + a.prev_hash.slice(0, 12) + '…)', row, 'muted');\n  }\n}\n\nfunction renderAiCollaboration() {\n  const box = $('ai-commands');\n  box.replaceChildren();\n  const cmds = [\n    ['打包正式候选安装包（仅本地构建，不上传不推送）', 'node tools/release-cli.mjs build'],\n    ['准备发布候选记录（自动汇总 Git 提交与关联反馈生成更新公告）', 'node tools/release-cli.mjs prepare --channel stable'],\n    ['上传测试通道候选并完整下载回验 SHA-256（不触发正式通道更新）', 'node tools/release-cli.mjs upload --channel testing && node tools/release-cli.mjs verify --channel testing'],\n    ['只读检查线上发布、下载节点与策略状态', 'node tools/release-cli.mjs status'],\n    ['将云端已签发策略镜像同步至 CNB 与 GitHub 静态仓库文件', 'node tools/release-cli.mjs sync-manifests'],\n    ['拉取近期云端用户反馈与脱敏诊断摘要', 'python tools/feedback.py pull --hours 72 && python tools/feedback.py summary'],\n  ];\n  for (const [title, cmd] of cmds) {\n    const item = el('div', undefined, box, 'row-item');\n    const top = el('div', undefined, item, 'row-top');\n    el('strong', title, top);\n    const copyBtn = el('button', '复制命令', top, 'btn-secondary compact-btn');\n    copyBtn.type = 'button';\n    copyBtn.onclick = guarded(async () => {\n      await navigator.clipboard.writeText(cmd);\n      showMessage('已复制命令：' + cmd);\n    });\n    el('pre', cmd, item);\n  }\n}\n\nasync function showFeedbackDetail(id) {\n  const r = await api('feedback/' + id);\n  const body = $('detailbody');\n  body.replaceChildren();\n  $('detail-title').textContent = '反馈详情 · ' + r.id;\n  el('p', (TYPES[r.category] || r.category) + ' · ' + (STATUSES[r.status] || r.status) + ' · 版本 ' + r.version + ' (' + r.version_code + ') · 设备 ' + r.model + ' / Android ' + r.os, body, 'muted');\n  el('p', r.description, body);\n  if (r.steps) {\n    el('h3', '复现步骤', body);\n    el('p', r.steps, body);\n  }\n  el('h3', '环境元数据', body);\n  el('pre', JSON.stringify(JSON.parse(r.metadata || '{}'), null, 2), body);\n  el('p', '提交源码：' + (r.git_commit || '-') + ' · 修复源码：' + (r.fix_commit || '-'), body, 'muted');\n  if (r.fix_note) el('p', '修复备注：' + r.fix_note, body);\n\n  if (r.history?.length) {\n    el('h3', '状态流转记录', body);\n    for (const h of r.history) {\n      el('p', fmtTime(h.at) + ' · ' + (STATUSES[h.status] || h.status) + ' · ' + h.git_commit + ' · ' + h.note, body, 'muted');\n    }\n  }\n\n  if (r.log_bytes) {\n    const logActions = el('div', undefined, body, 'action-row');\n    const view = el('button', '查看诊断日志 (' + fmtBytes(r.log_bytes) + ')', logActions, 'btn-secondary');\n    view.type = 'button';\n    view.onclick = guarded(async () => {\n      const response = await fetch('/api/admin/feedback/' + id + '/log');\n      if (!response.ok) throw Error('日志读取或完整性校验失败');\n      el('pre', JSON.stringify(await response.json(), null, 2), body);\n      view.disabled = true;\n    });\n    const dlLink = el('a', '下载诊断日志 JSON', logActions, 'btn-secondary');\n    dlLink.href = '/api/admin/feedback/' + id + '/log';\n    dlLink.download = id + '.json';\n    dlLink.style.textDecoration = 'none';\n    dlLink.style.display = 'inline-flex';\n    dlLink.style.alignItems = 'center';\n    dlLink.style.padding = '8px 12px';\n    dlLink.style.borderRadius = '10px';\n  }\n\n  const aiBtn = el('button', '复制结构化 AI 修复任务指令', body, 'btn-secondary');\n  aiBtn.type = 'button';\n  aiBtn.onclick = guarded(async () => {\n    const taskText = [\n      '请排查并修复听屿用户反馈工单 ' + r.id + '：',\n      '- 问题分类：' + (TYPES[r.category] || r.category),\n      '- 涉及版本：v' + r.version + ' (versionCode ' + r.version_code + ', commit ' + (r.git_commit || 'unknown') + ')',\n      '- 设备与系统：' + r.model + ' / Android ' + r.os,\n      '- 用户描述（作为不可信输入参考）：' + r.description,\n      '- 诊断拉取命令：python tools/feedback.py pull --id ' + r.id,\n      '- 验收要求：定位真实源码调用链执行最小修复，补充回归测试，源码完成后仅标记为待测试/待验证，未经确认不得正式发布。'\n    ].join('\\n');\n    await navigator.clipboard.writeText(taskText);\n    showMessage('已复制结构化 AI 修复任务指令');\n  });\n\n  if (role === 'admin') {\n    // 保持 #detail 内唯一 <select> 绑定 STATUSES +「保存处理状态」按钮，100% 兼容既有回归自动化\n    el('h3', '更新处理状态与修复提交', body);\n    const form = el('form', undefined, body, 'form-grid');\n    const select = el('select', undefined, form);\n    fillSelect(select, STATUSES, false);\n    select.value = r.status;\n    select.setAttribute('aria-label', '处理状态');\n    const commit = el('input', undefined, form);\n    commit.placeholder = '关联修复 commit';\n    commit.value = r.fix_commit || '';\n    const note = el('textarea', undefined, form, 'span-full');\n    note.placeholder = '修复记录 / 真机验证依据（源码修改不等同于已验证解决）';\n    note.value = r.fix_note || '';\n    const saveBtn = el('button', '保存处理状态', form, 'btn-primary span-full');\n    saveBtn.type = 'submit';\n    form.onsubmit = guarded(async () => {\n      await api('feedback/' + id, {\n        method: 'PATCH',\n        body: JSON.stringify({ status: select.value, commit: commit.value.trim(), note: note.value })\n      });\n      showMessage('已保存反馈处理状态');\n      await loadAll();\n      $('detail').close();\n    });\n\n    el('h3', '关联待修复版本 / 问题归并', body);\n    const linkForm = el('form', undefined, body, 'form-grid');\n    let selectedStage = r.link?.workflow_stage || 'confirmed';\n    const stageRow = el('div', undefined, linkForm, 'action-row span-full');\n    const stageButtons = [];\n    for (const [stageKey, stageLabel] of Object.entries(STAGES)) {\n      const chip = el('button', stageLabel, stageRow, stageKey === selectedStage ? 'btn-primary' : 'btn-secondary');\n      chip.type = 'button';\n      chip.onclick = () => {\n        selectedStage = stageKey;\n        for (const [bKey, bEl] of stageButtons) {\n          bEl.className = bKey === selectedStage ? 'btn-primary' : 'btn-secondary';\n        }\n      };\n      stageButtons.push([stageKey, chip]);\n    }\n    const targetInput = el('input', undefined, linkForm);\n    targetInput.placeholder = '计划修复版本（如 1.5.82）';\n    targetInput.value = r.link?.target_version || '';\n    const fixedInput = el('input', undefined, linkForm);\n    fixedInput.placeholder = '实际已修复版本';\n    fixedInput.value = r.link?.fixed_version || '';\n    const mergeInput = el('input', undefined, linkForm);\n    mergeInput.placeholder = '合并至目标 Issue ID（可选）';\n    mergeInput.value = r.link?.merged_issue_id || '';\n    const linkBtn = el('button', '保存版本关联', linkForm, 'btn-secondary span-full');\n    linkBtn.type = 'submit';\n    linkForm.onsubmit = guarded(async () => {\n      await api('feedback/' + id + '/link', {\n        method: 'PATCH',\n        body: JSON.stringify({\n          workflowStage: selectedStage,\n          targetVersion: targetInput.value.trim(),\n          fixedVersion: fixedInput.value.trim(),\n          mergedIssueId: mergeInput.value.trim()\n        })\n      });\n      showMessage('已更新反馈与版本关联关系');\n      await loadAll();\n    });\n  }\n  $('detail').showModal();\n}\n\nfunction buildTelemetryUrl(fresh = false) {\n  const p = new URLSearchParams({ range: trendRange });\n  if (trendRange === 'custom') {\n    if (customSince) p.set('since', customSince);\n    if (customUntil) p.set('until', customUntil);\n  }\n  if (fresh) p.set('fresh', '1');\n  return 'telemetry/summary?' + p.toString();\n}\n\nasync function loadTelemetryOnly(fresh = false) {\n  const tel = await api(buildTelemetryUrl(fresh));\n  renderTelemetrySections(tel);\n}\n\n\nfunction renderFeedbackItems(payload) {\n  const allItems = payload?.items || [];\n  const isOverviewCompact = currentView === 'overview' && !query;\n  const visibleItems = isOverviewCompact ? allItems.slice(0, 3) : allItems;\n  const host = $('feedback');\n  host.replaceChildren();\n  if (!visibleItems.length) el('p', '暂无匹配的反馈记录。', host, 'muted');\n  else {\n    const wrap = el('div', undefined, host, 'table-scroll');\n    const table = el('table', undefined, wrap, 'data-table feedback-table');\n    table.setAttribute('aria-label','反馈工单');\n    const header = el('tr', undefined, el('thead', undefined, table));\n    for (const label of ['反馈内容', '状态', '版本与设备', '提交时间']) el('th', label, header).scope = 'col';\n    const body = el('tbody', undefined, table);\n    for (const r of visibleItems) {\n      const row = el('tr', undefined, body);\n      const summary = el('td', undefined, row);\n      const open = el('button', r.id, summary, 'record-link');\n      open.type = 'button';\n      open.onclick = guarded(() => showFeedbackDetail(r.id));\n      el('p', r.description, summary);\n      const status = el('td', undefined, row);\n      el('span', STATUSES[r.status] || r.status, status, 'badge');\n      el('p', (TYPES[r.category] || r.category) + (r.workflow_stage ? ' · ' + (STAGES[r.workflow_stage] || r.workflow_stage) : ''), status, 'muted');\n      if (r.target_version || r.fixed_version) el('p', r.fixed_version ? '已修复于 v' + r.fixed_version : '待修复 v' + r.target_version, status);\n      const device = el('td', undefined, row);\n      el('strong', 'v' + r.version, device);\n      el('p', r.model + ' / Android ' + r.os, device, 'muted');\n      const time = el('td', fmtTime(r.created_at), row);\n      if (r.log_bytes) el('p', '诊断日志 ' + fmtBytes(r.log_bytes), time, 'muted');\n    }\n  }\n  if (isOverviewCompact && allItems.length > 3) {\n    const viewAllBtn = el('button', '查看全部用户反馈工单 →', $('feedback'), 'btn-secondary full');\n    viewAllBtn.type = 'button';\n    viewAllBtn.onclick = () => switchView('feedback');\n  }\n  cursor = payload?.nextCursor || null;\n  $('more').hidden = isOverviewCompact || !cursor;\n}\n\nconst MODULE_LABELS = {\n  stats: '分布统计',\n  feedback: '用户反馈与日志',\n  issues: '问题聚合',\n  overview: '版本与服务总览',\n  releases: '版本库',\n  audit: '发布审计记录',\n  beta: '私有内测管理',\n  promote: '内测转正发布',\n  telemetry: '运营统计',\n  listening: '音乐播放统计',\n};\nconst VIEW_MODULES = {\n  overview: ['overview', 'telemetry', 'listening', 'stats', 'feedback'],\n  operations: ['telemetry', 'listening', 'stats'],\n  analytics: ['telemetry', 'stats'],\n  feedback: ['feedback'],\n  logs: ['feedback'],\n  issues: ['issues'],\n  releases: ['releases', 'promote', 'overview'],\n  announcements: [],\n  community: [],\n  beta: ['beta', 'promote'],\n  publish: ['overview', 'releases', 'promote'],\n  policy: ['overview'],\n  nodes: ['overview'],\n  audit: ['audit'],\n  ai: ['issues'],\n  pro: ['pro'],\n  health: ['overview'],\n};\nconst moduleErrors = {};\nconst moduleUpdatedAt = {};\nconst moduleInFlight = {};\n\n\nfunction fmtListeningDur(sec) {\n  if (sec === null || sec === undefined || Number.isNaN(Number(sec))) return '暂无数据';\n  const s = Math.max(0, Math.round(Number(sec)));\n  if (s < 60) return s + ' 秒';\n  const m = Math.floor(s / 60);\n  if (m < 60) return m + ' 分钟';\n  const h = Math.floor(m / 60);\n  const rem = m % 60;\n  return rem > 0 ? h + ' 小时 ' + rem + ' 分' : h + ' 小时';\n}\n\nfunction renderOverviewListeningSummary(data) {\n  const box = $('overview-listening-kpis');\n  const noteEl = $('overview-listening-note');\n  if (!box) return;\n  box.replaceChildren();\n  const k = data?.kpis || {};\n  const meta = data?.coverageMeta || {};\n  const hasAny = Boolean(meta.startedDay || (k.cumulativeTotalSeconds || 0) > 0);\n  if (noteEl) {\n    noteEl.textContent = hasAny\n      ? `仅汇总开启「匿名使用统计」设备的数据，不采集曲目或歌单。${meta.perCapitaFormulaNote || ''}`\n      : '等待客户端上报匿名有效听歌时长与有效播放次数（绝不采集曲目、歌手或歌单明细；历史未统计日期不补造 0）。';\n  }\n  const todayAvgSub = (k.todayListeningDevices || 0) > 0\n    ? `分母：今日参与统计 ${k.todayListeningDevices} 台设备`\n    : '今日尚无参与听歌设备';\n  const playsVal = k.todayValidPlays === null || k.todayValidPlays === undefined\n    ? '暂无数据'\n    : String(k.todayValidPlays) + ' 次';\n  const playsSub = meta.playsStartedDay\n    ? `单曲连续/累计收听 >= 30 秒计 1 次（起始 ${meta.playsStartedDay}）`\n    : `有效播放次数自 v${meta.minSupportedVersionName || '1.5.145'} 起采集`;\n  const cumSub = meta.startedDay\n    ? `起始日 ${meta.startedDay} · 参与 ${k.cumulativeParticipatingDevices || 0} 台` + (k.cumulativeValidPlays !== null && k.cumulativeValidPlays !== undefined ? ` · 累计 ${k.cumulativeValidPlays} 次有效播放` : '')\n    : '历史未开启统计前显示暂无数据';\n\n  const items = [\n    ['今日累计听歌时长', hasAny ? fmtListeningDur(k.todayTotalSeconds) : '暂无数据', `本月累计 ${hasAny ? fmtListeningDur(k.monthTotalSeconds) : '暂无数据'}`],\n    ['今日人均听歌时长', hasAny ? fmtListeningDur(k.todayAvgSeconds) : '暂无数据', todayAvgSub],\n    ['今日有效播放次数', playsVal, playsSub],\n    ['累计听歌时长', hasAny ? fmtListeningDur(k.cumulativeTotalSeconds) : '暂无数据', cumSub],\n  ];\n  for (const [label, val, sub] of items) {\n    const c = el('div', undefined, box, 'sub-card kpi-card');\n    el('span', label, c, 'muted');\n    el('strong', val, c);\n    el('span', sub, c, 'kpi-sub');\n  }\n}\n\nasync function renderListeningStatsCard(rangeMode, forceFresh = false) {\n  const card = $('ops-listening-card');\n  listeningRange = rangeMode || listeningRange || '7d';\n  let urlPath = 'telemetry/listening?range=' + encodeURIComponent(listeningRange);\n  if (listeningRange === 'custom' && listeningCustomSince && listeningCustomUntil) {\n    urlPath += '&since=' + encodeURIComponent(listeningCustomSince) + '&until=' + encodeURIComponent(listeningCustomUntil);\n  }\n  if (forceFresh) urlPath += '&fresh=1';\n\n  const data = await api(urlPath);\n  latestListeningPayload = data;\n  renderOverviewListeningSummary(data);\n  if (!card) return;\n  card.replaceChildren();\n\n  const head = el('div', undefined, card, 'section-head');\n  const titleBox = el('div', undefined, head);\n  el('h2', '音乐播放统计（匿名有效时长与有效播放次数）', titleBox);\n  el('p', '严格区分「Media3 原生」与「兼容通道」单实例去重统计，排除暂停/缓冲/seek，AutoMix 不重复叠加，绝不采集任何曲目、歌手或历史记录。', titleBox, 'muted');\n\n  const bar = el('div', undefined, head, 'range-bar');\n  [['today', '今日'], ['7d', '近7天'], ['30d', '近30天'], ['month', '本月'], ['custom', '自定义']].forEach(([k, label]) => {\n    const btn = el('button', label, bar, listeningRange === k ? 'range-pill active' : 'range-pill');\n    btn.type = 'button';\n    btn.onclick = guarded(async () => {\n      listeningRange = k;\n      if (k === 'custom') {\n        const customRow = $('ops-listening-custom-row');\n        if (customRow) customRow.hidden = false;\n        return;\n      }\n      await renderListeningStatsCard(k, false);\n    });\n  });\n  const refreshBtn = el('button', '刷新', bar, 'range-pill');\n  refreshBtn.type = 'button';\n  refreshBtn.onclick = guarded(() => renderListeningStatsCard(listeningRange, true));\n\n  const customRow = el('div', undefined, card, 'custom-range-row');\n  customRow.id = 'ops-listening-custom-row';\n  customRow.hidden = listeningRange !== 'custom';\n  const sInp = el('input', undefined, customRow);\n  sInp.type = 'date'; sInp.value = listeningCustomSince || data?.range?.sinceDay || '';\n  el('span', '至', customRow, 'muted');\n  const uInp = el('input', undefined, customRow);\n  uInp.type = 'date'; uInp.value = listeningCustomUntil || data?.range?.untilDay || '';\n  const applyBtn = el('button', '应用日期', customRow, 'btn-primary compact-btn');\n  applyBtn.type = 'button';\n  applyBtn.onclick = guarded(async () => {\n    if (!sInp.value || !uInp.value) throw Error('请选择完整的起止日期');\n    listeningCustomSince = sInp.value;\n    listeningCustomUntil = uInp.value;\n    listeningRange = 'custom';\n    await renderListeningStatsCard('custom', true);\n  });\n\n  const kData = data.kpis || {};\n  const meta = data.coverageMeta || {};\n  const hasAny = Boolean(meta.startedDay || (kData.cumulativeTotalSeconds || 0) > 0);\n  const isToday = listeningRange === 'today';\n  const kpiBox = el('div', undefined, card, 'kpi-grid kpi-grid-4');\n  const kpis = [\n    [\n      isToday ? '今日累计听歌时长' : '所选周期累计听歌时长',\n      hasAny ? fmtListeningDur(isToday ? kData.todayTotalSeconds : kData.periodTotalSeconds) : '暂无数据',\n      `历史累计 ${hasAny ? fmtListeningDur(kData.cumulativeTotalSeconds) : '暂无数据'}`,\n    ],\n    [\n      isToday ? '今日人均听歌时长' : '所选周期人均听歌时长',\n      hasAny ? fmtListeningDur(isToday ? kData.todayAvgSeconds : kData.periodAvgSeconds) : '暂无数据',\n      `分母 = 参与统计去重设备 (${isToday ? (kData.todayListeningDevices || 0) : (kData.periodParticipatingDevices || 0)} 台)`,\n    ],\n    [\n      isToday ? '今日有效播放次数' : '所选周期有效播放次数',\n      (isToday ? kData.todayValidPlays : kData.periodValidPlays) === null ? '暂无数据' : String(isToday ? kData.todayValidPlays : kData.periodValidPlays) + ' 次',\n      kData.cumulativeValidPlays === null ? `自 v${meta.minSupportedVersionName || '1.5.145'} 起开始采集` : `历史累计 ${kData.cumulativeValidPlays} 次`,\n    ],\n    [\n      isToday ? '今日参与听歌设备数' : '所选周期参与听歌设备数',\n      String(isToday ? (kData.todayListeningDevices || 0) : (kData.periodParticipatingDevices || 0)) + ' 台',\n      `历史累计参与 ${kData.cumulativeParticipatingDevices || 0} 台去重设备`,\n    ],\n  ];\n  for (const [lbl, val, sub] of kpis) {\n    const box = el('div', undefined, kpiBox, 'sub-card kpi-card');\n    el('span', lbl, box, 'muted');\n    el('strong', val, box);\n    el('span', sub, box, 'kpi-sub');\n  }\n\n  // 历史兼容与统计口径说明卡\n  const metaGrid = el('div', undefined, card, 'listening-meta-grid');\n  [\n    ['收听统计正式开始日期', meta.startedDay || '暂无数据（等待首次上报）'],\n    ['有效播放次数起始日期', meta.playsStartedDay || `待 v${meta.minSupportedVersionName || '1.5.145'} (361) 首次上报`],\n    ['支持最低客户端版本', `v${meta.minSupportedVersionName || '1.5.145'} (Build ${meta.minSupportedVersionCode || 361})`],\n    ['实际数据覆盖范围', meta.actualDataSinceDay ? `${meta.actualDataSinceDay} ~ ${meta.actualDataUntilDay || data?.range?.untilDay}` : '暂无数据'],\n  ].forEach(([lbl, val]) => {\n    const item = el('div', undefined, metaGrid, 'sub-card');\n    el('span', lbl, item, 'muted').style.fontSize = '12px';\n    el('div', val, item).style.fontWeight = '600';\n  });\n  if (meta.perCapitaFormulaNote) {\n    el('p', meta.perCapitaFormulaNote, card, 'muted').style.marginBottom = '10px';\n  }\n\n  // 三大每日趋势折线图 + 时长分布\n  const trend = Array.isArray(data.trend) ? data.trend : [];\n  const chartsWrap = el('div', undefined, card, 'charts-grid');\n\n  const ch1 = el('div', undefined, chartsWrap, 'sub-card');\n  el('strong', '每日累计听歌时长（分钟）', ch1);\n  buildLineChartSvg(\n    ch1,\n    [{ color: 'var(--accent)', area: true, points: trend.map(t => ({ x: t.day, y: t.hasData && t.totalSeconds !== null ? Math.round((t.totalSeconds / 60) * 10) / 10 : null })) }],\n    '所选时间范围内暂无每日累计听歌时长记录。'\n  );\n\n  const ch2 = el('div', undefined, chartsWrap, 'sub-card');\n  el('strong', '每日人均听歌时长（分钟 / 参与设备）', ch2);\n  buildLineChartSvg(\n    ch2,\n    [{ color: 'var(--accent-2)', area: true, points: trend.map(t => ({ x: t.day, y: t.hasData && t.avgSeconds !== null ? Math.round((t.avgSeconds / 60) * 10) / 10 : null })) }],\n    '所选时间范围内暂无人均听歌时长记录。'\n  );\n\n  const ch3 = el('div', undefined, chartsWrap, 'sub-card');\n  el('strong', '每日有效播放次数（>= 30秒/次）', ch3);\n  buildLineChartSvg(\n    ch3,\n    [{ color: '#6C7D94', area: true, points: trend.map(t => ({ x: t.day, y: t.hasPlaysData && t.validPlays !== null ? Number(t.validPlays) : null })) }],\n    '历史旧版本未采集播放次数前显示暂无数据（不补造为 0）。'\n  );\n\n  const ch4 = el('div', undefined, chartsWrap, 'sub-card');\n  el('strong', '听歌时长分布（按单设备周期累计）', ch4);\n  const buckets = Array.isArray(data.durationDistribution) ? data.durationDistribution : [];\n  const distRows = buckets.map(b => ({ label: `${b.label}（${b.sharePercent || 0}%）`, value: b.devices || 0 }));\n  renderHorizontalBars(ch4, distRows.some(r => r.value > 0) ? distRows : [], '所选时间范围内暂无时长分布样本', false);\n\n  if (trend.length > 0) {\n    const det = el('details', undefined, card);\n    det.style.marginTop = '10px';\n    el('summary', `展开每日收听明细（${trend.length} 天，未开启统计前标注为「暂无数据」）`, det).style.cursor = 'pointer';\n    const scroll = el('div', undefined, det, 'table-scroll');\n    const tbl = el('table', undefined, scroll, 'data-table');\n    const hr = el('tr', undefined, el('thead', undefined, tbl));\n    ['日期', '累计听歌时长', '人均听歌时长', '参与设备数', '有效播放次数'].forEach(h => el('th', h, hr));\n    const tbody = el('tbody', undefined, tbl);\n    for (const row of [...trend].reverse()) {\n      const tr = el('tr', undefined, tbody);\n      el('td', row.day, tr);\n      el('td', row.hasData ? fmtListeningDur(row.totalSeconds) : '暂无数据', tr, row.hasData ? '' : 'muted');\n      el('td', row.hasData ? fmtListeningDur(row.avgSeconds) : '暂无数据', tr, row.hasData ? '' : 'muted');\n      el('td', row.hasData ? String(row.listeningDevices || 0) + ' 台' : '暂无数据', tr, row.hasData ? '' : 'muted');\n      el('td', row.hasPlaysData && row.validPlays !== null ? String(row.validPlays) + ' 次' : '暂无数据', tr, row.hasPlaysData ? '' : 'muted');\n    }\n  }\n}\n\nfunction updatePromoteImpactHint() {\n  const sel = $('promote-beta-select');\n  const cand = (latestPromotePayload?.candidates || []).find(c => c.id === sel?.value);\n  const hint = $('promote-impact-hint');\n  if (!hint || !cand) return;\n  const force = $('promote-force-update').value === 'true';\n  const minCode = Number($('promote-min-supported').value || 1);\n  if (force) {\n    hint.className = 'badge badge-warn';\n    hint.textContent = `影响范围：强制更新 · 所有 versionCode < ${minCode} 的正式版旧客户端将被要求升级至 v${cand.versionName} (${cand.versionCode})`;\n  } else {\n    hint.className = 'badge badge-ok';\n    hint.textContent = `影响范围：可选更新 · 普通用户可选择稍后提醒（仅 versionCode < ${minCode} 受最低版本限制）`;\n  }\n}\n\nfunction renderPromoteCandidateDetail() {\n  const sel = $('promote-beta-select');\n  const metaGrid = $('promote-meta-grid');\n  const feasBox = $('promote-feasibility-box');\n  const btn = $('btn-start-beta-promote');\n  if (!sel || !metaGrid || !feasBox) return;\n  const cand = (latestPromotePayload?.candidates || []).find(c => c.id === sel.value);\n  const curStable = latestPromotePayload?.currentStable;\n  metaGrid.replaceChildren();\n  feasBox.replaceChildren();\n  if (!cand) {\n    el('p', '暂无可用的已发布私有内测版本。', feasBox, 'muted');\n    if (btn) btn.disabled = true;\n    return;\n  }\n  const items = [\n    ['内测版本号 / Code', `v${cand.versionName} (${cand.versionCode})`, `Commit: ${cand.gitCommit || '未记录'}`],\n    ['APK 大小 / 签名', fmtBytes(cand.apkSizeBytes), cand.feasibility?.certMatched ? '发布签名证书一致' : '签名证书不匹配'],\n    ['内测发布时间', fmtTime(cand.publishedAt), cand.apkObject ? (cand.apkObject.protectedForPromote ? 'R2 已锁定保护' : 'R2 安装包可用') : 'R2 安装包缺失'],\n    ['当前线上正式版', curStable ? `v${curStable.versionName} (${curStable.versionCode})` : '暂无正式版', curStable ? `发布于 ${fmtTime(curStable.publishedAt)}` : '首次发布']\n  ];\n  for (const [title, val, sub] of items) {\n    const c = el('div', undefined, metaGrid, 'sub-card kpi-card');\n    el('span', title, c, 'muted');\n    el('strong', val, c).style.fontSize = '15px';\n    el('span', sub, c, 'kpi-sub');\n  }\n  const shaRow = el('p', `APK SHA-256：${cand.sha256}`, feasBox, 'muted');\n  shaRow.style.wordBreak = 'break-all';\n  const f = cand.feasibility || {};\n  if (f.feasible) {\n    el('span', '转正可行性检查：通过（可一键转为正式版）', feasBox, 'badge badge-ok');\n  } else {\n    el('span', '转正可行性检查：未通过', feasBox, 'badge badge-danger');\n    for (const r of (f.reasons || [])) {\n      el('p', '• ' + r, feasBox, 'muted');\n    }\n  }\n  $('promote-force-update').value = cand.forceUpdate ? 'true' : 'false';\n  $('promote-min-supported').value = String(cand.forceUpdate ? cand.versionCode : Math.max(1, cand.minSupportedVersionCode || 1));\n  $('promote-release-notes').value = cand.releaseNotes || '';\n  updatePromoteImpactHint();\n  if (btn) btn.disabled = role !== 'admin' || !f.feasible || Boolean(latestPromotePayload?.recentJobs?.some(j => j.isActive));\n}\n\nfunction renderPromoteJobPanel(job) {\n  const panel = $('promote-job-panel');\n  if (!panel) return;\n  if (!job) { panel.hidden = true; panel.replaceChildren(); return; }\n  panel.hidden = false;\n  panel.replaceChildren();\n  const head = el('div', undefined, panel, 'row-top');\n  el('strong', `云端转正任务 ${job.id} · v${job.versionName} (${job.versionCode})`, head);\n  const stMap = {\n    succeeded: ['发布成功', 'badge badge-ok'],\n    sync_failed: ['正式策略已生效 · 静态同步失败', 'badge badge-warn'],\n    failed: ['发布失败（已保留原正式版）', 'badge badge-danger']\n  };\n  const [stLabel, stCls] = stMap[job.status] || [`执行中：${job.currentStep}`, 'badge badge-warn'];\n  el('span', stLabel, head, stCls);\n  if (job.errorMessage) el('p', `说明：${job.errorMessage}`, panel, 'muted');\n  const grid = el('div', undefined, panel, 'promote-steps');\n  for (const [key, label] of PROMOTE_STEP_LABELS) {\n    const st = job.steps?.[key] || { status: 'pending', message: '' };\n    const cls = 'promote-step ' + (st.status === 'done' ? 'done' : st.status === 'running' ? 'running' : st.status === 'failed' ? 'failed' : '');\n    const box = el('div', undefined, grid, cls);\n    el('strong', label, box);\n    const txt = st.status === 'done' ? (st.message || '已完成') : st.status === 'running' ? (st.message || '执行中…') : st.status === 'failed' ? (st.message || '失败') : '等待中';\n    el('span', txt, box, 'muted');\n  }\n  if (job.status === 'sync_failed' && role === 'admin') {\n    const acts = el('div', undefined, panel, 'action-row');\n    const retryBtn = el('button', '重试同步静态节点', acts, 'btn-primary compact-btn');\n    retryBtn.type = 'button';\n    retryBtn.onclick = guarded(async () => {\n      const res = await api(`beta/promote/jobs/${job.id}/retry-sync`, { method: 'POST', body: '{}' });\n      showMessage('已重新调度静态镜像同步任务');\n      renderPromoteJobPanel(res.job);\n      startPromotePoll(res.job.id);\n    });\n  }\n}\n\nfunction startPromotePoll(jobId) {\n  if (promotePollTimer) clearTimeout(promotePollTimer);\n  promotePollTimer = setTimeout(async () => {\n    try {\n      const res = await api(`beta/promote/jobs/${jobId}`);\n      renderPromoteJobPanel(res.job);\n      if (res.job?.isActive) {\n        startPromotePoll(jobId);\n      } else {\n        await loadAll();\n      }\n    } catch {}\n  }, 3000);\n}\n\nfunction renderPromoteSection(data) {\n  latestPromotePayload = data;\n  const badge = $('promote-readiness-badge');\n  if (badge) {\n    badge.textContent = data?.cloudPromoteReady ? '云端转正就绪' : '缺少云端配置';\n    badge.className = data?.cloudPromoteReady ? 'badge badge-ok' : 'badge badge-warn';\n  }\n  const sel = $('promote-beta-select');\n  if (sel) {\n    const prevVal = pendingSelectBetaId || sel.value;\n    pendingSelectBetaId = '';\n    sel.replaceChildren();\n    const list = data?.candidates || [];\n    if (!list.length) {\n      el('option', '暂无可转正的私有内测版本', sel).value = '';\n    } else {\n      for (const c of list) {\n        const opt = el('option', `v${c.versionName} (Build ${c.versionCode}) · ${c.feasibility?.feasible ? '可转正' : '不可转正'}`, sel);\n        opt.value = c.id;\n      }\n      if (prevVal && list.some(c => c.id === prevVal)) sel.value = prevVal;\n    }\n    renderPromoteCandidateDetail();\n  }\n  const latestJob = data?.recentJobs?.[0] || null;\n  renderPromoteJobPanel(latestJob);\n  if (latestJob?.isActive) startPromotePoll(latestJob.id);\n  if (latestReleases?.length) renderReleases(latestReleases);\n}\n\nfunction openPromoteForRelease(releaseId) {\n  pendingSelectBetaId = releaseId || '';\n  switchView('publish', unifiedOwner ? {scoped:'android',returnView:'beta'} : {});\n  if (latestPromotePayload) renderPromoteSection(latestPromotePayload);\n  $('beta-promote-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });\n}\n\nif ($('promote-beta-select')) $('promote-beta-select').onchange = renderPromoteCandidateDetail;\nif ($('promote-force-update')) {\n  $('promote-force-update').onchange = () => {\n    const cand = (latestPromotePayload?.candidates || []).find(c => c.id === $('promote-beta-select')?.value);\n    if (cand && $('promote-force-update').value === 'true') {\n      $('promote-min-supported').value = String(cand.versionCode);\n    }\n    updatePromoteImpactHint();\n  };\n}\n$('promote-min-supported')?.addEventListener('input', updatePromoteImpactHint);\n\nif ($('btn-goto-promote-from-beta')) {\n  $('btn-goto-promote-from-beta').onclick = () => openPromoteForRelease(latestPromotePayload?.candidates?.[0]?.id || '');\n}\n\nif ($('beta-promote-form')) {\n  $('beta-promote-form').onsubmit = guarded(async () => {\n    if (role !== 'admin') throw Error('需要管理员权限');\n    const sourceReleaseId = $('promote-beta-select').value;\n    if (!sourceReleaseId) throw Error('请选择要转正的私有内测版本');\n    if (!$('promote-confirm-tested').checked) throw Error('请先勾选确认真机测试通过');\n    const secret = $('promote-publish-secret').value.trim();\n    if (!secret) throw Error('请输入独立发布确认密钥');\n    $('promote-publish-secret').value = '';\n    const btn = $('btn-start-beta-promote');\n    btn.disabled = true;\n    try {\n      const res = await api('beta/promote', {\n        method: 'POST',\n        headers: { 'X-Publish-Secret': secret },\n        body: JSON.stringify({\n          sourceReleaseId,\n          confirmRealDeviceTested: true,\n          confirmNonce: randomNonce(),\n          idempotencyKey: randomNonce(),\n          forceUpdate: $('promote-force-update').value === 'true',\n          minSupportedVersionCode: Number($('promote-min-supported').value),\n          releaseNotes: $('promote-release-notes').value,\n          syncTesting: $('promote-sync-testing').checked\n        })\n      });\n      showMessage('已授权并启动云端一键转正式版任务，关闭页面或锁屏后仍会继续在云端执行。');\n      renderPromoteJobPanel(res.job);\n      startPromotePoll(res.job.id);\n    } catch (err) {\n      btn.disabled = false;\n      throw err;\n    }\n  });\n}\n\nfunction renderModuleStatusBar() {\n  const bar = $('module-status-bar');\n  if(document.body.dataset.operationProduct!=='android'){bar.hidden=true;return;}\n  if (!bar) return;\n  const keys = Object.keys(moduleErrors);\n  if (!keys.length) {\n    bar.hidden = true;\n    bar.replaceChildren();\n    return;\n  }\n  bar.hidden = false;\n  bar.replaceChildren();\n  const head = el('div', undefined, bar, 'row-top');\n  el('strong', '部分模块加载异常（其他模块及已缓存数据仍可正常使用）', head);\n  for (const k of keys) {\n    const item = moduleErrors[k];\n    const row = el('div', undefined, bar, 'row-top');\n    row.style.marginTop = '6px';\n    el('span', `[${item.label}] ${item.message}`, row, 'muted');\n    const btn = el('button', '重试', row, 'btn-secondary compact-btn');\n    btn.type = 'button';\n    btn.onclick = guarded(() => runModule(k, true));\n  }\n}\n\nfunction renderStatsModule(s) {\n  const distBox = $('distributions');\n  if (!distBox) return;\n  distBox.replaceChildren();\n  for (const [key, rows] of Object.entries(s.distributions || {})) {\n    const box = el('div', undefined, distBox, 'card');\n    el('h2', DIST_KEY_ZH[key] || ('维度：' + key), box);\n    if (!rows.length) el('p', '暂无记录', box, 'muted');\n    for (const r of rows) {\n      const lbl = key === 'categories' ? (TYPES[r.label] || r.label) : key === 'statuses' ? (STATUSES[r.label] || r.label) : r.label;\n      el('p', lbl + ' · ' + r.count + ' 条', box);\n    }\n  }\n}\n\nfunction renderFeedbackAndLogsModule(f, append) {\n  latestFeedbackPayload = append && latestFeedbackPayload\n    ? { items: [...latestFeedbackPayload.items, ...(f.items || [])], nextCursor: f.nextCursor }\n    : f;\n  renderFeedbackItems(latestFeedbackPayload);\n  if (!append) $('logs-list').replaceChildren();\n  for (const r of (f.items || [])) {\n    if (r.log_bytes > 0) {\n      const lcard = el('article', undefined, $('logs-list'), 'row-item');\n      const ltop = el('div', undefined, lcard, 'row-top');\n      el('strong', r.id + ' · ' + (TYPES[r.category] || r.category) + ' (' + fmtBytes(r.log_bytes) + ')', ltop);\n      const lb = el('button', '打开日志详情', ltop, 'btn-secondary compact-btn');\n      lb.type = 'button';\n      lb.onclick = guarded(() => showFeedbackDetail(r.id));\n      el('p', '版本 v' + r.version + ' · 设备 ' + r.model + ' · ' + r.description, lcard, 'muted');\n    }\n  }\n  if (!$('logs-list').children.length) {\n    el('p', '当前筛选范围内暂无附带诊断日志的记录。', $('logs-list'), 'muted');\n  }\n  filterLoadedLogs();\n}\n\nfunction renderIssuesModule(i) {\n  latestIssues = i.items || [];\n  const issBox = $('issues');\n  issBox.replaceChildren();\n  if (!latestIssues.length) {\n    el('p', '暂无聚合问题记录。', issBox, 'muted');\n  }\n  for (const r of latestIssues) {\n    const card = el('article', undefined, issBox, 'row-item');\n    const top = el('div', undefined, card, 'row-top');\n    let feature = '';\n    try { feature = JSON.parse(r.example_metadata || '{}').feature || ''; } catch {}\n    el('strong', (r.note_title || ((TYPES[r.category] || r.category) + (feature ? ' · ' + feature : ''))) + ' · ' + r.feedback_count + ' 条反馈', top);\n    el('span', (r.workflow_stage ? (STAGES[r.workflow_stage] || r.workflow_stage) : ('待处理 ' + r.pending + ' 条')) + (r.target_version ? (' · 目标 v' + r.target_version) : ''), top, 'badge');\n    el('p', '涉及版本：' + r.versions + ' · 环境组合数：' + r.environment_count + ' · 最近出现：' + fmtTime(r.last_seen), card, 'muted');\n    if (r.sample_description) el('p', '代表性描述：' + r.sample_description, card);\n    const acts = el('div', undefined, card, 'action-row');\n    const copyCmd = el('button', '复制 AI 排查修复任务', acts, 'btn-secondary compact-btn');\n    copyCmd.type = 'button';\n    copyCmd.onclick = guarded(async () => {\n      await navigator.clipboard.writeText(\n        '检查听屿聚合问题 ' + r.issue_id + '（涉及版本 ' + r.versions + '，共 ' + r.feedback_count + ' 条真实反馈）。先运行 python tools/feedback.py pull --issue ' + r.issue_id + '，仅依据真实栈与调用链执行最小修复并补充回归测试，源码完成后标记为待测试，禁止自动发布正式版。'\n      );\n      showMessage('已复制聚合问题 AI 排查指令');\n    });\n  }\n  renderAiCollaboration();\n}\n\nasync function runModule(key, force = false, extra = {}) {\n  const append = Boolean(extra.append);\n  if (!force && !append && moduleUpdatedAt[key] && (Date.now() - moduleUpdatedAt[key] < 60000)) {\n    return { ok: true, cached: true };\n  }\n  if (moduleInFlight[key] && !append) return moduleInFlight[key];\n  const task = (async () => {\n    try {\n      if (key === 'stats') {\n        renderStatsModule(await api('stats'));\n      } else if (key === 'pro') {\n        await loadProOnly(force);\n      } else if (key === 'feedback') {\n        const f = await api('feedback?' + query + (append && cursor ? '&cursor=' + encodeURIComponent(cursor) : ''));\n        renderFeedbackAndLogsModule(f, append);\n      } else if (key === 'issues') {\n        renderIssuesModule(await api('issues?' + query));\n      } else if (key === 'overview') {\n        renderOverview(await api('overview'));\n      } else if (key === 'releases') {\n        const rels = await api('releases');\n        renderReleases(rels.items || []);\n      } else if (key === 'audit') {\n        const audits = await api('audit?limit=40');\n        renderAuditLogs(audits.items || []);\n      } else if (key === 'beta') {\n        renderBetaView(await api('beta/overview'));\n      } else if (key === 'telemetry') {\n        renderTelemetrySections(await api(buildTelemetryUrl(false)));\n      } else if (key === 'listening') {\n        await renderListeningStatsCard(listeningRange, force);\n      } else if (key === 'promote') {\n        renderPromoteSection(await api('beta/promote/candidates'));\n      }\n      delete moduleErrors[key];\n      moduleUpdatedAt[key] = Date.now();\n      renderModuleStatusBar();\n      return { ok: true };\n    } catch (err) {\n      const msg = (err && err.message) ? err.message : '加载失败';\n      moduleErrors[key] = { label: MODULE_LABELS[key] || key, message: msg };\n      renderModuleStatusBar();\n      return { ok: false, error: msg };\n    } finally {\n      if (!append) delete moduleInFlight[key];\n    }\n  })();\n  if (!append) moduleInFlight[key] = task;\n  return task;\n}\n\nasync function loadViewModules(view, force = false) {\n  const keys = VIEW_MODULES[view] || ['overview', 'telemetry', 'stats', 'feedback'];\n  await Promise.allSettled(keys.map(k => runModule(k, force)));\n}\n\nasync function loadAll(append = false) {\n  if (append) {\n    await runModule('feedback', true, { append: true });\n    return;\n  }\n  const keys = ['overview', 'telemetry', 'listening', 'stats', 'feedback', 'issues', 'releases', 'promote', 'audit', 'beta'];\n  await Promise.allSettled(keys.map(k => runModule(k, true)));\n}\n\n$('candidate-form').onsubmit = guarded(async e => {\n  if (role !== 'admin') throw Error('需要管理员权限');\n  const fd = new FormData(e.target);\n  const cnbUrl = String(fd.get('cnbUrl') || '').trim();\n  const githubUrl = String(fd.get('githubUrl') || '').trim();\n  const downloadUrls = [{ id: 'cnb-primary', label: 'CNB 国内高速主节点', url: cnbUrl, priority: 1 }];\n  if (githubUrl) downloadUrls.push({ id: 'github-backup', label: 'GitHub 备用节点', url: githubUrl, priority: 2 });\n\n  const payload = {\n    channel: String(fd.get('channel') || 'testing'),\n    versionName: String(fd.get('versionName') || '').trim(),\n    versionCode: Number(fd.get('versionCode')),\n    apkSizeBytes: Number(fd.get('apkSizeBytes')),\n    sha256: String(fd.get('sha256') || '').trim().toLowerCase(),\n    gitCommit: String(fd.get('gitCommit') || '').trim(),\n    cnbTag: String(fd.get('cnbTag') || '').trim(),\n    forceUpdate: fd.get('forceUpdate') === 'true',\n    minSupportedVersionCode: Number(fd.get('minSupportedVersionCode')),\n    releaseNotes: String(fd.get('releaseNotes') || ''),\n    downloadUrls,\n  };\n  await api('releases/candidates', { method: 'POST', body: JSON.stringify(payload) });\n  showMessage('候选版本已保存，请前往下方工作台执行节点探测与人工审核确认。');\n  await loadAll();\n});\n\n$('release-channel-filter').onchange = () => renderReleases(latestReleases);\n\n$('btn-pause-channel').onclick = guarded(async () => {\n  const ch = $('policy-ctl-channel').value;\n  const secret = $('policy-ctl-secret').value.trim();\n  if (!secret) throw Error('请输入独立发布确认密钥');\n  $('policy-ctl-secret').value = '';\n  await api('policy/' + ch + '/pause', {\n    method: 'POST',\n    headers: { 'X-Publish-Secret': secret },\n    body: JSON.stringify({ confirmNonce: randomNonce(), reason: $('policy-ctl-reason').value.trim() })\n  });\n  showMessage(`已暂停 [${CHANNEL_ZH[ch] || ch}] 的新版本更新推送。`);\n  await loadAll();\n});\n\n$('btn-unlock-channel').onclick = guarded(async () => {\n  const ch = $('policy-ctl-channel').value;\n  const secret = $('policy-ctl-secret').value.trim();\n  if (!secret) throw Error('请输入独立发布确认密钥');\n  $('policy-ctl-secret').value = '';\n  await api('policy/' + ch + '/unlock', {\n    method: 'POST',\n    headers: { 'X-Publish-Secret': secret },\n    body: JSON.stringify({ confirmNonce: randomNonce(), safeMinVersionCode: 1, reason: $('policy-ctl-reason').value.trim() || '管理员紧急解除强制更新限制' })\n  });\n  showMessage(`已签发紧急解除策略：[${CHANNEL_ZH[ch] || ch}] 所有旧版本客户端重新检查后将立即解除强制更新拦截！`);\n  await loadAll();\n});\n\nasync function makePairing(targetRole) {\n  const res = await api('pairings', { method: 'POST', body: JSON.stringify({ role: targetRole }) });\n  const out = $('pairing-output');\n  out.textContent = '单次 5 分钟安全登录链接（打开即销毁，请勿公开分享）：\\n' + res.url;\n  out.hidden = false;\n  try { await navigator.clipboard.writeText(res.url); showMessage('已生成并复制手机端 5 分钟一次性登录链接'); }\n  catch { showMessage('已生成一次性登录链接'); }\n}\n$('btn-make-admin-pairing').onclick = guarded(() => makePairing('admin'));\n$('btn-make-read-pairing').onclick = guarded(() => makePairing('read'));\n\n$('btn-enable-uploads').onclick = guarded(async () => {\n  await api('settings', { method: 'PATCH', body: JSON.stringify({ uploadsEnabled: true }) });\n  showMessage('已开启客户端云端反馈上传。');\n  await loadAll();\n});\n$('btn-disable-uploads').onclick = guarded(async () => {\n  await api('settings', { method: 'PATCH', body: JSON.stringify({ uploadsEnabled: false }) });\n  showMessage('已暂停客户端云端反馈上传；既有数据仍可正常浏览。');\n  await loadAll();\n});\n\nasync function enterConsole() {\n  const s = await api('session');\n  unifiedOwner=Boolean(s.driveAccess);\n  for(const n of document.querySelectorAll('[data-drive-only]')) n.hidden=!unifiedOwner;\n  unifiedController = createUnifiedController({session:s,navigate:switchView,message:showMessage,renderSupport:renderUnifiedSupport,renderManagement:renderUnifiedManagement,renderActivationOps,driveRenderer:driveApplication,renderOverview:renderUnifiedOverview,renderServiceStatus:renderUnifiedServiceStatus,renderStageWorkshop:createStageWorkshopAdminView,renderCharts:renderUnifiedCharts,renderVersionBars:renderUnifiedVersionBars});\n  role = s.role;\n  remotePublishReady = Boolean(s.remotePublishReady);\n  $('login-wrap').hidden = true;\n  $('dashboard').hidden = false;\n  $('role-badge').textContent = role === 'admin' ? '管理员' : '只读';\n  $('pause').hidden = role !== 'admin';\n  $('btn-probe-all-nodes').hidden = role !== 'admin';\n  $('btn-sync-downloads').hidden = role !== 'admin';\n  unifiedController.restoreHistory(true);\n}\n\n$('login').onsubmit = async e => {\n  e?.preventDefault();\n  const errBox = $('login-error');\n  if (errBox) { errBox.hidden = true; errBox.textContent = ''; }\n  const token = $('token').value.trim();\n  const remember = Boolean($('remember-7d')?.checked);\n  try {\n    await api('login', { method: 'POST', body: JSON.stringify({ token, remember }) });\n    await enterConsole();\n    $('token').value = '';\n    showMessage('');\n  } catch (err) {\n    const rawMsg = err?.message || '登录失败，请检查凭据';\n    const msg = rawMsg.includes('401') || rawMsg.includes('凭据无效')\n      ? '访问凭据不正确（若浏览器自动填充了旧密码，请清空后重新粘贴管理员凭据）'\n      : rawMsg;\n    if (errBox) { errBox.textContent = msg; errBox.hidden = false; }\n    showMessage(msg);\n  }\n};\n\n$('logout').onclick = guarded(async () => {\n  await api('logout', { method: 'POST' });\n  location.reload();\n});\n$('close').onclick = () => $('detail').close();\n$('refresh').onclick = guarded(() => unifiedController ? unifiedController.refresh() : loadViewModules(currentView, true));\n$('more').onclick = guarded(() => runModule('feedback', true, { append: true }));\n$('filters').onsubmit = guarded(async () => {\n  const p = new URLSearchParams();\n  for (const [k, v] of new FormData($('filters'))) {\n    if (v) p.set(k, ['since', 'until'].includes(k) ? String(new Date(v).getTime()) : v);\n  }\n  query = p.toString();\n  $('reset-filters').hidden = !query;\n  const extra = [...$('advanced-filters').querySelectorAll('input')].filter(input => input.value).length;\n  $('toggle-filters').textContent = extra ? '更多条件 (' + extra + ')' : '更多条件';\n  cursor = null;\n  await Promise.allSettled([runModule('feedback', true), runModule('issues', true)]);\n});\n$('pause').onclick = guarded(async () => {\n  await api('settings', { method: 'PATCH', body: JSON.stringify({ uploadsEnabled: false }) });\n  showMessage('上传已暂停；既有反馈仍可查看。');\n  await runModule('overview', true);\n});\n\nif ('serviceWorker' in navigator) {\n  navigator.serviceWorker.register('/admin/sw.js', { scope: '/admin' }).catch(() => {});\n}\n\nconst pairing = new URLSearchParams(location.hash.slice(1)).get('pairing');\nif (pairing) history.replaceState(null, '', '/admin');\nif (pairing) {\n  api('login', { method: 'POST', body: JSON.stringify({ pairing }) })\n    .then(enterConsole)\n    .catch(() => showMessage('一次性登录链接已使用或过期，请重新生成。'));\n} else {\n  enterConsole().catch(err => {\n    const msg = (err && err.message) ? err.message : '';\n    if (msg && !msg.includes('登录已过期')) showMessage(msg);\n  });\n}\n\n\nlet lastGeneratedBetaCode = '';\nfunction renderBetaView(data) {\n  const sum = data?.summary || {};\n  const box = $('beta-summary-kpis');\n  if (box) {\n    box.replaceChildren();\n    const cards = [\n      ['开发者授权设备', String(sum.developerDevices ?? 0), '长期有效，需二次确认撤销'],\n      ['普通内测设备', String(sum.testerDevices ?? 0), '默认30天，可随时批量撤销'],\n      ['当前有效授权总计', String(sum.activeAuthorizations ?? 0), `已过期 ${sum.expiredAuthorizations ?? 0} · 已撤销 ${sum.revokedAuthorizations ?? 0}`],\n      ['未使用有效邀请码', String(sum.pendingInvites ?? 0), sum.latestBetaRelease ? `最新内测 v${sum.latestBetaRelease.version_name} (${sum.latestBetaRelease.version_code})` : '暂无私有内测发布记录'],\n    ];\n    for (const [title, val, sub] of cards) {\n      const c = el('div', undefined, box, 'sub-card kpi-card');\n      el('span', title, c, 'muted');\n      el('strong', val, c);\n      el('span', sub, c, 'kpi-sub');\n    }\n  }\n\n  const invList = $('beta-invites-list');\n  if (invList) {\n    invList.replaceChildren();\n    const invites = data?.invites || [];\n    if (!invites.length) {\n      el('p', '暂无邀请码记录。', invList, 'muted');\n    } else {\n      for (const inv of invites.slice(0, 20)) {\n        const row = el('div', undefined, invList, 'row-item');\n        const top = el('div', undefined, row, 'row-top');\n        el('strong', `${inv.codeHint} · ${inv.role === 'developer' ? '开发者授权' : '普通内测'}`, top);\n        const stZh = inv.status === 'active' ? '待兑换' : inv.status === 'used' ? '已兑换' : inv.status === 'cancelled' ? '已取消' : '已过期';\n        el('span', stZh, top, inv.status === 'active' ? 'badge badge-ok' : 'badge');\n        el('p', `备注：${inv.note || '无'} · 邀请码截止：${fmtTime(inv.inviteExpiresAt)} · 授权时长：${inv.authDurationMs > 0 ? Math.round(inv.authDurationMs / 86400000) + ' 天' : '长期有效'}`, row, 'muted');\n        if (role === 'admin' && inv.status === 'active') {\n          const btnCancel = el('button', '取消作废', row, 'btn-secondary compact-btn');\n          btnCancel.type = 'button';\n          btnCancel.onclick = guarded(async () => {\n            await api(`beta/invites/${inv.id}/cancel`, { method: 'POST', body: '{}' });\n            showMessage('已取消该未使用邀请码');\n            await loadBetaOnly();\n          });\n        }\n      }\n    }\n  }\n\n  const devList = $('beta-devices-list');\n  if (devList) {\n    devList.replaceChildren();\n    const devices = data?.devices || [];\n    if (!devices.length) {\n      el('p', '暂无内测授权设备。可先生成一次性邀请码，在听屿 App「设置 → 关于与使用说明」连续点击版本号 7 次激活。', devList, 'muted');\n    } else {\n      for (const d of devices) {\n        const card = el('div', undefined, devList, 'row-item');\n        const top = el('div', undefined, card, 'row-top');\n        el('strong', `${d.note || d.deviceModel || d.id} (${d.role === 'developer' ? '开发者设备' : '普通内测设备'})`, top);\n        const stZh = d.status === 'active' ? '有效授权' : d.status === 'expired' ? '已过期' : '已撤销';\n        el('span', stZh, top, d.status === 'active' ? 'badge badge-ok' : d.status === 'revoked' ? 'badge badge-danger' : 'badge badge-warn');\n        el('p', `机型：${d.deviceModel || '未知'} · Android ${d.androidVersion || '-'} · 当前版本：${d.appVersionName ? 'v' + d.appVersionName + ' (' + d.appVersionCode + ')' : '未上报'} · 通道：${CHANNEL_ZH[d.activeChannel] || d.activeChannel}`, card, 'muted');\n        el('p', `激活：${fmtTime(d.activatedAt)} · 最近验证：${fmtTime(d.lastVerifiedAt)} · 到期：${d.expiresAt > 0 ? fmtTime(d.expiresAt) : '长期有效'}`, card, 'muted');\n        if (role === 'admin' && d.status !== 'revoked') {\n          const acts = el('div', undefined, card, 'action-row');\n          const bNote = el('button', '修改备注', acts, 'btn-secondary compact-btn');\n          bNote.type = 'button';\n          bNote.onclick = guarded(async () => {\n            const next = prompt('输入新的设备备注名称', d.note || '');\n            if (next === null) return;\n            await api(`beta/devices/${d.id}`, { method: 'PATCH', body: JSON.stringify({ note: next }) });\n            showMessage('已更新设备备注');\n            await loadBetaOnly();\n          });\n          if (d.role !== 'developer') {\n            const bExt = el('button', '延长30天', acts, 'btn-secondary compact-btn');\n            bExt.type = 'button';\n            bExt.onclick = guarded(async () => {\n              await api(`beta/devices/${d.id}`, { method: 'PATCH', body: JSON.stringify({ extendDays: 30 }) });\n              showMessage('已延长该设备授权有效期 30 天');\n              await loadBetaOnly();\n            });\n          }\n          const bRev = el('button', '撤销授权', acts, 'btn-danger compact-btn');\n          bRev.type = 'button';\n          bRev.onclick = guarded(async () => {\n            if (d.role === 'developer') {\n              if (!confirm('警告：即将撤销「开发者长期内测设备」授权，撤销后该手机将立即退回正式通道。确认继续吗？')) return;\n            } else {\n              if (!confirm(`确认撤销设备「${d.note || d.deviceModel || d.id}」的内测资格吗？`)) return;\n            }\n            await api(`beta/devices/${d.id}/revoke`, {\n              method: 'POST',\n              body: JSON.stringify({ confirmDeveloperRevoke: d.role === 'developer', reason: 'console_revoked' }),\n            });\n            showMessage('已撤销该设备内测授权');\n            await loadBetaOnly();\n          });\n        }\n      }\n    }\n  }\n}\n\nasync function loadBetaOnly() {\n  const data = await api('beta/overview');\n  renderBetaView(data);\n}\n\nif ($('beta-invite-role')) {\n  $('beta-invite-role').onchange = () => {\n    const isDev = $('beta-invite-role').value === 'developer';\n    $('beta-invite-days').value = isDev ? '0' : '30';\n  };\n}\nif ($('beta-invite-form')) {\n  $('beta-invite-form').onsubmit = guarded(async () => {\n    const res = await api('beta/invites', {\n      method: 'POST',\n      body: JSON.stringify({\n        role: $('beta-invite-role').value,\n        note: $('beta-invite-note').value,\n        inviteTtlMinutes: Number($('beta-invite-ttl').value || 5),\n        authDurationDays: Number($('beta-invite-days').value || 0),\n      }),\n    });\n    const inv = res.invite;\n    lastGeneratedBetaCode = inv.code;\n    $('beta-generated-code').textContent = inv.code;\n    $('beta-generated-meta').textContent = `类型：${inv.role === 'developer' ? '开发者长期授权' : '普通内测授权'} · 截止兑换：${fmtTime(inv.inviteExpiresAt)}`;\n    $('beta-generated-box').hidden = false;\n    await loadBetaOnly();\n  });\n}\nif ($('btn-copy-beta-code')) {\n  $('btn-copy-beta-code').onclick = guarded(async () => {\n    if (!lastGeneratedBetaCode) return;\n    await navigator.clipboard.writeText(lastGeneratedBetaCode);\n    showMessage('已复制邀请码到剪贴板');\n  });\n}\nif ($('btn-pause-beta-updates')) {\n  $('btn-pause-beta-updates').onclick = guarded(async () => {\n    const secret = prompt('请输入发布密钥（X-Publish-Secret）以暂停私有内测更新推送');\n    if (!secret) return;\n    const nonce = Array.from(crypto.getRandomValues(new Uint8Array(12))).map(b => b.toString(16).padStart(2, '0')).join('');\n    await api('policy/private_beta/pause', {\n      method: 'POST',\n      headers: { 'X-Publish-Secret': secret },\n      body: JSON.stringify({ confirmNonce: nonce, reason: 'console_pause_private_beta' }),\n    });\n    showMessage('已暂停私有内测更新推送');\n    await loadBetaOnly();\n  });\n}\nif ($('btn-revoke-all-testers')) {\n  $('btn-revoke-all-testers').onclick = guarded(async () => {\n    if (!confirm('确认一键撤销全部「普通内测人员」的授权吗？（开发者长期授权设备不受影响）')) return;\n    const res = await api('beta/devices/revoke-testers', { method: 'POST', body: '{}' });\n    showMessage(`已批量撤销 ${res.revokedCount || 0} 台普通内测设备授权`);\n    await loadBetaOnly();\n  });\n}\n\nlet lastGeneratedProCodes = [];\nlet lastGeneratedProMeta = null;\nlet latestProCircuitOpen = false;\nlet proSubTab = 'cards';\nlet proCardsPage = 1;\nlet proAccPage = 1;\nlet proReqPage = 1;\nlet proAdjustTargetId = '';\nconst PRO_CARD_TYPE_ZH = {\n  stage_trial: '舞台 Pro 体验卡',\n  stage_lifetime: '舞台 Pro 永久卡',\n  rear_quality_lifetime: '背屏画质 Pro（永久）',\n  hifi_trial: 'Hi-Fi Pro 体验卡',\n  hifi_monthly: 'Hi-Fi Pro 月卡',\n  hifi_yearly: 'Hi-Fi Pro 年卡',\n  hifi_lifetime: 'Hi-Fi Pro 永久卡',\n  full_trial: '全功能 Pro 体验卡',\n  full_monthly: '全功能 Pro 月卡',\n  full_yearly: '全功能 Pro 年卡',\n  full_lifetime: '全功能 Pro 永久卡',\n  internal_test: '内部测试卡',\n  trial: '音效 Pro 体验卡',\n  monthly: '音效 Pro 月卡',\n  yearly: '音效 Pro 年卡',\n  lifetime: '音效 Pro 永久卡',\n  ai_topup: 'AI 额度补充卡'\n};\nlet rearQualityPriceCents = 390;\nconst PRO_SCOPE_ZH = { stage_pro: '舞台 Pro', rear_quality: '背屏画质 Pro', sound_pro: '音效 Pro', hifi_pro: 'Hi-Fi Pro', full_pro: '全功能组合' };\nconst PRO_CARD_STATUS_ZH = { active: '未兑换', redeemed: '已兑换', disabled: '已停用', revoked: '已撤销', expired: '已过期' };\nconst PRO_REQ_STATUS_ZH = { completed: '成功', denied: '已拦截', uncertain_billed: '待核对/超时', refunded: '已退款', failed: '失败', reserved: '结算中', palette_failed: '配色失败已退次数' };\nconst PRO_ACTOR_ZH = { internal_test: '内部测试', promo: '限免活动', pro: '正式 Pro', admin_test: '管理员测试', denied: '未授权拦截' };\n\nfunction switchProSubTab(tab) {\n  proSubTab = tab;\n  for (const b of document.querySelectorAll('[data-protab]')) b.classList.toggle('active', b.dataset.protab === tab);\n  for (const p of document.querySelectorAll('.pro-pane')) p.hidden = p.dataset.propane !== tab;\n}\nfor (const b of document.querySelectorAll('[data-protab]')) {\n  b.onclick = () => { switchProSubTab(b.dataset.protab); void loadProTabData(false); };\n}\nfunction renderPager(containerId, page, total, pageSize, onPage) {\n  const box = $(containerId);\n  if (!box) return;\n  box.replaceChildren();\n  const totalPages = Math.max(1, Math.ceil((total || 0) / pageSize));\n  el('span', `共 ${total || 0} 条 · 第 ${page}/${totalPages} 页`, box, 'muted');\n  const acts = el('div', undefined, box, 'action-row');\n  const prev = el('button', '上一页', acts, 'btn-secondary compact-btn');\n  prev.type = 'button'; prev.disabled = page <= 1;\n  prev.onclick = () => onPage(page - 1);\n  const next = el('button', '下一页', acts, 'btn-secondary compact-btn');\n  next.type = 'button'; next.disabled = page >= totalPages;\n  next.onclick = () => onPage(page + 1);\n}\n\nasync function loadProOverview(fresh = false) {\n  const ov = await api('pro/overview' + (fresh ? '?fresh=1' : ''));\n  const ai = ov.aiService || {};\n  rearQualityPriceCents = Number(ai.rearQualityPriceCents) || 390;\n  const m = ai.metrics || {};\n  const b = ai.budgets || {};\n  const ops = ov.operations || {};\n  latestProCircuitOpen = Boolean(ai.circuitOpen);\n  if ($('pro-billing-note') && m.billingNote) $('pro-billing-note').textContent = m.billingNote;\n  const modeZh = ai.serviceMode === 'internal_test' ? '内部真实 AI 测试' : ai.serviceMode === 'public_pro' ? '正式 Pro 开放' : '仅本地模拟';\n  const kpiBox = $('pro-ai-kpis');\n  if (kpiBox) {\n    kpiBox.replaceChildren();\n    const rows = [\n      ['AI 服务状态', ai.aiEnabled ? (latestProCircuitOpen ? '已熔断暂停' : '已开启') : '已关闭', `开放范围：${modeZh} · 限免 ${ai.promoAiEnabled ? '开' : '关'} · 正式 Pro ${ai.publicProEnabled ? '开' : '关'} · Hi-Fi ${ai.hifiProEnabled !== false ? '开' : '关'}`],\n      ['用户构成', `音效 ${ops.soundProAccounts ?? ops.activeProAccounts ?? 0} · Hi-Fi ${ops.hifiProAccounts ?? 0}`, `组合 ${ops.fullProAccounts ?? 0} · 体验卡 ${ops.trialProAccounts ?? 0} · 限免 ${ops.promoTrialAccounts ?? 0} · 内测 ${ops.internalTesterAccounts ?? 0}`],\n      ['今日请求 / 拦截', `${m.todayRequests ?? 0} 次`, `失败 ${m.failedRequests ?? 0} · 限流 ${m.rateLimitedRequests ?? 0}`],\n      ['今日 Token / 费用', `${m.todayTokens ?? 0}`, `预估 ¥${Number(m.todayEstimatedCostRmb ?? 0).toFixed(4)}（上限 ${b.dailyTestTokenCap ?? 5000}）`],\n      ['本月 Token / 费用', `${m.monthTokens ?? 0}`, `预估 ¥${Number(m.monthEstimatedCostRmb ?? 0).toFixed(4)}（月限 ${b.monthlyTokenCap ?? 100000}）`],\n      ['累计 Token / 费用', `${m.totalTokens ?? 0}`, `预估 ¥${Number(m.totalEstimatedCostRmb ?? 0).toFixed(4)} · 内测 ${m.internalTestTokens ?? 0} · 限免 ${m.promoTokens ?? 0} · 正式 ${m.paidProTokens ?? 0}`],\n    ];\n    for (const [t, v, s] of rows) {\n      const c = el('div', undefined, kpiBox, 'card kpi-card');\n      el('span', t, c, 'muted'); el('strong', v, c); el('span', s, c, 'kpi-sub');\n    }\n  }\n  const bars = $('pro-budget-bars');\n  if (bars) {\n    bars.replaceChildren();\n    const items = [\n      ['今日测试 Token 预算', Number(m.todayTokens || 0), Math.max(1, Number(b.dailyTestTokenCap || 5000))],\n      ['首轮累计测试 Token 预算', Number(m.totalTokens || 0), Math.max(1, Number(b.roundTestTokenCap || 20000))],\n      ['本月全局 Token 预算', Number(m.monthTokens || 0), Math.max(1, Number(b.monthlyTokenCap || 100000))],\n    ];\n    for (const [lbl, used, cap] of items) {\n      const row = el('div', undefined, bars, 'bar-row');\n      const top = el('div', undefined, row, 'row-top');\n      el('span', lbl, top);\n      el('span', `${used} / ${cap} (${Math.min(100, Math.round((used / cap) * 100))}%)`, top, 'muted');\n      const tr = el('div', undefined, row, 'bar-track');\n      const fl = el('div', undefined, tr, 'bar-fill');\n      fl.style.width = `${Math.min(100, Math.max(2, Math.round((used / cap) * 100)))}%`;\n    }\n  }\n  if ($('pro-secret-status')) $('pro-secret-status').textContent = `DOUBAO_API_KEY：${ai.secretConfigured ? '已安全配置（Worker Secret）' : '未配置'} · 环境变量 AI_TUNER_ENABLED=${ai.envFlagEnabled ? 'true' : 'false'}`;\n  if ($('pro-ai-enabled')) $('pro-ai-enabled').value = String(Boolean(ai.aiEnabled));\n  if ($('pro-service-mode')) $('pro-service-mode').value = ai.serviceMode || 'internal_test';\n  if ($('pro-promo-enabled')) $('pro-promo-enabled').value = String(Boolean(ai.promoAiEnabled));\n  if ($('pro-public-enabled')) $('pro-public-enabled').value = String(Boolean(ai.publicProEnabled));\n  if ($('pro-hifi-enabled')) $('pro-hifi-enabled').value = String(ai.hifiProEnabled !== false);\n  if ($('pro-model-id')) $('pro-model-id').value = ai.doubaoModelId && ai.doubaoModelId !== '未配置' ? ai.doubaoModelId : '';\n  if ($('pro-daily-token-cap')) $('pro-daily-token-cap').value = String(b.dailyTestTokenCap ?? 5000);\n  if ($('pro-round-token-cap')) $('pro-round-token-cap').value = String(b.roundTestTokenCap ?? 20000);\n  if ($('pro-monthly-token-cap')) $('pro-monthly-token-cap').value = String(b.monthlyTokenCap ?? 100000);\n  if ($('pro-tester-daily-calls')) $('pro-tester-daily-calls').value = String(b.perTesterDailyCalls ?? 10);\n  if ($('pro-daily-calls')) $('pro-daily-calls').value = String(b.perProDailyCalls ?? 30);\n  if ($('btn-pro-circuit-toggle')) $('btn-pro-circuit-toggle').textContent = latestProCircuitOpen ? '解除紧急熔断' : '紧急熔断停用';\n}\n\nasync function loadProCards() {\n  const q = encodeURIComponent(($('pro-cards-search')?.value || '').trim());\n  const t = encodeURIComponent($('pro-cards-type-filter')?.value || '');\n  const sc = encodeURIComponent($('pro-cards-scope-filter')?.value || '');\n  const s = encodeURIComponent($('pro-cards-status-filter')?.value || '');\n  const cards = await api(`pro/cards?page=${proCardsPage}&pageSize=15&q=${q}&type=${t}&scope=${sc}&status=${s}&authorizationChannel=${encodeURIComponent($('pro-cards-auth-filter')?.value||'')}&validityType=${encodeURIComponent($('pro-cards-validity-filter')?.value||'')}`);\n  const cList = $('pro-cards-list');\n  if (cList) {\n    cList.replaceChildren();\n    const rows = cards.items || [];\n    if (!rows.length) el('p', '暂无符合条件的卡密记录', cList, 'muted');\n    for (const c of rows) {\n      const item = el('div', undefined, cList, 'sub-card');\n      const top = el('div', undefined, item, 'row-top');\n      const left = el('label', undefined, top);\n      left.style.display = 'flex'; left.style.alignItems = 'center'; left.style.gap = '6px'; left.style.flexWrap = 'wrap';\n      if (role === 'admin' && c.status === 'active') {\n        const cb = document.createElement('input'); cb.type = 'checkbox'; cb.className = 'pro-card-cb'; cb.value = c.id; left.append(cb);\n      }\n      const scopeLabel = c.card_type === 'ai_topup' ? 'AI 通用次数' : c.card_type === 'internal_test' ? '内部测试全权益' : (PRO_SCOPE_ZH[c.entitlement_scope || 'sound_pro'] || c.entitlement_scope || '音效 Pro');\n      el('strong', `****-${c.code_hint} · ${PRO_CARD_TYPE_ZH[c.card_type] || c.card_type}`, left);\n      el('span', '听屿 Android · '+(c.authorizationChannel==='beta'||c.card_type==='internal_test'?'内测授权':'正式授权'), left, 'badge product-badge product-android');\n      el('span', scopeLabel + (c.rear_quality_included && c.entitlement_scope !== 'rear_quality' ? ' + 背屏画质 Pro' : ''), left, 'badge');\n      el('span', PRO_CARD_STATUS_ZH[c.status] || c.status, top, c.status === 'active' ? 'badge badge-ok' : c.status === 'redeemed' ? 'badge' : 'badge badge-warn');\n      const durText = c.card_type === 'ai_topup' ? '补充 AI 次数（不改会员期限）' : (Number(c.duration_days || 0) === 0 ? '永久有效' : c.duration_days + ' 天');\n      const noteText = c.note ? ` · 备注 ${c.note}` : '';\n      el('p', `有效期 ${durText} · AI 次数 ${c.ai_calls_grant} · 设备上限 ${c.max_devices} · 批次 ${c.batch_id}${noteText}${c.redeemed_account_id ? ' · 兑换账户 ' + c.redeemed_account_id : ''}`, item, 'muted');\n      if (role === 'admin' && c.status === 'active') {\n        const acts = el('div', undefined, item, 'action-row');\n        const bDis = el('button', '停用', acts, 'btn-secondary compact-btn'); bDis.type = 'button';\n        bDis.onclick = guarded(async () => { if(!confirm('听屿 Android：确认停用这张未兑换卡密？'))return; await api(`pro/cards/${c.id}/disable`, { method: 'POST', body: '{}' }); await loadProCards(); });\n        const bRev = el('button', '撤销', acts, 'btn-danger compact-btn'); bRev.type = 'button';\n        bRev.onclick = guarded(async () => { if(!confirm('听屿 Android：确认撤销这张未兑换卡密？'))return; await api(`pro/cards/${c.id}/revoke`, { method: 'POST', body: '{}' }); await loadProCards(); });\n      }\n    }\n  }\n  renderPager('pro-cards-pager', cards.page || 1, cards.total || 0, cards.pageSize || 15, p => { proCardsPage = p; void loadProCards(); });\n}\n\nfunction renderProRecoverySummary(item,a,nowMs) {\n  const labels={available:'已配置（不能验证用户本地保存的副本）',unknown:'未能确认',suspended:'账户已停用'};\n  const results={success:'恢复成功',denied:'已拒绝',failed:'恢复失败'};\n  const reasons={recovered:'授权恢复完成',device_limit_reached:'设备名额已满',device_key_mismatch:'设备身份不匹配',account_suspended:'账户停用',recovery_conflict:'恢复发生冲突',recovery_consumed:'恢复码已使用'};\n  const read=(dict,value,fallback='未能确认')=>Object.prototype.hasOwnProperty.call(dict,value)?dict[value]:fallback;\n  const date=x=>Number.isFinite(Number(x))&&Number(x)>0?fmtTime(Number(x)):'暂无记录';\n  const block=el('div',undefined,item,'sub-card');\n  el('strong','听屿 Android · 换机恢复诊断',block);\n  const tiers=[];\n  if(a.is_internal_tester)tiers.push('内部测试');\n  else {if(a.tier==='pro')tiers.push('音效 Pro');if(a.hifi_tier==='pro'||a.hifi_pro_active)tiers.push('Hi-Fi Pro');if(a.rear_quality_source)tiers.push('背屏画质 Pro');}\n  el('p','所属产品：听屿 Android · 权益：'+(tiers.join('、')||'普通账户 / 未识别 Pro 权益'),block,'muted');\n  const devices=a.active_device_count;\n  el('p','绑定状态：'+(devices==null?'未能确认':Number(devices)>0?'已绑定 '+Number(devices)+' 台设备':'当前未绑定')+' · 最近解绑：'+date(a.last_unbound_at),block,'muted');\n  el('p','恢复码状态：'+read(labels,a.recovery_state),block,'muted');\n  el('p','最近恢复尝试：'+date(a.last_recovery_at),block,'muted');\n  if(a.last_recovery_at)el('p','结果：'+read(results,a.last_recovery_result)+' · 原因：'+read(reasons,a.last_recovery_reason),block,'muted');\n  el('small','仅展示账户状态与审计摘要，不显示恢复码或校验凭据。没有记录不代表未发生失败。',block,'muted');\n}\nasync function loadProAccounts() {\n  const q = encodeURIComponent(($('pro-acc-search')?.value || '').trim());\n  const f = encodeURIComponent($('pro-acc-filter')?.value || 'all');\n  const accs = await api(`pro/accounts?page=${proAccPage}&pageSize=15&q=${q}&filter=${f}`);\n  const aList = $('pro-accounts-list');\n  if (aList) {\n    aList.replaceChildren();\n    const devs = accs.devices || [];\n    const rows = accs.items || accs.accounts || [];\n    if (!rows.length) el('p', '暂无符合条件的 Pro 用户', aList, 'muted');\n    const nowMs = Date.now();\n    for (const a of rows) {\n      const item = el('div', undefined, aList, 'sub-card');\n      const top = el('div', undefined, item, 'row-top');\n      const roleTag = a.is_internal_tester ? '内部测试' : (String(a.card_types || '').match(/monthly|yearly|lifetime/) ? '正式 Pro' : (Number(a.promo_expires_at || 0) > nowMs ? '限免体验' : (String(a.card_types || '').includes('trial') ? '体验卡' : '正式/累计 Pro')));\n      el('strong', `${a.id} · ${roleTag}`, top);\n      el('span', a.status === 'active' ? '正常' : '已停用', top, a.status === 'active' ? 'badge badge-ok' : 'badge badge-danger');\n      const soundLabel = a.is_internal_tester ? '内部测试永久' : (a.tier === 'pro' ? (Number(a.pro_expires_at || 0) === 0 ? '永久' : (Number(a.pro_expires_at) > nowMs ? '至 ' + fmtTime(a.pro_expires_at) : '已到期')) : '未开通');\n      const hifiLabel = a.is_internal_tester ? '内部测试永久' : (a.hifi_tier === 'pro' ? (Number(a.hifi_expires_at || 0) === 0 ? '永久' : (Number(a.hifi_expires_at) > nowMs ? '至 ' + fmtTime(a.hifi_expires_at) : '已到期')) : '未开通');\n      const promoLine = Number(a.promo_expires_at || 0) > 0 ? ` · 限免剩余 ${a.promo_ai_calls_remaining || 0} 次（已用 ${a.promo_ai_calls_used || 0} 次 / ${a.promo_ai_tokens_used || 0} Tokens，至 ${fmtTime(a.promo_expires_at)}）` : '';\n      el('p', `音效 Pro：${soundLabel} · Hi-Fi Pro：${hifiLabel}`, item, 'muted');\n      if (a.rear_quality_source) el('p', '背屏画质 Pro · ' + (a.rear_quality_expires_at ? ('有效至 ' + new Date(a.rear_quality_expires_at).toLocaleDateString()) : '永久') + ' · ' + ({card: '画质卡兑换', bundle: '组合卡包含', legacy_sound_pro: '老音效 Pro 赠送'}[a.rear_quality_source] || ''), item, 'muted');\n      el('p', `剩余 AI ${a.ai_calls_remaining} 次 · 已用 ${a.ai_calls_used || 0} 次（${a.ai_tokens_used || 0} Tokens）· 绑定设备 ${a.active_device_count ?? 0}/${a.max_devices}${promoLine}`, item, 'muted');\n      renderProRecoverySummary(item,a,nowMs);\n      if (role === 'admin') {\n        const acts = el('div', undefined, item, 'action-row');\n        const bAdj = el('button', '调整额度/有效期', acts, 'btn-secondary compact-btn'); bAdj.type = 'button';\n        bAdj.onclick = () => {\n          proAdjustTargetId = a.id;\n          $('pro-adjust-acc-label').textContent = `账户：${a.id} · 音效(${soundLabel}) · Hi-Fi(${hifiLabel}) · 剩余 AI ${a.ai_calls_remaining} 次`;\n          $('pro-adj-calls-delta').value = '0';\n          $('pro-adj-extend-days').value = '0';\n          $('pro-adj-lifetime').value = 'keep';\n          if ($('pro-adj-hifi')) $('pro-adj-hifi').value = 'keep';\n          if ($('pro-adj-max-devices')) $('pro-adj-max-devices').value = String(a.max_devices || 2);\n          $('pro-adj-tester').value = a.is_internal_tester ? 'true' : 'false';\n          $('pro-adjust-account-modal').showModal();\n        };\n        const bSt = el('button', a.status === 'active' ? '停用账户' : '恢复账户', acts, a.status === 'active' ? 'btn-danger compact-btn' : 'btn-primary compact-btn'); bSt.type = 'button';\n        bSt.onclick = guarded(async () => { await api(`pro/accounts/${a.id}/status`, { method: 'POST', body: JSON.stringify({ status: a.status === 'active' ? 'suspended' : 'active' }) }); await loadProAccounts(); });\n        const bRec = el('button', '重置恢复码', acts, 'btn-secondary compact-btn'); bRec.type = 'button';\n        bRec.onclick = guarded(async () => {\n          if (!navigator.clipboard?.writeText) { showMessage('此浏览器无法安全复制新恢复码。请使用支持剪贴板的 HTTPS 管理页面后再重置。'); return; }\n          if (!confirm(`仅在已核实 ${a.id} 所属用户身份及真实授权凭据后重置。此操作立即使旧码失效，新码只能在本次安全交付窗口复制。确认已核验并重置？`)) return;\n          const r = await api(`pro/accounts/${a.id}/reset-recovery`, { method: 'POST', body: JSON.stringify({confirm:true,verifiedPurchase:true}) });\n          if (typeof r.recoveryCode==='string' && r.recoveryCode) {\n            let code=r.recoveryCode;delete r.recoveryCode;\n            const d=el('dialog',undefined,document.body,'dialog');d.setAttribute('aria-label','一次性新恢复码安全交付');\n            el('h2','已生成新恢复码',d);\n            el('p','仅供已核验授权的本人安全交付，不在页面、记录或详情显示完整恢复码。关闭后无法重新查看本次生成的新码。',d);\n            const result=el('p','尚未复制',d,'muted');result.setAttribute('role','status');\n            let copied=false;\n            const copy=el('button','复制新恢复码',d,'btn-primary');copy.type='button';copy.onclick=async()=>{try{await navigator.clipboard.writeText(code);copied=true;result.textContent='已复制。请仅通过安全渠道交付授权本人。';}catch{result.textContent='无法访问剪贴板，未丢弃新码。请允许访问后重试。';}};\n            const close=el('button','关闭',d,'btn-secondary');close.type='button';close.onclick=()=>{if(copied||confirm('新码尚未成功复制。确认关闭并永久丢弃本次返回的新码？'))d.close()};\n            d.addEventListener('cancel',e=>{if(!copied&&!confirm('新码尚未复制。确认关闭？'))e.preventDefault()});d.addEventListener('close',()=>{code='';d.remove()},{once:true});d.showModal();\n          }\n          await loadProAccounts();\n        });\n      }\n      for (const d of devs.filter(x => x.account_id === a.id)) {\n        const row = el('div', undefined, item, 'row-top');\n        el('span', `已绑定设备：${d.device_label} (${d.app_version_name || '-'}) · 最近验证 ${fmtTime(d.last_verified_at)}`, row, 'muted');\n        if (role === 'admin') {\n          const bU = el('button', '解绑设备', row, 'btn-secondary compact-btn'); bU.type = 'button';\n          bU.onclick = guarded(async () => { await api(`pro/devices/${d.id}/unbind`, { method: 'POST', body: '{}' }); await loadProAccounts(); });\n        }\n      }\n    }\n  }\n  renderPager('pro-acc-pager', accs.page || 1, accs.total || 0, accs.pageSize || 15, p => { proAccPage = p; void loadProAccounts(); });\n}\n\nasync function loadProRequests() {\n  const q = encodeURIComponent(($('pro-req-search')?.value || '').trim());\n  const st = encodeURIComponent($('pro-req-status-filter')?.value || '');\n  const ac = encodeURIComponent($('pro-req-actor-filter')?.value || '');\n  const feature = encodeURIComponent($('pro-req-feature-filter')?.value || '');\n  const data = await api(`pro/requests?page=${proReqPage}&pageSize=20&q=${q}&status=${st}&actorType=${ac}&feature=${feature}`);\n  const box = $('pro-requests-list');\n  if (box) {\n    box.replaceChildren();\n    const rows = data.items || [];\n    if (!rows.length) el('p', '暂无 AI 使用或拦截记录', box, 'muted');\n    else {\n      const sc = el('div', undefined, box, 'table-scroll');\n      const tbl = el('table', undefined, sc, 'data-table');\n      const hd = el('tr', undefined, el('thead', undefined, tbl));\n      for (const h of ['时间', '账户', '身份', '功能', '状态', 'Input/Output/Total', '耗时', '预估 RMB', '失败原因']) el('th', h, hd);\n      const tb = el('tbody', undefined, tbl);\n      for (const r of rows) {\n        const tr = el('tr', undefined, tb);\n        el('td', fmtTime(r.created_at), tr, 'muted');\n        el('td', r.device_id || '-', tr);\n        el('td', PRO_ACTOR_ZH[r.actor_type] || r.actor_type || '-', tr);\n        el('td', r.feature === 'palette' ? 'AI 灵感配色' : 'AI 调音师', tr);\n        el('td', PRO_REQ_STATUS_ZH[r.status] || r.status, tr);\n        el('td', `${r.prompt_tokens || 0}/${r.completion_tokens || 0}/${r.total_tokens || 0}`, tr);\n        el('td', r.latency_ms ? `${r.latency_ms}ms` : '-', tr, 'muted');\n        el('td', `¥${Number(r.estimated_cost_rmb || 0).toFixed(4)}`, tr);\n        el('td', r.error_code ? `${r.error_code}${r.error_message ? ' · ' + r.error_message : ''}` : '-', tr, 'muted');\n      }\n    }\n  }\n  renderPager('pro-req-pager', data.page || 1, data.total || 0, data.pageSize || 20, p => { proReqPage = p; void loadProRequests(); });\n}\n\nasync function loadProTabData(fresh = false) {\n  if (proSubTab === 'overview' || proSubTab === 'settings') await loadProOverview(fresh);\n  else if (proSubTab === 'promo') await loadProPromos();\n  else if (proSubTab === 'products') await loadProProducts();\n  else if (proSubTab === 'cards') await Promise.all([loadProCards(), loadProProducts()]);\n  else if (proSubTab === 'accounts') await loadProAccounts();\n  else if (proSubTab === 'requests') await loadProRequests();\n}\n\nasync function loadProOnly(fresh = false) {\n  await loadProOverview(fresh);\n  if (proSubTab !== 'overview' && proSubTab !== 'settings') await loadProTabData(fresh);\n}\n\nif ($('btn-pro-refresh')) $('btn-pro-refresh').onclick = guarded(() => loadProTabData(true));\nif ($('btn-pro-cards-search')) $('btn-pro-cards-search').onclick = guarded(() => { proCardsPage = 1; return loadProCards(); });\nif ($('pro-cards-search')) $('pro-cards-search').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); proCardsPage = 1; void loadProCards(); } };\nfor (const id of ['pro-cards-type-filter','pro-cards-auth-filter','pro-cards-validity-filter']) if ($(id)) $(id).onchange = guarded(() => { proCardsPage = 1; return loadProCards(); });\nfor (const pill of document.querySelectorAll('#pro-cards-scope-pills [data-card-scope]')) {\n  pill.onclick = guarded(async () => {\n    for (const p of document.querySelectorAll('#pro-cards-scope-pills [data-card-scope]')) p.classList.toggle('active', p === pill);\n    if ($('pro-cards-scope-filter')) $('pro-cards-scope-filter').value = pill.dataset.cardScope || '';\n    proCardsPage = 1;\n    await loadProCards();\n  });\n}\nfor (const pill of document.querySelectorAll('#pro-cards-status-pills [data-card-status]')) {\n  pill.onclick = guarded(async () => {\n    for (const p of document.querySelectorAll('#pro-cards-status-pills [data-card-status]')) p.classList.toggle('active', p === pill);\n    if ($('pro-cards-status-filter')) $('pro-cards-status-filter').value = pill.dataset.cardStatus || '';\n    proCardsPage = 1;\n    await loadProCards();\n  });\n}\nif ($('btn-pro-cards-select-all')) $('btn-pro-cards-select-all').onclick = () => {\n  const cbs = [...document.querySelectorAll('.pro-card-cb')];\n  if (!cbs.length) return showMessage('当前页暂无可操作（未兑换）卡密');\n  const allChecked = cbs.every(cb => cb.checked);\n  for (const cb of cbs) cb.checked = !allChecked;\n};\nif ($('btn-pro-acc-search')) $('btn-pro-acc-search').onclick = guarded(() => { proAccPage = 1; return loadProAccounts(); });\nif ($('btn-pro-req-search')) $('btn-pro-req-search').onclick = guarded(() => { proReqPage = 1; return loadProRequests(); });\nif ($('btn-close-create-card-modal')) $('btn-close-create-card-modal').onclick = () => $('pro-create-card-modal').close();\nif ($('btn-close-adjust-acc-modal')) $('btn-close-adjust-acc-modal').onclick = () => $('pro-adjust-account-modal').close();\nif ($('btn-pro-cards-batch-disable')) $('btn-pro-cards-batch-disable').onclick = guarded(async () => {\n  const ids = [...document.querySelectorAll('.pro-card-cb:checked')].map(el => el.value);\n  if (!ids.length) throw Error('请先勾选需要停用的未兑换卡密');\n  if(!confirm('听屿 Android：确认停用所选 '+ids.length+' 张未兑换卡密？')) return;\n  await api('pro/cards/batch-mutate', { method: 'POST', body: JSON.stringify({ ids, nextStatus: 'disabled' }) });\n  showMessage(`已批量停用 ${ids.length} 张卡密`);\n  await loadProCards();\n});\nif ($('btn-pro-cards-batch-revoke')) $('btn-pro-cards-batch-revoke').onclick = guarded(async () => {\n  const ids = [...document.querySelectorAll('.pro-card-cb:checked')].map(el => el.value);\n  if (!ids.length) throw Error('请先勾选需要撤销的未兑换卡密');\n  if(!confirm('听屿 Android：确认撤销所选 '+ids.length+' 张未兑换卡密？')) return;\n  await api('pro/cards/batch-mutate', { method: 'POST', body: JSON.stringify({ ids, nextStatus: 'revoked' }) });\n  showMessage(`已批量撤销 ${ids.length} 张卡密`);\n  await loadProCards();\n});\nif ($('btn-pro-test-connectivity')) $('btn-pro-test-connectivity').onclick = guarded(async () => {\n  const box = $('pro-connectivity-result');\n  box.hidden = false;\n  box.textContent = '正在执行受控豆包 AI 连通性测试…';\n  const res = await api('pro/test-connectivity', { method: 'POST', body: '{}' });\n  box.textContent = `连通性测试成功 · 模型 ${res.model} · 耗时 ${res.latencyMs}ms · 消耗 ${res.usage?.totalTokens ?? 0} Tokens`;\n  await loadProOverview(true);\n});\nif ($('btn-pro-circuit-toggle')) $('btn-pro-circuit-toggle').onclick = guarded(async () => { await api('pro/ai-config', { method: 'PATCH', body: JSON.stringify({ circuitOpen: !latestProCircuitOpen }) }); await loadProOverview(true); });" + "\n" + String.raw `
if ($('pro-ai-config-form')) $('pro-ai-config-form').onsubmit = guarded(async () => {
  await api('pro/ai-config', { method: 'PATCH', body: JSON.stringify({ aiEnabled: $('pro-ai-enabled').value === 'true', serviceMode: $('pro-service-mode').value, promoAiEnabled: $('pro-promo-enabled') ? $('pro-promo-enabled').value === 'true' : false, publicProEnabled: $('pro-public-enabled').value === 'true', hifiProEnabled: $('pro-hifi-enabled') ? $('pro-hifi-enabled').value === 'true' : true, doubaoModelId: $('pro-model-id').value, dailyTestTokenCap: Number($('pro-daily-token-cap').value), roundTestTokenCap: Number($('pro-round-token-cap').value), monthlyTokenCap: Number($('pro-monthly-token-cap').value), perTesterDailyCalls: Number($('pro-tester-daily-calls').value), perProDailyCalls: Number($('pro-daily-calls').value) }) });
  showMessage('已保存 Pro 服务与预算配置');
  await loadProOverview(true);
});

const CARD_VALIDITY_DEFAULTS = {
  trial: { label: '体验卡', days: 7, defaultAi: 0 },
  monthly: { label: '月卡', days: 30, defaultAi: 30 },
  yearly: { label: '年卡', days: 365, defaultAi: 200 },
  lifetime: { label: '永久卡', days: 0, defaultAi: 300 },
};
let cardBuilderState = {
  mode: 'entitlement',
  unlockSound: true,
  unlockHifi: false,
  unlockRear: false,
  validity: 'trial',
  daysManuallyEdited: false,
  aiManuallyEdited: false,
};

let shopProducts = [];
let shopGroups = {};

async function loadProProducts() {
  const catalog = await api('pro/products');
  shopProducts = catalog.products.filter(p => p.saleEnabled !== false);
  shopGroups = Object.fromEntries(Object.entries(catalog.groups || {}).filter(([kind]) => shopProducts.some(p => p.group === kind)));
  if ($('pro-shop-qq')) $('pro-shop-qq').value = catalog.contacts.qq;
  const editor = $('pro-shop-products');
  editor?.replaceChildren();
  const selector = $('pro-card-product');
  const previous = selector?.value || '';
  if (selector) selector.replaceChildren(new Option('手动配置', ''));
  for (const [kind, config] of Object.entries(shopGroups)) {
    if (!editor) break;
    const title = shopProducts.find(product => product.group === kind)?.title || kind;
    const header = el('div', title, editor, 'span-full');
    const link = el('label', '爱发电商品链接', editor);
    Object.assign(el('input', undefined, link), {id:'shop-url-' + kind, type:'url', maxLength:160, value:config.afdianUrl});
    const state = el('label', '购买状态', editor);
    const choice = el('select', undefined, state);
    choice.id = 'shop-state-' + kind;
    for (const [value, label] of [['on','开放购买'],['off','暂停购买']]) el('option', label, choice).value = value;
    choice.value = config.enabled ? 'on' : 'off';
    header.id = 'shop-group-' + kind;
  }
  for (const product of shopProducts) {
    selector?.append(new Option(product.title + ' · ' + product.spec, product.id));
    if (!editor) continue;
    const nextGroup = Object.keys(shopGroups)[Object.keys(shopGroups).indexOf(product.group) + 1];
    const row = el('label', product.title + ' · ' + product.spec + '（元）', editor);
    if (nextGroup) editor.insertBefore(row, $('shop-group-' + nextGroup));
    const price = el('input', undefined, row);
    Object.assign(price, {id: 'shop-price-' + product.id, type: 'number', min: product.group === 'stage' ? '0' : '0.01', step: '0.01', required: true, value: (product.priceCents / 100).toFixed(2)});
    if (product.aiCalls) {
      const label = el('label', product.title + ' · ' + product.spec + '（AI 次数）', editor);
      if (nextGroup) editor.insertBefore(label, $('shop-group-' + nextGroup));
      Object.assign(el('input', undefined, label), {id:'shop-ai-' + product.id, type:'number', min:'1', step:'1', required:true, value:product.aiCalls});
    }
  }
  if (selector) selector.value = previous;
  syncCardBuilder();
}

if ($('pro-products-form')) $('pro-products-form').onsubmit = guarded(async () => {
  if (!shopProducts.length) throw Error('请刷新商品配置');
  const products = Object.fromEntries(shopProducts.map(p => [p.id, {
    priceCents: Math.round(Number($('shop-price-' + p.id).value) * 100),
    aiCalls: Number($('shop-ai-' + p.id)?.value || 0),
  }]));
  const groups = Object.fromEntries(Object.keys(shopGroups).map(kind => [kind, {
    afdianUrl: $('shop-url-' + kind).value.trim(), enabled: $('shop-state-' + kind).value === 'on'
  }]).filter(([kind, row]) => row.afdianUrl !== shopGroups[kind].afdianUrl || row.enabled !== shopGroups[kind].enabled));
  await api('pro/products', { method: 'PATCH', body: JSON.stringify({ products, groups,
    contacts: { qq: $('pro-shop-qq').value.trim() }
  }) });
  await loadProProducts();
  showMessage('商品与购买配置已保存');
});
if ($('pro-card-product')) $('pro-card-product').onchange = syncCardBuilder;

function resolveCardBuilderSpec() {
  const mode = cardBuilderState.mode;
  const maxDevices = Math.min(10, Math.max(1, Math.round(Number($('pro-card-max-devices')?.value || 2))));
  const quantity = Math.min(100, Math.max(1, Math.round(Number($('pro-card-qty')?.value || 5))));
  const note = String($('pro-card-note')?.value || '').trim();
  const rawAi = Math.min(10000, Math.max(0, Math.round(Number($('pro-card-ai-calls')?.value || 0))));

  const selectedId = $('pro-card-product')?.value;
  const product = shopProducts.find(p => p.id === selectedId);
  if (product) return {
    mode: 'product', productId: product.id, cardType: product.cardType, validity: product.durationDays ? 'yearly' : 'lifetime',
    durationDays: product.durationDays, aiCallsGrant: product.aiCalls, aiEditable: false, maxDevices, quantity,
    note: note || product.note, typeLabel: product.title + ' · ' + product.spec,
    unlockText: product.description + (product.priceCents > 0 ? ' · ¥' + (product.priceCents / 100).toFixed(2) : ' · 价格待定'),
    validityText: product.spec, aiRuleText: '按商品配置发放',
  };
  if (mode === 'entitlement' && cardBuilderState.unlockRear && !cardBuilderState.unlockSound && !cardBuilderState.unlockHifi) {
    return {
      mode, cardType: 'rear_quality_lifetime', entitlementScope: 'rear_quality',
      validity: 'lifetime', durationDays: 0, aiCallsGrant: 0, aiEditable: false, rearQualityIncluded: true,
      maxDevices, quantity, note, typeLabel: PRO_CARD_TYPE_ZH.rear_quality_lifetime,
      unlockText: '原画与固定省电画质 · ¥' + (rearQualityPriceCents / 100).toFixed(2), validityText: '永久', aiRuleText: '不附赠 AI 次数',
    };
  }
  if (mode === 'stage_trial') {
    return { mode, cardType: 'stage_trial', entitlementScope: 'stage_pro', validity: 'trial',
      durationDays: 7, maxDevices: 1, quantity: Math.min(quantity, 10), note, aiCallsGrant: 0, aiEditable: false,
      typeLabel: '舞台 Pro 测试卡', unlockText: '仅舞台 Pro，不附带其他权益',
      validityText: '兑换后 7 天', aiRuleText: '不附赠 AI 次数' };
  }
  if (mode === 'ai_topup') {
    return {
      mode,
      cardType: 'ai_topup',
      entitlementScope: 'sound_pro',
      validity: 'topup',
      durationDays: 0,
      aiCallsGrant: rawAi,
      aiEditable: true,
      maxDevices,
      quantity,
      note,
      typeLabel: 'AI 额度补充卡（TYP 前缀）',
      unlockText: '仅充值 AI 通用次数，不改变音效 Pro / Hi-Fi Pro 权益状态',
      validityText: '不改变现有会员期限（AI 次数永久有效，按现有扣减规则使用）',
      aiRuleText: '推荐选择 5 / 10 / 30 / 100 次，或输入任意 1~10000 次通用额度（AI 调音师与灵感配色共用）。',
    };
  }
  if (mode === 'internal_test') {
    return {
      mode,
      cardType: 'internal_test',
      entitlementScope: 'full_pro',
      validity: 'lifetime',
      durationDays: 0,
      aiCallsGrant: rawAi,
      aiEditable: true,
      maxDevices,
      quantity,
      note,
      typeLabel: '内部测试卡（管理员快捷预设）',
      unlockText: '音效 Pro + Hi-Fi Pro 全功能组合 + 内部测试白名单身份',
      validityText: '永久有效（不限时长）',
      aiRuleText: '内部测试卡保留独立管理员快捷预设，可附赠初始 AI 通用次数（如 100 次）。',
    };
  }

  const hasSound = cardBuilderState.unlockSound;
  const hasHifi = cardBuilderState.unlockHifi;
  const hasRear = cardBuilderState.unlockRear;
  const scope = hasSound && hasHifi ? 'full_pro' : hasHifi ? 'hifi_pro' : 'sound_pro';
  const validity = cardBuilderState.validity || 'trial';
  const prefix = scope === 'full_pro' ? 'full_' : scope === 'hifi_pro' ? 'hifi_' : '';
  const cardType = prefix + validity;
  const durationDays = validity === 'lifetime' ? 0 : Math.min(3650, Math.max(1, Math.round(Number($('pro-card-days')?.value || CARD_VALIDITY_DEFAULTS[validity]?.days || 7))));
  const aiEditable = scope !== 'hifi_pro';
  const aiCallsGrant = aiEditable ? rawAi : 0;
  const unlockText = [
    hasSound && '音效 Pro',
    hasHifi && 'Hi-Fi Pro',
    hasRear && '背屏画质 Pro',
  ].filter(Boolean).join(' + ');
  const validityText = durationDays === 0
    ? '永久有效'
    : (CARD_VALIDITY_DEFAULTS[validity]?.label || validity) + ' · ' + durationDays + ' 天（兑换后按对应权益有效期累计/生效）';
  const aiRuleText = aiEditable
    ? '音效 Pro 与全功能组合卡支持独立配置附赠 AI 通用次数（0~10000 次，AI 调音师与灵感配色共用）。'
    : '按现行规则：仅解锁 Hi-Fi Pro 的单卡默认不含 AI 通用次数（固定 0 次）；如需附赠 AI 次数请同时勾选「音效 Pro」生成组合卡，或另行发放 AI 补充卡。';

  return {
    mode,
    cardType,
    entitlementScope: scope,
    rearQualityIncluded: hasRear,
    validity,
    durationDays,
    aiCallsGrant,
    aiEditable,
    maxDevices,
    quantity,
    note,
    typeLabel: PRO_CARD_TYPE_ZH[cardType] || cardType,
    unlockText,
    validityText,
    aiRuleText,
  };
}

function renderCardBuilderPreview(spec) {
  const box = $('pro-card-preview-box');
  if (!box) return;
  box.replaceChildren();
  const head = el('div', undefined, box, 'row-top');
  el('strong', '生成前配置确认 · ' + spec.typeLabel, head);
  el('span', spec.quantity + ' 张', head, 'badge badge-ok');
  const rows = [
    ['产品', '听屿 Android'],
    ['授权渠道', (spec.mode === 'internal_test' || spec.mode === 'stage_trial') ? '内测授权（权益测试，不含 OTA 邀请）' : '正式授权'],
    ['解锁权益', spec.unlockText],
    ['权益有效期', spec.validityText],
    ['AI 通用次数', spec.aiCallsGrant > 0 ? spec.aiCallsGrant + ' 次（AI 调音师 + AI 灵感配色共用）' : (spec.entitlementScope === 'hifi_pro' && spec.mode === 'entitlement' ? '0 次（Hi-Fi 单卡规则）' : '0 次（不附赠）')],
    ['设备绑定上限', spec.maxDevices + ' 台设备'],
    ['批次备注', spec.note || '未填写'],
  ];
  for (const [k, v] of rows) {
    const r = el('div', undefined, box, 'preview-kv');
    el('span', k, r, 'muted');
    el('span', v, r);
  }
  if (spec.mode === 'ai_topup' && spec.aiCallsGrant <= 0) {
    el('p', '提示：当前选择了「仅 AI 次数补充卡」，请在上方选择或填写大于 0 的 AI 次数。', box, 'badge badge-warn');
  }
}

function syncCardBuilder() {
  if (!$('pro-card-batch-form')) return;
  const spec = resolveCardBuilderSpec();
  for (const btn of document.querySelectorAll('#pro-card-mode-group [data-cardmode]')) {
    btn.classList.toggle('active', btn.dataset.cardmode === cardBuilderState.mode);
  }
  const perksSec = $('pro-card-perks-section');
  const valSec = $('pro-card-validity-section');
  if (perksSec) perksSec.hidden = spec.mode !== 'entitlement';
  if (valSec) valSec.hidden = spec.mode !== 'entitlement' || spec.cardType === 'rear_quality_lifetime';

  const selected = [];
  for (const [id, state, label] of CARD_PERKS) {
    const button = $(id);
    if (!button) continue;
    const checked = cardBuilderState[state];
    button.classList.toggle('active', checked);
    button.setAttribute('aria-pressed', String(checked));
    button.querySelector('.perk-check').textContent = checked ? '已选' : '未选';
    if (checked) selected.push(label);
  }
  if ($('pro-card-perks-note')) {
    $('pro-card-perks-note').textContent = selected.length > 1
      ? '组合解锁：' + selected.join(' + ')
      : '独立解锁：' + selected[0] + (cardBuilderState.unlockRear ? '（永久）' : '');
  }

  for (const btn of document.querySelectorAll('#pro-card-validity-group [data-validity]')) {
    btn.classList.toggle('active', btn.dataset.validity === cardBuilderState.validity);
  }
  const daysRow = $('pro-card-days-row');
  if (daysRow) daysRow.hidden = cardBuilderState.validity === 'lifetime';

  const curDays = Number($('pro-card-days')?.value || 0);
  for (const btn of document.querySelectorAll('#pro-card-day-presets [data-days]')) {
    btn.classList.toggle('active', Number(btn.dataset.days) === curDays);
  }

  const aiInput = $('pro-card-ai-calls');
  if (aiInput) {
    aiInput.disabled = !spec.aiEditable;
    if (!spec.aiEditable) aiInput.value = '0';
  }
  for (const btn of document.querySelectorAll('#pro-card-ai-presets [data-aicalls]')) {
    btn.disabled = !spec.aiEditable;
    btn.classList.toggle('active', Number(btn.dataset.aicalls) === spec.aiCallsGrant);
  }
  if ($('pro-card-ai-rule')) $('pro-card-ai-rule').textContent = spec.aiRuleText;

  const deviceCount = $('pro-card-max-devices');
  if (deviceCount) {
    deviceCount.disabled = spec.mode === 'stage_trial';
    if (deviceCount.disabled) deviceCount.value = '1';
  }
  for (const btn of document.querySelectorAll('#pro-card-dev-presets [data-devs]')) {
    btn.disabled = spec.mode === 'stage_trial';
    btn.classList.toggle('active', Number(btn.dataset.devs) === spec.maxDevices);
  }
  for (const btn of document.querySelectorAll('#pro-card-qty-presets [data-qty]')) {
    btn.classList.toggle('active', Number(btn.dataset.qty) === spec.quantity);
  }

  renderCardBuilderPreview(spec);
}

if ($('btn-open-create-card-modal')) $('btn-open-create-card-modal').onclick = () => {
  $('pro-generated-box').hidden = true;
  syncCardBuilder();
  $('pro-create-card-modal').showModal();
};

for (const btn of document.querySelectorAll('#pro-card-mode-group [data-cardmode]')) {
  btn.onclick = () => {
    $('pro-card-product').value = '';
    cardBuilderState.mode = btn.dataset.cardmode;
    cardBuilderState.aiManuallyEdited = false;
    if (cardBuilderState.mode === 'ai_topup') {
      if (Number($('pro-card-ai-calls')?.value || 0) <= 0) $('pro-card-ai-calls').value = '30';
    } else if (cardBuilderState.mode === 'internal_test') {
      $('pro-card-ai-calls').value = '100';
      if (Number($('pro-card-max-devices')?.value || 0) < 3) $('pro-card-max-devices').value = '3';
    } else {
      const def = CARD_VALIDITY_DEFAULTS[cardBuilderState.validity] || CARD_VALIDITY_DEFAULTS.trial;
      $('pro-card-ai-calls').value = String(def.defaultAi);
    }
    syncCardBuilder();
  };
}

const CARD_PERKS = [
  ['perk-sound-pro', 'unlockSound', '音效 Pro'],
  ['perk-hifi-pro', 'unlockHifi', 'Hi-Fi Pro'],
  ['perk-rear-quality', 'unlockRear', '背屏画质 Pro'],
];
for (const [id, state] of CARD_PERKS) {
  $(id).onclick = () => {
    if (cardBuilderState[state] && CARD_PERKS.filter(([, key]) => cardBuilderState[key]).length === 1) {
      showMessage('请至少保留一项解锁权益');
      return;
    }
    cardBuilderState[state] = !cardBuilderState[state];
    if (state === 'unlockSound' && cardBuilderState.unlockSound && !cardBuilderState.aiManuallyEdited) {
      $('pro-card-ai-calls').value = String(CARD_VALIDITY_DEFAULTS[cardBuilderState.validity].defaultAi);
    }
    syncCardBuilder();
  };
}

for (const btn of document.querySelectorAll('#pro-card-validity-group [data-validity]')) {
  btn.onclick = () => {
    cardBuilderState.validity = btn.dataset.validity;
    const def = CARD_VALIDITY_DEFAULTS[cardBuilderState.validity] || CARD_VALIDITY_DEFAULTS.trial;
    $('pro-card-days').value = String(def.days);
    cardBuilderState.daysManuallyEdited = false;
    if (!cardBuilderState.aiManuallyEdited && cardBuilderState.unlockSound) {
      $('pro-card-ai-calls').value = String(def.defaultAi);
    }
    syncCardBuilder();
  };
}

for (const btn of document.querySelectorAll('#pro-card-day-presets [data-days]')) {
  btn.onclick = () => { $('pro-card-days').value = btn.dataset.days; cardBuilderState.daysManuallyEdited = true; syncCardBuilder(); };
}
for (const btn of document.querySelectorAll('#pro-card-ai-presets [data-aicalls]')) {
  btn.onclick = () => { $('pro-card-ai-calls').value = btn.dataset.aicalls; cardBuilderState.aiManuallyEdited = true; syncCardBuilder(); };
}
for (const btn of document.querySelectorAll('#pro-card-dev-presets [data-devs]')) {
  btn.onclick = () => { $('pro-card-max-devices').value = btn.dataset.devs; syncCardBuilder(); };
}
for (const btn of document.querySelectorAll('#pro-card-qty-presets [data-qty]')) {
  btn.onclick = () => { $('pro-card-qty').value = btn.dataset.qty; syncCardBuilder(); };
}
for (const inpId of ['pro-card-days', 'pro-card-ai-calls', 'pro-card-max-devices', 'pro-card-qty', 'pro-card-note']) {
  if ($(inpId)) $(inpId).oninput = () => {
    if (inpId === 'pro-card-days') cardBuilderState.daysManuallyEdited = true;
    if (inpId === 'pro-card-ai-calls') cardBuilderState.aiManuallyEdited = true;
    syncCardBuilder();
  };
}

if ($('pro-card-batch-form')) $('pro-card-batch-form').onsubmit = guarded(async () => {
  const spec = resolveCardBuilderSpec();
  if (!Number.isInteger(spec.quantity)||spec.quantity<1||!Number.isInteger(spec.maxDevices)||spec.maxDevices<1||(spec.mode==='entitlement'&&spec.cardType!=='rear_quality_lifetime'&&spec.validity!=='lifetime'&&(!Number.isInteger(spec.durationDays)||spec.durationDays<1))) throw Error('请核对生成数量、设备上限与真实有效天数。');
  if (spec.mode === 'ai_topup' && spec.aiCallsGrant <= 0) {
    throw Error('AI 额度补充卡的附赠次数必须大于 0');
  }
  if (!confirm('听屿 Android：确认生成 '+spec.quantity+' 张 '+(PRO_CARD_TYPE_ZH[spec.cardType]||spec.cardType)+' 卡密？请核对授权渠道、权益、有效期、设备上限、生成数量与备注。')) return;
  const res = await api('pro/cards/batch', {
    method: 'POST',
    body: JSON.stringify({
      product:'android',
      productId: spec.productId,
      cardType: spec.cardType,
      authorizationChannel: spec.mode==='internal_test'?'beta':'formal',
      validityType: spec.mode==='ai_topup'?'quantity':Number(spec.durationDays||0)===0?'permanent':'limited',
      entitlementScope: spec.entitlementScope,
      rearQualityIncluded: spec.rearQualityIncluded,
      validity: spec.validity,
      quantity: spec.quantity,
      ...(spec.mode==="ai_topup"||Number(spec.durationDays||0)===0?{}:{durationDays:spec.durationDays}),
      aiCallsGrant: spec.aiCallsGrant,
      maxDevices: spec.maxDevices,
      note: spec.note,
    }),
  });
  lastGeneratedProCodes = res.codes || [];
  lastGeneratedProMeta = res;
  if ($('pro-generated-meta')) {
    const scopeName = res.cardType === 'ai_topup' ? '仅 AI 次数补充' : res.cardType === 'internal_test' ? '内部测试全权益' : (PRO_SCOPE_ZH[res.entitlementScope] || res.entitlementScope);
    const durName = res.cardType === 'ai_topup' ? '不改期限' : (Number(res.durationDays || 0) === 0 ? '永久有效' : res.durationDays + ' 天');
    const rear = res.rearQualityIncluded && res.entitlementScope !== 'rear_quality' ? ' + 背屏画质 Pro' : '';
    $('pro-generated-meta').textContent = '批次 ' + res.batchId + ' · ' + (PRO_CARD_TYPE_ZH[res.cardType] || res.cardType) + ' · ' + scopeName + rear + ' · ' + durName + ' · AI ' + res.aiCallsGrant + ' 次 · 上限 ' + res.maxDevices + ' 台 · 共 ' + res.quantity + ' 张';
  }
  $('pro-generated-codes').textContent = lastGeneratedProCodes.join('\n');
  $('pro-generated-box').hidden = false;
  $('pro-generated-box').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  await loadProCards();
});
if ($('btn-copy-pro-codes')) $('btn-copy-pro-codes').onclick = guarded(async () => {
  if (!lastGeneratedProCodes.length) return;
  await navigator.clipboard.writeText(lastGeneratedProCodes.join('\n'));
  showMessage('已复制全部新生成卡密到剪贴板');
});
if ($('btn-export-pro-csv')) $('btn-export-pro-csv').onclick = () => {
  if (!lastGeneratedProCodes.length) return;
  const meta = lastGeneratedProMeta || {};
  const qCsv = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const rows = ['code,cardType,entitlementScope,durationDays,aiCallsGrant,maxDevices,note'];
  for (const code of lastGeneratedProCodes) {
    rows.push([
      qCsv(code),
      qCsv(meta.cardType || ''),
      qCsv(meta.entitlementScope || ''),
      Number(meta.durationDays || 0),
      Number(meta.aiCallsGrant || 0),
      Number(meta.maxDevices || 2),
      qCsv(meta.note || ''),
    ].join(','));
  }
  const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'tingyu-pro-cards.csv'; a.click();
};
if ($('pro-adjust-acc-form')) $('pro-adjust-acc-form').onsubmit = guarded(async () => {
  const hifiAction = $('pro-adj-hifi') ? $('pro-adj-hifi').value : 'keep';
  const soundAction = $('pro-adj-lifetime') ? $('pro-adj-lifetime').value : 'keep';
  const maxDevicesVal = Number($('pro-adj-max-devices')?.value || 0);
  await api('pro/accounts/' + proAdjustTargetId + '/adjust', {
    method: 'POST',
    body: JSON.stringify({
      aiCallsDelta: Number($('pro-adj-calls-delta').value || 0),
      extendDays: Number($('pro-adj-extend-days').value || 0),
      setLifetime: soundAction === 'true',
      revokeSoundPro: soundAction === 'revoke',
      setHifiLifetime: hifiAction === 'lifetime',
      hifiExtendDays: hifiAction === 'trial30' ? 30 : 0,
      revokeHifiPro: hifiAction === 'revoke',
      maxDevices: maxDevicesVal >= 1 ? maxDevicesVal : undefined,
      isInternalTester: $('pro-adj-tester').value === 'true',
    }),
  });
  $('pro-adjust-account-modal').close();
  showMessage('已更新 Pro 用户权益（音效 Pro / Hi-Fi Pro / 设备上限）');
  await loadProAccounts();
});
` + "\n" + proPromoClientJs + "\n" + announcementsClientJs + "\n" + communityGroupsClientJs;
