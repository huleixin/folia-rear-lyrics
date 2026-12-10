import {it,expect} from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {settingsNavigationInventory} from '../../../dev/build/auditSettingsNavigation.mjs';
it('covers the declared settings routes and rejects independent raw Compose back consumers',()=>{
    const coverage=settingsNavigationInventory();
    expect(coverage.subviews).toContain('accounts');expect(coverage.subviews).toContain('lxSources');
    expect(coverage.native).toContain('entitlements');expect(coverage.rear).toContain('appearance-theme');
    const known=new Set(['lxSources','accounts','search','discovery','localMusicScan','appearance','general','playback','interaction','integration','storage','desktop','graphics','mods','lab','visualizer','themePark','lyricFilter','globalLyricOffset','developer']);
    expect(coverage.subviews.filter((s:string)=>!known.has(s))).toEqual([]);
    for(const source of coverage.sources){
        const text=fs.readFileSync(path.resolve(source),'utf8');
        expect(text,source).not.toContain('import androidx.activity.compose.BackHandler');
    }
    const committed=fs.readFileSync('android/app/src/main/java/io/github/huleixin/tingyu/chrome/CommittedBackHandler.kt','utf8');
    expect(committed.indexOf('progress.collect')).toBeLessThan(committed.indexOf('latest.value()'));
    const motion=fs.readFileSync('android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsRouteMotion.kt','utf8').split('internal fun SettingsBackHandler')[1];
    expect(motion).not.toContain('seek?.invoke');
});
