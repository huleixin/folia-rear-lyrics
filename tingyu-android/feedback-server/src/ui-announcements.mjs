// feedback-server/src/ui-announcements.mjs
// 听屿开发者后台：统一富文本公告编辑器 + 独立运营公告管理面板 + 版本公告富文本联动（纯 DOM API，零 innerHTML）。

export const announcementsViewHtml = `
        <section id="view-announcements" class="view-pane" hidden>
          <div class="card">
            <div class="section-head">
              <div>
                <h2>独立运营公告管理</h2>
                <p class="muted">无需发版即可推送富文本公告、捐赠支持宣传、自定义按钮与双节点（CNB 主节点 + Cloudflare 备用节点）分发。</p>
              </div>
              <div class="action-row">
                <button type="button" id="btn-ann-refresh" class="btn-secondary compact-btn">刷新列表</button>
                <button type="button" id="btn-ann-new" class="btn-primary compact-btn">+ 新建公告</button>
              </div>
            </div>
            <div id="ann-sync-banner" class="sub-card compact-bottom"></div>
            <div class="subtab-bar" id="ann-status-tabs">
              <button type="button" class="subtab-pill active" data-ann-filter="all">全部</button>
              <button type="button" class="subtab-pill" data-ann-filter="active">生效中</button>
              <button type="button" class="subtab-pill" data-ann-filter="scheduled">定时待生效</button>
              <button type="button" class="subtab-pill" data-ann-filter="draft">草稿</button>
              <button type="button" class="subtab-pill" data-ann-filter="ended">已结束</button>
              <button type="button" class="subtab-pill" data-ann-filter="withdrawn">已撤回</button>
            </div>
            <div id="ann-batch-bar" class="ann-batch-bar" hidden>
              <label class="ann-check"><input type="checkbox" id="ann-select-all"> <span>全选当前可撤回公告</span></label>
              <span id="ann-selected-count" class="muted">已选 0 条</span>
              <button type="button" id="btn-ann-batch-withdraw" class="btn-danger compact-btn" disabled>批量撤回</button>
            </div>
            <div id="ann-list" class="stack-list space-before"></div>
          </div>

          <div id="ann-editor-card" class="card" hidden>
            <div class="section-head">
              <div>
                <h2 id="ann-editor-heading">新建运营公告</h2>
                <p id="ann-draft-status" class="muted" role="status">草稿未修改</p>
              </div>
              <button type="button" id="btn-ann-close-editor" class="btn-secondary compact-btn">收起编辑器</button>
            </div>
            <form id="ann-form" class="form-grid">
              <label>公告标题
                <input id="ann-title" type="text" maxlength="120" placeholder="例如：听屿 2026 春季优化与捐赠支持说明" required>
              </label>
              <label>公告类型
                <select id="ann-kind">
                  <option value="notice">普通公告</option>
                  <option value="feature">功能介绍</option>
                  <option value="donation">捐赠 / 支持作者</option>
                  <option value="maintenance">服务维护通知</option>
                </select>
              </label>
              <label>推送范围
                <select id="ann-scope">
                  <option value="all">全部用户（正式版 + 内测）</option>
                  <option value="stable">仅正式版通道 (stable)</option>
                  <option value="private_beta">仅全部私有内测设备</option>
                  <option value="specific_beta_devices">指定私有内测设备（定向测试）</option>
                  <option value="version_range">指定 versionCode 版本范围</option>
                </select>
              </label>
              <label>弹窗频控
                <select id="ann-freq-cap">
                  <option value="once_per_device">每设备仅主动弹窗一次（推荐）</option>
                  <option value="once_per_day">每日最多弹窗一次</option>
                  <option value="center_only">仅展示在公告中心（不主动弹窗）</option>
                </select>
              </label>
              <div id="ann-version-range-row" class="span-full form-grid" hidden>
                <label>最低 versionCode（0 表示不限）
                  <input id="ann-min-ver" type="number" min="0" value="0">
                </label>
                <label>最高 versionCode（0 表示不限）
                  <input id="ann-max-ver" type="number" min="0" value="0">
                </label>
              </div>
              <div id="ann-beta-devices-box" class="span-full sub-card" hidden>
                <strong>选择接收此定向公告的私有内测设备：</strong>
                <button type="button" id="btn-ann-reload-devices" class="btn-secondary compact-btn">重新加载设备</button>
                <div id="ann-beta-devices-list" aria-live="polite" class="stack-list space-before-sm"></div>
              </div>
              <label>优先级（1~1000，越大越优先）
                <input id="ann-priority" type="number" min="1" max="1000" value="100">
              </label>
              <label class="ann-check align-end">
                <input id="ann-notify-again" type="checkbox">
                <span>修改后递增修订号并再次提醒已读用户</span>
              </label>
              <label>定时生效时间（留空表示发布后立即生效）
                <input id="ann-starts-at" type="datetime-local">
              </label>
              <label>自动结束时间（留空表示长期有效）
                <input id="ann-ends-at" type="datetime-local">
              </label>

              <div class="span-full">
                <label class="field-caption">富文本公告正文（所见即所得 · 与版本更新公告共用同一编辑器）</label>
                <div id="ann-rte-mount"></div>
              </div>

              <div class="span-full sub-card">
                <strong>主按钮配置（可选）</strong>
                <div class="form-grid space-before-sm">
                  <label>主按钮文案
                    <input id="ann-btn1-label" type="text" maxlength="40" placeholder="例如：请作者喝杯咖啡 / 我知道了">
                  </label>
                  <label>主按钮动作
                    <select id="ann-btn1-action">
                      <option value="">无主按钮</option>
                      <option value="close">关闭弹窗</option>
                      <option value="open_donate">打开软件内捐赠赞赏页</option>
                      <option value="open_qr">弹出赞赏码/指定二维码</option>
                      <option value="open_url">打开外部 HTTPS 链接</option>
                      <option value="open_center">进入软件内公告中心</option>
                      <option value="open_route">跳转应用内页面</option>
                    </select>
                  </label>
                  <label class="span-full" id="ann-btn1-target-wrap">目标参数（HTTPS 链接 / 页面标识如 effects_promo、support_coffee / 二维码图片文件名）
                    <input id="ann-btn1-target" type="text" maxlength="512" placeholder="如 https://... 或 effects_promo / support_coffee">
                  </label>
                </div>
              </div>

              <div class="span-full sub-card">
                <strong>次按钮配置（可选）</strong>
                <div class="form-grid space-before-sm">
                  <label>次按钮文案
                    <input id="ann-btn2-label" type="text" maxlength="40" placeholder="例如：稍后再说 / 查看公告中心">
                  </label>
                  <label>次按钮动作
                    <select id="ann-btn2-action">
                      <option value="">无次按钮</option>
                      <option value="close">关闭弹窗</option>
                      <option value="open_donate">打开软件内捐赠赞赏页</option>
                      <option value="open_qr">弹出赞赏码/指定二维码</option>
                      <option value="open_url">打开外部 HTTPS 链接</option>
                      <option value="open_center">进入软件内公告中心</option>
                      <option value="open_route">跳转应用内页面</option>
                    </select>
                  </label>
                  <label class="span-full" id="ann-btn2-target-wrap">目标参数
                    <input id="ann-btn2-target" type="text" maxlength="512" placeholder="如 https://... 或 announcement_center">
                  </label>
                </div>
              </div>

              <div class="span-full action-row">
                <button type="button" id="btn-ann-save-draft" class="btn-secondary">保存为草稿</button>
                <button type="submit" id="btn-ann-publish" class="btn-primary">保存并立即发布</button>
              </div>
            </form>
          </div>
        </section>

        <dialog id="release-rte-modal" class="release-editor" aria-labelledby="release-rte-title">
            <div class="section-head">
              <div>
                <h2 id="release-rte-title">编辑版本更新富文本公告</h2>
                <p class="muted">自动同步生成兼容旧版的纯文本 releaseNotes，同时保存结构化富文本 richNotes。</p>
              </div>
              <button type="button" id="btn-release-rte-close" class="btn-secondary compact-btn">关闭</button>
            </div>
            <div id="release-rte-mount"></div>
            <p id="release-rte-draft-status" class="muted" role="status"></p>
            <div class="action-row space-before">
              <button type="button" id="btn-release-rte-save" class="btn-primary">保存版本富文本公告</button>
            </div>
        </dialog>
`;

