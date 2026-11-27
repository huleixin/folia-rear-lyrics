// feedback-server/src/ui-community-groups.mjs
// 听屿开发者后台：多交流群动态管理 + 客户端效果实时预览（纯 DOM API，零 innerHTML，零 localStorage）。

export const communityGroupsViewHtml = `
        <section id="view-community" class="view-pane" hidden>
          <div class="card">
            <div class="section-head">
              <div>
                <h2>听屿交流群管理</h2>
                <p id="cg-meta-note" class="muted">支持多个 QQ 交流群的增删改、手动状态维护、排序与显隐；客户端采用本地缓存与 ETag 低频同步，修改后无需更新 APK。</p>
              </div>
              <div class="action-row no-margin">
                <button type="button" id="btn-cg-refresh" class="btn-secondary compact-btn">刷新列表</button>
                <button type="button" id="btn-cg-new" class="btn-primary compact-btn">+ 新增交流群</button>
              </div>
            </div>
            <div id="cg-list" class="stack-list"></div>
          </div>

          <div id="cg-editor-card" class="card" hidden>
            <div class="section-head">
              <div>
                <h2 id="cg-editor-heading">编辑交流群</h2>
                <p id="cg-editor-sub" class="muted">群状态由管理员手工维护（不调用 QQ 实时人数接口）；右侧/下方可保存前实时预览客户端效果。</p>
              </div>
              <button type="button" id="btn-cg-close-editor" class="btn-secondary compact-btn">收起表单</button>
            </div>
            <form id="cg-form" class="form-grid">
              <label>群名称
                <input id="cg-name" type="text" maxlength="48" placeholder="例如：听屿合伙人 2 群" required>
              </label>
              <label>QQ 群号（纯数字）
                <input id="cg-number" type="text" maxlength="20" placeholder="例如：1053984987" required>
              </label>
              <label>群状态（手工维护）
                <select id="cg-status">
                  <option value="recommended">推荐加入</option>
                  <option value="normal">正常</option>
                  <option value="nearly_full">即将满员</option>
                  <option value="full">已满员</option>
                </select>
              </label>
              <label>排序位置（数字越小越靠前）
                <input id="cg-sort" type="number" min="0" max="99999" value="1" required>
              </label>
              <label class="cg-check" style="align-self:end;">
                <input id="cg-visible" type="checkbox" checked>
                <span>在客户端「加入听屿交流群」中显示此群</span>
              </label>
              <label class="span-full">QQ 加群链接（选填；原样完整保留所有 query 参数，不截断不重编码）
                <textarea id="cg-join-url" rows="3" maxlength="2048" placeholder="https://qun.qq.com/universal-share/share?... 或 https://qm.qq.com/q/..."></textarea>
              </label>
              <label class="span-full">补充说明（可选）
                <input id="cg-desc" type="text" maxlength="120" placeholder="可选简短备注，默认留空">
              </label>
              <div class="span-full action-row">
                <button type="button" id="btn-cg-preview-sync" class="btn-secondary">更新保存前预览</button>
                <button type="submit" id="btn-cg-save" class="btn-primary">保存配置</button>
              </div>
            </form>
          </div>

          <div class="card">
            <div class="section-head">
              <div>
                <h2>客户端展示效果预览（保存前所见即所得）</h2>
                <p id="cg-preview-note" class="muted">按排序过滤隐藏项后实时渲染，支持切换客户端主题与手机 / 平板排版。</p>
              </div>
              <div class="action-row no-margin">
                <select id="cg-preview-theme" class="compact-select" aria-label="预览客户端主题">
                  <option value="classic-light">经典 · 浅色</option>
                  <option value="classic-dark">经典 · 深色</option>
                  <option value="glacier-light">冰川 · 浅色</option>
                  <option value="glacier-dark">冰川 · 深色</option>
                </select>
                <select id="cg-preview-device" class="compact-select" aria-label="预览设备尺寸">
                  <option value="phone">手机视图</option>
                  <option value="tablet">平板宽屏</option>
                </select>
              </div>
            </div>
            <div id="cg-preview-stage" class="cg-preview-stage" data-cg-theme="classic-light" data-cg-device="phone"></div>
          </div>
        </section>
`;

