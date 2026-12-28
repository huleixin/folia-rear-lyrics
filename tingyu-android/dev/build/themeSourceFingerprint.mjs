import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';

export const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
// Runtime contracts live outside src and must participate in identical renderer identities.
export const themeSharedSourceInputs=Object.freeze([
 'shared/workshopSecondBatch.mjs','shared/workshopSecondBatch.d.mts',
 'shared/workshopThirdBatch.mjs','shared/workshopThirdBatch.d.mts','shared/workshopFourthBatch.mjs',
 'shared/workshopDeclarativeScene.mjs','shared/workshopDeclarativeScene.d.mts',
]);
export async function themeSourceFingerprint(){
 const hash=crypto.createHash('sha256');
 async function visit(relative){
  const absolute=path.join(root,relative),stat=await fs.stat(absolute);
  if(stat.isDirectory()){
   for(const name of (await fs.readdir(absolute)).sort()){
    if(['dist','generated','upstream','.vite-all-cache','.vite-cache'].includes(name))continue;
    await visit(relative+'/'+name);
   }
  }else if(!/\.(test|spec)\./.test(relative))hash.update(relative+'\0').update(await fs.readFile(absolute));
 }
 for(const relative of ['src','theme-stage',...themeSharedSourceInputs,'public/licenses/workshop','android/app/src/main/assets/standby','package-lock.json','dev/build/buildThemeStage.mjs','dev/build/buildThemePackage.mjs','dev/build/packageThemeStage.py','dev/build/themeSourceFingerprint.mjs'])await visit(relative);
 return hash.digest('hex');
}
