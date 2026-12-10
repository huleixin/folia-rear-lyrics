import React, { useState } from 'react';
import OperationPanel, { type PanelActionHandler } from '../../../../components/shared/OperationPanel';
import { playlistActionBlocks, playlistPanelHeader } from '../../../../components/shared/playlistOperationMenu';
import type { ProviderCollection } from '../../../../types/onlineMusic';
import type { CollectionOrganization } from '../../../core/state/useLibraryOrganization';
import type { NativePanelBlock } from '../../../../types/nativePanels';
import { absolutePageImage } from '../../../../services/nativePages';
import { omni } from '../../../../services/onlineMusic/omni';

// src/library/suites/mobile/native/PlatformPlaylistManagePanel.tsx
// Local grouping never calls the remote provider. Only a confirmed group value leaves this panel.
export default function PlatformPlaylistManagePanel({ collection, current, groups, canCopy, onAction, onClose }: {
    collection: ProviderCollection;
    current?: CollectionOrganization;
    groups: string[];
    canCopy: boolean;
    onAction: PanelActionHandler;
    onClose: () => void;
}) {
    const [mode, setMode] = useState<'main' | 'groups' | 'new'>('main');
    const group = current?.group || '';
    const choices = [...new Set([...groups, group].filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const blocks: NativePanelBlock[] = mode === 'main' ? [
        { id: 'pin', kind: 'toggle', icon: 'pin', label: '置顶歌单', value: !!current?.pinned },
        ...playlistActionBlocks([
            { id: 'groups', label: '本地分组', hint: group || '未分组', icon: 'folder', disclosure: true },
            { id: 'first', label: '移到最前', icon: 'arrow-up' },
            { id: 'detail', label: '打开歌单与管理', icon: 'list-music', disclosure: true },
            ...(canCopy ? [{ id: 'owned-copy', label: '复制为我的歌单', icon: 'copy' }] : []),
        ]),
    ] : mode === 'groups' ? playlistActionBlocks([
        { id: 'main', label: '返回歌单操作', icon: 'chevron-left' },
        { id: 'ungroup', label: '未分组', hint: group ? '移出当前分组' : undefined, icon: 'folder-open', selected: !group },
        ...choices.map((name, index) => ({ id: 'group:' + index, label: name, icon: 'folder-open', selected: name === group })),
        { id: 'new', label: '新建分组', icon: 'plus', disclosure: true },
    ]) : [
        ...playlistActionBlocks([{ id: 'groups', label: '返回分组选择', icon: 'chevron-left' }]),
        { kind: 'input', id: 'save-group', label: '分组名称', value: '', placeholder: '输入分组名称', confirmLabel: '保存分组' },
    ];
    const save = (name: string) => {
        onAction('group', { text: name.trim().slice(0, 60) });
        setMode('main');
    };
    return <OperationPanel id="library-organization" panel={{
        ...playlistPanelHeader({ name: collection.name, cover: absolutePageImage(collection.coverUrl),
            count: collection.trackCount, source: omni.getProviderLabel(collection.providerId) }),
        ...(mode !== 'main' ? { title: mode === 'groups' ? '本地分组' : '新建分组', subtitle: collection.name } : {}),
        blocks,
    }} onClose={() => mode === 'main' ? onClose() : setMode('main')} onAction={(id, payload) => {
        if (id === 'main' || id === 'groups' || id === 'new') { setMode(id); return; }
        if (id === 'ungroup') { save(''); return; }
        if (id.startsWith('group:')) { const name = choices[Number(id.slice(6))]; if (name) save(name); return; }
        if (id === 'save-group') { if (payload?.text?.trim()) save(payload.text); return; }
        onAction(id, payload);
    }} />;
}
