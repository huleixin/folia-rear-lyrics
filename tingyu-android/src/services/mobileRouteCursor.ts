import type { NavigationHistoryJournal, NavigationHistoryState } from '../hooks/navigationHistoryJournal';

// Android decides the action. Use the existing journal for opaque business snapshots.
// No browser entries, popstate, URL rewrites or parallel copy of collection descriptors.
type Destination = Pick<History, 'state'|'back'|'go'|'replaceState'|'pushState'>;
let attached: Destination | undefined;

export function currentRouteSource(): Destination {
    return attached ?? window.history;
}

export function mobileRouteCursor(journal: NavigationHistoryJournal) {
    let state: NavigationHistoryState | null = null;
    let apply: ((next:NavigationHistoryState)=>void) | undefined;
    let pending: NavigationHistoryState | undefined;
    function write(next:NavigationHistoryState) {
        pending=undefined;
        state=next;
    }
    function go(delta=-1) {
        if (!state || pending || delta>=0 || !Number.isInteger(delta)) return;
        const parent=journal.get(state.appHistoryIndex+delta);
        if (!parent || parent.appHistorySession!==state.appHistorySession) return;
        pending=parent;
        const origin=state;
        // Let the current action finish, including its beforeBack hooks. Reject stale requests.
        queueMicrotask(()=>{
            if (state!==origin || pending!==parent) return;
            pending=undefined;
            if (!apply) return;
            state=parent;
            apply(parent);
        });
    }
    const source:Destination={
        get state(){return state;}, back:()=>go(-1), go,
        pushState:write,
        replaceState(next:NavigationHistoryState){
            write(next);
            journal.record(next,'replace');
        },
    };
    return {source,attach(restore:(next:NavigationHistoryState)=>void){
        apply=restore;
        attached=source;
        return ()=>{
            if (attached===source) attached=undefined;
            apply=undefined;
            pending=undefined;
        };
    }};
}
