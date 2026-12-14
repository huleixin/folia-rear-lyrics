import {it,expect,vi} from 'vitest';
import {createNavigationHistoryJournal, type NavigationHistoryState} from '../../../src/hooks/navigationHistoryJournal';
import {mobileRouteCursor,currentRouteSource} from '../../../src/services/mobileRouteCursor';

it('uses the business journal once per committed pop, with no browser traversal',async()=>{
    const journal=createNavigationHistoryJournal('s');
    const cursor=mobileRouteCursor(journal), apply=vi.fn();
    const detach=cursor.attach(apply);
    const state=(appHistoryIndex:number):NavigationHistoryState=>({view:'home',appHistoryIndex,appHistorySession:'s'});
    try{
        for(const index of [0,1,2])cursor.source.replaceState(state(index),'');
        currentRouteSource().back();
        currentRouteSource().back();
        await Promise.resolve();
        expect(apply).toHaveBeenCalledExactlyOnceWith(state(1));
        currentRouteSource().back();
        currentRouteSource().replaceState(state(2),'');
        await Promise.resolve();
        expect(apply).toHaveBeenCalledTimes(1);
        expect(currentRouteSource().state).toEqual(state(2));
        currentRouteSource().go(-2);
    }finally{detach()}
    await Promise.resolve();
    expect(apply).toHaveBeenCalledTimes(1);
});
