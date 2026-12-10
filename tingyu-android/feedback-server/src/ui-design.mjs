// Shared visual primitives for the Worker-rendered developer console.
const paths = {
  overview: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  operations: 'M3 4v16h18 M7 15l4-5 4 2 6-7',
  feedback: 'M4 4h16v13H9l-5 4z M8 8h8 M8 12h5',
  logs: 'M6 3h9l4 4v14H6z M14 3v5h5 M9 12h7 M9 16h5',
  issues: 'M3 16l4-8 5 10 4-13 5 10',
  analytics: 'M4 20V9h4v11z M10 20V4h4v16z M16 20v-8h4v8z',
  releases: 'M3 7l9-5 9 5-9 5z M3 7v10l9 5 9-5V7 M12 12v10',
  announcements: 'M4 10h5l11-5v14L9 15H4z M7 15l1 5h3l-2-5',
  community: 'M3 5h13v10H8l-4 3v-3H3z M18 9h3v11l-4-3h-5',
  beta: 'M9 3h6 M10 3v6l-6 10q-1 2 2 2h12q3 0 2-2L14 9V3 M8 15h8',
  publish: 'M12 16V3 M7 8l5-5 5 5 M4 15v5h16v-5',
  policy: 'M3 6h8m5 0h5 M3 12h2m5 0h11 M3 18h10m5 0h3 M11 4v4h5V4z M5 10v4h5v-4z M13 16v4h5v-4z',
  nodes: 'M9 3h6v5H9z M2 17h6v5H2z M16 17h6v5h-6z M12 8v5 M5 17v-4h14v4',
  audit: 'M3 11a9 9 0 1 1 2 7 M3 5v6h6 M12 7v5l4 2',
  pro: 'M4 10v4 M8 6v12 M12 3v18 M16 8v8 M20 5v14',
  ai: 'M8 5L3 12l5 7 M16 5l5 7-5 7 M14 4l-4 16',
  health: 'M2 12h5l3-7 4 14 3-7h5',
  security: 'M12 2l8 4v6q0 6-8 10-8-4-8-10V6z M8 12l3 3 5-6',
  settings: 'M4 6h16 M4 12h16 M4 18h16 M8 3v6 M16 9v6 M10 15v6',
  refresh: 'M20 10a8 8 0 0 0-14-4L3 9 M3 4v5h5 M4 14a8 8 0 0 0 14 4l3-3 M21 20v-5h-5',
  logout: 'M10 4H4v16h6 M9 12h12 M16 7l5 5-5 5',
  search: 'M16 10a6 6 0 1 1-12 0 6 6 0 1 1 12 0z M15 15l6 6',
};
export function consoleIcon(name) {
  return `<svg class="ui-icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}

const darkPalette = `
  color-scheme: dark;
  --bg:#15191e; --rail:#181d23; --card:#1d232a; --card-sub:#222a32;
  --fg:#ecf1f5; --muted:#a5b2bf; --line:#34404a; --strong-line:#4a5966;
  --accent:#9cc7de; --accent-ink:#142d3c; --sel:#293d4b; --hover:#273039;
  --ok:#91d3b4; --ok-bg:#223a32; --warn:#f1c98c; --warn-bg:#3c3225;
  --danger:#ffada7; --danger-bg:#442d31; --elevation:0 12px 44px #0006;
`;

export const consoleStyle = `
:root {
  color-scheme:light;
  --bg:#f8f9fa; --rail:#f1f4f6; --card:#fff; --card-sub:#f4f6f8;
  --fg:#192830; --muted:#546676; --line:#dce2e6; --strong-line:#bac6cd;
  --accent:#315c76; --accent-ink:#fff; --sel:#ddeaf1; --hover:#eaf0f3;
  --ok:#256448; --ok-bg:#e6f2eb; --warn:#805616; --warn-bg:#faf0db;
  --danger:#a53839; --danger-bg:#fae9e7; --elevation:0 12px 44px #152c3c22;
  --accent-2:var(--ok); --accent-3:var(--muted); --panel:var(--card); --panel-2:var(--card-sub); --text:var(--fg);
  --control-radius:6px; --panel-radius:10px; --control-height:36px;
  --gap:16px; --pad:20px; --motion:160ms; --gutter:clamp(16px,2.1vw,36px);
  --ui-font:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif;
}
html[data-theme="dark"] { ${darkPalette} }
@media(prefers-color-scheme:dark){html:not([data-theme="light"]){ ${darkPalette} }}
* { box-sizing:border-box }
html,body {margin:0;background:var(--bg);color:var(--fg);font:14px/1.55 var(--ui-font);font-variant-numeric:tabular-nums}
[hidden]{display:none!important}
h1,h2,h3,p{margin:0;overflow-wrap:anywhere}
h1{font-size:clamp(25px,2vw,30px);line-height:1.25;letter-spacing:-.035em}
h2,.zone-title{font-size:18px;line-height:1.5;font-weight:700;letter-spacing:-.02em}
h3{font-size:15px;line-height:1.5}
p+p,h2+p,h3+p{margin-top:4px}
.muted,.kpi-sub{color:var(--muted);font-size:12px}
.ui-icon{width:17px;height:17px;flex:none}
.brand-logo{border-radius:8px;flex:none}
.brand-row,.sidebar-brand,.topbar,.topbar-left,.topbar-actions,.row-top,.action-row,.section-head,.zone-header,.dialog-head{display:flex;align-items:center;gap:10px}
.brand-cn{display:block;font-size:16px;letter-spacing:.015em}
.brand-en{display:block;color:var(--muted);font-size:12px;letter-spacing:.05em}
.login-shell{min-height:100dvh;display:grid;place-items:center;padding:20px}
.card.login-card{width:min(420px,100%);padding:28px;display:grid;gap:16px;box-shadow:var(--elevation)}
.login-card h1{font-size:22px}
.console-shell{display:flex;align-items:flex-start;min-height:100dvh}
.sidebar{position:sticky;top:0;width:212px;flex:none;height:100dvh;overflow-y:auto;scrollbar-width:thin;background:var(--rail);border-right:1px solid var(--line);padding:0 12px 16px}
.sidebar-brand{min-height:72px;padding:8px 8px;border-bottom:1px solid var(--line)}
.nav-group{display:grid;gap:2px;margin-top:14px}
.nav-group-label{font-size:12px;font-weight:600;color:var(--muted);padding:0 10px 5px}
.workspace{flex:1;min-width:0}
.topbar{position:sticky;top:0;z-index:10;min-height:54px;background:var(--card);border-bottom:1px solid var(--line);justify-content:space-between;padding:6px var(--gutter)}
.topbar-left{color:var(--muted);font-size:13px;min-width:0}
.crumb-divider{color:var(--strong-line)}
.topbar-actions{gap:6px}
.content{max-width:1560px;width:100%;margin:auto;padding:20px var(--gutter) 36px}
.page-heading{display:flex;align-items:center;gap:12px;margin-bottom:16px}
.view-pane,.zone-block,.pro-pane{display:grid;gap:var(--gap);min-width:0}
.card,.sub-card{min-width:0;background:var(--card);border:1px solid var(--line);border-radius:var(--panel-radius);padding:var(--pad);overflow-wrap:anywhere}
.sub-card{background:var(--card-sub);padding:14px;display:flex;flex-direction:column;gap:6px}
.card>h2:first-child,.card>h3:first-child{margin-bottom:4px}
.section-head,.zone-header,.row-top,.dialog-head{justify-content:space-between;flex-wrap:wrap}
.section-head,.zone-header{align-items:flex-start;gap:10px var(--gap);margin-bottom:14px}
.section-head>div:first-child:not(.action-row),.zone-header>div:first-child{flex:1 1 260px;min-width:0}
.sub-section{margin-top:14px;padding-top:14px;border-top:1px solid var(--line)}
.compact-bottom{margin-bottom:14px}.no-margin{margin-top:0!important}
.action-row{flex-wrap:wrap;gap:8px;margin-top:8px}
.split-grid,.triple-grid,.charts-grid,.kpi-grid,.form-grid,.filter-bar{display:grid;gap:12px;min-width:0}
.split-grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))}
.triple-grid{grid-template-columns:repeat(3,minmax(0,1fr))}
.charts-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
.kpi-grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,155px),1fr));gap:1px;background:var(--line);border:1px solid var(--line);border-radius:var(--panel-radius);overflow:hidden}
.kpi-grid:empty{display:none}
.kpi-grid-6{grid-template-columns:repeat(6,minmax(0,1fr))}
.kpi-grid-4{grid-template-columns:repeat(4,minmax(0,1fr))}
.kpi-card{display:flex;flex-direction:column;align-items:flex-start;gap:6px;padding:13px 16px;border:0;border-radius:0;background:var(--card);box-shadow:none}
.kpi-card>.muted:first-child{color:var(--fg);font-size:13px;font-weight:600}
.kpi-card strong{font-size:clamp(22px,2vw,32px);font-weight:600;line-height:1.22;letter-spacing:-.03em}
.kpi-card strong.unavailable{color:var(--muted);font-size:16px;line-height:1.6;letter-spacing:0}
.kpi-sub{margin-top:auto;line-height:1.45}
.metric-panel .kpi-grid{border-width:1px 0 0;border-radius:0;background:var(--card)}
.metric-panel .kpi-card{padding:12px 12px 0;border-inline-start:1px solid var(--line)}
.metric-panel .kpi-card:first-child{border-inline-start:0;padding-left:0}
.metric-panel h3{font-size:17px}
.metric-panel .zone-header>div{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap}
.scope-note{font-size:12px;color:var(--muted)}
.scope-note[open]{flex-basis:100%}.scope-note p{margin-top:6px}
.log-search{display:block;margin-top:14px;max-width:36rem}
.space-before{margin-top:14px}.space-before-sm{margin-top:8px}
.space-after-sm,.field-caption{margin-bottom:6px}.field-caption{display:block}
.align-end{align-self:end}.small-label{font-size:12px}
.field-error{color:var(--danger)}.invite-code{font:600 20px/1.5 ui-monospace,monospace;letter-spacing:.06em}
.check-row,.form-grid label.check-row{display:flex;flex-direction:row;align-items:center;gap:8px;cursor:pointer}
input[type=checkbox][role=switch]{appearance:none;width:34px;height:20px;min-height:20px;border-radius:12px;background:var(--muted);padding:2px;margin:0;border:0;transition:background-color var(--motion)}
input[type=checkbox][role=switch]::before{content:"";display:block;width:16px;height:16px;border-radius:50%;background:var(--card);transition:transform var(--motion)}
input[type=checkbox][role=switch]:checked{background:var(--accent)}input[type=checkbox][role=switch]:checked::before{transform:translateX(14px);background:var(--accent-ink)}
.feedback-table td{vertical-align:top}.feedback-table td:first-child{width:42%}
button.record-link{color:var(--accent);padding:2px 0;min-height:28px;border:0;background:transparent;text-decoration:underline;text-underline-offset:3px}
.page-next{display:block;margin:12px auto 0}
.stack-list{display:grid;gap:0}
.stack-list:not(:empty){margin-top:12px}
.row-item{min-width:0;overflow-wrap:anywhere;display:grid;gap:5px;padding:12px 4px;border-bottom:1px solid var(--line)}
.row-item:last-child{border-bottom:0}
.stack-list>p.muted:only-child,.empty-state{padding:20px 16px;border:1px dashed var(--strong-line);border-radius:var(--control-radius);text-align:center;background:var(--card-sub)}
input,select,textarea,button,summary{font:inherit;color:inherit}
input,select,textarea,button{min-width:0;max-width:100%;min-height:var(--control-height);border:1px solid var(--strong-line);background:var(--card);border-radius:var(--control-radius);padding:7px 10px;font-size:13px;transition:background-color var(--motion),border-color var(--motion),box-shadow var(--motion),color var(--motion)}
input::placeholder,textarea::placeholder{color:var(--muted)}
input[type=checkbox],input[type=radio]{width:16px;height:16px;min-height:0;accent-color:var(--accent);cursor:pointer;flex:none}
input[type=range]{accent-color:var(--accent)}
textarea{width:100%;min-height:88px;resize:vertical}
button,summary,select{cursor:pointer}
button{font-weight:500}
button:enabled:hover,.btn-secondary:enabled:hover{background:var(--hover);border-color:var(--strong-line)}
button:enabled:active{background:var(--sel)}
:is(button,input,select,textarea,summary,a,[tabindex]):focus-visible{outline:2px solid var(--accent);outline-offset:2px}
input:user-invalid,textarea:user-invalid,select:user-invalid,[aria-invalid=true]{border-color:var(--danger)}
:is(button,select,input,textarea):disabled{opacity:.52;cursor:not-allowed}
.btn-primary,.btn-primary:enabled:active{background:var(--accent);color:var(--accent-ink);border-color:var(--accent);font-weight:600}
.btn-primary:enabled:hover{background:color-mix(in srgb,var(--accent) 90%,var(--fg));border-color:transparent}
.btn-secondary{background:var(--card);border-color:var(--line)}
.btn-danger{color:var(--danger);border-color:color-mix(in srgb,var(--danger) 45%,var(--line));background:var(--danger-bg)}
.btn-danger:enabled:hover{background:var(--danger);color:var(--card)}
button[aria-busy=true]{cursor:progress;opacity:.7}
.compact-select,.compact-btn{font-size:12px;min-height:32px;padding:5px 10px}
.full{width:100%}
.nav-item,.mnav-btn,.topbar-actions button{display:inline-flex;align-items:center;gap:9px}
button.nav-item{border:0;background:transparent;min-height:32px;padding:5px 10px;text-align:left;color:var(--muted);font-size:13px}
.nav-item .ui-icon{width:16px;height:16px}
button.nav-item.active,.mnav-btn.active,.subtab-pill.active{background:var(--sel);color:var(--accent);font-weight:600}
.range-bar,.subtab-bar,.pro-subtabs{display:flex;flex-wrap:wrap;gap:4px}
.range-bar{padding:3px;background:var(--card-sub);border:1px solid var(--line);border-radius:7px}
.range-pill,.subtab-pill{border:0;background:transparent;border-radius:4px;padding:4px 10px;min-height:28px;font-size:12px;color:var(--muted)}
.range-pill.active{background:var(--card);color:var(--fg);box-shadow:0 0 0 1px var(--line);font-weight:600}
.custom-range-row{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px}
.form-grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));margin-top:12px}
.form-grid label,.advanced-grid label{display:flex;flex-direction:column;gap:5px;font-size:13px;font-weight:500;min-width:0}
.span-full{grid-column:1/-1}
.filter-bar{display:flex;align-items:center;flex-wrap:wrap;padding:12px 0;border-block:1px solid var(--line);gap:8px}
.search-field{position:relative;min-width:180px;flex:1}
.search-field .ui-icon{position:absolute;top:50%;left:10px;transform:translateY(-50%);color:var(--muted);pointer-events:none}
.search-field input{width:100%;padding-left:34px}
.advanced-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,145px),1fr));gap:10px;width:100%;padding-top:8px}
.table-scroll{max-width:100%;overflow:auto;border:1px solid var(--line);border-radius:var(--control-radius);background:var(--card)}
.data-table{width:100%;border-collapse:collapse;font-size:13px}
.data-table :is(td,th){text-align:left;padding:9px 12px;border-bottom:1px solid var(--line);overflow-wrap:anywhere}
.data-table th{font-size:12px;font-weight:600;color:var(--muted);background:var(--card-sub)}
.data-table tbody tr:hover{background:var(--card-sub)}
.data-table tr:last-child td{border-bottom:0}
.badge{display:inline-flex;align-items:center;max-width:100%;padding:2px 7px;border-radius:4px;font-size:12px;font-weight:600;background:var(--sel);color:var(--accent);overflow-wrap:anywhere}
.badge-ok{background:var(--ok-bg);color:var(--ok)}.badge-warn{background:var(--warn-bg);color:var(--warn)}.badge-danger{background:var(--danger-bg);color:var(--danger)}
.status-banner{margin:10px var(--gutter) 0;padding:8px 12px;border-left:3px solid var(--accent);background:var(--sel);font-size:13px}
.status-banner[data-tone=error],#module-status-bar{border-color:var(--danger);background:var(--danger-bg)}
.code-box,pre{padding:12px;background:var(--card-sub);border:1px solid var(--line);border-radius:var(--control-radius);font:12px/1.6 ui-monospace,Consolas,monospace;max-width:100%;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere}
dialog,.modal-card{background:var(--card);color:var(--fg);border:1px solid var(--strong-line);border-radius:14px;box-shadow:var(--elevation);padding:var(--pad);width:min(820px,94vw);max-height:88dvh;overflow:auto;overscroll-behavior:contain}
dialog::backdrop{background:#10192380}
.dialog-head,.modal-head{padding-bottom:12px;margin-bottom:12px;border-bottom:1px solid var(--line)}
.dialog-body{display:grid;gap:10px}
dialog[open]{animation:dialog-enter var(--motion) ease-out}
@keyframes dialog-enter{from{transform:translateY(3px)}to{transform:none}}
.modal-head button,.dialog-head button{flex:none;white-space:nowrap}
.view-pane:not([hidden]){animation:console-enter var(--motion) ease-out}
@keyframes console-enter{from{opacity:.6;transform:translateY(2px)}to{opacity:1;transform:none}}
.svg-chart{display:block;width:100%;height:auto}.chart-legend,.donut-layout{display:flex;align-items:center;flex-wrap:wrap;gap:10px}
.chart-legend{font-size:12px;color:var(--muted)}.legend-dot{width:8px;height:8px;display:inline-block;border-radius:2px;margin-right:4px}
.donut-svg{width:120px;height:120px;flex:none}
.bar-list,.bar-row{display:grid;gap:6px;width:100%;font-size:12px}
.bar-track{height:5px;background:var(--line);overflow:hidden;border-radius:2px}
.bar-fill{height:100%;background:var(--accent)}.bar-fill-alt{background:var(--accent-2)}
.mobile-only{display:none}
@media(min-width:768px) and (max-width:1199px){
  .sidebar{width:180px}.kpi-grid-6{grid-template-columns:repeat(3,minmax(0,1fr))}
  .triple-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media(max-width:767px){
  :root{--gutter:14px;--pad:14px;--gap:12px;--control-height:44px}
  .sidebar,.desktop-only{display:none!important}.mobile-only{display:flex}
  .topbar{gap:6px;min-height:52px}.topbar-left,.topbar-actions{gap:5px}
  .topbar-actions button{justify-content:center;min-width:40px}.topbar-actions select{min-height:40px}
  .topbar-left .brand-logo{width:24px;height:24px}
  .content{padding:14px var(--gutter) calc(80px + env(safe-area-inset-bottom))}
  .page-heading{margin-bottom:12px}
  .subtabs{gap:4px;overflow:auto;padding:6px var(--gutter);border-bottom:1px solid var(--line);background:var(--card)}
  .subtab-pill{flex:none;white-space:nowrap;min-height:40px}
  .mobile-bottom-nav{position:fixed;inset:auto 0 0;z-index:20;padding:4px 8px calc(4px + env(safe-area-inset-bottom));background:var(--card);border-top:1px solid var(--line);gap:4px}
  .mnav-btn{flex:1;border:0;background:transparent;flex-direction:column;gap:1px;padding:4px;min-height:44px;font-size:12px}
  .mnav-btn.active{background:var(--sel)}
  .kpi-grid,.kpi-grid-6,.kpi-grid-4{grid-template-columns:repeat(2,minmax(0,1fr))}
  .kpi-card{padding:12px}
  .charts-grid,.triple-grid,.split-grid,.form-grid{grid-template-columns:minmax(0,1fr)}
  .compact-btn,.compact-select,.range-pill{min-height:40px}
  .zone-header,.section-head{gap:8px}.section-head>div:first-child:not(.action-row){flex-basis:100%}
  .metric-panel .zone-header>div:first-child{flex:1 1 auto}
  .metric-panel .kpi-card{padding:10px 8px;border-bottom:1px solid var(--line)}
  .metric-panel .kpi-card:nth-child(odd){border-inline-start:0;padding-left:0}
  .metric-panel .kpi-card:nth-last-child(-n+2){border-bottom:0;padding-bottom:0}
  .filter-bar{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
  .filter-bar>*{width:100%}.search-field,.advanced-grid{grid-column:1/-1}.search-field{min-width:0}
  .advanced-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .data-table:has(td[data-label]){display:block}
  .data-table:has(td[data-label]) thead{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
  .data-table:has(td[data-label]) tbody,.data-table:has(td[data-label]) tr{display:block}
  .data-table:has(td[data-label]) tbody tr{padding:8px 12px;border-bottom:1px solid var(--line)}
  .data-table td[data-label]{display:grid;grid-template-columns:minmax(78px,34%) minmax(0,1fr);gap:8px;padding:5px 0;border:0}
  .data-table td[data-label]::before{content:attr(data-label);color:var(--muted);font-size:12px}
  .data-table td[data-label]>*{grid-column:2;justify-self:start}
  .feedback-table td:first-child{width:auto}
  dialog,.modal-card{width:calc(100% - 16px);max-height:90dvh}
}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:0s!important;transition-duration:0s!important;scroll-behavior:auto!important}}
`;
