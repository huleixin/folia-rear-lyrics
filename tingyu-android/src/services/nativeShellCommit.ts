// src/services/nativeShellCommit.ts
// A navigation action updates several stores. Publish their final state once, and
// flush it before page/control packets so those packets carry the matching route token.
let publisher:(()=>void)|undefined,pending=false;
export function setNativeShellPublisher(value:()=>void){publisher=value}
let primaryDepth = 0;
let primaryRequest: number | undefined;
export function currentPrimaryRequest() { return primaryRequest; }
export function inPrimaryNavigation() { return primaryDepth > 0; }

// Explicit tab actions synchronously update settings, search, history and the library.
// A nested layout effect or closeSettings must not publish the uncovered source.
export function commitPrimaryNavigation(change: () => void, request?: number) {
    if (!primaryDepth) primaryRequest = request;
    primaryDepth++;
    try {
        change();
    } finally {
        primaryDepth--;
        if (!primaryDepth) {
            try { flushNativeShellRoute(); }
            finally { primaryRequest = undefined; }
        }
    }
}
export function flushNativeShellRoute() {
    if (inPrimaryNavigation()) { pending = true; return; }
    pending = false;
    publisher?.();
}
export function scheduleNativeShellRoute(){if(pending)return;pending=true;queueMicrotask(()=>{if(pending)flushNativeShellRoute()})}

/** Same-destination presentation updates only drain a route that actually changed. */
export function flushPendingNativeShellRoute(){if(pending)flushNativeShellRoute()}
