import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export type StageProStyleTag = 'calm' | 'lyrical' | 'dynamic' | 'romantic' |
  'dreamy' | 'rhythmic' | 'minimal' | 'atmospheric';
export type StageProRules = { revision: number; styles: Record<string, StageProStyleTag[]> };
export type StageProSmartState = { enabled: boolean; rules: StageProRules | null; initial?: boolean };

type NativePackState = { smartEnabled: boolean };
const native = registerPlugin<{
  state(): Promise<NativePackState>;
  rules(): Promise<{ rules: StageProRules | null }>;
  addListener(event: 'packChanged', callback: (state: NativePackState) => void): Promise<PluginListenerHandle>;
}>('TingyuStageProPack');

export function subscribeStageProSmartState(listener: (state: StageProSmartState) => void): () => void {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    listener({ enabled: false, rules: null });
    return () => {};
  }
  let disposed = false;
  let generation = 0;
  let handle: PluginListenerHandle | undefined;
  const update = async (state: NativePackState, initial = false) => {
    const ticket = ++generation;
    if (!state.smartEnabled) {
      if (!disposed) listener({ enabled: false, rules: null });
      return;
    }
    const rules = await native.rules().then(result => result.rules, () => null);
    if (!disposed && ticket === generation) listener({ enabled: rules != null, rules, initial });
  };
  void native.addListener('packChanged', state => void update(state)).then(async subscription => {
    if (disposed) { await subscription.remove(); return; }
    handle = subscription;
    const ticket = generation;
    const state = await native.state();
    if (!disposed && generation === ticket) await update(state, true);
  }).catch(() => {
    if (!disposed && generation === 0) listener({ enabled: false, rules: null });
  });
  return () => { disposed = true; void handle?.remove(); };
}
