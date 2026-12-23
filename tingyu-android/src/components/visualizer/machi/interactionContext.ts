import { createContext } from 'react';

/** Retained visual trees keep their old render callbacks for seamless native handoff.
 * Live input and sensor visibility must not be retained with the old frame. */
export const MachiInteractionContext = createContext(true);

export function machiFrontInteractionAllowed({view,settingsOpen,settingsSubview,playerPanel,external,covered=false,preparing=false}: {
    view:string; settingsOpen:boolean; settingsSubview:boolean;
    playerPanel:boolean; external:boolean; covered?:boolean; preparing?:boolean;
}) {
    return view==='player' && !settingsOpen && !settingsSubview && !playerPanel
        && !external && !covered && !preparing;
}
