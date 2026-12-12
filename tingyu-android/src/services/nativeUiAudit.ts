// For explicit diagnostic builds only. Fail before the legacy renderer can commit.
export function assertNoOwnedWebUi(source:string, android:boolean) {
    if (android && import.meta.env.VITE_NATIVE_UI_AUDIT === '1') {
        throw new Error('[native-ui-audit] Blocked app-owned web UI at ' + source);
    }
}
