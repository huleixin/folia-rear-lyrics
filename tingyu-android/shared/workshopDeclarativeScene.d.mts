// workshopDeclarativeScene.d.mts
export type SceneLayer=Readonly<{kind:'rings'|'bars'|'particles'|'marks';color:string;opacity:number;count:number;x:number;y:number;size:number;spread:number;motion:'still'|'orbit'|'wave'|'rise'|'pulse';speed:number;reactivity:number}>;
export type DeclarativeScene=Readonly<{renderer:'lyrics-scene-v1';color:string;accentColor:string;backgroundColor:string;shape:'circle'|'square'|'diamond';gradient:Readonly<{color:string;direction:'vertical'|'horizontal'|'diagonal'|'radial'}>;layers:readonly SceneLayer[]}>;
export function parseDeclarativeScene(value:unknown):DeclarativeScene|null;