export const communityGroupsCss = `
.cg-check {
  display: flex !important;
  flex-direction: row !important;
  align-items: center;
  gap: 8px;
  cursor: pointer;
}
.cg-check input[type="checkbox"] {
  width: auto;
  min-height: auto;
}
.cg-url-box {
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 11.5px;
  color: var(--muted);
  background: var(--card-sub);
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 6px 9px;
  overflow-wrap: anywhere;
  word-break: break-all;
}
.cg-preview-stage {
  border-radius: 18px;
  padding: 18px;
  border: 1px solid var(--line);
  margin: 0 auto;
  width: 100%;
  transition: max-width 0.2s ease;
}
.cg-preview-stage[data-cg-device="phone"] { max-width: 412px; }
.cg-preview-stage[data-cg-device="tablet"] { max-width: 820px; }
.cg-preview-stage[data-cg-theme="classic-light"] {
  background: #F1F4ED;
  color: #122019;
  --cgp-card: rgba(255,255,255,0.68);
  --cgp-rec-bg: rgba(15,107,79,0.08);
  --cgp-rec-border: rgba(15,107,79,0.36);
  --cgp-line: rgba(16,35,29,0.12);
  --cgp-muted: #5C7268;
  --cgp-accent: #0F6B4F;
  --cgp-warn-bg: rgba(161,63,53,0.10);
  --cgp-warn-ink: #8C4A27;
}
.cg-preview-stage[data-cg-theme="classic-dark"] {
  background: #0E1A17;
  color: #ECF3EF;
  --cgp-card: rgba(255,255,255,0.06);
  --cgp-rec-bg: rgba(127,227,192,0.10);
  --cgp-rec-border: rgba(127,227,192,0.36);
  --cgp-line: rgba(255,255,255,0.10);
  --cgp-muted: #8FA69C;
  --cgp-accent: #7FE3C0;
  --cgp-warn-bg: rgba(255,182,166,0.12);
  --cgp-warn-ink: #E8B589;
}
.cg-preview-stage[data-cg-theme="glacier-light"] {
  background: #E8F0F7;
  color: #172A38;
  --cgp-card: rgba(245,249,252,0.82);
  --cgp-rec-bg: rgba(73,107,131,0.09);
  --cgp-rec-border: rgba(73,107,131,0.38);
  --cgp-line: rgba(82,108,128,0.14);
  --cgp-muted: #526C80;
  --cgp-accent: #496B83;
  --cgp-warn-bg: rgba(172,52,61,0.09);
  --cgp-warn-ink: #9A5B25;
}
.cg-preview-stage[data-cg-theme="glacier-dark"] {
  background: #14202E;
  color: #E8F1F9;
  --cgp-card: rgba(32,46,64,0.68);
  --cgp-rec-bg: rgba(159,198,227,0.11);
  --cgp-rec-border: rgba(159,198,227,0.38);
  --cgp-line: rgba(162,187,205,0.14);
  --cgp-muted: #A2BBCD;
  --cgp-accent: #9FC6E3;
  --cgp-warn-bg: rgba(255,173,181,0.12);
  --cgp-warn-ink: #E5B97E;
}
.cgp-header { text-align: center; margin-bottom: 14px; }
.cgp-header h3 { margin: 0 0 4px; font-size: 16px; }
.cgp-header p { margin: 0; font-size: 12px; color: var(--cgp-muted); }
.cgp-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; }
.cg-preview-stage[data-cg-device="tablet"] .cgp-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.cgp-card {
  background: var(--cgp-card);
  border: 1px solid var(--cgp-line);
  border-radius: 14px;
  padding: 13px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.cgp-card.recommended {
  background: var(--cgp-rec-bg);
  border-color: var(--cgp-rec-border);
}
.cgp-card.full { opacity: 0.78; }
.cgp-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.cgp-tag {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--cgp-line);
  white-space: nowrap;
}
.cgp-tag.recommended { color: var(--cgp-accent); border-color: var(--cgp-rec-border); }
.cgp-tag.nearly_full { color: var(--cgp-warn-ink); background: var(--cgp-warn-bg); border-color: transparent; }
.cgp-tag.full { color: var(--cgp-muted); }
.cgp-num { font-size: 13px; font-weight: 600; color: var(--cgp-accent); }
.cgp-btns { display: flex; gap: 8px; margin-top: 4px; }
.cgp-btn-join {
  flex: 1.25;
  border-radius: 10px;
  padding: 8px 10px;
  font-size: 12.5px;
  font-weight: 600;
  background: transparent;
  color: var(--cgp-accent);
  border: 1px solid var(--cgp-rec-border);
  text-align: center;
}
.cgp-btn-join:disabled { color: var(--cgp-muted); border-color: var(--cgp-line); opacity: 0.65; }
.cgp-btn-copy {
  flex: 1;
  border-radius: 10px;
  padding: 8px 10px;
  font-size: 12.5px;
  background: transparent;
  color: inherit;
  border: 1px solid var(--cgp-line);
  text-align: center;
}
.cgp-footer {
  margin-top: 14px;
  text-align: center;
  font-size: 11.5px;
  color: var(--cgp-muted);
}
`;

