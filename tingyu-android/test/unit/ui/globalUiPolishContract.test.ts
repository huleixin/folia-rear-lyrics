// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ConfirmDialog from '@/components/shared/ConfirmDialog';
import TextInputDialog from '@/components/shared/TextInputDialog';

const ROOT = resolve(__dirname, '../../..');

describe('Global UI polish & governance contract', () => {
    let root: Root;

    beforeEach(() => {
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        const host = document.createElement('div');
        document.body.append(host);
        root = createRoot(host);
    });

    afterEach(async () => {
        await act(async () => { root.unmount(); });
        document.body.replaceChildren();
        vi.unstubAllGlobals();
    });

    it('uses semantic CSS token styles on ConfirmDialog and TextInputDialog without hardcoded sky/zinc CTA overrides', async () => {
        await act(async () => {
            root.render(
                React.createElement(ConfirmDialog, {
                    isOpen: true,
                    title: '确认操作',
                    description: '说明',
                    confirmText: '执行',
                    onConfirm: vi.fn(),
                    onClose: vi.fn(),
                }),
            );
        });
        const confirmBtn = [...document.querySelectorAll('button')].find(b => b.textContent === '执行')!;
        expect(confirmBtn).toBeTruthy();
        expect(confirmBtn.getAttribute('style') || '').toContain('--if-button');
        expect(confirmBtn.className).not.toContain('bg-zinc-900');

        await act(async () => {
            root.render(
                React.createElement(TextInputDialog, {
                    isOpen: true,
                    title: '输入标题',
                    confirmLabel: '保存',
                    initialValue: 'test',
                    onConfirm: vi.fn(),
                    onClose: vi.fn(),
                }),
            );
        });
        const saveBtn = [...document.querySelectorAll('button')].find(b => b.textContent === '保存')!;
        expect(saveBtn).toBeTruthy();
        expect(saveBtn.getAttribute('style') || '').toContain('--if-button');
        expect(saveBtn.className).not.toContain('bg-sky-500');
    });

    it('avoids banned 550/650 font weights in shared Chrome UI and CSS', () => {
        const files = [
            'src/styles/interfaceAppearance.css',
            'android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativePageWidgets.kt',
            'android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeSearchPage.kt',
            'android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeDirectoryPage.kt',
            'android/app/src/main/java/io/github/huleixin/tingyu/chrome/MediaDetail.kt',
        ];
        for (const rel of files) {
            const text = readFileSync(resolve(ROOT, rel), 'utf8');
            expect(text, rel).not.toMatch(/FontWeight\((?:550|650)\)|font-weight:\s*(?:550|650)\b/);
        }
    });

    it('keeps ordinary routes on generated roles instead of local color literals', () => {
        const css = readFileSync(resolve(ROOT, 'src/styles/interfaceSemantic.css'), 'utf8');
        expect(css).not.toMatch(/#[\da-f]{3,8}\b|rgba?\(/i);
        const native = readFileSync(resolve(ROOT,
            'android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativePageColors.kt'), 'utf8');
        expect(native).not.toMatch(/Color\(0x[\da-f]+\)/i);
        const generated = readFileSync(resolve(ROOT, 'src/styles/interfaceThemes.generated.css'), 'utf8');
        for (const role of ['playback', 'favorite', 'audio', 'lyrics', 'trending', 'utility']) {
            for (const state of ['ink', 'surface', 'highlight', 'selected', 'pressed']) {
                expect(generated).toContain(`--ty-fn-${role}-${state}:`);
            }
        }
        expect(generated).toContain('--ty-ui-field-height: 48px');
        expect(generated).toContain('--ty-ui-sheet-radius: 22px');
    });

    it('documents the unified UI quality and shared-component rules across AGENTS.md and instruction files', () => {
        const projectAgents = readFileSync(resolve(ROOT, 'AGENTS.md'), 'utf8');
        const rootAgents = readFileSync(resolve(ROOT, '../AGENTS.md'), 'utf8');
        const claude = readFileSync(resolve(ROOT, 'CLAUDE.md'), 'utf8');
        const skill = readFileSync(resolve(ROOT, 'skills/android-page-ownership/SKILL.md'), 'utf8');

        expect(projectAgents).toContain('全局 UI 品质与公共组件规范');
        expect(projectAgents).toContain('DESIGN_SYSTEM.md');
        expect(rootAgents).toContain('全局 UI 品质与公共组件规范');
        expect(claude).toContain('DESIGN_SYSTEM.md');
        expect(skill).toContain('AGENTS.md');
    });

    it('keeps Design System 1.1 semantic color continuity in native ordinary pages', () => {
        const directory = readFileSync(resolve(ROOT,
            'android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeDirectoryPage.kt'), 'utf8');
        expect(directory).toContain('"local" -> palette.ordinary.function(PageFunctionColor.AUDIO)');
        expect(directory).toContain('palette.ordinary.function(PageFunctionColor.PLAYBACK).surface');

        const settings = readFileSync(resolve(ROOT,
            'android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeSettingsPage.kt'), 'utf8');
        expect(settings).toContain('semanticIconContainer: Boolean = false');
        expect(settings).toContain('RoundedCornerShape(8.dp)');
        expect(settings).toContain('semanticIconContainer = true');

        const localMusic = readFileSync(resolve(ROOT,
            'android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeLocalMusicPage.kt'), 'utf8');
        expect(localMusic).toContain('palette.ordinary.function(PageFunctionColor.AUDIO)');
        expect(localMusic).not.toMatch(/FontWeight\((?:550|650)\)/);
    });
});
