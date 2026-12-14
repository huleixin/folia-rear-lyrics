// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { Group, Row, Segmented } from '@/components/visualizer/StagePanelControls';
import { captureSettingsPageLayout } from '@/services/settingsPageLayout';
import type { NativeSettingsFlowNode } from '@/types/nativeSettingsDocument';
import type { PageActions } from '@/types/nativePages';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

it('projects three value choices as equal native segments and keeps live selection handlers', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const change = vi.fn();
    try {
        await act(async () => root.render(React.createElement(Group, { def: { id: 'colors', titleKey: '配色' } },
            React.createElement(Row, { label: '配色' }, React.createElement(Segmented, {
                value: 'mixed', options: [
                    { value: 'mixed', label: '混合' }, { value: 'vivid', label: '鲜艳' }, { value: 'theme', label: '主题' },
                ], onChange: change,
            }))
        )));
        expect(host.textContent?.match(/配色/g)).toHaveLength(1);
        const nodes: NativeSettingsFlowNode[] = [];
        const actions: PageActions = {};
        const layout = captureSettingsPageLayout(host, nodes, actions, [], false, null, () => true);
        const findSegment = (node: typeof layout): typeof layout | undefined => node.kind === 'segment'
            ? node : node.children?.map(findSegment).find(Boolean);
        const segment = findSegment(layout)!;
        expect(segment.children).toHaveLength(3);
        expect(segment.children?.every(node => node.style?.tone === 'choice')).toBe(true);
        const choices = [...host.querySelectorAll('button')];
        expect(choices).toHaveLength(3);
        expect(choices.every(button => button.classList.contains('whitespace-nowrap'))).toBe(true);
        expect(choices.every(button => button.classList.contains('flex-1'))).toBe(true);
        expect(nodes.filter(node => node.detail === '✓')).toHaveLength(1);
        await act(async () => host.querySelectorAll('button')[1].click());
        expect(change).toHaveBeenCalledWith('vivid');
    } finally {
        await act(async () => root.unmount());
        host.remove();
    }
});
