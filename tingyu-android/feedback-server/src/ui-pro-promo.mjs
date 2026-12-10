// feedback-server/src/ui-pro-promo.mjs
// 听屿音效 Pro · 限免体验活动管理台前端脚本（独立模块，禁止嵌套未转义模板反引号）。

export const proPromoClientJs = String.raw `
// === 听屿音效 Pro · 限免体验活动管理 ===
let promoEditTargetId = '';
let promoEditStatus = 'draft';
let promoPreviewSelectedBetaIds = new Set();
let activePromoClaimsCampaignId = '';
let promoClaimsPage = 1;
let promoPreviewCampaign = null;
let promoPreviewScenario = 'preview_draft';
let latestPromoGates = { promoAiEnabled: false, aiMasterEnabled: false, publicProEnabled: false };

const PROMO_STATUS_ZH = { draft: '草稿未发布', active: '进行中', paused: '已暂停', ended: '已结束' };

function toLocalDateTimeInput(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  return new Date(ms - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function summarizePreviewScope(c) {
  if (!c.previewEnabled || (c.status !== 'draft' && c.status !== 'paused')) return '';
  const parts = [];
  if (c.previewInternalTesters) parts.push('内部测试 Pro 账号（含永久 Pro）');
  const devCount = Array.isArray(c.previewBetaDeviceIds) ? c.previewBetaDeviceIds.length : 0;
  if (devCount > 0) parts.push('指定 ' + devCount + ' 台私有内测设备');
  return parts.length ? parts.join(' + ') : '暂未指定预览目标';
}

async function loadPromoPreviewDevices() {
  const list = $('promo-edit-preview-devices-list');
  if (!list) return;
  list.replaceChildren();
  el('p', '正在加载私有内测设备…', list, 'muted');
  try {
    const res = await api('announcements/target-devices');
    const devices = res.items || [];
    list.replaceChildren();
    if (!devices.length) {
      el('p', '当前没有有效期内未撤销的私有内测设备（可先勾选上方「允许内部测试 Pro 账号预览」或在内测管理激活设备）。', list, 'muted');
      return;
    }
    for (const d of devices) {
      const row = el('label', undefined, list);
      row.style.display = 'flex';
      row.style.flexDirection = 'row';
      row.style.alignItems = 'center';
      row.style.gap = '8px';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.className = 'promo-preview-device-cb';
      cb.value = d.id;
      cb.checked = promoPreviewSelectedBetaIds.has(d.id);
      cb.style.width = 'auto';
      cb.style.minHeight = 'auto';
      cb.onchange = () => {
        if (cb.checked) promoPreviewSelectedBetaIds.add(d.id);
        else promoPreviewSelectedBetaIds.delete(d.id);
      };
      row.appendChild(cb);
      const roleZh = d.role === 'developer' ? '开发者设备' : '内测设备';
      const labelTxt = (d.device_model || 'Android') + ' · ' + roleZh + (d.note ? ('（' + d.note + '）') : '') + ' · ' + d.id;
      el('span', labelTxt, row);
    }
  } catch (err) {
    list.replaceChildren();
    el('p', '加载内测设备失败：' + err.message, list, 'muted');
  }
}

function renderAdminPromoPreviewModal() {
  const c = promoPreviewCampaign;
  const stage = $('pro-promo-preview-stage');
  const modes = $('pro-promo-preview-modes');
  if (!c || !stage || !modes) return;

  const scenarios = [
    ['preview_draft', '未发布预览（内测/指定设备）'],
    ['developer_pro', '开发者已持永久 Pro 预览'],
    ['active_claimable', '正式发布 · 普通用户可领取'],
    ['active_claimed', '已领取 · 去使用 AI'],
    ['active_soldout', '正式发布 · 名额已领完'],
  ];
  modes.replaceChildren();
  for (const [key, label] of scenarios) {
    const b = el('button', label, modes, promoPreviewScenario === key ? 'range-pill active' : 'range-pill');
    b.type = 'button';
    b.onclick = () => {
      promoPreviewScenario = key;
      renderAdminPromoPreviewModal();
    };
  }

  stage.replaceChildren();
  const isDraftPreview = promoPreviewScenario === 'preview_draft' || promoPreviewScenario === 'developer_pro';
  const isSoldOut = promoPreviewScenario === 'active_soldout';
  const isClaimed = promoPreviewScenario === 'active_claimed';
  const showPermanentBadge = promoPreviewScenario === 'developer_pro';

  // 1. 模拟「官方 Pro 声境」标题行
  el('p', '1. 听屿音效首页标题行展示效果：', stage, 'muted');
  const headerBar = el('div', undefined, stage, 'sub-card');
  headerBar.style.display = 'flex';
  headerBar.style.alignItems = 'center';
  headerBar.style.gap = '8px';
  headerBar.style.marginBottom = '12px';
  el('strong', '官方 Pro 声境', headerBar);
  const chipText = isDraftPreview ? '限免预览' : isSoldOut ? '限免·已领完' : '限免体验';
  el('span', chipText, headerBar, isSoldOut ? 'badge badge-danger' : 'badge badge-ok');
  const rightSpacer = el('span', '', headerBar);
  rightSpacer.style.flex = '1';
  el('span', '自然 | 鲜明', headerBar, 'muted');

  // 2. 模拟「PromoCampaignDialog」弹窗效果
  el('p', '2. 点击标签后的限免弹窗展示效果（纯本地模拟，无服务端写入）：', stage, 'muted');
  const dlgBox = el('div', undefined, stage, 'sub-card');
  el('strong', c.name || '听屿音效 Pro · 限免体验活动', dlgBox);
  if (c.subtitle) el('p', c.subtitle, dlgBox, 'muted');

  const remain = isSoldOut ? 0 : isClaimed ? Math.max(0, (c.remainingClaims ?? 100) - 1) : (c.remainingClaims ?? 100);
  el('p', '高级声境 ' + c.trialDays + ' 天 · 赠送 AI ' + c.aiCallsPerClaim + ' 次 · 剩余名额 ' + remain + '/' + c.maxClaims, dlgBox);
  const winStr = (c.startsAt ? fmtTime(c.startsAt) : '即日') + ' ～ ' + (c.endsAt ? fmtTime(c.endsAt) : '名额领完或活动结束');
  el('p', '活动有效期：' + winStr, dlgBox, 'muted');
  el('p', c.description || '赠送 AI 次数不每日刷新；体验期满或活动结束后，已保存的个人音效配方永久免费可用。', dlgBox, 'muted');

  if (isDraftPreview) {
    el('p', '预览模式 · 活动尚未正式发布，当前仅对授权测试/指定设备可见，不占用名额、不发放权益、不消耗 AI 额度。', dlgBox, 'badge badge-warn');
  }
  if (showPermanentBadge) {
    el('p', '你当前已持有「永久 Pro / 内部测试」权益，正在以开发者视角预览限免入口与弹窗（不占名额、不降级原权益）。', dlgBox, 'badge badge-ok');
  }
  if (isSoldOut) {
    el('p', '本期限免体验名额已全部领完（活动结束后入口将自动隐藏）。', dlgBox, 'badge badge-danger');
  }

  const ctaLabel = isDraftPreview
    ? '模拟点击领取（预览 · 不占名额）'
    : isClaimed
      ? '已领取 · 立即前往 AI 调音师'
      : isSoldOut
        ? '本期限免名额已领完'
        : '立即领取';
  const simNote = el('p', '', dlgBox, 'muted');
  simNote.style.marginTop = '8px';
  const simBtn = el('button', ctaLabel, dlgBox, (isClaimed || promoPreviewScenario === 'active_claimable' || isDraftPreview) ? 'btn-primary compact-btn' : 'btn-secondary compact-btn');
  simBtn.type = 'button';
  simBtn.disabled = isSoldOut;
  simBtn.onclick = () => {
    if (isDraftPreview) {
      simNote.textContent = '模拟预览结果：未发起真实领取，未占用名额、未发放权益、未消耗任何 Token。';
    } else if (isClaimed) {
      simNote.textContent = '模拟预览结果：普通用户已领取后会直接跳转至 AI 调音师使用获赠的 ' + c.aiCallsPerClaim + ' 次云端调音。';
    } else if (!isSoldOut) {
      simNote.textContent = '模拟预览结果：正式上线后普通用户点击此处将调用 /api/pro/promo/claim 原子领取并立即激活。';
    }
  };
}

function openAdminPromoPreviewModal(c) {
  promoPreviewCampaign = c;
  promoPreviewScenario = (c.status === 'active')
    ? ((c.remainingClaims ?? 0) <= 0 ? 'active_soldout' : 'active_claimable')
    : 'preview_draft';
  if ($('pro-promo-preview-title')) $('pro-promo-preview-title').textContent = '预览：' + (c.name || c.id);
  renderAdminPromoPreviewModal();
  $('pro-promo-preview-modal').showModal();
}

async function loadProPromos() {
  const data = await api('pro/promos');
  const gates = data.gates || {};
  latestPromoGates = gates;
  if ($('pro-promo-gates-note')) {
    $('pro-promo-gates-note').textContent =
      '主开关：' + (gates.aiMasterEnabled ? '开' : '关') +
      ' · 限免活动独立 AI 门控：' + (gates.promoAiEnabled ? '已开启' : '已关闭') +
      ' · 正式 Pro 公测：' + (gates.publicProEnabled ? '已开启' : '关闭（仅活动可用时不影响正式版）');
  }
  if ($('btn-pro-toggle-promo-gate')) {
    $('btn-pro-toggle-promo-gate').textContent = gates.promoAiEnabled ? '停用活动 AI 门控' : '仅开启活动 AI 门控';
    $('btn-pro-toggle-promo-gate').hidden = role !== 'admin';
  }
  if ($('btn-pro-new-promo')) $('btn-pro-new-promo').hidden = role !== 'admin';

  const box = $('pro-promos-list');
  if (!box) return;
  box.replaceChildren();
  const items = data.items || [];
  if (!items.length) {
    el('p', '暂无限免活动。点击右上角「+ 新建限免活动」创建默认待发布草稿。', box, 'muted');
    return;
  }

  for (const c of items) {
    const card = el('div', undefined, box, 'sub-card');
    const top = el('div', undefined, card, 'row-top');
    el('strong', c.name, top);
    const badges = el('div', undefined, top);
    badges.style.display = 'flex';
    badges.style.flexWrap = 'wrap';
    badges.style.gap = '6px';
    el('span', PROMO_STATUS_ZH[c.status] || c.status, badges, c.status === 'active' ? 'badge badge-ok' : c.status === 'ended' ? 'badge badge-danger' : 'badge badge-warn');
    if (c.previewEnabled && (c.status === 'draft' || c.status === 'paused')) {
      el('span', '真机预览中（未公开）', badges, 'badge badge-warn');
    }
    if (c.status === 'active' && c.remainingClaims <= 0) el('span', '名额已领完', badges, 'badge badge-danger');
    if (c.claimPaused) el('span', '已停领', badges, 'badge badge-danger');
    if (!c.aiEnabled) el('span', 'AI 已急停', badges, 'badge badge-danger');

    if (c.subtitle) el('p', c.subtitle, card, 'muted');
    el('p', '名额：已领 ' + c.claimedCount + ' / ' + c.maxClaims + '（剩余 ' + c.remainingClaims + ' 名）· 体验：' + c.trialDays + ' 天 Pro + 每人 ' + c.aiCallsPerClaim + ' 次 AI · 实际用 AI ' + (c.actualAiUsersCount || 0) + ' 人（已用 ' + (c.totalCallsUsed || 0) + '/' + (c.totalCallsGranted || 0) + ' 次）', card);
    el('p', 'Token 消耗：' + c.tokensUsed + ' / ' + c.tokenBudget + '（剩余预算 ' + c.remainingTokenBudget + '）· 请求 ' + c.requestsCount + ' 次 · 估算 ¥' + Number(c.estimatedCostRmb || 0).toFixed(4) + '（$' + Number(c.estimatedCostUsd || 0).toFixed(4) + '）· 异常/拦截 ' + (c.blockedClaimAttempts || 0) + ' 次', card, 'muted');
    const winStr = (c.startsAt ? fmtTime(c.startsAt) : '发布即刻起') + ' ～ ' + (c.endsAt ? fmtTime(c.endsAt) : '名额领完或手动结束前');
    el('p', '活动时间：' + winStr + (c.announcementId ? ' · 已关联公告草稿 ' + c.announcementId : ''), card, 'muted');
    const previewScope = summarizePreviewScope(c);
    if (previewScope) {
      el('p', '真机预览范围：' + previewScope + '（不占名额、不发权益、不扣 AI 额度）', card, 'muted');
    }

    const acts = el('div', undefined, card, 'action-row');
    const mkBtn = (label, fn, cls = 'btn-secondary') => {
      const b = el('button', label, acts, cls + ' compact-btn');
      b.type = 'button';
      b.onclick = guarded(fn);
    };
    mkBtn('后台效果预览', () => openAdminPromoPreviewModal(c));
    mkBtn('查看领取记录', async () => {
      activePromoClaimsCampaignId = c.id;
      promoClaimsPage = 1;
      $('pro-promo-claims-card').hidden = false;
      await loadPromoClaims();
    });
    if (role !== 'admin') continue;
    mkBtn('编辑与预览设置', () => openPromoEditorModal(c));
    if (c.status === 'draft' || c.status === 'paused') {
      mkBtn(
        c.previewEnabled ? '关闭真机预览' : '开启内部测试预览',
        () => mutatePromo(
          c.id,
          c.previewEnabled ? 'disable_preview' : 'enable_preview',
          c.previewEnabled ? '已关闭未发布真机预览' : '已为授权测试/指定内测设备开启未发布真机预览（不开放普通用户）',
        ),
      );
    }
    if (c.status === 'draft') {
      mkBtn('发布活动', () => mutatePromo(c.id, 'publish', '限免活动已发布上线！可按需生成活动公告草稿。'), 'btn-primary');
    } else if (c.status === 'active') {
      mkBtn('暂停活动', () => mutatePromo(c.id, 'pause', '已暂停活动'));
    } else if (c.status === 'paused') {
      mkBtn('恢复活动', () => mutatePromo(c.id, 'resume', '已恢复活动'), 'btn-primary');
    }
    if (c.status !== 'ended') {
      mkBtn(c.claimPaused ? '恢复领取' : '一键停止领取', () => mutatePromo(c.id, c.claimPaused ? 'resume_claims' : 'stop_claims', c.claimPaused ? '已恢复活动领取' : '已停止新用户领取'));
      mkBtn(c.aiEnabled ? '一键停止活动 AI' : '恢复活动 AI', () => mutatePromo(c.id, c.aiEnabled ? 'stop_ai' : 'resume_ai', c.aiEnabled ? '已急停本次活动免费 AI 调用' : '已恢复活动 AI 调用'), c.aiEnabled ? 'btn-danger' : 'btn-secondary');
      mkBtn('结束活动', async () => {
        if (!confirm('确定永久结束「' + c.name + '」吗？结束后入口自动隐藏且不可再领取或调用活动 AI。')) return;
        await mutatePromo(c.id, 'end', '活动已结束，客户端入口将自动隐藏');
      }, 'btn-danger');
    }
    mkBtn('生成活动公告草稿', async () => {
      const res = await api('pro/promos/' + encodeURIComponent(c.id) + '/announcement-draft', { method: 'POST', body: '{}' });
      showMessage('已生成活动公告草稿（未发布），请审核推送范围与内容后再手动发送。');
      switchView('announcements', typeof unifiedOwner !== 'undefined' && unifiedOwner ? {scoped:'android',returnView:'pro'} : {});
      if (window.openAnnouncementDraftInEditor) window.openAnnouncementDraftInEditor(res.item);
    });
  }
}

async function mutatePromo(id, action, msg) {
  await api('pro/promos/' + encodeURIComponent(id) + '/' + action, { method: 'POST', body: '{}' });
  showMessage(msg);
  await loadProPromos();
}

function syncPromoPreviewBoxVisibility() {
  const checked = Boolean($('promo-edit-preview-enabled')?.checked);
  const isEnded = promoEditStatus === 'ended';
  if ($('promo-edit-preview-enabled')) $('promo-edit-preview-enabled').disabled = isEnded;
  if ($('promo-preview-targets-box')) {
    $('promo-preview-targets-box').hidden = !checked || isEnded;
  }
  if (checked && !isEnded) void loadPromoPreviewDevices();
}

function openPromoEditorModal(item) {
  promoEditTargetId = item?.id || '';
  promoEditStatus = item?.status || 'draft';
  promoPreviewSelectedBetaIds = new Set(Array.isArray(item?.previewBetaDeviceIds) ? item.previewBetaDeviceIds : []);
  $('pro-promo-editor-title').textContent = item ? ('编辑限免活动：' + item.name) : '新建限免活动';
  $('promo-edit-name').value = item?.name || '听屿音效 Pro · 限免体验活动';
  $('promo-edit-subtitle').value = item?.subtitle || '限时免费体验 7 天高级声境（含鲜明模式）与 2 次真实 AI 调音';
  $('promo-edit-desc').value = item?.description || '限量名额免费领取，体验期满或活动结束后，已保存音效配方可永久免费在本地使用。';
  $('promo-edit-max-claims').value = String(item?.maxClaims ?? 100);
  $('promo-edit-trial-days').value = String(item?.trialDays ?? 7);
  $('promo-edit-ai-calls').value = String(item?.aiCallsPerClaim ?? 2);
  $('promo-edit-token-budget').value = String(item?.tokenBudget ?? 100000);
  $('promo-edit-starts-at').value = toLocalDateTimeInput(item?.startsAt);
  $('promo-edit-ends-at').value = toLocalDateTimeInput(item?.endsAt);
  if ($('promo-edit-preview-enabled')) $('promo-edit-preview-enabled').checked = Boolean(item?.previewEnabled);
  if ($('promo-edit-preview-internal')) $('promo-edit-preview-internal').checked = item ? Boolean(item.previewInternalTesters) : true;
  syncPromoPreviewBoxVisibility();
  $('pro-promo-editor-modal').showModal();
}

async function loadPromoClaims() {
  if (!activePromoClaimsCampaignId) return;
  const q = encodeURIComponent(($('pro-promo-claims-search')?.value || '').trim());
  const res = await api('pro/promos/' + encodeURIComponent(activePromoClaimsCampaignId) + '/claims?page=' + promoClaimsPage + '&pageSize=15&q=' + q);
  const c = res.campaign || {};
  if ($('pro-promo-claims-title')) $('pro-promo-claims-title').textContent = '领取记录：' + (c.name || activePromoClaimsCampaignId);
  if ($('pro-promo-claims-summary')) {
    $('pro-promo-claims-summary').textContent =
      '总名额 ' + (c.maxClaims ?? 0) + ' · 已领 ' + (c.claimedCount ?? 0) + ' · 剩余 ' + (c.remainingClaims ?? 0) + ' · 实际使用 AI ' + (c.actualAiUsersCount ?? 0) + ' 人 · 已撤销 ' + (c.revokedClaimsCount ?? 0) + ' 条 · 异常/拦截领取 ' + (c.blockedClaimAttempts ?? 0) + ' 次';
  }
  const box = $('pro-promo-claims-list');
  if (box) {
    box.replaceChildren();
    const rows = res.items || [];
    if (!rows.length) el('p', '暂无领取记录', box, 'muted');
    for (const r of rows) {
      const card = el('div', undefined, box, 'sub-card');
      const top = el('div', undefined, card, 'row-top');
      el('strong', r.account_id + ' · ' + (r.device_label || 'Android') + ' (' + (r.app_version_name || '-') + ')', top);
      const badgeText = r.status === 'revoked' ? '已撤销' : r.preserved_existing_pro ? '原Pro/内测保留' : '体验生效';
      el('span', badgeText, top, r.status === 'revoked' ? 'badge badge-danger' : 'badge badge-ok');
      el('p', '领取：' + fmtTime(r.created_at) + ' · 到期：' + fmtTime(r.pro_expires_at) + ' · AI 已用 ' + (r.ai_calls_used || 0) + '/' + (r.ai_calls_granted || 0) + ' 次 · Token ' + (r.ai_tokens_used || 0), card, 'muted');
      if (role === 'admin' && r.status === 'active') {
        const bRev = el('button', '撤销此领取资格', card, 'btn-danger compact-btn');
        bRev.type = 'button';
        bRev.onclick = guarded(async () => {
          if (!confirm('确认撤销账户 ' + r.account_id + ' 的活动体验资格吗？（原有正式 Pro 或内测权益不受影响）')) return;
          await api('pro/promo-claims/' + encodeURIComponent(r.id) + '/revoke', { method: 'POST', body: '{}' });
          showMessage('已撤销该活动体验资格');
          await loadPromoClaims();
          await loadProPromos();
        });
      }
    }
  }
  renderPager('pro-promo-claims-pager', res.page || 1, res.total || 0, res.pageSize || 15, p => {
    promoClaimsPage = p;
    void loadPromoClaims();
  });
}

if ($('btn-pro-new-promo')) $('btn-pro-new-promo').onclick = () => openPromoEditorModal(null);
if ($('btn-close-promo-editor-modal')) $('btn-close-promo-editor-modal').onclick = () => $('pro-promo-editor-modal').close();
if ($('btn-close-promo-preview-modal')) $('btn-close-promo-preview-modal').onclick = () => $('pro-promo-preview-modal').close();
if ($('promo-edit-preview-enabled')) $('promo-edit-preview-enabled').onchange = () => syncPromoPreviewBoxVisibility();
if ($('btn-promo-reload-preview-devices')) $('btn-promo-reload-preview-devices').onclick = () => { void loadPromoPreviewDevices(); };
if ($('btn-pro-close-promo-claims')) $('btn-pro-close-promo-claims').onclick = () => { $('pro-promo-claims-card').hidden = true; };
if ($('btn-pro-promo-claims-search')) $('btn-pro-promo-claims-search').onclick = guarded(() => { promoClaimsPage = 1; return loadPromoClaims(); });
if ($('btn-pro-toggle-promo-gate')) $('btn-pro-toggle-promo-gate').onclick = guarded(async () => {
  const next = !latestPromoGates.promoAiEnabled;
  await api('pro/ai-config', { method: 'PATCH', body: JSON.stringify({ aiEnabled: true, promoAiEnabled: next }) });
  showMessage(next ? '已开启独立限免活动 AI 门控（不开放正式 Pro）' : '已关闭独立限免活动 AI 门控');
  await loadProPromos();
});
if ($('pro-promo-editor-form')) $('pro-promo-editor-form').onsubmit = guarded(async () => {
  const previewEnabled = Boolean($('promo-edit-preview-enabled')?.checked) && promoEditStatus !== 'ended';
  const payload = {
    name: $('promo-edit-name').value.trim(),
    subtitle: $('promo-edit-subtitle').value.trim(),
    description: $('promo-edit-desc').value.trim(),
    maxClaims: Number($('promo-edit-max-claims').value),
    trialDays: Number($('promo-edit-trial-days').value),
    aiCallsPerClaim: Number($('promo-edit-ai-calls').value),
    tokenBudget: Number($('promo-edit-token-budget').value),
    startsAt: $('promo-edit-starts-at').value ? new Date($('promo-edit-starts-at').value).getTime() : 0,
    endsAt: $('promo-edit-ends-at').value ? new Date($('promo-edit-ends-at').value).getTime() : 0,
    previewEnabled,
    previewInternalTesters: Boolean($('promo-edit-preview-internal')?.checked),
    previewBetaDeviceIds: [...promoPreviewSelectedBetaIds],
  };
  await api(promoEditTargetId ? ('pro/promos/' + encodeURIComponent(promoEditTargetId)) : 'pro/promos', {
    method: promoEditTargetId ? 'PATCH' : 'POST',
    body: JSON.stringify(payload),
  });
  $('pro-promo-editor-modal').close();
  showMessage(promoEditTargetId ? '已更新限免活动与预览配置' : '已创建限免活动（默认关闭草稿态，可按需开启预览或发布）');
  await loadProPromos();
});
`;
