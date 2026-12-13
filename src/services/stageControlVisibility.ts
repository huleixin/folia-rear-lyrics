// Stage visibility policy and migration of the existing Android preference.
export const STAGE_CONTROL_IDLE_MS = 5000;
export type StageControlMode = 'smart' | 'always';

/** One timer per stage session. Track identity and viewport size deliberately are not inputs. */
export class StageControlVisibility {
    private timer: ReturnType<typeof setTimeout> | undefined;
    private active = false;
    private mode: StageControlMode = 'smart';
    private playing = false;
    private failed = false;
    private hidden = false;
    private holds = new Set<string>();
    constructor(private publish: (hidden: boolean) => void) {}
    private cancel() { clearTimeout(this.timer); this.timer = undefined; }
    private show(hidden: boolean) {
        if (this.hidden === hidden) return;
        this.hidden = hidden; this.publish(hidden);
    }
    private pinned() { return this.mode === 'always' || !this.playing || this.failed || this.holds.size > 0; }
    private schedule() {
        this.cancel();
        if (!this.active || this.hidden || this.pinned()) return;
        this.timer = setTimeout(() => { this.timer = undefined; this.show(true); }, STAGE_CONTROL_IDLE_MS);
    }
    update(active: boolean, mode: StageControlMode, playing: boolean, failed: boolean) {
        const entered = active && !this.active;
        const changed = mode !== this.mode || playing !== this.playing || failed !== this.failed;
        this.active = active; this.mode = mode; this.playing = playing; this.failed = failed;
        if (!active) { this.cancel(); return; }
        if (entered || this.pinned()) this.show(false);
        if (entered || changed) this.schedule();
    }
    tap() {
        if (!this.active) return;
        this.cancel();
        this.show(this.pinned() ? false : !this.hidden);
        this.schedule();
    }
    interact() {
        if (!this.active) return;
        this.show(false); this.schedule();
    }
    hold(key: string, held: boolean) {
        if (held === this.holds.has(key)) return;
        if (held) this.holds.add(key); else this.holds.delete(key);
        if (!this.active) return;
        if (held) { this.cancel(); this.show(false); } else this.schedule();
    }
    dispose() { this.cancel(); this.active = false; this.holds.clear(); }
}

/** Preserve an explicit Android preference; leave desktop preferences untouched. */
export function readStageSmartPreference(storage: Pick<Storage, 'getItem' | 'setItem'>): boolean {
    const key = 'folia_android_immersive_mode';
    const existing = storage.getItem(key);
    if (existing === 'true' || existing === 'false') return existing === 'true';
    const legacyMode = storage.getItem('player_chrome_visibility_mode');
    const smart = legacyMode === 'always-visible' ? false
        : legacyMode === 'auto-hide' || legacyMode === 'always-hidden' ? true
        : storage.getItem('auto_hide_player_chrome') === 'false' ? false : true;
    storage.setItem(key, String(smart));
    return smart;
}
