// src/utils/nativeStageCommit.ts
// React's shell may commit while its lazy player is still absent. Keep native home until both exist.
//
// 第 12 轮：极简播放页被 Compose 接管后，WebView 上的 `[data-player-surface-ready]` 随
// MinimalStage 卸载一起消失 —— 但播放面并没有消失，只是换了画笔。路由发布因此多带一个
// composeOwnsMinimal 事实：为 true 时不再等那个 WebView 专属属性，否则从设置页返回 stage
// 的路由更新会被这道门永远拦下（真机表现就是"进入设置后返回卡住"）。
export const canPublishNativeStage = (
    route: string,
    root: Element | null,
    composeOwnsMinimal = false,
): boolean => {
    if (route !== 'stage') return true;
    if (root?.getAttribute('data-folia-player-view') !== 'true') return false;
    return root.getAttribute('data-folia-player-presentation') !== 'minimal'
        || !!root.querySelector('[data-player-surface-ready="true"]')
        || composeOwnsMinimal;
};

// Only the player scene inside Suspense can complete this request. Preview WebViews
// own a separate document and never publish the player's settings visit.
let pending: {visit: object; done: (ok:boolean) => void; timeout: number} | undefined;
export function awaitPlayerScene(visit: object, done: (ok:boolean) => void) {
    if (pending?.visit === visit) return;
    cancelPlayerSceneWait();
    pending = {visit, done, timeout: window.setTimeout(() => playerSceneCommitted(visit, false), 5000)};
}
export function cancelPlayerSceneWait() {
    if (pending) window.clearTimeout(pending.timeout);
    pending = undefined;
}
export function playerSceneCommitted(visit: object, ok: boolean) {
    if (pending?.visit !== visit) return;
    const { done } = pending;
    cancelPlayerSceneWait();
    done(ok);
}

// Only a mini-player tap owns this one-shot renderer acknowledgement.
// Replacing or rejecting a request invalidates callbacks from the old scene.
let directRequest = 0;
export function beginDirectStage(request: number) { directRequest = request; }
export function currentDirectStage() { return directRequest; }
export function takeDirectStage(request: number) {
    if (!(request > 0) || request !== directRequest) return false;
    directRequest = 0;
    return true;
}
