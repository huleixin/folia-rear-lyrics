import {themeBridge} from './transport';

// AOD-only metadata adapter. Consume the already validated production delivery;
// never query, decode artwork or run a timer while the WebView is suspended.
let last='';
themeBridge.subscribe(data=>{
 if(!data)return; // enterAod suspends Web; keep the last matching metadata.
 const songId=String(data.songId||'');
 const title=String(data.config?.songTitle||'').slice(0,512);
 const artist=String(data.config?.songArtist||'').slice(0,512);
 const signature=JSON.stringify([songId,title,artist]);if(signature===last)return;
 const bridge=(window as any).maml;if(!bridge?.putString)return;
 try{
  bridge.putString('aodInfoSongId','');
  bridge.putString('aodInfoTitle',title);bridge.putString('aodInfoArtist',artist);
  bridge.putString('aodInfoSongId',songId);last=signature;
 }catch{} // Missing metadata must not interrupt playback or lyric delivery.
});
