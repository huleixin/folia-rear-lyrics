export type LxNetworkDiagnostic = {
    taskId:string; purpose:string; phase:string; category:string; securityBlock:string;
    dns:string; redirects:number; elapsedMs:number;
    errorType?:string; addressFamily?:string; httpStatus?:number; vpnTransport?:boolean; systemProxyConfigured?:boolean;
};
export type LxNetworkError = Error & {diagnostic?:LxNetworkDiagnostic};
const labels:Record<string,string>={
    'url-validation':'地址校验',dns:'DNS 解析',connect:'连接',tls:'安全握手',response:'响应头',body:'响应读取',
    'redirect-validation':'重定向校验',validation:'脚本格式校验',download:'下载',bridge:'原生网络桥接',
    success:'成功',security:'网络安全限制',timeout:'请求超时',connection:'连接失败',resource:'资源异常',script:'脚本异常',
    cancelled:'已取消',authorization:'授权不足',service:'服务异常',import:'导入校验失败',
    size:'响应超出大小限制',redirect:'重定向次数过多',
    ipv4:'IPv4',ipv6:'IPv6','ipv4+ipv6':'IPv4 / IPv6',
    none:'无','not-started':'未执行','resolved-public':'解析成功，仅使用公网地址',blocked:'解析到受限地址',failed:'解析失败',
    'benchmark-or-fake-ip':'基准测试或 Fake-IP 保留网段','own-interface':'设备自身接口地址',loopback:'本机环回地址',
    'link-local':'链路本地地址',private:'内网地址',cgnat:'运营商级 NAT 网段 (100.64.0.0/10)','reserved-or-transition':'保留或过渡地址',
    'non-public':'非公网地址（旧校验未提供细分）',port:'受限端口','url-credentials':'地址含凭据','local-name':'本地域名',
    'not-observed':'当前环境未提供','other-security':'其他安全规则',
};
export function lxNetworkDetail(d:LxNetworkDiagnostic):string {
    const label=(key:string)=>labels[key]??'未分类';
    const lines = [
        `任务：${d.taskId}`,
        `失败阶段：${label(d.phase)}`,
        `错误分类：${label(d.category)}`,
        `安全拦截：${label(d.securityBlock)}`,
        `DNS：${label(d.dns)}`,
        ...(d.addressFamily ? [`地址族：${label(d.addressFamily)}`] : []),
        ...(typeof d.httpStatus === 'number' && d.httpStatus > 0 ? [`HTTP 状态：${d.httpStatus}`] : []),
        ...(d.errorType ? [`底层异常：${d.errorType}`] : []),
        ...(typeof d.vpnTransport === 'boolean' ? [`VPN 通道：${d.vpnTransport ? '是' : '否'}`] : []),
        ...(typeof d.systemProxyConfigured === 'boolean' ? [`系统代理：${d.systemProxyConfigured ? '已配置' : '无'}`] : []),
        `重定向：${d.redirects} 次`,
        `耗时：${d.elapsedMs} ms`,
    ];
    return lines.join('\n');
}
