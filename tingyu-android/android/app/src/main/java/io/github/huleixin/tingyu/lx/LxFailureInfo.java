package io.github.huleixin.tingyu.lx;

import java.util.Locale;

/** Native resolver failures retain their stage and category; UI never gets script exception text. */
public final class LxFailureInfo {
    public static String category(String reason) {
        String s=(reason==null?"":reason).toLowerCase(Locale.ROOT);
        if(s.matches(".*(cancel|interrupted|已取消|已更换).*"))return "cancelled";
        if(s.matches(".*(5 mib|response too large|too large).*"))return "size";
        if(s.matches(".*(too many redirects).*"))return "redirect";
        if(s.matches(".*(egress blocked|non-public|安全限制).*"))return "security";
        if(s.matches(".*(unknownhost|dns|enotfound).*"))return "dns";
        if(s.matches(".*(timeout|timed out|超时).*"))return "timeout";
        if(s.matches(".*(session_closed|沙箱|初始化|引擎不可用).*"))return "startup";
        if(s.matches(".*(版权|会员|权限|forbidden|unauthorized|drm).*"))return "authorization";
        if(s.matches(".*(connect|ssl|tls|handshake|网络|连接).*"))return "connection";
        if(s.matches(".*(syntaxerror|typeerror|referenceerror|script|脚本).*"))return "script";
        if(s.matches(".*(429|限流|too many requests).*"))return "throttle";
        if(s.matches(".*(5[0-9][0-9]|server|服务).*"))return "service";
        return "resource";
    }
    public static String userMessage(String reason) {
        switch(category(reason)) {
            case "size":return "响应内容超出大小限制";
            case "redirect":return "重定向次数过多";
            case "security":return "音源连接触发网络安全限制";
            case "dns":return "无法解析音源服务器地址";
            case "timeout":return "音源响应超时";
            case "startup":return "音源启动失败";
            case "authorization":return "当前平台播放权限不足";
            case "connection":return "无法连接音源服务器";
            case "script":return "脚本执行异常";
            case "throttle":return "音源请求过于频繁，请稍后重试";
            case "service":return "音源服务暂时异常";
            case "cancelled":return "已取消当前音源请求";
            default:return "音频资源不可用";
        }
    }
    public static String safeDetail(String text) {
        String s=(text==null?"":text).replaceAll("(?i)https?://[^\\s\"'<>]+","[地址]")
            .replaceAll("(?i)Bearer\\s+[^\\s,;]+","Bearer [脱敏]")
            .replaceAll("(?i)(cookie|set-cookie|authorization|[\\w-]*token|secret|password|signature|api[_-]?key|auth|sign|session(?:id)?|jwt|key)[\"']?\\s*[:=].*","$1=[脱敏]")
            .replaceAll("[\\r\\n\\t]"," ");
        return s.substring(0,Math.min(200,s.length()));
    }
    private LxFailureInfo(){}
}
