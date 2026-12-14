// @vitest-environment jsdom
import React, { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import DockStyleSetting from '@/components/modal/settings/DockStyleSetting';
import {compressConfig,decompressConfig} from '@/utils/appearanceCodec';
import { INTERFACE_DOCK_KEY, ISLAND_STYLE_KEY, readDockPreferences, islandStyles } from '@/services/interfaceAppearance';
import { useThemeSettingsStore } from '@/stores/useThemeSettingsStore';

// 归屿设置的持久化与双预览卡切换，和原生桥分开验证；原生侧由 GuiyuDockTest 覆盖。
describe('Guiyu dock style setting', () => {
    afterEach(() => {
        delete (window as unknown as { Capacitor?: unknown }).Capacitor;
        localStorage.removeItem(INTERFACE_DOCK_KEY);
        localStorage.removeItem(ISLAND_STYLE_KEY);
        localStorage.removeItem('dockLayout');
        useThemeSettingsStore.setState({islandStyle:'liquid_glass'});
        useThemeSettingsStore.setState({ dockStyle: 'island' });
    });

    it('migrates explicit styles without changing an independent layout', () => {
        for (const raw of ['classic', 'island', 'bad', 'guiyu']) {
            localStorage.setItem(INTERFACE_DOCK_KEY, raw);
            expect(readDockPreferences(localStorage)).toEqual({dockStyle:raw==='guiyu'?'guiyu':'island', islandStyle:'liquid_glass'});
        }
        for (const style of islandStyles) {
            localStorage.setItem(INTERFACE_DOCK_KEY,style);
            expect(readDockPreferences(localStorage,{dock:'guiyu'})).toEqual({dockStyle:'guiyu', islandStyle:style});
            expect(readDockPreferences(localStorage).dockStyle).toBe('island');
            expect(decompressConfig(compressConfig({islandStyle:style})).islandStyle).toBe(style);
        }
        localStorage.setItem('dockLayout','guiyu');
        localStorage.setItem(ISLAND_STYLE_KEY,'hyper_os');
        expect(readDockPreferences(localStorage)).toEqual({dockStyle:'guiyu', islandStyle:'hyper_os'});
    });

    it('renders two visual radio cards and persists a live switch', () => {
        (window as unknown as { Capacitor?: unknown }).Capacitor = {
            getPlatform: () => 'android',
        };
        useThemeSettingsStore.setState({ dockStyle: 'island' });
        const host = document.createElement('div');
        document.body.append(host);
        const root = createRoot(host);
        act(() => { root.render(h(DockStyleSetting)); });

        const radios = host.querySelectorAll<HTMLButtonElement>('.dock-style-choices:first-of-type [role="radio"]');
        expect(radios).toHaveLength(2);
        expect(radios[0].getAttribute('aria-checked')).toBe('true');
        expect(radios[1].getAttribute('aria-checked')).toBe('false');

        act(() => { radios[1].click(); });
        expect(useThemeSettingsStore.getState().dockStyle).toBe('guiyu');
        expect(localStorage.getItem(INTERFACE_DOCK_KEY)).toBe('guiyu');
        expect(radios[1].getAttribute('aria-checked')).toBe('true');
        const styles=host.querySelectorAll<HTMLButtonElement>('.floating-controls button');
        expect(styles).toHaveLength(3);
        act(()=>{styles[2].click();});
        expect(styles[2].getAttribute('aria-checked')).toBe('true');
        expect(readDockPreferences(localStorage)).toEqual({dockStyle:'guiyu',islandStyle:'harmony_os'});

        act(() => { radios[0].click(); });
        expect(useThemeSettingsStore.getState().dockStyle).toBe('island');
        expect(localStorage.getItem(INTERFACE_DOCK_KEY)).toBe('island');
        expect(styles[2].getAttribute('aria-checked')).toBe('true');
        act(() => { root.unmount(); });
        host.remove();
    });

    it('shows mobile miniature preview on phone and tablet rail+mini preview on tablet', () => {
        (window as unknown as { Capacitor?: unknown }).Capacitor = {
            getPlatform: () => 'android',
        };
        const setViewport = (w: number, h: number) => {
            Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });
            Object.defineProperty(window, 'innerHeight', { configurable: true, value: h });
            window.dispatchEvent(new Event('resize'));
        };
        setViewport(393, 852);
        const host = document.createElement('div');
        document.body.append(host);
        const root = createRoot(host);
        act(() => { root.render(h(DockStyleSetting)); });

        expect(host.querySelectorAll('[data-preview-mode="mobile"]')).toHaveLength(2);
        expect(host.querySelectorAll('[data-preview-mode="tablet"]')).toHaveLength(0);

        act(() => { setViewport(1280, 800); });
        expect(host.querySelectorAll('[data-preview-mode="tablet"]')).toHaveLength(2);
        expect(host.querySelectorAll('[data-preview-mode="mobile"]')).toHaveLength(0);
        expect(host.querySelectorAll('.dock-preview-tablet-rail')).toHaveLength(2);
        expect(host.querySelectorAll('.dock-preview-tablet-mini')).toHaveLength(2);
        expect(host.querySelectorAll('.dock-preview-tablet-streak')).toHaveLength(1);

        // Portrait / split-screen narrow layout switches back to compact preview matching rendered nav+mini
        act(() => { setViewport(800, 1280); });
        expect(host.querySelectorAll('[data-preview-mode="mobile"]')).toHaveLength(2);
        expect(host.querySelectorAll('[data-preview-mode="tablet"]')).toHaveLength(0);

        act(() => { root.unmount(); });
        host.remove();
    });
});