export const communityGroupsClientJs = String.raw `
(() => {
  const STATUS_LABEL = {
    recommended: '推荐加入',
    normal: '正常',
    nearly_full: '即将满员',
    full: '已满员',
  };
  const STATUS_BADGE = {
    recommended: 'badge badge-ok',
    normal: 'badge',
    nearly_full: 'badge badge-warn',
    full: 'badge badge-danger',
  };

  let cgItems = [];
  let cgRevision = 1;
  let cgFooterHint = '各交流群交流内容一致，无需重复加入。';
  let editingId = null;
  let cgBusy = false;

  function buildPreviewGroups() {
    const base = cgItems.map(item => ({ ...item }));
    const editorOpen = !$('cg-editor-card').hidden;
    if (editorOpen) {
      const draft = {
        id: editingId || '__draft_new__',
        name: $('cg-name').value.trim() || '未命名交流群',
        groupNumber: $('cg-number').value.replace(/\D+/g, '') || '待填写群号',
        status: $('cg-status').value || 'normal',
        sortOrder: Number($('cg-sort').value || 100),
        visible: $('cg-visible').checked,
        joinUrl: $('cg-join-url').value.trim(),
        description: $('cg-desc').value.trim(),
      };
      if (editingId) {
        const idx = base.findIndex(x => x.id === editingId);
        if (idx >= 0) base[idx] = draft;
        else base.push(draft);
      } else {
        base.push(draft);
      }
    }
    return base
      .filter(g => g.visible)
      .sort((a, b) => (a.sortOrder - b.sortOrder) || String(a.id).localeCompare(String(b.id)));
  }

  function renderPreview() {
    const stage = $('cg-preview-stage');
    if (!stage) return;
    stage.setAttribute('data-cg-theme', $('cg-preview-theme').value);
    stage.setAttribute('data-cg-device', $('cg-preview-device').value);
    stage.replaceChildren();

    const head = el('div', undefined, stage, 'cgp-header');
    el('h3', '加入听屿交流群', head);
    el('p', '欢迎来聊聊音乐、反馈问题、分享建议，也可以第一时间了解听屿的新功能。', head);

    const visibleGroups = buildPreviewGroups();
    if (!visibleGroups.length) {
      const emptyBox = el('div', undefined, stage, 'cgp-card');
      el('p', '当前没有显示中的交流群（客户端将展示筹备中提示）', emptyBox);
    } else {
      const hasOtherAvailable = visibleGroups.some(g => g.status !== 'full');
      const grid = el('div', undefined, stage, 'cgp-grid');
      for (const g of visibleGroups) {
        const card = el('div', undefined, grid, 'cgp-card ' + g.status);
        const top = el('div', undefined, card, 'cgp-top');
        const titleEl = el('strong', g.name, top);
        titleEl.style.fontSize = '14px';
        el('span', STATUS_LABEL[g.status] || '正常', top, 'cgp-tag ' + g.status);

        el('div', '群号：' + g.groupNumber, card, 'cgp-num');
        if (g.description) {
          const dEl = el('div', g.description, card);
          dEl.style.fontSize = '11.5px';
          dEl.style.color = 'var(--cgp-muted)';
        }
        if (g.status === 'full') {
          const hint = el('div', hasOtherAvailable ? '该群已满员，建议加入其他可用交流群' : '当前交流群已满员，可先复制群号备用', card);
          hint.style.fontSize = '11.5px';
          hint.style.color = 'var(--cgp-muted)';
        }

        const btns = el('div', undefined, card, 'cgp-btns');
        const joinBtn = el('button', g.status === 'full' ? '已满员' : '一键加入 QQ 群', btns, 'cgp-btn-join');
        joinBtn.type = 'button';
        joinBtn.disabled = g.status === 'full';
        const copyBtn = el('button', '复制群号', btns, 'cgp-btn-copy');
        copyBtn.type = 'button';
      }
    }
    el('div', cgFooterHint, stage, 'cgp-footer');
  }

  function openEditor(item) {
    editingId = item ? item.id : null;
    $('cg-editor-card').hidden = false;
    $('cg-editor-heading').textContent = item ? ('编辑交流群：' + item.name) : '新增听屿交流群';
    $('cg-name').value = item ? item.name : '';
    $('cg-number').value = item ? item.groupNumber : '';
    $('cg-status').value = item ? item.status : 'normal';
    const maxSort = cgItems.reduce((m, x) => Math.max(m, Number(x.sortOrder || 0)), 0);
    $('cg-sort').value = String(item ? item.sortOrder : maxSort + 1);
    $('cg-visible').checked = item ? Boolean(item.visible) : true;
    $('cg-join-url').value = item ? (item.joinUrl || '') : '';
    $('cg-desc').value = item ? (item.description || '') : '';
    renderPreview();
    $('cg-editor-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function renderList() {
    const box = $('cg-list');
    box.replaceChildren();
    const visibleCount = cgItems.filter(x => x.visible).length;
    $('cg-meta-note').textContent = '当前配置修订号 #' + cgRevision + ' · 共 ' + cgItems.length + ' 个交流群（显示 ' + visibleCount + ' 个）· 客户端仅按缓存 TTL 与 ETag 低频同步，修改后无需更新 APK。';
    if (!cgItems.length) {
      el('p', '暂无交流群配置，可点击右上角新增。', box, 'muted');
      renderPreview();
      return;
    }

    cgItems.forEach((item, index) => {
      const row = el('div', undefined, box, 'row-item');
      const top = el('div', undefined, row, 'row-top');
      const leftTitle = el('div', undefined, top, 'action-row no-margin');
      el('span', '#' + item.sortOrder, leftTitle, 'badge');
      el('strong', item.name + '（' + item.groupNumber + '）', leftTitle);
      const rightBadges = el('div', undefined, top, 'action-row no-margin');
      el('span', STATUS_LABEL[item.status] || item.status, rightBadges, STATUS_BADGE[item.status] || 'badge');
      el('span', item.visible ? '客户端显示中' : '已隐藏', rightBadges, item.visible ? 'badge badge-ok' : 'badge');

      if (item.description) {
        el('p', '说明：' + item.description, row, 'muted');
      }
      el('div', item.joinUrl ? ('加群链接：' + item.joinUrl) : '加群链接：未单独配置，使用 QQ 群资料卡协议跳转', row, 'cg-url-box');

      if (role === 'admin') {
        const acts = el('div', undefined, row, 'action-row');
        const statusSel = el('select', undefined, acts, 'compact-select');
        statusSel.setAttribute('aria-label', '快速切换群状态');
        for (const [k, label] of Object.entries(STATUS_LABEL)) {
          el('option', label, statusSel).value = k;
        }
        statusSel.value = item.status;
        statusSel.onchange = guarded(async () => {
          await api('community-groups/' + encodeURIComponent(item.id), {
            method: 'PATCH',
            body: JSON.stringify({ status: statusSel.value }),
          });
          showMessage('已更新「' + item.name + '」状态为「' + STATUS_LABEL[statusSel.value] + '」');
          await loadCommunityGroups();
        });

        const visBtn = el('button', item.visible ? '隐藏' : '显示', acts, 'btn-secondary compact-btn');
        visBtn.type = 'button';
        visBtn.onclick = guarded(async () => {
          await api('community-groups/' + encodeURIComponent(item.id), {
            method: 'PATCH',
            body: JSON.stringify({ visible: !item.visible }),
          });
          showMessage(item.visible ? ('已隐藏「' + item.name + '」') : ('已恢复显示「' + item.name + '」'));
          await loadCommunityGroups();
        });

        const upBtn = el('button', '上移', acts, 'btn-secondary compact-btn');
        upBtn.type = 'button';
        upBtn.disabled = index === 0;
        upBtn.onclick = guarded(() => swapOrder(index, index - 1));

        const downBtn = el('button', '下移', acts, 'btn-secondary compact-btn');
        downBtn.type = 'button';
        downBtn.disabled = index === cgItems.length - 1;
        downBtn.onclick = guarded(() => swapOrder(index, index + 1));

        const editBtn = el('button', '编辑', acts, 'btn-secondary compact-btn');
        editBtn.type = 'button';
        editBtn.onclick = () => openEditor(item);

        const delBtn = el('button', '删除', acts, 'btn-danger compact-btn');
        delBtn.type = 'button';
        delBtn.onclick = guarded(async () => {
          await api('community-groups/' + encodeURIComponent(item.id), { method: 'DELETE' });
          if (editingId === item.id) {
            editingId = null;
            $('cg-editor-card').hidden = true;
          }
          showMessage('已删除「' + item.name + '」');
          await loadCommunityGroups();
        });
      }
    });

    renderPreview();
  }

  async function swapOrder(idxA, idxB) {
    if (idxA < 0 || idxB < 0 || idxA >= cgItems.length || idxB >= cgItems.length) return;
    const reordered = cgItems.map(x => ({ ...x }));
    const tmp = reordered[idxA];
    reordered[idxA] = reordered[idxB];
    reordered[idxB] = tmp;
    const orders = reordered.map((g, i) => ({ id: g.id, sortOrder: i + 1 }));
    await api('community-groups/reorder', {
      method: 'POST',
      body: JSON.stringify({ orders }),
    });
    showMessage('已调整交流群展示顺序');
    await loadCommunityGroups();
  }

  async function loadCommunityGroups() {
    const res = await api('community-groups');
    cgItems = Array.isArray(res.items) ? res.items : [];
    cgRevision = Number(res.revision || 1);
    cgFooterHint = res.footerHint || '各交流群交流内容一致，无需重复加入。';
    renderList();
  }

  if ($('btn-cg-refresh')) $('btn-cg-refresh').onclick = guarded(loadCommunityGroups);
  if ($('btn-cg-new')) $('btn-cg-new').onclick = () => openEditor(null);
  if ($('btn-cg-close-editor')) $('btn-cg-close-editor').onclick = () => {
    editingId = null;
    $('cg-editor-card').hidden = true;
    renderPreview();
  };
  if ($('btn-cg-preview-sync')) $('btn-cg-preview-sync').onclick = () => renderPreview();
  if ($('cg-preview-theme')) $('cg-preview-theme').onchange = () => renderPreview();
  if ($('cg-preview-device')) $('cg-preview-device').onchange = () => renderPreview();
  if ($('cg-form')) {
    $('cg-form').addEventListener('input', () => renderPreview());
    $('cg-form').addEventListener('change', () => renderPreview());
    $('cg-form').onsubmit = guarded(async () => {
      if (cgBusy) return;
      if (role !== 'admin') throw Error('需要管理员权限');
      const payload = {
        name: $('cg-name').value.trim(),
        groupNumber: $('cg-number').value.trim(),
        status: $('cg-status').value,
        sortOrder: Number($('cg-sort').value),
        visible: $('cg-visible').checked,
        joinUrl: $('cg-join-url').value.trim(),
        description: $('cg-desc').value.trim(),
      };
      cgBusy = true;
      $('btn-cg-save').disabled = true;
      try {
        if (editingId) {
          await api('community-groups/' + encodeURIComponent(editingId), {
            method: 'PATCH',
            body: JSON.stringify(payload),
          });
          showMessage('已更新交流群「' + payload.name + '」，客户端缓存到期或刷新后将自动同步');
        } else {
          await api('community-groups', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
          showMessage('已新增交流群「' + payload.name + '」');
        }
        editingId = null;
        $('cg-editor-card').hidden = true;
        await loadCommunityGroups();
      } finally {
        cgBusy = false;
        $('btn-cg-save').disabled = false;
      }
    });
  }

  const pane = $('view-community');
  if (pane) {
    const obs = new MutationObserver(() => {
      if (!pane.hidden) loadCommunityGroups().catch(err => showMessage(err.message));
    });
    obs.observe(pane, { attributes: true, attributeFilter: ['hidden'] });
  }
})();
`;
