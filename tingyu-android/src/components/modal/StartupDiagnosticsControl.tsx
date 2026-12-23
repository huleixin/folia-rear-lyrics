import { createFlowBuilder, type FlowBuilder } from './settings/flow/flowBuilder';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { setNavigationDiagnostics, updatePerformanceRecording, webPerformanceSnapshot } from '../../services/navigationTiming';
import { registeredPerformanceSurfaces } from '../../services/performanceSurfaces';
import { exportDiagnosticReport } from '../../services/exportDiagnosticReport';
import { SETTINGS_ANCHOR_DEFINITIONS } from './settings/navigation/settingsAnchorModel';

type Snapshot = Awaited<ReturnType<typeof updatePerformanceRecording>>;
const card = '{"gap":10,"padding":[14,14,14,14],"radius":16,"fill":true}';
const buttonStyle = '{"align":"center","padding":[12,14,12,14],"radius":12,"tone":"text","fill":true}';
const names: Record<string,string> = {
    home:'推荐',library:'资料库',search:'搜索','collection-playlist':'歌单','collection-album':'专辑',
    'collection-artist':'歌手','collection-chart':'排行榜','collection-local':'本地音乐','collection-other':'集合详情',
    'player-minimal':'极简播放器','player-stage':'歌词舞台','mini-player':'迷你播放器','player-queue':'播放队列',
    'player-tools':'播放器工具','native-panel':'原生操作面板','web-panel':'网页操作面板','web-overlay':'网页弹窗',
    'settings-index':'设置首页','settings-section-general':'通用设置','settings-section-appearance':'外观设置',
    'settings-section-playback':'播放设置','settings-anchor-playbackstartup':'播放启动',
    'settings-section-audio':'音质与音效','settings-section-graphics':'显示与性能','settings-section-membership':'权益',
    'settings-section-help':'帮助','settings-section-lyrics':'歌词','settings-section-integration':'系统集成',
    'settings-section-onlinesources':'在线音源','settings-section-sources':'音乐来源','settings-section-lxsources':'洛雪音源',
    'settings-section-search':'搜索设置','settings-section-discovery':'发现设置','settings-section-localmusicscan':'本地音乐扫描',
    'settings-section-personalization':'个性化','settings-section-feedback':'问题反馈','settings-section-privacy':'隐私',
    'settings-section-data':'数据管理','settings-section-storage':'存储设置',
    'settings-anchor-androidoffline':'离线缓存','settings-rear':'背屏设置',
    'settings-rear-advanced':'背屏高级设置','settings-rear-guide':'背屏指南','settings-rear-diagnostics':'背屏诊断',
    'settings-rear-appearance':'背屏舞台外观','settings-rear-appearance-editor':'背屏舞台编辑',
    'settings-rear-appearance-theme':'背屏主题','settings-rear-appearance-backup':'背屏备份','settings-web-preview':'设置实时预览',
    'performance-center':'性能诊断','platform-accounts':'音乐平台账号','platform-accounts-qr':'扫码登录',
    'device-performance-check':'设备性能检测','settings-catalog-about-updates':'关于与更新',
    'settings-catalog-storage-sync':'存储与同步','settings-catalog-audio':'音质与音效',
    'settings-catalog-playback-queue':'播放与队列','settings-catalog-lyrics-stage':'歌词与舞台',
    'settings-lyric-animation':'舞台样式与字体',
    'settings-catalog-appearance-interaction':'外观与交互','settings-catalog-sources-library':'音源与资料库',
    'settings-catalog-system-support':'系统与支持','settings-catalog-search':'设置搜索',
    'settings-other':'其他设置', launch:'启动', web:'网页', unattributed:'归属待确认', other:'归属待确认',
};
const rendererLabels: Record<string,string> = {
    'compose-bridge':'Compose · 网页供数',compose:'Compose',webview:'WebView',mixed:'混合渲染',
};
const issueLabels: Record<string,string> = {
    'slow-window-frame':'窗口慢帧','main-looper-lag':'Android 主线程延迟','webview-renderer-gone':'WebView 渲染进程退出',
    'trim-memory':'系统内存回收提醒','page-packet-parse':'页面模型解析','panel-packet-parse':'面板模型解析',
};
const anchorLabels = Object.fromEntries(Object.entries(SETTINGS_ANCHOR_DEFINITIONS)
    .map(([key,value])=>['settings-anchor-'+key.toLowerCase(),value.labelKey]));