export const announcementsCss = `
.rte-shell { border: 1px solid var(--line); border-radius: 12px; background: var(--card-sub); overflow: hidden; }
.rte-toolbar { display: flex; flex-wrap: wrap; gap: 6px; padding: 8px 10px; border-bottom: 1px solid var(--line); background: var(--card-sub); align-items: center; }
.rte-tool-btn { padding: 4px 8px; border-radius: 6px; border: 1px solid var(--line); background: transparent; color: inherit; cursor: pointer; font-size: 12px; }
.rte-tool-btn:hover { background: var(--hover); border-color: var(--accent); }
.rte-split { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 0.95fr); gap: 12px; padding: 12px; }
@media (max-width: 900px) { .rte-split { grid-template-columns: minmax(0, 1fr); } }
.rte-blocks { display: flex; flex-direction: column; gap: 8px; max-height: 460px; overflow-y: auto; }
.rte-block-row { border: 1px solid var(--line); border-radius: 8px; padding: 8px; background: var(--card); display: flex; flex-direction: column; gap: 6px; }
.rte-block-head { display: flex; justify-content: space-between; align-items: center; gap: 6px; font-size: 12px; color: var(--muted); }
.rte-editable { width: 100%; min-height: 54px; white-space: pre-wrap; overflow-wrap: anywhere; font-family: inherit; font-size: 13px; padding: 6px 8px; border-radius: 6px; border: 1px solid var(--line); background: var(--bg); color: inherit; }
.rte-editable:focus { outline: 2px solid var(--accent); outline-offset: -1px; }
.rte-tool-btn[aria-pressed="true"] { border-color: var(--accent); background: var(--sel); }
.rte-tool-btn:disabled { opacity: 0.5; cursor: default; }
.rte-list-item { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px; align-items: start; }
.ann-check, .form-grid .ann-check { display: flex; flex-direction: row; align-items: center; gap: 8px; }
.ann-check input[type="checkbox"] { appearance: auto; width: 16px; height: 16px; min-height: 0; padding: 0; margin: 0; flex: 0 0 auto; accent-color: var(--accent); }
.ann-batch-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 8px 10px; margin-top: 8px; border: 1px solid var(--line); border-radius: 10px; background: var(--card-sub); }
.ann-batch-bar[hidden] { display: none; }
.ann-row-check { width: 16px; height: 16px; min-height: 0; margin: 0 8px 0 0; flex: 0 0 auto; accent-color: var(--accent); align-self: center; }
.ann-modal-overlay { position: fixed; inset: 0; z-index: 10000; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(0, 0, 0, 0.55); }
.ann-modal { width: min(460px, 100%); padding: 18px; border: 1px solid var(--line); border-radius: 14px; background: var(--card); color: var(--fg); box-shadow: 0 18px 60px rgba(0, 0, 0, 0.45); }
.ann-modal h3 { margin: 0 0 8px; font-size: 16px; }
.ann-modal p { margin: 0 0 14px; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
.ann-modal .action-row { justify-content: flex-end; gap: 8px; }
.rte-dropzone { border: 1px dashed var(--line); border-radius: 8px; padding: 10px; text-align: center; font-size: 12px; color: var(--muted); cursor: pointer; }
.rte-dropzone.dragover { border-color: var(--accent); background: var(--sel); }
.rte-preview-frame { border: 1px solid var(--line); border-radius: 18px; padding: 14px; min-height: 280px; max-height: 460px; overflow-y: auto; transition: all .2s; }
.rte-preview-frame.light { background: #f8f9fc; color: #16181f; border-color: #d8deea; }
.rte-preview-frame.dark { background: #141720; color: #f2f4f8; border-color: #2b3245; }
.rte-preview-card { white-space: pre-wrap; overflow-wrap: anywhere; border-radius: 14px; padding: 14px; border: 1px solid rgba(128,128,128,0.2); }
html[data-theme="light"] .rte-shell, .rte-preview-frame.light {
  --rte-accent: #2058b5; --rte-danger: #b91c1c; --rte-success: #147a4c; --rte-warn: #955300; --rte-muted: #526075;
}
.rte-preview-frame.dark {
  --rte-accent: #83adff; --rte-danger: #ff827e; --rte-success: #64d39b; --rte-warn: #ffc36a; --rte-muted: #aab6ca;
}
.rte-preview-frame.light .rte-preview-card { background: #ffffff; }
.rte-preview-frame.dark .rte-preview-card { background: #1d2230; }
.rte-emoji-bar > .ann-check { margin-left: auto; }
.rte-emoji-bar { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; padding: 4px 10px; border-bottom: 1px solid var(--line); }
.release-editor { width: min(960px, calc(100% - 16px)); }
`;

