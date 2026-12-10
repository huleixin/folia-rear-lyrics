import { consoleIcon } from './ui-design.mjs';
import { productSwitch } from './product-switch.mjs';
import { driveApplication } from './unified-drive-client.mjs';

const pages = [
  ['overview','运营概览','overview'],['licenses','卡密管理','security'],['devices','激活设备','nodes'],
  ['releases','版本与下载','releases'],['feedback','用户反馈','feedback'],['announcements','公告管理','announcements'],
  ['grants','内测授权','beta']
];
const links = (mobile=false) => pages.map(([id,title,icon]) =>
  `<button type="button" class="${mobile?'subtab-pill':'nav-item'}" data-drive-view="${id}">${mobile?'':consoleIcon(icon)}${title}</button>`).join('');

export const drivePage = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>听屿 Drive · 统一管理中心</title><link rel="icon" href="/admin/icon.svg"><link rel="stylesheet" href="/admin/app.css"></head>
<body class="drive-console"><div class="console-shell" id="drive-shell" hidden>
<aside class="sidebar" aria-label="Drive 主导航"><div class="sidebar-brand"><img class="brand-logo" src="/admin/icon.svg" width="32" alt=""><div><strong class="brand-cn">听屿管理中心</strong><span class="brand-en">TINGYU · Console</span></div></div>
<nav class="nav-group"><div class="nav-group-label">听屿 Drive</div>${links()}</nav></aside>
<div class="workspace"><header class="topbar"><div class="topbar-left">${productSwitch('drive')}<span id="drive-crumb" class="desktop-only"></span></div>
<div class="topbar-actions"><select id="theme-mode" class="compact-select" aria-label="界面主题"><option value="system">跟随系统</option><option value="light">浅色冰川</option><option value="dark">深色冰川</option></select>
<button id="refresh" class="btn-secondary" aria-label="刷新">${consoleIcon('refresh')}<span class="desktop-only">刷新</span></button>
<button id="logout" class="btn-secondary" aria-label="退出">${consoleIcon('logout')}<span class="desktop-only">退出</span></button></div></header>
<nav class="subtabs mobile-only" aria-label="Drive 手机导航">${links(true)}</nav><p id="drive-message" class="status-banner" role="status" hidden></p><main id="drive-content" class="content"></main></div></div>
<p id="drive-loading" role="status">正在验证听屿 Drive 会话…</p><script src="/admin/drive.js"></script></body></html>`;

export const driveScript = 'const __name = value => value; (' + driveApplication.toString() + ')();';

export const productStyle = `
.product-choice select{font-weight:600;color:var(--accent);background:var(--sel);border-color:transparent}
.drive-console .view{display:grid;gap:var(--gap)}.drive-console .field-grid,.drive-console .two-col,.drive-console .overview-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:12px}
.drive-console .field label,.drive-console .field{display:grid;gap:5px;min-width:0}
.drive-console .field input,.drive-console .field select{width:100%}
.drive-console .form-actions,.drive-console .record-actions,.drive-console .toolbar,.drive-console .pager,.drive-console .record-title{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.drive-console .form-actions,.drive-console .toolbar,.drive-console .pager,.drive-console form{margin-block:12px}
.drive-console .record-meta,.drive-console .section-note,.drive-console .help{color:var(--muted);font-size:12px;overflow-wrap:anywhere}
.drive-console .record-meta{margin-block:4px}.drive-console .record-actions:empty{display:none}
.drive-console .record{border-bottom:1px solid var(--line);padding:12px 0;overflow-wrap:anywhere}.drive-console .record:last-child{border:0}
.drive-console .metric-label,.drive-console .metric-foot{font-size:12px;color:var(--muted)}
.drive-console .empty,.drive-console .preview{padding:12px;background:var(--card-sub);border-radius:var(--control-radius);overflow-wrap:anywhere}
.drive-console .bar-track{height:5px}.drive-console .bar-fill{display:block}
.drive-console small{display:block}.drive-console .bar-row,.drive-console details{margin-block:8px}
.drive-console button[aria-current=page]{background:var(--sel);color:var(--accent);font-weight:600}
.drive-console dialog textarea{width:100%}.drive-console .record-list{min-width:0}
.android-console :is(#dashboard,dialog) :is(.btn-danger,[type=submit].btn-primary)::before{content:"Android · ";font-weight:600}
.drive-console .event-row{display:grid;grid-template-columns:minmax(100px,1fr) minmax(35px,3fr) auto;align-items:center;gap:12px}
.drive-console .event-track{background:var(--line);height:5px}.drive-console .event-bar{background:var(--accent);height:100%}
.drive-console .trend-plot{height:100px;display:flex;gap:3px;margin-block:12px}
.drive-console .trend-col,.drive-console .trend-slot{flex:1;display:flex;align-items:end;height:100%;min-width:0}
.drive-console .trend-bar{width:100%;background:var(--accent)}
.drive-console .trend-bars{display:flex;gap:4px;align-items:end;height:100px}.drive-console .trend-bar{flex:1;background:var(--accent)}
#drive-loading{padding:var(--gutter)}
@media(max-width:767px){.topbar-left:has(.product-choice) .crumb-divider,.topbar-left:has(.product-choice) #nav-parent,.topbar-left:has(.product-choice) .brand-logo{display:none}.drive-console .field-grid{grid-template-columns:1fr}}
`;
