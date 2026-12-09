// MAML owns the WebView. It supplies sizing, visibility and a serial ContentProviderBinder.
(() => {
    const frame = document.getElementById('renderer');
    const status = document.getElementById('status');
    const bridgeUrl = 'content://io.github.huleixin.tingyu.widgetdemo.desktop/bridge?';
    const queue = [];
    let active;
    let visible = !document.hidden;

    function resize() {
        const width = document.documentElement.clientWidth, height = document.documentElement.clientHeight;
        const pageScale = window.visualViewport?.scale || 1;
        const cssWidth = Math.max(1, Math.round(width * pageScale));
        const cssHeight = Math.max(1, Math.round(height * pageScale));
        frame.style.width = cssWidth + 'px';
        frame.style.height = cssHeight + 'px';
        frame.style.transform = 'scale(' + (width / cssWidth) + ',' + (height / cssHeight) + ')';
    }
    function pump() {
        if (active || !visible || queue.length === 0) return;
        const pending = active = queue.shift();
        pending.timeout = setTimeout(() => {
            active = undefined;
            pending.reject(Error('小米桌面数据通道超时'));
            pump();
        }, 2200);
        try {
            window.maml.putString('widgetRequestUri', bridgeUrl + pending.query);
            window.maml.doAction('request');
        } catch (error) {
            clearTimeout(pending.timeout);
            active = undefined;
            pending.reject(error);
            pump();
        }
    }
    window.widgetRequest = query => new Promise((resolve, reject) => {
        if (!window.maml) { reject(Error('未检测到小米 MAML 接口')); return; }
        if (!visible) { reject(Error('桌面小部件已暂停')); return; }
        const params = new URLSearchParams(query);
        const pending = { query, resolve, reject, id: params.get('id') };
        if (params.get('op') === 'select') {
            const oldIndex = queue.findIndex(item => new URLSearchParams(item.query).get('op') === 'select');
            if (oldIndex >= 0) {
                const [old] = queue.splice(oldIndex, 1);
                old.reject(Error('舞台选择已更新'));
            }
            queue.unshift(pending);
        } else queue.push(pending);
        pump();
    });
    window.widgetReceive = () => {
        if (!active || window.maml.getStringByName('widgetRequestId') !== active.id) return;
        const pending = active;
        active = undefined;
        clearTimeout(pending.timeout);
        pending.resolve(window.maml.getStringByName('widgetPayload'));
        pump();
    };
    window.widgetVisibility = enabled => {
        visible = enabled && !document.hidden;
        if (!visible) {
            if (active) {
                clearTimeout(active.timeout);
                queue.push(active);
                active = undefined;
            }
            for (const pending of queue.splice(0)) pending.reject(Error('桌面小部件已暂停'));
        }
        frame.contentWindow?.widgetVisibility?.(visible);
        if (visible) { resize(); pump(); }
    };
    window.addEventListener('resize', resize);
    window.visualViewport?.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', () => window.widgetVisibility(!document.hidden));
    frame.addEventListener('load', () => {
        frame.dataset.ready = '';
        status.hidden = true;
        frame.contentWindow?.widgetVisibility?.(visible);
    });
    resize();
    frame.src = './index.html?safeLeftPx=0&host=desktop';
})();