export const announcementsClientJs = String.raw `
// === 统一富文本公告编辑器 & 独立运营公告管理 ===
(function() {
  const EMOJIS = ['🎉', '🚀', '✨', '❤️', '🔥', '📌', '💡', '⚠️', '🎵', '☕'];
  const COLORS = [
    ['default', '默认色'], ['accent', '主题蓝'], ['muted', '次要灰'],
    ['danger', '警示红'], ['success', '成功绿'], ['warn', '提醒橙']
  ];
  let cachedAnnData = null;
  let syncRefreshTimer = null;
  let annFilter = 'all';
  let editingAnnId = null;
  let activeAnnEditor = null;
  let activeReleaseEditor = null;
  let activeReleaseEditId = null;

  function cloneDoc(doc) {
    return JSON.parse(JSON.stringify(doc || { schemaVersion: 1, blocks: [{ type: 'paragraph', runs: [{ text: '' }] }] }));
  }

  function docToPlainText(doc) {
    const out = [];
    for (const b of (doc?.blocks || [])) {
      if (b.type === 'heading' || b.type === 'paragraph' || b.type === 'callout') {
        const t = (b.runs || []).map(r => r.text || '').join('').trim();
        if (t) out.push(t);
      } else if (b.type === 'list') {
        (b.items || []).forEach((it, idx) => {
          const t = (it || []).map(r => r.text || '').join('').trim();
          if (t) out.push(b.ordered ? (idx + 1) + '. ' + t : '• ' + t);
        });
      } else if (b.type === 'divider') {
        out.push('---');
      } else if (b.type === 'image' && b.caption) {
        out.push('[图片: ' + b.caption + ']');
      }
    }
    return out.join('\n\n').trim();
  }

  async function compressImageFile(file, isQr) {
    if (isQr || file.size <= 160 * 1024) {
      return { blob: file, mime: file.type || 'image/png', width: 0, height: 0 };
    }
    const bitmap = await createImageBitmap(file);
    const maxSide = 1280;
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(bitmap, 0, 0, w, h);
    const blob = await new Promise(res => canvas.toBlob(res, 'image/webp', 0.86));
    return { blob: blob || file, mime: blob ? 'image/webp' : (file.type || 'image/png'), width: w, height: h };
  }

  function createRichTextEditor(mountEl, opts) {
    let doc = cloneDoc(opts?.initialDoc);
    const undoStack = [];
    const redoStack = [];
    let selectedBlockIdx = 0;
    let previewDark = true;
    let previewMode = 'dialog';
    let isQrUpload = false;
    let selection = null;
    let composing = false;
    let uploads = 0;
    let typing = null;
    let previewEl;
    let blocksEl;
    let undoBtn;
    let redoBtn;
    const styleButtons = new Map();
    const palette = { accent:'#4c8bf5', danger:'#ef5350', success:'#2eb872', warn:'#f59e0b', muted:'#747d8e' };

    // Selection is kept as an editable field and a DOM range. Typing and preview updates
    // never replace that field, including while the browser is composing Chinese text.
    function rememberSelection() {
      const sel = window.getSelection();
      const field = sel?.anchorNode?.parentElement?.closest('.rte-editable')
        || sel?.anchorNode?.closest?.('.rte-editable');
      if (sel?.rangeCount && field && mountEl.contains(field) && field.contains(sel.focusNode)) {
        selection = { field, range: sel.getRangeAt(0).cloneRange() };
      }
    }

    function restoreSelection() {
      if (!selection?.field.isConnected) return null;
      selection.field.focus({ preventScroll: true });
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(selection.range);
      return selection.field;
    }

    function textOffset(field, node, offset) {
      const prefix = document.createRange();
      prefix.selectNodeContents(field);
      prefix.setEnd(node, offset);
      const copy = document.createElement('div');
      copy.append(prefix.cloneContents());
      return readRuns(copy).reduce((total, run) => total + run.text.length, 0);
    }

    function snapshot() {
      rememberSelection();
      const field = selection?.field;
      if (!field?.isConnected) return { doc: cloneDoc(doc), index: selectedBlockIdx };
      const range = selection.range;
      return { doc: cloneDoc(doc), index: selectedBlockIdx, key: field.dataset.rteKey,
        start: textOffset(field, range.startContainer, range.startOffset),
        end: textOffset(field, range.endContainer, range.endOffset) };
    }

    function selectOffsets(field, start, end) {
      const findPoint = (offset, preferNext) => {
        const walker = document.createTreeWalker(field, NodeFilter.SHOW_TEXT);
        let node, last;
        while ((node = walker.nextNode())) {
          if (offset < node.length || (!preferNext && offset === node.length)) return [node, offset];
          offset -= node.length;
          last = node;
        }
        return last ? [last, last.length] : [field, field.childNodes.length];
      };
      const range = document.createRange();
      range.setStart(...findPoint(start, true));
      range.setEnd(...findPoint(end, false));
      selection = { field, range };
      restoreSelection();
    }

    function pushUndo() {
      undoStack.push(snapshot());
      if (undoStack.length > 40) undoStack.shift();
      redoStack.length = 0;
    }

    function notifyChange() {
      opts?.onChange?.(cloneDoc(doc));
      renderPreview(previewEl);
      updateTools();
    }

    function structuralEdit(change, focusKey) {
      if (composing) return;
      typing = null;
      pushUndo();
      const prior = snapshot();
      change();
      if (!doc.blocks.length) doc.blocks.push({ type: 'paragraph', runs: [] });
      selectedBlockIdx = Math.max(0, Math.min(selectedBlockIdx, doc.blocks.length - 1));
      drawBlocks(focusKey ? { key: focusKey, start: 0, end: 0 } : prior);
      notifyChange();
    }

    function replay(from, to) {
      if (composing || !from.length) return;
      typing = null;
      to.push(snapshot());
      const state = from.pop();
      doc = state.doc;
      selectedBlockIdx = state.index;
      drawBlocks(state);
      notifyChange();
    }

    function updateTools() {
      undoBtn.disabled = !undoStack.length;
      redoBtn.disabled = !redoStack.length;
      const range = selection?.range;
      const style = range && selection.field.isConnected ? runStyle(range.startContainer, selection.field) : {};
      for (const [prop, button] of styleButtons) button.setAttribute('aria-pressed', String(Boolean(style[prop])));
    }

    function runStyle(node, root) {
      const style = {};
      for (let tag = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement; tag && tag !== root; tag = tag.parentElement) {
        if (tag.dataset.rteStyle) return JSON.parse(tag.dataset.rteStyle);
        const css = tag.style;
        if (tag.matches('b,strong') || css?.fontWeight === 'bold' || Number(css?.fontWeight) >= 600) style.bold = true;
        if (tag.matches('i,em') || css?.fontStyle === 'italic') style.italic = true;
        if (tag.matches('u') || css?.textDecorationLine?.includes('underline')) style.underline = true;
        const bg = css?.backgroundColor;
        if (tag.matches('mark') || (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)')) style.highlight = true;
        const color = css?.color || tag.getAttribute('color');
        if (color && !style.color) {
          const rgb = color.match(/\d+/g);
          if (color.startsWith('rgb(') && rgb?.length === 3) {
            const hex = '#' + rgb.map(n => Number(n).toString(16).padStart(2, '0')).join('');
            style.color = Object.keys(palette).find(name => palette[name] === hex) || hex;
          } else if (/^#[0-9a-f]{6}$/i.test(color)) style.color = color;
        }
        const link = tag.getAttribute('href');
        if (!style.link && link?.startsWith('https://')) style.link = link.slice(0, 512);
      }
      return style;
    }

    function readRuns(field) {
      const runs = [];
      let afterBlock = false;
      function append(text, node) {
        if (!text) return;
        const style = runStyle(node, field);
        const last = runs.at(-1);
        const styleKey = JSON.stringify(style);
        if (last && last.key === styleKey) last.text += text;
        else runs.push({ text, style, key: styleKey });
      }
      function walk(node) {
        if (node.nodeType === Node.TEXT_NODE) {
          if (afterBlock) append('\n', node);
          afterBlock = false;
          append(node.data.replaceAll('\u00a0', ' '), node);
          return;
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return;
        if (node.tagName === 'BR') {
          if (afterBlock || node.nextSibling || node.parentNode.childNodes.length > 1) {
            if (afterBlock) append('\n', node);
            append('\n', node);
          }
          afterBlock = false;
          return;
        }
        const block = node.matches('div,p');
        if (block && (afterBlock || (runs.length && !runs.at(-1).text.endsWith('\n')))) append('\n', node);
        afterBlock = false;
        for (const child of node.childNodes) walk(child);
        afterBlock = block;
      }
      for (const node of field.childNodes) walk(node);
      return runs.flatMap(({ text, style }) => {
        const parts = [];
        for (let i = 0; i < text.length;) {
          let end = Math.min(i + 4000, text.length);
          const code = text.charCodeAt(end - 1);
          if (end < text.length && code >= 0xd800 && code <= 0xdbff) end--;
          parts.push({ text: text.slice(i, end), ...style });
          i = end;
        }
        return parts;
      });
    }

    function insertText(field, text) {
      const selected = window.getSelection();
      if (!selected?.rangeCount) return;
      const range = selected.getRangeAt(0);
      if (!field.contains(range.commonAncestorContainer)) return;
      typing = null;
      pushUndo();
      range.deleteContents();
      const content = document.createTextNode(text);
      range.insertNode(content);
      range.setStartAfter(content);
      range.collapse(true);
      selected.removeAllRanges();
      selected.addRange(range);
      field.rteRead();
      rememberSelection();
      notifyChange();
    }

    function formatSelection(property, value) {
      if (composing) return;
      const field = restoreSelection();
      if (!field || selection.range.collapsed) {
        showMessage('请先在正文中选择要设置格式的文字');
        return;
      }
      typing = null;
      const state = snapshot();
      if (state.start === state.end) return;
      pushUndo();
      let offset = 0;
      const pieces = [];
      for (const run of readRuns(field)) {
        const start = Math.max(0, state.start - offset);
        const end = Math.min(run.text.length, state.end - offset);
        if (start >= end) pieces.push({ run, selected: false });
        else {
          if (start > 0) pieces.push({ run: { ...run, text: run.text.slice(0, start) }, selected: false });
          pieces.push({ run: { ...run, text: run.text.slice(start, end) }, selected: true });
          if (end < run.text.length) pieces.push({ run: { ...run, text: run.text.slice(end) }, selected: false });
        }
        offset += run.text.length;
      }
      const next = value === undefined ? !pieces.filter(part => part.selected).every(part => part.run[property]) : value;
      const scroll = blocksEl.scrollTop;
      field.replaceChildren();
      for (const { run, selected } of pieces) {
        if (selected) {
          if (next) run[property] = next;
          else delete run[property];
        }
        renderRunSpan(run, field, true);
      }
      field.rteRead();
      selectOffsets(field, state.start, state.end);
      blocksEl.scrollTop = scroll;
      notifyChange();
    }

    async function handleImageFile(file) {
      if (doc.blocks.length >= 80) throw Error('正文最多 80 个内容块');
      if (!file || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
        throw Error('请选择 PNG、JPEG 或 WebP 图片');
      }
      if (!file.size || file.size > 24 * 1024 * 1024) throw Error('请选择小于 24 MB 的图片');
      const qr = isQrUpload;
      const privateImage = opts?.isPrivate?.() || false;
      const after = doc.blocks[selectedBlockIdx];
      uploads++;
      try {
        const prepared = await compressImageFile(file, qr).catch(() => { throw Error('无法读取这张图片，请检查文件格式'); });
        if (prepared.blob.size > 2 * 1024 * 1024) throw Error('图片上传大小上限为 2 MB，请缩小图片后重试');
        const data = await announcementApi('announcements/images', {
          method: 'POST',
          headers: {
            'Content-Type': prepared.mime,
            'X-Image-Is-Qr': qr ? '1' : '0',
            'X-Image-Visibility': privateImage ? 'private_beta' : 'public',
            'X-Image-Width': String(prepared.width || 0),
            'X-Image-Height': String(prepared.height || 0),
          },
          body: prepared.blob,
        });
        if (!mountEl.contains(blocksEl)) return;
        // Preserve the live field and its selection if the upload completes during typing.
        typing = null;
        pushUndo();
        const index = doc.blocks.indexOf(after) + 1 || doc.blocks.length;
        const block = { type: 'image', assetId: data.id, cnbUrl: data.cnbUrl,
          cfUrl: new URL(data.cfUrl, location.origin).href, sha256: data.sha256,
          width: data.width || 0, height: data.height || 0, isQr: qr, caption: '' };
        doc.blocks.splice(index, 0, block);
        drawBlock(block, index, blocksEl.children[index]);
        refreshBlockIndexes();
        notifyChange();
        showMessage(privateImage ? '私有图片已保存，可在编辑器中预览' : '图片已保存至 Cloudflare，等待 CNB 同步');
      } finally {
        uploads--;
      }
    }

    function renderPreview(previewBody) {
      previewBody.replaceChildren();
      const card = el('div', undefined, previewBody, 'rte-preview-card');
      const titleText = opts?.getTitle ? opts.getTitle() : '听屿公告预览';
      const head = el('strong', (previewMode === 'dialog' ? '📣 ' : '📰 ') + (titleText || '未命名公告'), card);
      head.style.display = 'block';
      head.style.fontSize = '15px';
      head.style.marginBottom = '10px';
      for (const b of doc.blocks) {
        if (b.type === 'heading') {
          const h = el(b.level === 1 ? 'h3' : 'h4', '', card);
          h.style.margin = '8px 0 4px';
          for (const r of (b.runs || [])) renderRunSpan(r, h);
        } else if (b.type === 'paragraph') {
          const p = el('p', '', card);
          p.style.margin = '4px 0';
          p.style.lineHeight = '1.6';
          for (const r of (b.runs || [])) renderRunSpan(r, p);
        } else if (b.type === 'callout') {
          const box = el('div', '', card);
          box.style.padding = '8px 10px';
          box.style.borderRadius = '8px';
          box.style.borderLeft = '3px solid #4c8bf5';
          box.style.background = previewDark ? 'rgba(76,139,245,0.14)' : 'rgba(76,139,245,0.1)';
          box.style.margin = '6px 0';
          for (const r of (b.runs || [])) renderRunSpan(r, box);
        } else if (b.type === 'list') {
          const ul = el(b.ordered ? 'ol' : 'ul', undefined, card);
          ul.style.paddingLeft = '18px';
          ul.style.margin = '4px 0';
          for (const item of (b.items || [])) {
            const li = el('li', '', ul);
            for (const r of (item || [])) renderRunSpan(r, li);
          }
        } else if (b.type === 'divider') {
          const hr = el('hr', undefined, card);
          hr.style.border = 'none';
          hr.style.borderTop = '1px solid rgba(128,128,128,0.28)';
          hr.style.margin = '10px 0';
        } else if (b.type === 'image') {
          const wrap = el('div', undefined, card);
          wrap.style.textAlign = 'center';
          wrap.style.margin = '8px 0';
          const img = document.createElement('img');
          const source = b.cfUrl || b.cnbUrl;
          if (source) {
            const url = new URL(source, location.origin);
            const managed = /^\/api\/(?:admin|public)\/announcements\/images\//.test(url.pathname);
            if (url.protocol === 'https:' || managed) img.src = managed ? url.pathname : url.href;
          }
          img.alt = b.caption || 'announcement';
          img.style.maxWidth = b.isQr ? '180px' : '100%';
          img.style.borderRadius = '10px';
          wrap.appendChild(img);
          if (b.caption) {
            const cap = el('div', b.caption, wrap, 'muted');
            cap.style.fontSize = '11px';
          }
        }
      }
    }

    function renderRunSpan(run, parent, editable = false) {
      const link = typeof run.link === 'string' && run.link.startsWith('https://') ? run.link : '';
      const span = el(link ? 'a' : 'span', run.text || '', parent);
      if (run.bold) span.style.fontWeight = '700';
      if (run.italic) span.style.fontStyle = 'italic';
      if (run.underline) span.style.textDecoration = 'underline';
      if (run.highlight) span.style.backgroundColor = 'rgba(255,214,64,0.35)';
      if (Object.hasOwn(palette, run.color)) span.style.color = 'var(--rte-' + run.color + ', ' + palette[run.color] + ')';
      else if (/^#[0-9a-f]{6}$/i.test(run.color || '')) span.style.color = run.color;
      else if (link && !editable) span.style.color = 'var(--rte-accent, ' + palette.accent + ')';
      if (link) { span.href = link; span.target = '_blank'; span.rel = 'noopener noreferrer'; }
      if (editable) {
        const { text, ...style } = run;
        span.dataset.rteStyle = JSON.stringify(style);
      }
    }

    function makeEditable(row, runs, write, key, label) {
      const field = el('div', undefined, row, 'rte-editable');
      field.contentEditable = 'true';
      field.setAttribute('role', 'textbox');
      field.setAttribute('aria-multiline', 'true');
      field.setAttribute('aria-label', label);
      field.dataset.rteKey = key;
      for (const run of runs) renderRunSpan(run, field, true);
      field.rteRead = () => write(readRuns(field));
      field.addEventListener('beforeinput', () => {
        const now = Date.now();
        if (!typing || typing.field !== field || (!composing && now - typing.at > 650)) pushUndo();
        typing = { field, at: now };
      });
      field.addEventListener('input', () => {
        field.rteRead();
        rememberSelection();
        if (!composing) notifyChange();
      });
      field.addEventListener('compositionstart', () => { composing = true; typing = null; });
      field.addEventListener('compositionend', () => {
        composing = false;
        field.rteRead();
        notifyChange();
      });
      field.addEventListener('paste', event => {
        if (event.defaultPrevented) return;
        if (!event.clipboardData) return;
        event.preventDefault();
        const text = event.clipboardData.getData('text/plain');
        if (!text) return;
        insertText(field, text.replace(/\r\n?/g, '\n'));
      });
      field.addEventListener('keydown', event => {
        if (event.isComposing || composing || !(event.ctrlKey || event.metaKey) || event.altKey) return;
        const key = event.key.toLowerCase();
        if (key !== 'z' && key !== 'y') return;
        event.preventDefault();
        if (key === 'y' || event.shiftKey) replay(redoStack, undoStack);
        else replay(undoStack, redoStack);
      });
      return field;
    }

    function refreshBlockIndexes() {
      [...blocksEl.children].forEach((row, index) => {
        row.querySelectorAll('.rte-editable').forEach((field, item) => {
          field.dataset.rteKey = index + ':' + item;
        });
      });
    }

    function drawBlock(block, index, before) {
      const row = el('div', undefined, blocksEl, 'rte-block-row');
      if (before) blocksEl.insertBefore(row, before);
      const head = el('div', undefined, row, 'rte-block-head');
      const label = { heading: '标题 H' + block.level, paragraph: '段落', callout: '提示框',
        list: block.ordered ? '有序列表' : '无序列表', divider: '分割线', image: block.isQr ? '二维码图片' : '图片' }[block.type];
      el('span', label, head);
      const actions = el('div', undefined, head, 'action-row');
      const move = offset => {
        const idx = doc.blocks.indexOf(block);
        if (idx < 0 || !doc.blocks[idx + offset]) return;
        structuralEdit(() => {
          [doc.blocks[idx], doc.blocks[idx + offset]] = [doc.blocks[idx + offset], block];
          selectedBlockIdx = idx + offset;
        }, (idx + offset) + ':0');
      };
      button(actions, '↑', () => move(-1), '上移' + label);
      button(actions, '↓', () => move(1), '下移' + label);
      button(actions, '删除', () => structuralEdit(() => doc.blocks.splice(doc.blocks.indexOf(block), 1)), '删除' + label);
      row.addEventListener('focusin', () => { selectedBlockIdx = doc.blocks.indexOf(block); });

      if (block.type === 'list') {
        const items = block.items;
        items.forEach((runs, i) => {
          const line = el('div', undefined, row, 'rte-list-item');
          makeEditable(line, runs, value => { items[i] = value; }, index + ':' + i, '列表项 ' + (i + 1));
          button(line, '删除', () => structuralEdit(() => items.splice(i, 1)), '删除列表项 ' + (i + 1));
        });
        button(row, '添加列表项', () => {
          if (items.length >= 40) return showMessage('每个列表最多 40 项');
          structuralEdit(() => items.push([]), doc.blocks.indexOf(block) + ':' + items.length);
        });
      } else if (block.type === 'image') {
        const cap = el('input', undefined, row);
        cap.type = 'text';
        cap.placeholder = '图片说明（可选）';
        cap.setAttribute('aria-label', cap.placeholder);
        cap.maxLength = 160;
        cap.value = block.caption || '';
        cap.addEventListener('focus', () => { selection = null; });
        cap.addEventListener('beforeinput', () => { if (cap.value === (block.caption || '')) pushUndo(); });
        cap.addEventListener('input', () => { block.caption = cap.value; notifyChange(); });
      } else if (block.type !== 'divider') {
        makeEditable(row, block.runs || [], value => { block.runs = value; }, index + ':0', '编辑' + label);
      }
    }

    function drawBlocks(state = {}) {
      const scroll = blocksEl.scrollTop;
      selection = null;
      blocksEl.replaceChildren();
      doc.blocks.forEach((block, index) => drawBlock(block, index));
      const field = [...blocksEl.querySelectorAll('.rte-editable')].find(f => f.dataset.rteKey === state.key);
      if (field) selectOffsets(field, state.start || 0, state.end || 0);
      blocksEl.scrollTop = scroll;
    }

    function button(parent, label, action, title) {
      const btn = el('button', label, parent, 'rte-tool-btn');
      btn.type = 'button';
      if (title) btn.setAttribute('aria-label', title);
      btn.onclick = action;
      return btn;
    }

    if (!doc.blocks.length) doc.blocks.push({ type: 'paragraph', runs: [] });
    mountEl.replaceChildren();
    const shell = el('div', undefined, mountEl, 'rte-shell');
    const bar = el('div', undefined, shell, 'rte-toolbar');
    bar.addEventListener('mousedown', event => {
      rememberSelection();
      if (event.target.closest('button')) event.preventDefault();
    });
    const add = (label, block) => button(bar, label, () => {
      if (doc.blocks.length >= 80) return showMessage('正文最多 80 个内容块');
      const i = selectedBlockIdx + 1;
      structuralEdit(() => { doc.blocks.splice(i, 0, block); selectedBlockIdx = i; }, i + ':0');
    });
    add('H1', { type: 'heading', level: 1, runs: [] });
    add('H2', { type: 'heading', level: 2, runs: [] });
    add('+ 段落', { type: 'paragraph', runs: [] });
    add('+ 提示框', { type: 'callout', tone: 'accent', runs: [] });
    add('+ 无序列表', { type: 'list', ordered: false, items: [[]] });
    add('+ 有序列表', { type: 'list', ordered: true, items: [[]] });
    add('+ 分割线', { type: 'divider' });
    for (const [name, prop] of [
      ['B 加粗', 'bold'], ['I 斜体', 'italic'], ['U 下划线', 'underline'], ['高亮', 'highlight'],
    ]) {
      styleButtons.set(prop, button(bar, name, () => formatSelection(prop)));
    }
    const colorSel = el('select', undefined, bar, 'rte-tool-btn');
    colorSel.setAttribute('aria-label', '文字颜色');
    el('option', '文字颜色', colorSel).value = '';
    for (const [val, label] of COLORS) el('option', label, colorSel).value = val;
    colorSel.onchange = () => {
      if (colorSel.value) formatSelection('color', colorSel.value);
      colorSel.value = '';
    };
    button(bar, '🔗 链接', () => {
      if (selection?.range.collapsed || !selection) return showMessage('请先选择要设置链接的文字');
      const url = prompt('输入 HTTPS 链接（留空移除链接）：');
      if (url === null) return;
      if (url && (!url.startsWith('https://') || url.length > 512)) return showMessage('请输入有效的 HTTPS 链接');
      formatSelection('link', url);
    });
    undoBtn = button(bar, '↩ 撤销', () => replay(undoStack, redoStack));
    redoBtn = button(bar, '↪ 重做', () => replay(redoStack, undoStack));

    const emojiBar = el('div', undefined, shell, 'rte-emoji-bar');
    emojiBar.addEventListener('mousedown', event => {
      rememberSelection();
      if (event.target.closest('button')) event.preventDefault();
    });
    for (const emoji of EMOJIS) button(emojiBar, emoji, () => {
      if (!selection?.field.isConnected) {
        blocksEl.querySelector('.rte-editable')?.focus();
        rememberSelection();
      }
      const field = restoreSelection();
      if (field && !composing) insertText(field, emoji);
    });
    const qrLabel = el('label', undefined, emojiBar, 'ann-check');
    const qrCb = el('input', undefined, qrLabel);
    qrCb.type = 'checkbox';
    qrCb.onchange = () => { isQrUpload = qrCb.checked; };
    el('span', '二维码原图无损上传', qrLabel);

    const split = el('div', undefined, shell, 'rte-split');
    const left = el('div', undefined, split);
    blocksEl = el('div', undefined, left, 'rte-blocks');
    for (const event of ['keyup', 'pointerup', 'focusin']) blocksEl.addEventListener(event, () => {
      rememberSelection();
      updateTools();
    });
    const fileInput = el('input', undefined, left);
    fileInput.type = 'file';
    fileInput.accept = 'image/png,image/jpeg,image/webp';
    fileInput.hidden = true;
    const dz = button(left, '选择图片，也可拖入图片或在正文粘贴图片', () => fileInput.click());
    dz.classList.add('rte-dropzone');
    fileInput.onchange = runSafely(async () => {
      const file = fileInput.files[0];
      fileInput.value = '';
      if (file) await handleImageFile(file);
    });
    function imageFrom(data) {
      return Array.from(data?.files || []).find(f => f.type.startsWith('image/'));
    }
    left.addEventListener('paste', event => {
      const file = imageFrom(event.clipboardData);
      if (!file) return;
      event.preventDefault();
      runSafely(() => handleImageFile(file))();
    }, true);
    left.addEventListener('dragover', event => {
      if (!event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      dz.classList.add('dragover');
    });
    left.addEventListener('dragleave', () => dz.classList.remove('dragover'));
    left.addEventListener('drop', event => {
      if (!event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      dz.classList.remove('dragover');
      const file = imageFrom(event.dataTransfer);
      if (file) runSafely(() => handleImageFile(file))();
    });

    const right = el('div', undefined, split);
    const pHead = el('div', undefined, right, 'row-top');
    el('strong', '手机实时预览', pHead);
    const pBtns = el('div', undefined, pHead, 'action-row');
    const themeBtn = button(pBtns, '切换亮色', () => {
      previewDark = !previewDark;
      themeBtn.textContent = previewDark ? '切换亮色' : '切换暗色';
      previewEl.classList.toggle('dark', previewDark);
      previewEl.classList.toggle('light', !previewDark);
      renderPreview(previewEl);
    });
    const modeBtn = button(pBtns, '切至阅读页', () => {
      previewMode = previewMode === 'dialog' ? 'center' : 'dialog';
      modeBtn.textContent = previewMode === 'dialog' ? '切至阅读页' : '切至弹窗';
      renderPreview(previewEl);
    });
    previewEl = el('div', undefined, right, 'rte-preview-frame dark');
    drawBlocks();
    renderPreview(previewEl);
    updateTools();
    return {
      getDoc: () => cloneDoc(doc),
      getPlainText: () => docToPlainText(doc),
      updatePreview: () => renderPreview(previewEl),
      get isBusy() { return composing || uploads > 0; },
    };
  }

  const errors = {
    title_required: '请输入公告标题',
    content_required: '请输入公告正文',
    target_beta_devices_required: '请至少选择一台内测设备',
    invalid_target_beta_devices: '选择中有无效、过期或已撤销的设备，请重新加载并选择',
    beta_devices_unavailable: '暂时无法读取内测设备授权，请重试',
    unauthorized: '登录已失效，请重新登录后台',
    admin_required: '此操作需要管理员权限',
    published_release_immutable: '此版本当前状态不允许修改更新公告',
    release_not_found: '此版本记录已不存在，请刷新版本列表',
    announcement_sync_revision_changed: '公告已更新，请重新同步最新修订',
    not_found: '当前后台缺少所需接口，请刷新后重试',
    announcement_not_found: '这条公告已不存在，请刷新列表',
    announcement_changed: '公告已被其他操作修改、本次编辑已保留。请刷新后核对线上内容',
    withdraw_before_delete: '请先撤回已发布公告',
    invalid_kind: '请选择有效的公告类型',
    invalid_scope: '请选择有效的推送范围',
    invalid_frequency_cap: '请选择有效的展示频率',
    invalid_version_range: '最高版本号不能小于最低版本号',
    ends_at_must_exceed_starts_at: '结束时间必须晚于生效时间',
    announcement_ended: '结束时间已过，请设置新的结束时间再发布',
    invalid_button: '请完整填写自定义按钮文案和动作',
    invalid_button_https_url: '外部链接必须使用有效的 HTTPS 地址',
    invalid_button_route: '请选择受支持的应用内页面标识',
    invalid_rich_blocks: '正文最多包含 80 个内容块',
    invalid_runs: '正文内单个内容块的格式片段过多，请拆分段落',
    invalid_run_text: '单个文字片段过长，请拆分段落',
    invalid_run_link: '正文链接必须使用 HTTPS，长度不得超过 512 字符',
    invalid_list_items: '每个列表最多 40 项',
    announcement_image_scope_mismatch: '图片的可见范围与公告不一致，请删除该图片并按当前推送范围重新上传',
    invalid_image_size: '图片大小必须在 2 MB 以内',
    unsupported_image_mime: '仅支持 PNG、JPEG 和 WebP 图片',
    invalid_image_data: '图片内容与文件格式不符',
    body_too_large: '公告内容超过保存上限，请缩短正文或减少内容块',
    rate_limit: '请求过于频繁，请稍后重试',
  };

  async function announcementApi(path, options = {}) {
    try {
      return await api(path, options);
    } catch (err) {
      const code = /(?:HTTP |请求失败 \()(\d+)(?:: ([\w_:]+))?/.exec(err.message);
      const status = Number(code?.[1]);
      const key = code?.[2]?.replace('invalid_rich_notes:', '');
      if (Object.hasOwn(errors, key)) throw Error(errors[key]);
      if (err.message.startsWith('登录已过期')) throw Error(errors.unauthorized);
      if (err.message.startsWith('请求超时')) throw Error(err.message);
      if (status === 401) throw Error(errors.unauthorized);
      if (status === 403) throw Error(errors.admin_required);
      if (status === 404) throw Error(errors.not_found);
      if (status === 400) throw Error('公告格式或参数无效，请检查正文和设置');
      if (status >= 500) throw Error('后台暂时无法完成请求，请稍后重试');
      throw Error('请求中断，请检查网络后重试');
    }
  }

  function runSafely(action) {
    return async event => {
      try { await action(event); } catch (err) { showMessage(err.message || '操作失败'); }
    };
  }

  function renderSyncBanner(data) {
    const box = $('ann-sync-banner');
    box.replaceChildren();
    for (const [channel, label] of [['public', '公开公告'], ['private_beta', '私有内测公告']]) {
      const state = (data?.feedStates || []).find(item => item.channel === channel);
      const status = state?.cnb_sync_error === 'cnb_repository_auth'
        ? '云端 CNB 仓库访问失败'
        : { synced: 'CNB 已同步', failed: 'CNB 同步失败', pending: '等待 CNB 同步' }[state?.cnb_sync_status];
      const row = el('div', undefined, box, 'row-top');
      el('strong', label, row);
      el('span', state ? 'Cloudflare 已签发 · ' + (status || 'CNB 状态未知') + ' · 修订 ' + state.feed_revision : '尚未签发',
        row, 'badge ' + (state?.cnb_sync_status === 'synced' ? 'badge-ok' : 'badge-warn'));
    }
    const feeds = data?.feedStates || [];
    if (data?.cnbCloudAuthBlocked) {
      el('p', '云端 CNB 仓库授权待恢复。修复授权后，可重试验证当前修订。', box, 'muted');
    }
    if (role === 'admin' && (data?.cnbCloudAuthBlocked || feeds.some(feed => ['pending', 'failed'].includes(feed.cnb_sync_status)))) {
      const retry = el('button', '重试 CNB 同步', box, 'btn-secondary compact-btn');
      retry.type = 'button';
      retry.onclick = runSafely(async () => {
        retry.disabled = true;
        try {
          const result = await announcementApi('announcements/sync-cnb', { method: 'POST', body: '{}' });
          showMessage({
            synced: '当前公告已同步', queued: '已安排 CNB 同步，回读通过后会自动更新',
            failed: 'CNB 同步任务启动失败，请稍后重试',
            unconfigured: '云端 CNB 同步通道尚未配置', auth_blocked: '云端需要恢复 CNB 发布仓库访问权限',
          }[result.status] || '暂时无法同步到 CNB');
          await loadAnnouncementsView();
        } finally { retry.disabled = false; }
      });
    }
  }

  function showSaveResult(result, fallback) {
    const item = result.item;
    if (result.distribution?.cloudflare === 'failed') {
      return showMessage('公告已保存，Cloudflare 签发失败。正文已保留，可重新保存或重试分发。');
    }
    if (result.distribution) {
      const state = result.distribution.cnb;
      const suffix = state === 'synced' ? '，CNB 已同步' : state === 'failed' ? '，CNB 同步失败' : '，正在安排 CNB 同步';
      return showMessage((item.status === 'withdrawn' ? 'Cloudflare 已撤回'
        : item.status === 'scheduled' ? 'Cloudflare 已签发定时公告'
        : 'Cloudflare 已发布') + suffix);
    }
    showMessage(fallback);
  }

  function confirmActionDialog(message, options = {}) {
    const title = options.title || '请确认操作';
    const confirmText = options.confirmText || '确认';
    const danger = options.danger !== false;
    return new Promise(resolve => {
      const overlay = el('div', undefined, document.body, 'ann-modal-overlay');
      const box = el('div', undefined, overlay, 'ann-modal');
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      el('h3', title, box);
      el('p', message, box);
      const row = el('div', undefined, box, 'action-row');
      const cancel = el('button', '取消', row, 'btn-secondary compact-btn');
      cancel.type = 'button';
      const ok = el('button', confirmText, row, (danger ? 'btn-danger' : 'btn-primary') + ' compact-btn');
      ok.type = 'button';
      const close = value => {
        overlay.remove();
        document.removeEventListener('keydown', onKey);
        resolve(value);
      };
      const onKey = event => {
        if (event.key === 'Escape') { event.preventDefault(); close(false); }
        if (event.key === 'Enter') { event.preventDefault(); close(true); }
      };
      cancel.onclick = () => close(false);
      ok.onclick = () => close(true);
      overlay.onclick = event => { if (event.target === overlay) close(false); };
      document.addEventListener('keydown', onKey);
      ok.focus();
    });
  }

  function selectableAnnouncements() {
    return (cachedAnnData?.items || []).filter(it => it.status === 'active' || it.status === 'scheduled');
  }

  function updateBatchBar() {
    const bar = $('ann-batch-bar');
    if (!bar) return;
    const selectable = selectableAnnouncements();
    const ids = new Set(selectable.map(it => it.id));
    for (const id of [...selectedAnnIds]) if (!ids.has(id)) selectedAnnIds.delete(id);
    bar.hidden = selectable.length === 0;
    const count = selectedAnnIds.size;
    $('ann-selected-count').textContent = '已选 ' + count + ' 条';
    const button = $('btn-ann-batch-withdraw');
    button.disabled = count === 0;
    button.textContent = count ? '批量撤回（' + count + '）' : '批量撤回';
    const all = $('ann-select-all');
    all.checked = selectable.length > 0 && count === selectable.length;
    all.indeterminate = count > 0 && count < selectable.length;
    all.disabled = selectable.length === 0;
  }

  async function withdrawAnnouncementItem(it) {
    const result = await announcementApi('announcements/' + it.id + '/withdraw', { method: 'POST', body: '{}' });
    showSaveResult(result, '公告已撤回');
  }

  function renderAnnouncementsList(data) {
    const list = $('ann-list');
    if (!list) return;
    list.replaceChildren();
    const items = (data?.items || []).filter(it => annFilter === 'all' || it.status === annFilter);
    if (!items.length) {
      el('p', '当前筛选条件下暂无公告。点击右上角「+ 新建公告」即可创建。', list, 'muted');
      return;
    }
    const STATUS_ZH = { draft: '草稿', scheduled: '定时待生效', active: '生效中', ended: '已结束', withdrawn: '已撤回' };
    const SCOPE_ZH = { all: '全部用户', stable: '仅正式版', private_beta: '全部私有内测', specific_beta_devices: '指定内测设备', version_range: '指定版本范围' };
    for (const it of items) {
      const card = el('div', undefined, list, 'row-item');
      const top = el('div', undefined, card, 'row-top');
      const selectable = it.status === 'active' || it.status === 'scheduled';
      if (role === 'admin' && selectable) {
        const check = el('input', undefined, top, 'ann-row-check');
        check.type = 'checkbox';
        check.checked = selectedAnnIds.has(it.id);
        check.setAttribute('aria-label', '选择公告：' + it.title);
        check.onchange = () => {
          if (check.checked) selectedAnnIds.add(it.id); else selectedAnnIds.delete(it.id);
          updateBatchBar();
        };
      }
      el('strong', it.title + ' (v' + it.revision + ')', top);
      const badges = el('div', undefined, top);
      badges.style.display = 'flex';
      badges.style.gap = '6px';
      el('span', STATUS_ZH[it.status] || it.status, badges, it.status === 'active' ? 'badge badge-ok' : it.status === 'withdrawn' ? 'badge badge-danger' : 'badge');
      el('span', SCOPE_ZH[it.scope] || it.scope, badges, 'badge');
      if (it.rawStatus !== 'draft') {
        const channel = privateScope(it.scope) ? 'private_beta' : 'public';
        const state = data.feedStates?.find(feed => feed.channel === channel);
        const status = state?.cnb_sync_error === 'cnb_repository_auth'
        ? '云端 CNB 仓库访问失败'
        : { synced: 'CNB 已同步', failed: 'CNB 同步失败', pending: '等待 CNB 同步' }[state?.cnb_sync_status];
        el('span', status || '等待签发', badges, 'badge');
      }

      el('p', it.summary || '（无摘要）', card, 'muted');
      const m = it.metrics || {};
      el('p', '匿名统计：展示 ' + (m.impressions || 0) + ' · 独立设备 ' + (m.uniqueDevices || 0) + ' · 关闭 ' + (m.dismissCount || 0) + ' · 主点击 ' + (m.primaryClicks || 0) + ' · 次点击 ' + (m.secondaryClicks || 0) + ' · 中心阅读 ' + (m.centerViews || 0), card, 'muted');

      const ops = el('div', undefined, card, 'action-row');
      ops.style.marginTop = '8px';
      const action = (label, fn, cls = 'btn-secondary') => {
        const b = el('button', label, ops, cls + ' compact-btn');
        b.type = 'button';
        b.onclick = runSafely(async () => {
          if (b.disabled) return;
          b.disabled = true;
          try { await fn(); } finally { b.disabled = false; }
        });
      };
      action('编辑', () => openAnnEditor(it));
      if (role !== 'admin') continue;
      action('复制为新公告', () => openAnnEditor(it, true));
      if (it.status === 'active' || it.status === 'scheduled') {
        action('立即撤回', async () => {
          const confirmed = await confirmActionDialog('确定撤回《' + it.title + '》？撤回后该公告将不再展示，记录会保留且可在「已撤回」中查看。', {
            title: '撤回公告', confirmText: '撤回',
          });
          if (!confirmed) return;
          await withdrawAnnouncementItem(it);
          selectedAnnIds.delete(it.id);
          await loadAnnouncementsView();
        }, 'btn-danger');
      } else if (it.status !== 'ended') {
        action('发布', () => openAnnEditor(it), 'btn-primary');
      }
      if (it.status === 'draft' || it.status === 'withdrawn') {
        action('删除', async () => {
          const confirmed = await confirmActionDialog('确定删除这条公告？删除后记录不可恢复，已撤回的公告建议保留以便追溯。', {
            title: '删除公告', confirmText: '删除',
          });
          if (!confirmed) return;
          await announcementApi('announcements/' + it.id, { method: 'DELETE' });
          removeDraft('ann:' + it.id);
          showMessage('已删除公告');
          await loadAnnouncementsView();
        }, 'btn-danger');
      }
    }
    updateBatchBar();
  }

  const fieldIds = ['title', 'kind', 'scope', 'freq-cap', 'min-ver', 'max-ver', 'priority', 'notify-again',
    'starts-at', 'ends-at', 'btn1-label', 'btn1-action', 'btn1-target', 'btn2-label', 'btn2-action', 'btn2-target'];
  let annDraftKey = 'ann:new';
  let createRequestId = null;
  let editingUpdatedAt = null;
  let selectedDevices = new Set();
  let deviceState = 'idle';
  let deviceRequest = 0;
  let announcementSaving = false;
  let releaseSaving = false;
  let currentAnn = null;
  let selectedAnnIds = new Set();
  let releaseDraftKey = null;
  const privateScope = scope => ['private_beta', 'specific_beta_devices'].includes(scope);
  const draftKey = key => 'tingyu:announcement:draft:' + key;

  function readDraft(key) {
    try { return JSON.parse(sessionStorage.getItem(draftKey(key))); } catch { return null; }
  }
  function writeDraft(key, data) {
    try {
      sessionStorage.setItem(draftKey(key), JSON.stringify(data));
      return true;
    } catch { return false; }
  }
  function removeDraft(key) {
    try { sessionStorage.removeItem(draftKey(key)); } catch {}
  }

  function updateAnnButtons() {
    const targeted = $('ann-scope').value === 'specific_beta_devices';
    const blocked = announcementSaving || role !== 'admin';
    $('btn-ann-save-draft').disabled = blocked;
    $('btn-ann-publish').disabled = blocked;
    $('btn-ann-publish').setAttribute('aria-describedby', targeted ? 'ann-beta-devices-list' : 'ann-draft-status');
    $('btn-ann-publish').textContent = currentAnn?.rawStatus === 'active' || currentAnn?.rawStatus === 'scheduled'
      ? '保存已发布公告' : $('ann-starts-at').value ? '保存并安排发布' : '保存并发布';
  }

  async function populateBetaDeviceChecklist() {
    const request = ++deviceRequest;
    const box = $('ann-beta-devices-list');
    box.replaceChildren();
    deviceState = 'loading';
    $('btn-ann-reload-devices').disabled = true;
    el('p', '正在加载已授权的内测设备…', box, 'muted');
    try {
      const beta = await announcementApi('announcements/target-devices');
      if (request !== deviceRequest) return;
      const devices = beta.devices;
      if (!Array.isArray(devices)) throw Error('后台返回的设备列表格式有误');
      deviceState = 'ready';
      const missing = [...selectedDevices].filter(id => !devices.some(device => device.id === id));
      for (const id of missing) selectedDevices.delete(id);
      box.replaceChildren();
      if (missing.length) el('p', '部分设备的授权已失效，请重新选择。', box, 'muted');
      if (!devices.length) el('p', '暂无有效授权的内测设备', box, 'muted');
      for (const d of devices) {
        const lbl = el('label', undefined, box, 'ann-check');
        const cb = el('input', undefined, lbl);
        cb.type = 'checkbox';
        cb.className = 'ann-target-device-cb';
        cb.value = d.id;
        cb.checked = selectedDevices.has(d.id);
        cb.onchange = () => {
          if (cb.checked) selectedDevices.add(d.id);
          else selectedDevices.delete(d.id);
          saveLocalAnnDraft();
        };
        el('span', [d.role === 'developer' ? '开发者本人' : '内测员', d.deviceModel || '未知机型', d.note, d.id].filter(Boolean).join(' · '), lbl);
      }
    } catch (err) {
      if (request !== deviceRequest) return;
      deviceState = 'failed';
      box.replaceChildren();
      el('p', '加载内测设备列表失败。' + err.message, box, 'muted');
    } finally {
      if (request === deviceRequest) {
        $('btn-ann-reload-devices').disabled = false;
        updateAnnButtons();
      }
    }
  }

  function syncScopeVisibility() {
    const scope = $('ann-scope').value;
    $('ann-version-range-row').hidden = scope !== 'version_range';
    $('ann-beta-devices-box').hidden = scope !== 'specific_beta_devices';
    if (scope === 'specific_beta_devices') populateBetaDeviceChecklist();
    else { deviceRequest++; deviceState = 'idle'; }
    updateAnnButtons();
  }

  function toLocalInputValue(epochMs) {
    if (!epochMs) return '';
    const date = new Date(epochMs);
    return new Date(epochMs - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }

  function saveLocalAnnDraft(doc = activeAnnEditor?.getDoc()) {
    if (!doc || role !== 'admin') return;
    const fields = Object.fromEntries(fieldIds.map(id => {
      const field = $('ann-' + id);
      return [id, field.type === 'checkbox' ? field.checked : field.value];
    }));
    const ok = writeDraft(annDraftKey, { doc, fields, createRequestId, editingUpdatedAt,
      targetDeviceIds: [...selectedDevices] });
    $('ann-draft-status').textContent = ok ? '更改已自动暂存在本标签页，刷新后可恢复' : '浏览器暂存失败，请保存到后台';
  }

  function openAnnEditor(item, copy = false) {
    if (announcementSaving) return;
    const card = $('ann-editor-card');
    card.hidden = false;
    currentAnn = copy ? null : item;
    editingAnnId = currentAnn?.id || null;
    annDraftKey = copy ? 'ann:copy:' + item.id : 'ann:' + (editingAnnId || 'new');
    const draft = readDraft(annDraftKey);
    createRequestId = draft?.createRequestId || crypto.randomUUID();
    editingUpdatedAt = draft?.editingUpdatedAt ?? currentAnn?.updatedAt ?? null;
    selectedDevices = new Set(draft?.targetDeviceIds || item?.targetDeviceIds || []);
    $('ann-editor-heading').textContent = copy ? '复制公告' : item ? '编辑公告：' + item.title : '新建运营公告';
    const fields = draft?.fields || {
      title: copy ? (item.title.slice(0, 115) + '（副本）') : item?.title || '',
      kind: item?.kind || 'notice', scope: item?.scope || 'all', 'freq-cap': item?.frequencyCap || 'once_per_device',
      'min-ver': item?.minVersionCode || 0, 'max-ver': item?.maxVersionCode || 0, priority: item?.priority || 100,
      'notify-again': false, 'starts-at': copy ? '' : toLocalInputValue(item?.startsAtEpochMs),
      'ends-at': copy ? '' : toLocalInputValue(item?.endsAtEpochMs),
      'btn1-label': item?.primaryButton?.label || '', 'btn1-action': item?.primaryButton?.action || '',
      'btn1-target': item?.primaryButton?.target || '', 'btn2-label': item?.secondaryButton?.label || '',
      'btn2-action': item?.secondaryButton?.action || '', 'btn2-target': item?.secondaryButton?.target || '',
    };
    for (const id of fieldIds) {
      const field = $('ann-' + id);
      if (field.type === 'checkbox') field.checked = Boolean(fields[id]);
      else field.value = fields[id] ?? '';
    }
    $('ann-draft-status').textContent = draft ? '已恢复本标签页的暂存草稿' : '草稿未修改';
    activeAnnEditor = createRichTextEditor($('ann-rte-mount'), {
      initialDoc: draft?.doc || item?.richContent,
      getTitle: () => $('ann-title').value.trim(),
      onChange: saveLocalAnnDraft,
      isPrivate: () => privateScope($('ann-scope').value),
    });
    syncScopeVisibility();
    if (copy) saveLocalAnnDraft();
    card.scrollIntoView({ block: 'start' });
  }

  async function saveAnnouncement(publishNow) {
    if (announcementSaving || !activeAnnEditor) return;
    if (role !== 'admin') throw Error(errors.admin_required);
    if (activeAnnEditor.isBusy) throw Error('请等待中文输入或图片上传完成');
    if (!$('ann-form').reportValidity()) return;
    const scope = $('ann-scope').value;
    const targeted = scope === 'specific_beta_devices';
    const isPublished = ['active', 'scheduled'].includes(currentAnn?.rawStatus);
    if (targeted && (publishNow || isPublished) && (deviceState !== 'ready' || !selectedDevices.size)) {
      $('btn-ann-reload-devices').focus();
      throw Error(errors.target_beta_devices_required);
    }
    const button = (i, previous) => {
      const action = $('ann-btn' + i + '-action').value;
      const target = $('ann-btn' + i + '-target').value.trim();
      return action ? { ...(previous?.action === action && previous?.target === target ? previous : {}),
        action, target, label: $('ann-btn' + i + '-label').value.trim() } : null;
    };
    const payload = {
      requestId: createRequestId, expectedUpdatedAt: editingUpdatedAt,
      title: $('ann-title').value.trim(), kind: $('ann-kind').value, scope,
      minVersionCode: Number($('ann-min-ver').value), maxVersionCode: Number($('ann-max-ver').value),
      targetDeviceIds: targeted ? [...selectedDevices] : [],
      frequencyCap: $('ann-freq-cap').value, notifyAgain: $('ann-notify-again').checked,
      priority: Number($('ann-priority').value),
      startsAtEpochMs: $('ann-starts-at').valueAsNumber ? new Date($('ann-starts-at').value).getTime() : 0,
      endsAtEpochMs: $('ann-ends-at').valueAsNumber ? new Date($('ann-ends-at').value).getTime() : 0,
      richContent: activeAnnEditor.getDoc(),
      primaryButton: button(1, currentAnn?.primaryButton),
      secondaryButton: button(2, currentAnn?.secondaryButton),
      publishNow,
    };
    announcementSaving = true;
    saveLocalAnnDraft();
    updateAnnButtons();
    const form = $('ann-form');
    form.inert = true;
    $('ann-list').inert = true;
    $('btn-ann-new').disabled = true;
    try {
      const result = await announcementApi(editingAnnId ? 'announcements/' + editingAnnId : 'announcements', {
        method: editingAnnId ? 'PATCH' : 'POST', body: JSON.stringify(payload),
      });
      if (result.distribution?.cloudflare === 'failed') {
        const oldKey = annDraftKey;
        currentAnn = result.item;
        editingAnnId = result.item.id;
        editingUpdatedAt = result.item.updatedAt;
        annDraftKey = 'ann:' + editingAnnId;
        $('ann-notify-again').checked = false;
        saveLocalAnnDraft();
        if (oldKey !== annDraftKey) removeDraft(oldKey);
      } else {
        removeDraft(annDraftKey);
        $('ann-editor-card').hidden = true;
      }
      showSaveResult(result, '公告草稿已保存');
      await loadAnnouncementsView().catch(err => showMessage('保存结果已确认，刷新公告列表失败。' + err.message));
    } finally {
      announcementSaving = false;
      form.inert = false;
      $('ann-list').inert = false;
      $('btn-ann-new').disabled = false;
      updateAnnButtons();
    }
  }

  async function loadAnnouncementsView() {
    cachedAnnData = await announcementApi('announcements');
    renderSyncBanner(cachedAnnData);
    renderAnnouncementsList(cachedAnnData);
    clearTimeout(syncRefreshTimer);
    if ((cachedAnnData.feedStates || []).some(feed => feed.cnb_sync_status === 'pending')) {
      syncRefreshTimer = setTimeout(() => {
        if (!$('view-announcements').hidden) loadAnnouncementsView().catch(() => {});
      }, 8000);
    }
  }

  window.openAnnouncementDraftInEditor = function(item) {
    if (!item) return;
    $('btn-ann-new')?.focus?.();
    void loadAnnouncementsView().catch(() => {}).then(() => openAnnEditor(item, false));
  };

  window.openReleaseRichNotesEditor = function(release) {
    if (releaseSaving) return;
    activeReleaseEditId = release.id;
    releaseDraftKey = 'release:' + release.id;
    const draft = readDraft(releaseDraftKey);
    $('release-rte-title').textContent = '编辑版本更新公告：v' + release.version_name + ' (' + release.version_code + ')';
    $('release-rte-modal').showModal();
    $('release-rte-draft-status').textContent = draft ? '已恢复本标签页的暂存草稿' : '';
    $('btn-release-rte-save').disabled = role !== 'admin';
    activeReleaseEditor = createRichTextEditor($('release-rte-mount'), {
      initialDoc: draft?.doc || release.rich_notes || {
        schemaVersion: 1, blocks: [{ type: 'paragraph', runs: [{ text: release.release_notes || '' }] }]
      },
      getTitle: () => '听屿 v' + release.version_name + ' 更新说明',
      isPrivate: () => release.channel === 'private_beta',
      onChange: doc => {
        if (role !== 'admin') return;
        $('release-rte-draft-status').textContent = writeDraft(releaseDraftKey, { doc })
          ? '更改已自动暂存在本标签页，刷新后可恢复' : '浏览器暂存失败，请保存到后台';
      },
    });
  };

  $('release-rte-modal').oncancel = event => { if (releaseSaving) event.preventDefault(); };
  $('btn-release-rte-close').onclick = () => {
    if (!releaseSaving) $('release-rte-modal').close();
  };
  $('btn-release-rte-save').onclick = runSafely(async () => {
    if (releaseSaving || !activeReleaseEditId || !activeReleaseEditor) return;
    if (activeReleaseEditor.isBusy) throw Error('请等待中文输入或图片上传完成');
    releaseSaving = true;
    const btn = $('btn-release-rte-save');
    btn.disabled = true;
    $('release-rte-mount').inert = true;
    try {
      const result = await announcementApi('releases/' + activeReleaseEditId, {
        method: 'PATCH',
        body: JSON.stringify({ reviewAction: 'save_draft', richNotes: activeReleaseEditor.getDoc(),
          releaseNotes: activeReleaseEditor.getPlainText() }),
      });
      if (result.release && Array.isArray(latestReleases)) {
        Object.assign(latestReleases.find(item => item.id === activeReleaseEditId) || {}, result.release);
      }
      removeDraft(releaseDraftKey);
      $('release-rte-modal').close();
      showMessage('已保存版本富文本更新公告，纯文本说明已同步');
    } finally {
      releaseSaving = false;
      btn.disabled = false;
      $('release-rte-mount').inert = false;
    }
  });

  $('btn-ann-new').onclick = () => openAnnEditor(null);
  $('btn-ann-refresh').onclick = runSafely(loadAnnouncementsView);
  if ($('ann-select-all')) {
    $('ann-select-all').onchange = () => {
      selectedAnnIds = new Set($('ann-select-all').checked ? selectableAnnouncements().map(it => it.id) : []);
      if (cachedAnnData) renderAnnouncementsList(cachedAnnData);
    };
  }
  if ($('btn-ann-batch-withdraw')) {
    $('btn-ann-batch-withdraw').onclick = runSafely(async () => {
      const ids = [...selectedAnnIds];
      if (!ids.length) return;
      const confirmed = await confirmActionDialog('确定撤回已选中的 ' + ids.length + ' 条公告？撤回后这些公告将不再展示，记录会保留且可在「已撤回」中查看。', {
        title: '批量撤回公告', confirmText: '全部撤回',
      });
      if (!confirmed) return;
      const failures = [];
      for (const id of ids) {
        const it = (cachedAnnData?.items || []).find(a => a.id === id);
        if (!it) continue;
        try {
          await withdrawAnnouncementItem(it);
          selectedAnnIds.delete(id);
        } catch (err) {
          failures.push(it.title + '：' + err.message);
        }
      }
      await loadAnnouncementsView();
      showMessage(failures.length ? '部分公告撤回失败：' + failures.join('；') : '已撤回 ' + (ids.length - failures.length) + ' 条公告');
    });
  }
  $('btn-ann-reload-devices').onclick = runSafely(populateBetaDeviceChecklist);
  $('btn-ann-close-editor').onclick = () => {
    if (!announcementSaving) $('ann-editor-card').hidden = true;
  };
  $('ann-form').addEventListener('input', event => {
    if (!fieldIds.some(id => event.target.id === 'ann-' + id)) return;
    if (event.target.id === 'ann-title') activeAnnEditor?.updatePreview();
    saveLocalAnnDraft();
    updateAnnButtons();
  });
  $('ann-scope').onchange = syncScopeVisibility;
  $('btn-ann-save-draft').onclick = runSafely(() => saveAnnouncement(false));
  $('ann-form').onsubmit = runSafely(event => { event.preventDefault(); return saveAnnouncement(true); });
  if ($('ann-status-tabs')) {
    $('ann-status-tabs').addEventListener('click', e => {
      const btn = e.target.closest('[data-ann-filter]');
      if (!btn) return;
      annFilter = btn.getAttribute('data-ann-filter');
      document.querySelectorAll('#ann-status-tabs .subtab-pill').forEach(p => p.classList.toggle('active', p === btn));
      if (cachedAnnData) renderAnnouncementsList(cachedAnnData);
    });
  }

  const viewPane = $('view-announcements');
  if (viewPane) {
    const obs = new MutationObserver(() => {
      if (!viewPane.hidden) loadAnnouncementsView().catch(err => showMessage(err.message));
    });
    obs.observe(viewPane, { attributes: true, attributeFilter: ['hidden'] });
  }
})();
`;
