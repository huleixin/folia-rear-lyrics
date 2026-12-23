// src/services/lxSource/diagnostics.ts
import { lxNetworkDetail, type LxNetworkError } from './networkDiagnostic';

export type LxFailure = 'import'|'init'|'host-api'|'timeout'|'parameters'|'resolve'|'invalid-url'|'quality'|'switch'|'http'|'stale'|'player'|'throttle'|'service'|'security'|'dns'|'connection'|'authorization';
const entries: {at:number;stage:string;category:LxFailure;detail:string}[]=[];
export function redactLx(value: unknown): string {
    return String(value instanceof Error ? value.message : value)
        .replace(/https?:\/\/[^\s"'<>]+/gi,'[地址]')
        .replace(/\bBearer\s+[^\s,;]+/gi,'Bearer [已脱敏]')
        .replace(/\b(authorization|cookie|set-cookie|[\w-]*token|secret|api[_-]?key|signature|password|auth|sign|session(?:id)?|jwt|key)\b["']?\s*[:=]\s*[^\r\n]+/gi,'$1=[已脱敏]')
        .replace(/[\r\n\t]/g,' ').slice(0,200);
}
export function classifyLx(value: unknown): LxFailure {
    const text=String(value instanceof Error ? value.message : value);
    if(/AbortError|cancelled|canceled|已取消|切歌|Playback changed/i.test(text))return 'stale';
    if(/egress blocked|non-public address|网络安全限制/i.test(text))return 'security';
    if(/UnknownHostException|ENOTFOUND|DNS|解析域名|无法解析音源服务器地址/i.test(text))return 'dns';
    if(/ConnectException|ECONN|connection|连接失败|无法连接音源服务器|安全握手/i.test(text))return 'connection';
    if(/沙箱.*关闭|沙箱.*释放|初始化|启动失败|SESSION_CLOSED/i.test(text))return 'init';
    if(/\b429\b|限流|too many requests/i.test(text))return 'throttle';
    if(/\b(?:500|502|503|504)\b|服务暂时异常|service unavailable/i.test(text))return 'service';
    if(/DRM|会员|版权|播放权限|entitlement|forbidden|unauthorized/i.test(text))return 'authorization';
    if(/timeout|timed out|超时/i.test(text))return 'timeout';
    if(/not defined|not a function|unsupported.*utility|宿主/i.test(text))return 'host-api';
    if(/quality|音质/i.test(text))return 'quality';
    if(/URL|地址|url/i.test(text))return 'invalid-url';
    if(/Promise|parameter|参数|操作/i.test(text))return 'parameters';
    return 'resolve';
}
/** Plain UI summary; low-level details remain only in the redacted diagnostic trail. */
export function lxUserMessage(value: unknown): string {
    const category=classifyLx(value);
    return ({throttle:'音源请求过于频繁，请稍后重试。',service:'音源服务暂时异常，请稍后重试。',security:'音源连接触发网络安全限制。',dns:'无法解析音源服务器地址，请检查网络。',
        connection:'无法连接音源服务器，请检查网络。',init:'音源启动失败，请重试。',
        timeout:'音源响应超时，请稍后重试。',authorization:'当前平台播放权限不足。',
        stale:'已取消当前音源请求。',quality:'音源不支持当前音质。',
        'invalid-url':'音频资源不可用，请尝试其他歌曲。',
        'host-api':'脚本执行异常，请检查音源说明。'} as Partial<Record<LxFailure,string>>)[category]
        ?? '暂无可用音源，请尝试其他歌曲。';
}

const UPDATE_EXPLICIT_MESSAGE_RE = /已有同名音源|ZIP|请粘贴|请选择 JS|文件是数据|不支持其他插件|下载音源失败|响应内容超出大小限制|超出大小限制|重定向次数过多|缺少脚本头部|更新脚本名称不一致|没有返回 JavaScript|返回了网页内容|音源地址必须为公网|音源脚本不能超过|原生 JS 初始化失败|没有可用的 musicUrl|音源未声明支持的平台|第三方音源扩展已关闭|请先确认实验性功能风险|音源服务暂时异常/;

export function lxUpdateErrorMessage(value: unknown): string {
    const raw = String(value instanceof Error ? value.message : value ?? '');
    const diagnostic = value && typeof value === 'object' && 'diagnostic' in value
        ? (value as LxNetworkError).diagnostic
        : undefined;
    const category = classifyLx(value);
    let summary: string;
    if (category === 'security' || diagnostic?.category === 'security') {
        summary = '音源连接触发网络安全限制。';
    } else if (category === 'dns' || diagnostic?.category === 'dns') {
        summary = '无法解析音源服务器地址，请检查网络。';
    } else if (category === 'connection' || diagnostic?.category === 'connection') {
        summary = '无法连接音源服务器，请检查网络。';
    } else if (category === 'timeout' || diagnostic?.category === 'timeout') {
        summary = '音源响应超时，请稍后重试。';
    } else if (category === 'stale' || diagnostic?.category === 'cancelled') {
        summary = '已取消当前请求。';
    } else if (UPDATE_EXPLICIT_MESSAGE_RE.test(raw)) {
        summary = redactLx(raw);
    } else if (diagnostic?.category === 'size') {
        summary = '响应内容超出大小限制。';
    } else if (diagnostic?.category === 'redirect') {
        summary = '重定向次数过多，请检查链接是否为直链。';
    } else if (diagnostic?.category === 'service') {
        summary = '音源服务暂时异常，请稍后重试。';
    } else if (category === 'init' || category === 'authorization' || category === 'host-api') {
        summary = lxUserMessage(value);
    } else {
        summary = '更新或导入音源失败，请检查地址或网络连接。';
    }
    return diagnostic ? `${summary}\n\n${lxNetworkDetail(diagnostic)}` : summary;
}
export function noteLx(stage:string,category:LxFailure,detail:unknown) {
    entries.push({at:Date.now(),stage:stage.replace(/[^a-z0-9-]/gi,'').slice(0,24),category,detail:redactLx(detail)});
    if(entries.length>80)entries.shift();
}
export const getLxDiagnosticLines=()=>['','LX custom source diagnostics:',...entries.map(e=>`  ${new Date(e.at).toISOString()} ${e.stage} ${e.category}: ${e.detail}`)];
