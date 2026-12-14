import OperationPanel from '../shared/OperationPanel';
import { PREHIDE_COMPOSE_CHROME } from '../../services/nativeChrome';
import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { usePerfCheckOverlayStore } from './perfCheckOverlayStore';
import { registerModalBack } from '../../services/modalBackStack';

// src/components/perfCheck/PerfCheckOverlay.tsx
// Lazy-loaded full-screen PerfCheck overlay so startup bundle size is unaffected until opened.

const PerfCheckApp = React.lazy(() => import('./PerfCheckApp'));
class PerfCheckBoundary extends React.Component<{ onClose: () => void; children: React.ReactNode }, { failed: boolean }> {
    state = { failed: false };
    static getDerivedStateFromError() { return { failed: true }; }
    render() {
        if(this.state.failed && PREHIDE_COMPOSE_CHROME)return <OperationPanel id="benchmark-failure"
            panel={{kind:'dialog',title:'检测环境加载失败，请重试。',blocks:[{kind:'actions',id:'exit',items:[{id:'close',label:'返回设置'}]}]}}
            onClose={this.props.onClose} onAction={this.props.onClose}/>;
        return this.state.failed ? (
            <div role="alert" className="flex h-full flex-col items-center justify-center gap-4 text-center text-sm text-white/85">
                <p>检测环境加载失败，请重试。</p>
                <button
                    type="button"
                    onClick={this.props.onClose}
                    className="min-h-[44px] rounded-xl border border-white/20 px-4 py-2 text-sm text-white transition hover:bg-white/10"
                >
                    返回设置
                </button>
            </div>
        ) : this.props.children;
    }
}

const PerfCheckOverlay: React.FC = () => {
    const open = usePerfCheckOverlayStore(state => state.open);
    const setOpen = usePerfCheckOverlayStore(state => state.setOpen);
    useEffect(() => {
        if (!open) return undefined;
        const close = () => setOpen(false);
        const unregister = registerModalBack(close);
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape' && !event.defaultPrevented) {
                event.preventDefault();
                event.stopImmediatePropagation();
                close();
            }
        };
        window.addEventListener('keydown', onKey, true);
        return () => {
            unregister();
            window.removeEventListener('keydown', onKey, true);
        };
    }, [open, setOpen]);
    if (!open) return null;
    return createPortal(
        <div
            data-native-perf-check="true"
            data-folia-keyboard-window="true"
            className="fixed inset-0 z-[10000] bg-neutral-950 text-white"
            style={{ padding: 'max(24px, env(safe-area-inset-top)) 20px max(24px, env(safe-area-inset-bottom))' }}
        >
            <PerfCheckBoundary onClose={() => setOpen(false)}>
                <React.Suspense
                    fallback={PREHIDE_COMPOSE_CHROME?<OperationPanel id="benchmark-progress"
                        panel={{title:'正在准备检测环境…',blocks:[]}} onClose={()=>setOpen(false)} onAction={()=>setOpen(false)}/>:(
                        <div role="status" className="flex h-full flex-col items-center justify-center gap-4 text-center text-sm text-white/85">
                            <p>正在准备检测环境…</p>
                            <button
                                type="button"
                                onClick={() => setOpen(false)}
                                className="min-h-[44px] rounded-xl border border-white/20 px-4 py-2 text-sm text-white transition hover:bg-white/10"
                            >
                                取消检测
                            </button>
                        </div>
                    )}
                >
                    <PerfCheckApp embedded onClose={() => setOpen(false)} />
                </React.Suspense>
            </PerfCheckBoundary>
        </div>,
        document.body,
    );
};

export default PerfCheckOverlay;