const hasNumber = (value:unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const percent = (value:unknown)=>hasNumber(value)?(value*100).toFixed(1)+'%':'暂无数据';
const count = (value:unknown)=>hasNumber(value)?String(value):'暂无数据';
const ms = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value.toFixed(1) + ' ms' : '暂无样本';

export default function StartupDiagnosticsControl({renderPage}: {renderPage?: (builder:FlowBuilder)=>React.ReactElement} = {}) {
    const { i18n } = useTranslation();
    const [snapshot,setSnapshot] = useState<Snapshot>();
    const [busy,setBusy] = useState(false);
    const [error,setError] = useState('');
    const [refreshError,setRefreshError] = useState('');
    const [confirm,setConfirm] = useState<'replace'|'clear'>();
    const [detail,setDetail] = useState<'coverage'|'issues'|'report'>();
    const version = useRef(0);
    const web = webPerformanceSnapshot();
    const label = (id:string) => names[id] ?? (anchorLabels[id] ? i18n.getFixedT('zh-CN')(anchorLabels[id]) : '归属待确认');
    useEffect(() => {
        let mounted = true;
        let pending = false;
        const refresh = async () => {
            if (pending || busy || document.hidden) return;
            pending = true;
            const expected = version.current;
            try {
                const value = await updatePerformanceRecording();
                if (mounted && expected === version.current) { setSnapshot(value); setRefreshError(''); }
            } catch {
                if (mounted && expected === version.current) setRefreshError('采样服务暂不可用，请返回后重试。');
            } finally { pending = false; }
        };
        void refresh();
        const timer = snapshot?.recording ? window.setInterval(refresh,4000) : undefined;
        return () => { mounted = false; window.clearInterval(timer); };
    }, [busy,snapshot?.recording]);
    const run = async (action:()=>Promise<Snapshot>) => {
        if (busy) return;
        version.current++;
        setBusy(true); setError('');
        try { setSnapshot(await action()); }
        catch { setError('操作未完成，请重试。'); }
        finally { setBusy(false); }
    };
    const start = () => run(async () => {
        await setNavigationDiagnostics(true);
        return updatePerformanceRecording('start');
    });
    const frames = snapshot?.frames;
    const fullBound = (value:unknown) => !hasNumber(value) && (frames?.observedFrames??0)>0 && (frames?.sessionDurationOver2000MsCount??0)>0
        ? '超过 2000 ms（分桶上界不可得）' : ms(value);
    const device = snapshot?.device;
    const current = snapshot?.performance;
    const cadenceRank = (current?.pages ?? []).filter(page => hasNumber(page.cadenceOverrunRatio) && (page.cadenceFrames ?? 0) > 0)
        .sort((a,b)=>(b.cadenceOverrunRatio ?? 0)-(a.cadenceOverrunRatio ?? 0)||((b.cadenceFrames ?? 0)-(a.cadenceFrames ?? 0)));
    const data = Boolean(snapshot?.frameWindowStartedAt);
    const elapsed = data ? Math.max(0,((snapshot?.recording ? snapshot.nativeNow : snapshot?.recordingStoppedAt ?? snapshot?.nativeNow) ?? 0)-(snapshot?.frameWindowStartedAt ?? 0)) : 0;
    const stop = () => run(async () => {
        await updatePerformanceRecording('stop');
        await setNavigationDiagnostics(false);
        return updatePerformanceRecording();
    });
    const events = (current?.events ?? []).filter(event=>Object.hasOwn(issueLabels,event.kind));
    const longestJs = Math.max(0,...Object.values(web.longTasksBySurface).map(item=>item.maxMs));
    const issues = new Map<string,{surface:string;kind:string;count:number;max:number}>();
    for (const e of events) {
        const key = e.surface+' '+e.kind;
        const old = issues.get(key);
        issues.set(key,{surface:e.surface,kind:issueLabels[e.kind],count:(old?.count??0)+1,
            max:e.kind === 'trim-memory' || e.kind === 'webview-renderer-gone' ? -1 : Math.max(old?.max??0,e.durationMs)});
    }
    for (const [surface,group] of Object.entries(web.longTasksBySurface)) {
        issues.set(surface+' longtask',{surface,kind:'WebView 主线程长任务',count:group.count,max:group.maxMs});
    }
    const groups = [...issues.values()].sort((a,b)=>b.max-a.max||b.count-a.count);
    const report = () => run(async () => {
        const result = await updatePerformanceRecording();
        const { performance,frames,device,recording,frameWindowStartedAt,recordingStoppedAt,javaHeapUsedBytes,gcCount } = result;
        await exportDiagnosticReport(JSON.stringify({ schemaVersion:5,
            build:result.build??null,
            evidence:{presentation:'unknown without a matched display timeline',
                systemDeadline:'Only accepted samples. Check sessionBudgetCoverage before interpreting overruns.'},
            registered:[...registeredPerformanceSurfaces].map(id=>({id,name:label(id)})),
            performance,frames,device,recording,frameWindowStartedAt,recordingStoppedAt,javaHeapUsedBytes,gcCount,
            webView:webPerformanceSnapshot(true),
            smartStage:result.smartStage ?? null,
        },null,2),'性能诊断');
        return result;
    });
    const toggle = (key:typeof detail) => setDetail(detail===key ? undefined : key);
    // One data model for the Android page and the independent browser fallback.
    const b = createFlowBuilder('diagnostic', '性能诊断');
    const action = (id:string, title:string, run:()=>void, disabled = false) =>
        b.action(id, title, run, {disabled:disabled || busy});
    const confirmation = (mode:'replace'|'clear') => {
        if (confirm !== mode) return;
        b.group(mode === 'replace' ? '替换已有记录？' : '清空本次记录？');
        b.note('此操作会删除当前记录。需要保留时，请先导出。');
        action('cancel', '取消', () => setConfirm(undefined));
        action('confirm-' + mode,mode === 'replace' ? '确认开始新诊断' : '确认清空', () => {
            if (mode === 'replace') void start();
            else void run(() => updatePerformanceRecording('clear'));
            setConfirm(undefined);
        });
    };
    b.group('诊断状态');
    b.note(`${snapshot?.recording?'正在记录':data?'记录完成':'未开始'} · ${Math.floor(elapsed/60000)} 分 ${Math.floor(elapsed/1000)%60} 秒`);
    b.note(`窗口帧 ${frames?.observedFrames??0} 个 · 每次最多记录 30 分钟`);
    if (snapshot?.recording) action('stop','停止记录',stop);
    else action('start',data?'开始新诊断':'开始诊断',()=>data?setConfirm('replace'):start());
    if (error) b.note(error,'error');
    if (refreshError) b.note(refreshError,'error');
    confirmation('replace');
    b.group('性能概览');
    b.note('最近窗平均耗时  ' + (ms(frames?.meanMs)));
    b.note('最近窗 P95 耗时  ' + (ms(frames?.p95Ms)));
    b.note('全会话平均耗时  ' + (ms(frames?.sessionMeanMs)));
    b.note('全会话 P95 上界  ' + (fullBound(frames?.sessionP95MsUpperBound)));
    b.note('WebView 长任务  ' + (data&&web.supportedEntries.includes('longtask')?String(web.longTaskCount):'暂无数据'));
    b.note('最长 WebView 主线程任务  ' + (longestJs?ms(longestJs):'暂无数据'));
    b.note(`最近窗口 ${frames?.retainedFrames??0} 个应用完成帧报告；全会话 ${frames?.observedFrames??0} 个。最近窗分位数为精确样本；全会话 P95 为 1 ms 分桶上界。`);
    if (frames?.observedFrames) {
        b.note(`全会话系统截止：有效样本 ${count(frames?.sessionBudgetFrames)} / ${count(frames?.observedFrames)}（覆盖 ${percent(frames?.sessionBudgetCoverage)}）；超限 ${count(frames?.sessionBudgetFrames?frames.sessionDeadlineOverruns:null)}，超限率 ${percent(frames?.sessionBudgetFrames?frames.sessionDeadlineOverrunRatio:null)}。`);
        b.note(`最近窗口系统截止：有效样本 ${count(frames?.recentBudgetFrames)} / ${count(frames?.retainedFrames)}（覆盖 ${percent(frames?.recentBudgetCoverage)}）；超限 ${count(frames?.recentBudgetFrames?frames.budgetOverruns:null)}，超限率 ${percent(frames?.recentBudgetFrames?frames.budgetOverrunRatio:null)}。`);
        if (!frames.sessionBudgetFrames) b.note('系统截止时间未提供有效样本，不能判断截止超限；下方刷新周期对照仅用于了解窗口处理耗时。');
        b.note(`全会话超过显示刷新周期：${count(frames?.sessionBeyondDisplayInterval)} / ${count(frames?.sessionCadenceFrames)}（${percent(frames?.sessionBeyondDisplayIntervalRatio)}）；覆盖 ${percent(frames?.sessionCadenceCoverage)}。`);
        b.note(`最近窗口超过显示刷新周期：${count(frames?.recentBeyondDisplayInterval)} / ${count(frames?.recentCadenceFrames)}（${percent(frames?.recentBeyondDisplayIntervalRatio)}）；覆盖 ${percent(frames?.recentCadenceCoverage)}。`);
        b.note('显示刷新周期按当时观测的刷新模式计算。窗口帧耗时超周期、系统截止超限均不等于物理掉帧率，完成帧报告数也不是显示帧率。');
    }
    if (device && data) b.note(`设备分档 ${({low:'低',balanced:'均衡',high:'高'} as Record<string,string>)[String(device.performanceTier)]??'待测'} · ${typeof device.lastDisplayRefreshHz==='number'?device.lastDisplayRefreshHz.toFixed(1)+' Hz':'刷新率待测'} · WebView ${device.webViewVersion??'版本待测'}`);
    b.group('页面覆盖');
    b.note(`登记 ${registeredPerformanceSurfaces.size} · 访问 ${current?.visited??0} · 已测量 ${current?.measured??0} · 有有效帧预算 ${current?.pages.filter(page=>page.budgetFrames>0).length??0}`);
    if (frames?.observedFrames) b.note(`页面归属 ${count(current?.attributedFrames)} 个完成帧；未归属 ${count(current?.unattributedFrames)} 个（含跨页延迟和无法关联的时钟样本）。`);
    for (const row of cadenceRank.slice(0,3)) b.note(`${label(row.id)}：超过刷新周期 ${count(row.cadenceOver)} / ${count(row.cadenceFrames)}（${percent(row.cadenceOverrunRatio)}），最高 ${ms(row.maxMs)}`);
    action('coverage', detail==='coverage'?'收起页面列表':'查看页面列表', () => toggle('coverage'));
    if (detail === 'coverage') {
        const byId = new Map(current?.pages.map(row => [row.id, row]));
        for (const id of registeredPerformanceSurfaces) {
            const row = byId.get(id);
            b.note(row?.frames
                ? `${label(id)} · ${row.frames} 个完成帧 · ${rendererLabels[row.renderer]??'架构待确认'}；系统截止覆盖 ${count(row.budgetFrames)} / ${row.frames}，超限率 ${percent(row.deadlineOverrunRatio)}；刷新周期 ${count(row.cadenceOver)} / ${count(row.cadenceFrames)}（${percent(row.cadenceOverrunRatio)}）；首帧 ${ms(row.firstFrameMeanMs)}，模型交接 ${ms(row.readyMeanMs)}，内容绘制 ${ms(row.contentDrawnMeanMs)}`
                : `${label(id)} · ${row?'已访问，尚无有效窗口帧':'未访问'}`);
        }
    }
    b.group('性能异常');
    if (groups.length) {
        for (const e of groups.slice(0,detail === 'issues' ? groups.length : 3)) {
            b.note(`${label(e.surface)} · ${e.kind} · ${e.count} 次${e.max>=0?' · 最长 '+ms(e.max):''}`);
        }
        action('issues',detail==='issues'?'收起异常详情':'查看异常详情',()=>toggle('issues'));
    } else b.note('暂无异常样本');
    if (detail === 'issues') {
        for (const e of events.slice(-12).reverse()) {
            b.note(`${label(e.from)} → ${label(e.surface)} · ${issueLabels[e.kind]} · 会话内 +${e.sinceSessionMs??'—'} ms`);
        }
    }
    const smart = snapshot?.smartStage;
    if (smart?.analysis) {
        b.group('智能舞台诊断');
        const { bpm, source } = smart.analysis;
        const evidence = source === 'native_pcm' ? '播放器音频' : source === 'cached_profile' ? '缓存分析' :
            source === 'metadata' ? '歌曲标签' : '音频尚未测得';
        b.note((smart.previousObservation ? '最近一次 · ' : '') + evidence +
            (typeof bpm === 'number' && Number.isFinite(bpm) ? ' · ' + bpm.toFixed(1) + ' BPM' : ''));
        for (const side of ['front','rear'] as const) {
            const item = smart.render?.[side];
            if (item?.style) b.note((side === 'front' ? '正屏' : '背屏') +
                ' · 发送 ' + (item.signalPackets ?? 0) + ' 次 · 渲染器实用回执 ' + (item.rendererReceipts ?? 0) + ' 次' +
                (item.ecoLimited ? ' · 省电策略' : ''));
        }
    }
    b.group('报告管理');
    action('report','查看完整统计',()=>toggle('report'),!data);
    if (detail === 'report') {
        b.note(`最近窗口耗时：P50 ${ms(frames?.p50Ms)} · P90 ${ms(frames?.p90Ms)} · P99 ${ms(frames?.p99Ms)} · 最高 ${ms(frames?.maxMs)}`);
        b.note(`全会话耗时上界（1 ms 分桶）：P50 ${fullBound(frames?.sessionP50MsUpperBound)} · P90 ${fullBound(frames?.sessionP90MsUpperBound)} · P99 ${fullBound(frames?.sessionP99MsUpperBound)} · 最高 ${ms(frames?.sessionMaxMs)}`);
        b.note(`超过两个显示刷新周期：全会话 ${count(frames?.sessionBeyondTwoDisplayIntervals)}，最近窗 ${count(frames?.recentBeyondTwoDisplayIntervals)}；超过 2000 ms 的报告 ${count(frames?.sessionDurationOver2000MsCount)}。`);
        b.note(`全会话丢失回调 ${count(frames?.callbackReportsLost)} · 重复报告 ${count(frames?.duplicateReports)} · 共享 VSync 提交 ${count(frames?.sharedVsyncSubmissions)} · 延长截止 ${count(frames?.extendedSystemDeadlines)} · 时钟异常 ${count(frames?.invalidDeadlineClock)}。回调丢失不是屏幕掉帧。`);
        b.note(`原始截止最大值 ${ms(frames?.rawDeadlineMaxMs)}，异常或缺失的系统截止未纳入有效预算。模型交接、内容绘制及首个应用完成帧分别统计，均不是实测交互就绪或物理呈现。`);
    }
    action('export','导出脱敏报告',report,!data && !smart?.analysis);
    action('clear','清空诊断记录',()=>setConfirm('clear'),!data || snapshot?.recording);
    confirmation('clear');
    if (renderPage) return renderPage(b);
    return <div data-settings-anchor="performanceDiagnostics" data-settings-layout="column" data-settings-style={card}>
        {b.nodes.map(node => node.kind === 'group' ? <h3 key={node.id}>{node.title}</h3> :
            node.kind === 'note' ? <p key={node.id} data-settings-layout="wrap">{node.title}</p> :
            <button key={node.id} type="button" disabled={node.disabled} data-settings-layout="row"
                data-settings-style={buttonStyle} onClick={() => b.handlers[node.id]?.()}>{node.title}</button>)}
    </div>;
}
