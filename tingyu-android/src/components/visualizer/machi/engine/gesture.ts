/** The central camera viewport owns drags, while taps still reach the normal player.
 * Registered before OrbitControls; subthreshold deltas are withheld from the orbit.
 * This ownership wrapper never binds to the document, system edges, subtitles, or controls;
 * OrbitControls itself receives the claimed move/up at ownerDocument. */
export function installMachiGestureOwnership(element: HTMLElement, onLost?: () => void) {
    const points = new Map<number, {x:number;y:number}>();
    let dragging = false, suppressUntil = -1;
    const down = (event: PointerEvent) => {
        if (points.size === 0) {
            dragging = false;
            suppressUntil = -1;
        } else { dragging = true; }
        points.set(event.pointerId, {x:event.clientX,y:event.clientY});
        // A parent drag recognizer must not start a second gesture in this viewport.
        event.stopPropagation();
    };
    const move = (event: PointerEvent) => {
        const at = points.get(event.pointerId);
        if (!at) return;
        if (Math.hypot(event.clientX-at.x,event.clientY-at.y) >= 7) { dragging = true; }
        if (!dragging) { event.stopImmediatePropagation(); return; }
        // OrbitControls installs pointermove on ownerDocument after pointerdown.
        // A claimed drag must reach that listener; the parent's drag never started
        // (pointerdown stopped above). Block only the synthesized click later.
    };
    const end = (event: PointerEvent) => {
        if (!points.delete(event.pointerId)) return;
        // OrbitControls also releases its document listeners on the bubbling up event.
        if (dragging) suppressUntil = performance.now()+400;
        if (!points.size) dragging=false;
    };
    const lost = (event: PointerEvent) => {
        if (!points.has(event.pointerId)) return;
        end(event);
        points.clear();
        onLost?.();
    };
    const click = (event: MouseEvent) => {
        if (performance.now() > suppressUntil) return;
        event.preventDefault(); event.stopImmediatePropagation();
    };
    const cancel = () => { points.clear(); dragging=false; };
    element.addEventListener('pointerdown',down);
    element.addEventListener('pointermove',move);
    element.addEventListener('pointerup',end);
    element.addEventListener('pointercancel',lost);
    element.addEventListener('lostpointercapture',lost);
    element.addEventListener('click',click,true);
    return () => {
        cancel(); element.removeEventListener('pointerdown',down); element.removeEventListener('pointermove',move);
        element.removeEventListener('pointerup',end); element.removeEventListener('pointercancel',lost);
        element.removeEventListener('lostpointercapture',lost); element.removeEventListener('click',click,true);
    };
}
