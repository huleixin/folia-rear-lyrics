package io.github.huleixin.tingyu.chrome;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/TingyuChromePlugin.java
@CapacitorPlugin(name = "TingyuChrome")
public class TingyuChromePlugin extends Plugin {
    private SystemMotionPreference systemMotionPreference;
    @Override public void load() {
        systemMotionPreference = new SystemMotionPreference(getContext().getContentResolver(), reduced -> notifyMotionPreference(reduced));
    }
    private void notifyMotionPreference(boolean reduced) {
        notifyListeners("motionPreferenceChanged", new JSObject().put("reducedMotion", reduced));
    }
    @PluginMethod public void motionPreference(PluginCall call) {
        call.resolve(new JSObject().put("reducedMotion", SystemMotionPreference.read(getContext().getContentResolver())));
    }
    private void traceDispatch(JSObject event) {
        if ("nav".equals(event.optString("id")) && "navigate".equals(event.optString("action")) && host != null)
            event.put("primaryRequest", host.primaryRequest());
        if ("mini".equals(event.optString("id")) && "openStage".equals(event.optString("action")) && host != null)
            event.put("trackKey",host.miniEntryKey());
        if(NavigationTiming.enabled()||android.util.Log.isLoggable("TingyuNavigation",android.util.Log.DEBUG)) {
            event.put("nativeDispatchedAt",NavigationTiming.epochNow());
            event.put("nativeGestureId",NavigationTiming.gestureId());
            String phase="interactionStart".equals(event.optString("action"))?"compose-press":"interactionEnd".equals(event.optString("action"))?"compose-release":"compose-click";
            NavigationTiming.markGesture(phase,-1);
            NavigationTiming.markGesture("native-action-dispatch",-1);
            android.util.Log.d("TingyuNavigation","native-dispatch at="+System.currentTimeMillis());
        }
    }
    private ComposeChromeHost host;
    private ComposeChromeHost boundHost;
    private ComposeChromeHost host() {
        if(host==null&&getActivity() instanceof io.github.huleixin.tingyu.MainActivity)
            host=((io.github.huleixin.tingyu.MainActivity)getActivity()).getNativeShell();
        if (host == null) host = new ComposeChromeHost(getBridge().getWebView(), (id,session,action,value) -> {
            JSObject event = new JSObject(); event.put("id",id); event.put("session",session); event.put("action",action); event.put("value",value);
            traceDispatch(event);notifyListeners("action",event);
        });
        if (boundHost == host) return host;
        boundHost = host;
        host.setListener((id,session,action,value) -> {
            JSObject event=new JSObject();event.put("id",id);event.put("session",session);event.put("action",action);event.put("value",value);traceDispatch(event);notifyListeners("action",event);
        });
        host.setTextActionListener((id,session,action,text) -> {
            JSObject event=new JSObject();event.put("id",id);event.put("session",session);event.put("action",action);event.put("text",text);traceDispatch(event);notifyListeners("action",event);
            return kotlin.Unit.INSTANCE;
        });
        host.setPageListener((id,session,key,action,text,value) -> {
            JSObject event=new JSObject();event.put("id",id);event.put("session",session);event.put("key",key);
            event.put("action",action);event.put("text",text);event.put("value",value);traceDispatch(event);notifyListeners("pageAction",event);
        });
        host.setStageLayoutListener(value -> {
            try { notifyListeners("stageLayout",JSObject.fromJSONObject(value)); } catch(Exception ignored){}
            return kotlin.Unit.INSTANCE;
        });
        host.setStageControlBlockListener(value -> {
            try { notifyListeners("stageControlBlock",JSObject.fromJSONObject(value)); } catch(Exception ignored){}
            return kotlin.Unit.INSTANCE;
        });
        host.setPanelListener((id,session,key,action,text,value) -> {
            JSObject event=new JSObject();event.put("id",id);event.put("session",session);event.put("key",key);
            event.put("action",action);event.put("text",text);event.put("value",value);traceDispatch(event);notifyListeners("panelAction",event);
        });
        if(io.github.huleixin.tingyu.BuildConfig.GRAPHICS_DIAGNOSTICS)host.setGraphicsMarkerListener(()->{
            try{notifyListeners("graphicsMark",JSObject.fromJSONObject(host.graphicsSnapshot()).put("at",System.currentTimeMillis()));}
            catch(Exception ignored){}
            return kotlin.Unit.INSTANCE;
        });
        return host;
    }
    @PluginMethod public void navigationDiagnostics(PluginCall call){
        if (!call.getData().has("enabled") && call.getString("command") == null) {
            resolveNavigationDiagnostics(call);
            return;
        }
        getActivity().runOnUiThread(()->{
        if(call.getData().has("enabled")) NavigationTiming.configure(getContext(),call.getBoolean("enabled",false));
        String command = call.getString("command");
        if (command != null) {
            NavigationTiming.command(getActivity(), command);
            if ("start".equals(command) && NavigationTiming.enabled()) host().refreshPerformanceSurface();
        }
            getBridge().execute(() -> resolveNavigationDiagnostics(call));
        });
    }
    private void resolveNavigationDiagnostics(PluginCall call) {
        try{call.resolve(JSObject.fromJSONObject(NavigationTiming.snapshot()));}catch(Exception e){call.reject("启动诊断读取失败",e);}
    }
    @PluginMethod public void appearance(PluginCall call) { getActivity().runOnUiThread(() -> {
        try {
            String mode=call.getString("mode");
            String style=call.getString("style");
            String dock=call.getString("dock");
            if(mode!=null||style!=null)host().setAppearance(mode!=null?mode:InterfaceAppearance.mode(getContext()),style!=null?style:InterfaceAppearance.style(getContext()));
            String floating=call.getString("islandStyle");
            if(dock!=null||floating!=null)host().updateDockStyle(dock,floating);
            call.resolve(appearanceState());
        } catch(Exception error){call.reject(error.getMessage(),error);}
    }); }
    @PluginMethod public void openCustomThemeEditor(PluginCall call) {getActivity().runOnUiThread(() -> {
        try {
            ComposeChromeHost shell=host();
            shell.setCustomThemeAppliedListener(() -> {
                notifyListeners("appearanceChanged",appearanceState());
                return kotlin.Unit.INSTANCE;
            });
            call.resolve(new JSObject().put("opened",shell.openCustomThemeEditor()));
        } catch(Exception error){call.reject(error.getMessage(),error);}
    });}
    @PluginMethod public void playerStyle(PluginCall call) { getActivity().runOnUiThread(() -> {
        try {
            ComposeChromeHost shell = host();
            shell.setPlayerStyleListener(id -> {
                notifyListeners("playerStyleChanged", new JSObject().put("style", id));
                return kotlin.Unit.INSTANCE;
            });
            if (call.getData().has("style")) shell.restorePlayerStyle(call.getString("style"));
            if (Boolean.TRUE.equals(call.getBoolean("open", false))) shell.openPlayerStyles();
            call.resolve(new JSObject().put("style", shell.playerStyleId()));
        } catch(Exception error) { call.reject(error.getMessage(), error); }
    }); }
    private JSObject appearanceState(){
        ChromeDockStyle.Selection dock=ChromeDockStyle.INSTANCE.read(getContext());
        return new JSObject().put("mode",InterfaceAppearance.mode(getContext()))
        .put("style",InterfaceAppearance.style(getContext())).put("dock",dock.getLayout()).put("islandStyle",dock.getFloating()).put("systemLight",InterfaceAppearance.systemLight(getContext())).put("light",InterfaceAppearance.light(getContext()))
        .put("customTheme",CustomThemeStore.snapshot(getContext()));}
    @Override protected void handleOnConfigurationChanged(android.content.res.Configuration config){
        notifyListeners("appearanceChanged",appearanceState());
        InterfaceAppearance.applyBars(getActivity());
    }
    @PluginMethod public void probe(PluginCall call) { getActivity().runOnUiThread(() -> {
        try { call.resolve(JSObject.fromJSONObject(host().status())); }
        catch (Exception error) { call.reject(error.getMessage(),error); }
    }); }
    @PluginMethod public void graphicsProbe(PluginCall call) {
        if(!io.github.huleixin.tingyu.BuildConfig.GRAPHICS_DIAGNOSTICS){call.reject("Graphics diagnostic build required");return;}
        getActivity().runOnUiThread(()->{try{call.resolve(JSObject.fromJSONObject(host().graphicsSnapshot()).put("at",System.currentTimeMillis()));}catch(Exception error){call.reject(error.getMessage(),error);}});
    }
    @PluginMethod public void graphicsConfigure(PluginCall call) {
        if(!io.github.huleixin.tingyu.BuildConfig.GRAPHICS_DIAGNOSTICS){call.reject("Graphics diagnostic build required");return;}
        getActivity().runOnUiThread(()->{try{
            if(!host().graphicsConfigure(call.getString("mode","")))throw new IllegalStateException("Saving experiment failed");
            call.resolve(new JSObject().put("saved",true));
            new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(()->getActivity().recreate(),300);
        }catch(Exception error){call.reject(error.getMessage(),error);}});
    }
    @PluginMethod public void update(PluginCall call) {
        final PreparedChromeSurface packet;
        try { packet=PreparedChromeSurface.parse(call.getData()); }
        catch(Exception error){call.reject(error.getMessage(),error);return;}
        getActivity().runOnUiThread(() -> {
        try { host().update(packet, result -> {
            try { call.resolve(JSObject.fromJSONObject(result)); }
            catch (Exception error) { call.reject(error.getMessage(),error); }
            return kotlin.Unit.INSTANCE;
        }); }
        // Reject only this packet. Destroying the shell exposes the underlying renderer.
        catch (Exception error) { call.reject(error.getMessage(),error); }
    }); }
    @PluginMethod public void clock(PluginCall call) { getActivity().runOnUiThread(() -> { if (host != null) host.clock(call.getData()); call.resolve(); }); }
    /**
     * 极简播放页的桥帧。
     *
     * <p>只接收 Compose 页**拿不到**的那几项（播放模式、上一首/下一首可用性、浏览器音频通道的位置）。
     * 歌名、时长、歌词和 Media3 位置都不走这里 —— 原生自己有权威来源，多一份副本只会多一个
     * 可能对不上的答案。帧里带 session，宿主据此丢弃换歌前的旧帧。
     */
    @PluginMethod public void openMinimalQueue(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try { if (host != null) host.openNativeQueue(); call.resolve(); }
            catch (Exception error) { call.reject(error.getMessage(), error); }
        });
    }

    @PluginMethod public void minimalQueue(PluginCall call) {
        final org.json.JSONObject snapshot = call.getData();
        getActivity().runOnUiThread(() -> {
            try { boolean ok = host != null && host.minimalQueue(snapshot); call.resolve(new JSObject().put("accepted", ok)); }
            catch (Exception error) { call.reject(error.getMessage(), error); }
        });
    }

    /** 轻量当前包：切歌/换播放模式。队列数组没变，几百首不必重过桥。 */
    @PluginMethod public void minimalQueueCurrent(PluginCall call) {
        final org.json.JSONObject packet = call.getData();
        getActivity().runOnUiThread(() -> {
            try { if (host != null) host.minimalQueueCurrent(packet); call.resolve(); }
            catch (Exception error) { call.reject(error.getMessage(), error); }
        });
    }

    /** 工具页（音质/效果器/歌词工具/洛雪音源）的状态快照。只在页面打开期间推。 */
    @PluginMethod public void minimalTools(PluginCall call) {
        final org.json.JSONObject snapshot = call.getData();
        getActivity().runOnUiThread(() -> {
            try { boolean ok = host != null && host.minimalTools(snapshot); call.resolve(new JSObject().put("accepted", ok)); }
            catch (Exception error) { call.reject(error.getMessage(), error); }
        });
    }

    /** WebView 侧入口（舞台菜单/迷你播放器）：让宿主打开原生工具页，替代 WebView 弹窗。 */
    @PluginMethod public void openMinimalTools(PluginCall call) {
        final int page = call.getInt("page", 1);
        getActivity().runOnUiThread(() -> {
            try { if (host != null) host.openNativeTools(page); call.resolve(); }
            catch (Exception error) { call.reject(error.getMessage(), error); }
        });
    }

    /** 所有路由共用原生定时菜单；失败必须交给调用方显示，不能静默成功。 */
    @PluginMethod public void openThirdPartyLicenses(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                if (!host().openThirdPartyLicenses()) { call.reject("许可证页面暂不可用，请重试"); return; }
                call.resolve();
            } catch (Exception error) { call.reject("无法打开许可证页面", error); }
        });
    }

    @PluginMethod public void openDiscoveryCovers(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                if (!host().openDiscoveryCovers()) { call.reject("封面自定义页面暂不可用，请重试"); return; }
                call.resolve();
            } catch (Exception error) { call.reject("无法打开封面自定义页面", error); }
        });
    }

    @PluginMethod public void openUsbAudioSettings(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                if (!host().openUsbAudioSettings()) { call.reject("USB 音频输出页面暂不可用，请重试"); return; }
                call.resolve();
            } catch (Exception error) { call.reject("无法打开 USB 音频输出页面", error); }
        });
    }

    @PluginMethod public void setDiscoveryCoverScope(PluginCall call) {
        try {
            String scope = call.getString("scope", "default");
            DiscoveryCoverStorage.INSTANCE.setScope(getContext(), scope);
            call.resolve();
        } catch (Exception error) {
            call.resolve();
        }
    }

    @PluginMethod public void offerRearQuality(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                boolean opened = host().offerRearQuality(call.getString("quality", ""), result -> {
                    call.resolve(new JSObject().put("granted", result));
                    if (result) android.widget.Toast.makeText(getContext(), "max".equals(call.getString("quality")) ?
                        "已切换为原画" : "已切换为省电画质", android.widget.Toast.LENGTH_SHORT).show();
                    return kotlin.Unit.INSTANCE;
                });
                if (!opened) call.resolve(new JSObject().put("granted", false));
            } catch (Exception error) { call.reject("无法打开背屏画质面板", error); }
        });
    }

    @PluginMethod public void openStagePro(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                String section = call.getString("section", "resources");
                if (!"resources".equals(section) && !"pools".equals(section) && !"presets".equals(section)) {
                    call.resolve(new JSObject().put("opened", false));
                    return;
                }
                boolean opened = host().openStageProSettings(call.getString("screen", "front"), section, call.getString("style", ""), call.getObject("baseParams"));
                call.resolve(new JSObject().put("opened", opened));
            } catch (Exception error) { call.reject("无法打开舞台 Pro", error); }
        });
    }

    @PluginMethod public void openEntitlementsSettings(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try { call.resolve(new JSObject().put("opened", "stage-pro".equals(call.getString("section"))
                ? host().openStageProSettings("front", "resources", "", null) : host().openEntitlementsSettings())); }
            catch (Exception error) { call.reject("无法打开权益与兑换页面", error); }
        });
    }

    @PluginMethod public void openSleepTimer(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                if (!host().openSleepTimer()) {
                    call.reject("原生定时面板暂不可用，请稍后重试");
                    return;
                }
                call.resolve(new JSObject().put("accepted", true));
            } catch (Exception error) {
                call.reject("无法打开原生定时面板", error);
            }
        });
    }

    @PluginMethod public void prepareStageSurface(PluginCall call) {
        // JS small integers arrive as JSONObject Integer values, not Java Long instances.
        final long request = call.getData().optLong("request", 0L);
        getActivity().runOnUiThread(() -> {
            try { host().prepareStageSurface(request, call.getData().optBoolean("direct"), result -> {
                try { call.resolve(JSObject.fromJSONObject(result)); }
                catch (Exception error) { call.reject("舞台首帧回执解析失败", error); }
                return kotlin.Unit.INSTANCE;
            }); }
            catch (Exception error) { call.reject("舞台首帧交接失败", error); }
        });
    }

    @PluginMethod public void minimalPlayerFrame(PluginCall call) {
        final org.json.JSONObject frame = call.getData();
        getActivity().runOnUiThread(() -> {
            try {
                boolean accepted = host != null && host.minimalFrame(frame);
                call.resolve(new JSObject().put("accepted", accepted));
            } catch (Exception error) { call.reject(error.getMessage(), error); }
        });
    }
    /** 交还极简页（JS 侧要显示自己的面板时）。session 不匹配则忽略，晚到的 release 拆不掉新会话。 */
    @PluginMethod public void minimalPlayerRelease(PluginCall call) {
        final String session = call.getString("session", "");
        getActivity().runOnUiThread(() -> {
            try { if (host != null) host.minimalRelease(session); call.resolve(); }
            catch (Exception error) { call.reject(error.getMessage(), error); }
        });
    }
    private final NativeDispatchOrder pageDispatchOrder = new NativeDispatchOrder("home","settings","search","collection");
    private void resolveSupersededPage(PluginCall call,String session,boolean trace,double received,double parsed,double mainStart) {
        final JSObject response = new JSObject().put("accepted",false).put("session",session)
            .put("reason","superseded-before-commit");
        if(trace) response.put("performanceTrace", new JSObject().put("receivedMonotonicMs",received)
            .put("parseMs",parsed-received).put("mainQueueMs",mainStart-parsed)
            .put("hostUntilAckMs",0));
        call.resolve(response);
    }
    @PluginMethod public void pageUpdate(PluginCall call) {
        final boolean trace = Boolean.TRUE.equals(call.getBoolean("performanceTrace", false)) && NavigationTiming.enabled();
        final double received = trace ? NavigationTiming.monotonicMs() : 0;
        final org.json.JSONObject data=call.getData();
        final String session=data.optString("session");
        final NativeDispatchOrder.Ticket ticket;
        try { ticket=pageDispatchOrder.admit(data.optString("id"),session,data.optLong("generation"),data.optLong("revision")); }
        catch(Exception error){call.reject(error.getMessage(),error);return;}
        if(ticket==null){resolveSupersededPage(call,session,trace,received,received,received);return;}
        final long parseAt=android.os.SystemClock.elapsedRealtime();
        final PreparedNativePage packet;
        android.os.Trace.beginSection("Tingyu.page.prepare");
        try { packet=PreparedNativePage.parse(data);NavigationTiming.mark("page-packet-parse",android.os.SystemClock.elapsedRealtime()-parseAt); }
        catch(Exception error){call.reject(error.getMessage(),error);return;}
        finally { android.os.Trace.endSection(); }
        final double parsed = trace ? NavigationTiming.monotonicMs() : 0;
        if(!pageDispatchOrder.current(ticket)){
            resolveSupersededPage(call,session,trace,received,parsed,parsed);return;
        }
        getActivity().runOnUiThread(() -> {
        final double mainStart = trace ? NavigationTiming.monotonicMs() : 0;
        if(!pageDispatchOrder.current(ticket)){
            resolveSupersededPage(call,session,trace,received,parsed,mainStart);return;
        }
        NavigationTiming.mark("page-ui-dispatch",android.os.SystemClock.elapsedRealtime()-parseAt);
        android.os.Trace.beginSection("Tingyu.page.commit");
        try { host().pageUpdate(packet, result -> {
            try {
                final JSObject response = JSObject.fromJSONObject(result);
                if (trace) response.put("performanceTrace", new JSObject().put("receivedMonotonicMs",received)
                    .put("parseMs",parsed-received).put("mainQueueMs",mainStart-parsed)
                    .put("hostUntilAckMs",NavigationTiming.monotonicMs()-mainStart));
                call.resolve(response);
            } catch(Exception error) { call.reject(error.getMessage(),error); }
            return kotlin.Unit.INSTANCE;
        }); } catch(Exception error) { call.reject(error.getMessage(),error); }
        finally { android.os.Trace.endSection(); }
    }); }
    @PluginMethod public void pageRemove(PluginCall call) {
        final String id=call.getString("id",""),session=call.getString("session","");
        pageDispatchOrder.retire(id,session);
        getActivity().runOnUiThread(() -> {
            if(host!=null)host.pageRemove(id,session);call.resolve();
        });
    }
    /**
     * 二级操作面板（歌曲 ⋯ / 歌单 ⋯ / 音源选择 / 本地文件操作…）。
     *
     * <p>React 出声明式模型，Compose 画。业务规则一行都不在原生侧：面板里有哪些动作、
     * 是否禁用、当前选中值都是 JS 算好后下发的，点击只回传动作 id（见 TyPanelModel.kt）。
     *
     * <p>受理失败（乱序包 / 路由不匹配）必须回 accepted=false —— JS 侧据此保留 WebView
     * 版本，绝不允许出现"原生没画、DOM 也撤了"的空窗。
     */
    @PluginMethod public void panelUpdate(PluginCall call) {
        final long parseAt=android.os.SystemClock.elapsedRealtime();
        final PreparedTyPanel packet;
        try { packet=PreparedTyPanel.parse(call.getData());NavigationTiming.mark("panel-packet-parse",android.os.SystemClock.elapsedRealtime()-parseAt); }
        catch(Exception error){call.reject(error.getMessage(),error);return;}
        getActivity().runOnUiThread(() -> {
            try { host().panelUpdate(packet, result -> {
                try { call.resolve(JSObject.fromJSONObject(result)); } catch(Exception error) { call.reject(error.getMessage(),error); }
                return kotlin.Unit.INSTANCE;
            }); } catch(Exception error) { call.reject(error.getMessage(),error); }
        });
    }
    private android.app.AlertDialog deliveryDialog;
    private String deliverySession;

    private void clearDeliveryDialog(String session) {
        if (deliveryDialog != null && (session == null || session.equals(deliverySession))) {
            deliveryDialog.dismiss();
        }
    }

    // Recovery stays usable even if the original structured panel cannot be parsed.
    // No provider labels, user-entered text or panel data are copied into this dialog.
    @PluginMethod public void panelDeliveryProblem(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            android.app.Activity activity = getActivity();
            if (activity == null || activity.isFinishing() || activity.isDestroyed()) {
                call.reject("activity-stopped");
                return;
            }
            clearDeliveryDialog(null);
            boolean locked = Boolean.TRUE.equals(call.getBoolean("locked", false));
            java.util.concurrent.atomic.AtomicBoolean retry = new java.util.concurrent.atomic.AtomicBoolean(false);
            android.app.AlertDialog.Builder builder = new android.app.AlertDialog.Builder(activity)
                .setTitle("未能打开面板").setMessage("请重试以重新载入当前操作。")
                .setPositiveButton("重试", (dialog, which) -> retry.set(true))
                .setCancelable(!locked);
            if (!locked) builder.setNegativeButton(android.R.string.cancel, null);
            android.app.AlertDialog dialog = builder.create();
            deliveryDialog = dialog;
            deliverySession = call.getString("session", "");
            dialog.setOnDismissListener(ignored -> {
                if (deliveryDialog == dialog) { deliveryDialog = null; deliverySession = null; }
                JSObject result = new JSObject();
                result.put("retry", retry.get());
                call.resolve(result);
            });
            dialog.show();
        });
    }

    @PluginMethod public void panelRemove(PluginCall call) { getActivity().runOnUiThread(() -> {
        clearDeliveryDialog(call.getString("session", ""));
        if(host!=null)host.panelRemove(call.getString("id",""),call.getString("session",""));call.resolve();
    }); }
    private final NativeDispatchOrder shellDispatchOrder = new NativeDispatchOrder("shell");
    private void resolveShell(PluginCall call, ShellCommitAck ack, boolean trace, double received, double mainStart) {
        try {
            final JSObject result = JSObject.fromJSONObject(ack.toJson());
            if(trace) result.put("receivedMonotonicMs",received).put("mainQueueMs",Math.max(0,mainStart-received))
                .put("hostUntilAckMs",Math.max(0,NavigationTiming.monotonicMs()-mainStart));
            call.resolve(result);
        } catch(Exception error){call.reject(error.getMessage(),error);}
    }
    @PluginMethod public void shell(PluginCall call) {
        final boolean trace = Boolean.TRUE.equals(call.getBoolean("performanceTrace", false)) && NavigationTiming.enabled();
        final double received = trace ? NavigationTiming.monotonicMs() : 0;
        final org.json.JSONObject data=call.getData();
        final String route=data.optString("route","home");
        final NativeDispatchOrder.Ticket ticket;
        try {
            switch(route){case "home":case "collection":case "search":case "settings":case "stage":case "web":break;
                default:throw new IllegalArgumentException("Invalid native shell route");}
            ticket=shellDispatchOrder.admit("shell","shell",data.optLong("generation"),data.optLong("revision"));
        } catch(Exception error){call.reject(error.getMessage(),error);return;}
        if(ticket==null){
            resolveShell(call,new ShellCommitAck(false,true,"superseded",null,null,null),trace,received,received);
            return;
        }
        getActivity().runOnUiThread(() -> {
            final double mainStart = trace ? NavigationTiming.monotonicMs() : 0;
            if(!shellDispatchOrder.current(ticket)){
                resolveShell(call,new ShellCommitAck(false,true,"superseded",null,null,null),trace,received,mainStart);
                return;
            }
            android.os.Trace.beginSection("Tingyu.shell.dispatch");
            try {
                host().shell(data, ack -> {
                    resolveShell(call,ack,trace,received,mainStart);
                    return kotlin.Unit.INSTANCE;
                }, () -> shellDispatchOrder.current(ticket));
            } catch (Exception error) { call.reject(error.getMessage(), error); }
            finally { android.os.Trace.endSection(); }
        });
    }
    @PluginMethod public void statusMessage(PluginCall call) { getActivity().runOnUiThread(() -> {
        try {
            boolean visible = Boolean.TRUE.equals(call.getBoolean("visible", false));
            String text = call.getString("text", "");
            if (!visible || text == null || text.trim().isEmpty()) {
                if (host != null) host.clearStatusToast();
            } else {
                String type = call.getString("type", "info");
                boolean persistent = Boolean.TRUE.equals(call.getBoolean("persistent", false));
                host().showStatusToast(type != null ? type : "info", text, persistent,
                    call.getBoolean("favorite", false), call.getInt("durationMs", 0),
                    (float)call.getData().optDouble("lyricTop", -1),
                    (float)call.getData().optDouble("lyricBottom", -1));
            }
            call.resolve();
        } catch (Exception error) {
            call.reject(error.getMessage(), error);
        }
    }); }
    @PluginMethod public void getStageControlBlock(PluginCall call) { getActivity().runOnUiThread(() -> {
        try { call.resolve(JSObject.fromJSONObject(host().stageControlBlockSnapshot())); }
        catch(Exception error) { call.reject(error.getMessage(),error); }
    }); }
    @PluginMethod public void getStageLayout(PluginCall call) { getActivity().runOnUiThread(() -> {
        try { call.resolve(JSObject.fromJSONObject(host().stageLayoutSnapshot())); }
        catch(Exception error){call.reject(error.getMessage(),error);}
    }); }
    @PluginMethod public void collapseStage(PluginCall call) { getActivity().runOnUiThread(() -> {
        try { host().collapseStage(committed -> {
            JSObject result = new JSObject();
            result.put("committed", committed);
            call.resolve(result);
            return kotlin.Unit.INSTANCE;
        }); }
        catch(Exception error){call.reject(error.getMessage(),error);}
    }); }
    @PluginMethod public void cancelMiniEntry(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (host != null) host.cancelMiniEntry(call.getString("session",""),call.getData().optLong("request",-1));
            call.resolve();
        });
    }
    @PluginMethod public void remove(PluginCall call) { getActivity().runOnUiThread(() -> { if (host != null) host.remove(call.getString("id",""),call.getString("session","")); call.resolve(); }); }
    @Override protected void handleOnPause() { if (host != null) host.suspend(); }
    @Override protected void handleOnResume() {
        notifyMotionPreference(SystemMotionPreference.read(getContext().getContentResolver()));
        if (host != null) host.resume();
    }
    @Override protected void handleOnDestroy() {
        clearDeliveryDialog(null);
        pageDispatchOrder.close();
        shellDispatchOrder.close();
        if (systemMotionPreference != null) systemMotionPreference.close();
        systemMotionPreference = null;
        if (host != null) host.destroy(); host = null;
    }
}
