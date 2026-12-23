/** Editor draw fence belongs to the renderer actually mounted, not its persisted fallback. */
export function hasDrawableEditorStage(
    node: HTMLElement,
    fallbackMode: string,
    workshop: {id:string;versionCode:number}|null,
):boolean {
    if (!node.clientWidth || !node.clientHeight || !node.childElementCount) return false;
    if (workshop) return Array.from(node.querySelectorAll<HTMLCanvasElement>('canvas[data-workshop-stage][data-workshop-version]')).some(surface =>
        surface.dataset.workshopStage === workshop.id && surface.dataset.workshopVersion === String(workshop.versionCode) &&
        surface.dataset.workshopLine !== undefined && surface.width > 0 && surface.height > 0 && surface.clientWidth > 0 && surface.clientHeight > 0);
    // Built-in Hanabi retains the original asynchronous Pixi mount check.
    return fallbackMode !== 'hanabi' || !!node.querySelector('.z-10 > canvas');
}
