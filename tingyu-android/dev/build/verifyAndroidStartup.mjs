import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {inspectLocalApk} from '../../tools/release-cli.mjs';

// A successful `am start` response alone is not a successful startup receipt.
const args=process.argv.slice(2),flag=k=>args[args.indexOf(k)+1];
if(!args.includes('--apk')||!args.includes('--serial'))throw Error('Use --apk <signed APK> --serial <test device>');
const serial=flag('--serial'),apk=path.resolve(flag('--apk'));
const adb=process.env.ANDROID_HOME?path.join(process.env.ANDROID_HOME,'platform-tools/adb.exe'):'C:/Users/DELL/AppData/Local/Android/Sdk/platform-tools/adb.exe';
const meta=inspectLocalApk(apk),receipt={...meta,serial,startedAt:new Date().toISOString(),samples:[],physicalRearScreenVerified:false};
const output=args.includes('--output')?path.resolve(flag('--output')):path.resolve('.release-work/android-startup.json');
function run(command,optional=false){const r=spawnSync(adb,['-s',serial,...command],{encoding:'utf8',timeout:60000});if(!optional&&(r.status!==0||r.error))throw Error('ADB startup check failed: '+command.slice(0,3).join(' '));return (r.stdout||'').trim();}
try{
    const installed=run(['install','-r',apk]);if(!installed.includes('Success'))throw Error('APK installation did not succeed');
    run(['shell','am','force-stop',meta.packageName]);
    run(['shell','am','start','-W','-n',meta.packageName+'/.MainActivity']);
    const began=Date.now();let first='';
    while(Date.now()-began<22000){
        const pid=run(['shell','pidof',meta.packageName],true);
        if(!/^\d+$/.test(pid)||first&&first!==pid)throw Error('Application exited or restarted during startup observation');
        first=pid;receipt.samples.push({elapsedMs:Date.now()-began,pid});
        await new Promise(resolve=>setTimeout(resolve,2500));
    }
    const fatal=run(['logcat','-d','--pid',first,'-s','AndroidRuntime:E'],true);
    if(/FATAL EXCEPTION|VerifyError/.test(fatal))throw Error('Fatal runtime exception during observed startup');
    const pkg=run(['shell','dumpsys','package',meta.packageName]);
    if(!pkg.includes('versionCode='+meta.versionCode+' '))throw Error('Installed versionCode differs from APK');
    receipt.ok=true;receipt.observedMs=Date.now()-began;
}catch(e){receipt.ok=false;receipt.reason=e.message;process.exitCode=1;}
fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(receipt,null,2));
console.log(JSON.stringify(receipt,null,2));
