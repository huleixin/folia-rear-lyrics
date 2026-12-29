import {protectedWorkerModules} from './test-bundle.mjs';
import {test} from 'node:test';import assert from 'node:assert/strict';import {generateKeyPairSync,verify,randomBytes} from 'node:crypto';import {createRequire} from 'node:module';import {readFileSync} from 'node:fs';import {signed,hash} from './security.mjs';import {SHARED_V4_RESOURCES} from './preview-v4.mjs';import {verifyBetaProof,publicThemeNote,themeVersionFor} from './worker.mjs';
const require=createRequire(import.meta.url),{Miniflare,convertV4MiniflareOptions}=require('miniflare');const signer=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),admin=randomBytes(32).toString('hex'),secret=randomBytes(32).toString('hex'),origin='https://workshop-beta-test.invalid',P='/api/stage-workshop/private_beta',rid='rel-private_beta-2.0.29-588',apk='a'.repeat(64),dev='b'.repeat(64);
const files=['worker.mjs','updateProtocol.mjs','security.mjs','stage-workshop-format.mjs'];
test('real local isolated theme auth/import/integrity/source-only receipt after revocation',async()=>{const mf=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',port:0,modules:protectedWorkerModules,compatibilityDate:'2025-01-01',d1Databases:['WORKSHOP_DB'],r2Buckets:['WORKSHOP_BUCKET'],bindings:{WORKSHOP_ORIGIN:origin,WORKSHOP_ADMIN_SECRET:admin,WORKSHOP_GRANT_SECRET:secret,WORKSHOP_SIGNING_PKCS8:signer.privateKey.export({type:'pkcs8',format:'der'}).toString('base64'),WORKSHOP_MIN_HOST_CODE:'585'}}));try{const db=await mf.getD1Database('WORKSHOP_DB');for(const name of ['schema.sql','schema-preview.sql','schema-preview-permit.sql','schema-theme.sql'])for(const q of readFileSync(new URL(name,import.meta.url),'utf8').split(';'))if(q.trim())await db.prepare(q.trim()).run();const f=(p,i)=>mf.dispatchFetch(origin+P+p,i),grant=async(over={})=>({Authorization:'Bearer '+await signed({kind:'workshop_beta_grant_v1',releaseId:rid,apkSha256:apk,versionCode:588,deviceHash:dev,exp:Date.now()+120000,...over},secret)}),g=await grant(),bad=await grant({releaseId:'rel-private_beta-other'}),expired=await grant({exp:Date.now()-1000}),wrong=await grant({kind:'workshop_source_receipt_v1'});const z=Buffer.concat([Buffer.from([80,75,3,4]),Buffer.alloc(1500,7)]),sz=Buffer.concat([Buffer.from([80,75,3,4]),Buffer.alloc(1024,8)]),zh=await hash(z),sh=await hash(sz),headers={Authorization:'Bearer '+admin,'Content-Type':'application/zip','X-Release-ID':rid,'X-Apk-SHA256':apk,'X-Theme-SHA256':zh,'X-Theme-Version':'1.2.26','X-Theme-Build-ID':'tingyu-theme-1.2.26-123456789abc-maml','X-Theme-Min-Version-Code':'588','X-Theme-Changelog-B64':Buffer.from('主题模式新增调谐；支持已下载且可用的换景、像素旅途、月落星阶、甜甜歌词。旧版主题保留兼容；实体背屏待验证。\r\n').toString('base64'),'Content-Length':String(z.length)};
assert.equal((await f('/theme/catalog')).status,403);assert.equal((await f('/theme/catalog',{headers:g})).status,403);assert.equal((await f('/theme/catalog',{headers:expired})).status,403);assert.equal((await f('/theme/catalog',{headers:wrong})).status,403);assert.equal((await f('/admin/theme/package',{method:'PUT',headers:{...headers,Authorization:g.Authorization},body:z})).status,403);assert.equal((await f('/admin/theme/package',{method:'PUT',headers:{...headers,'X-Theme-Version':'1.2.27'},body:z})).status,400);assert.equal((await f('/admin/theme/package',{method:'PUT',headers:{...headers,'X-Theme-Changelog-B64':Buffer.from('embedded\u0000control').toString('base64')},body:z})).status,400);assert.equal((await f('/admin/theme/package',{method:'PUT',headers:{...headers,'X-Theme-SHA256':'f'.repeat(64)},body:z})).status,400);assert.equal((await f('/admin/theme/package',{method:'PUT',headers,body:z})).status,200);const newNote=(await db.prepare('SELECT changelog FROM theme_packages').first()).changelog;assert.ok(!newNote.endsWith('\r\n'));/* simulate actual pre-fix immutable row; publication must normalize only signed presentation */await db.prepare('UPDATE theme_packages SET changelog=? WHERE release_id=?').bind(newNote+'\r\n',rid).run();assert.equal((await f('/admin/theme/package',{method:'PUT',headers,body:z})).status,200);
await db.prepare('UPDATE catalogue_state SET enabled=1,release_id=?,apk_sha256=? WHERE id=1').bind(rid,apk).run();assert.equal((await f('/theme/catalog',{headers:g})).status,404);const srcHeaders={...headers,'X-Source-SHA256':sh,'Content-Length':String(sz.length)};assert.equal((await f('/admin/theme/source',{method:'PUT',headers:srcHeaders,body:sz})).status,200);assert.equal((await f('/admin/theme/package',{method:'PUT',headers:{...headers,'X-Theme-Min-Version-Code':'587'},body:z})).status,400);assert.equal((await f('/theme/catalog',{headers:bad})).status,403);const cr=await f('/theme/catalog',{headers:g});assert.equal(cr.status,200);const e=await cr.json(),b=Buffer.from(e.payload,'base64');assert.ok(verify('sha256',b,signer.publicKey,Buffer.from(e.signature,'base64')));const m=JSON.parse(b);assert.equal(m.sha256,zh);assert.equal(m.sourceSha256,sh);assert.equal(m.releaseId,rid);assert.equal(m.apkSha256,apk);assert.equal(m.minVersionCode,588);assert.equal(m.channel,'private_beta');assert.equal(m.changelog,'主题模式新增调谐；支持已下载且可用的换景、像素旅途、月落星阶、甜甜歌词。旧版主题保留兼容；实体背屏待验证。');assert.ok(!/[\u0000-\u001f\u007f]/.test(m.changelog));const stored=await db.prepare('SELECT changelog FROM theme_packages').first();assert.ok(stored.changelog.endsWith('\r\n')); assert.equal(m.downloadUrl,origin+P+'/theme/package/1.2.26');assert.equal((await f('/theme/package/1.2.26')).status,403);assert.equal((await f('/theme/package/1.2.25',{headers:g})).status,404);assert.equal(await hash(new Uint8Array(await(await f('/theme/package/1.2.26',{headers:g})).arrayBuffer())),zh);
const path='/theme/source?releaseId='+rid+'&apkSha256='+apk+'&themeSha256='+zh;assert.equal((await f(path)).status,403);assert.equal((await f(path,{headers:bad})).status,403);assert.equal((await f(path+'&extra=1',{headers:g})).status,403);const head=await f(path,{method:'HEAD',headers:g});assert.equal(head.status,200);assert.equal(head.headers.get('X-Source-SHA256'),sh);const receipt={Authorization:'Bearer '+head.headers.get('X-Beta-Theme-Source-Receipt')};await db.prepare('UPDATE catalogue_state SET enabled=0 WHERE id=1').run();assert.equal((await f('/theme/catalog',{headers:g})).status,403);assert.equal((await f(path,{headers:g})).status,403);const bucket=await mf.getR2Bucket('WORKSHOP_BUCKET');await bucket.delete(`themes/${rid}/${apk}/${zh}.zip`);const src=await f(path,{headers:receipt});assert.equal(src.status,200);assert.equal(await hash(new Uint8Array(await src.arrayBuffer())),sh);assert.equal((await f('/theme/catalog',{headers:receipt})).status,403);assert.equal((await f('/catalog',{headers:receipt})).status,403);assert.equal((await f(path.replace(zh,'c'.repeat(64)),{headers:receipt})).status,404);
 // The new finite ABI uses separate immutable release+APK rows, not a migration.
 const rid2='rel-private_beta-2.0.31-590',apk2='c'.repeat(64),g2=await grant({releaseId:rid2,apkSha256:apk2,versionCode:590}),oldHost=await grant({releaseId:rid2,apkSha256:apk2,versionCode:589}),z2=Buffer.concat([Buffer.from([80,75,3,4]),Buffer.alloc(1700,9)]),sz2=Buffer.concat([Buffer.from([80,75,3,4]),Buffer.alloc(1200,10)]),zh2=await hash(z2),sh2=await hash(sz2);
 const headers2={...headers,'X-Release-ID':rid2,'X-Apk-SHA256':apk2,'X-Theme-SHA256':zh2,'X-Theme-Version':'1.2.27','X-Theme-Build-ID':'tingyu-theme-1.2.27-0123456789ab-maml','X-Theme-Min-Version-Code':'590','Content-Length':String(z2.length)};
 for(const invalid of [{'X-Theme-Min-Version-Code':'588'},{'X-Theme-Version':'1.2.26'},{'X-Theme-Version':'1.2.28'},{'X-Theme-Build-ID':'tingyu-theme-1.2.26-0123456789ab-maml'}])assert.equal((await f('/admin/theme/package',{method:'PUT',headers:{...headers2,...invalid},body:z2})).status,400);
 assert.equal((await f('/admin/theme/package',{method:'PUT',headers:headers2,body:z2})).status,200);assert.equal((await f('/admin/theme/source',{method:'PUT',headers:{...headers2,'X-Source-SHA256':sh2,'Content-Length':String(sz2.length)},body:sz2})).status,200);
 await db.prepare('UPDATE catalogue_state SET enabled=1,release_id=?,apk_sha256=? WHERE id=1').bind(rid2,apk2).run();assert.equal((await f('/theme/catalog',{headers:g})).status,403);assert.equal((await f('/theme/catalog',{headers:oldHost})).status,404);
 const c2=await f('/theme/catalog',{headers:g2});assert.equal(c2.status,200);const e2=await c2.json(),b2=Buffer.from(e2.payload,'base64');assert.ok(verify('sha256',b2,signer.publicKey,Buffer.from(e2.signature,'base64')));const m2=JSON.parse(b2);assert.equal(m2.themeVersion,'1.2.27');assert.equal(m2.minVersionCode,590);assert.equal(m2.releaseId,rid2);assert.equal(m2.apkSha256,apk2);assert.equal(m2.sha256,zh2);assert.equal(m2.sourceSha256,sh2);assert.equal(m2.downloadUrl,origin+P+'/theme/package/1.2.27');
 assert.equal((await f('/theme/package/1.2.26',{headers:g2})).status,404);assert.equal((await f('/theme/package/1.2.28',{headers:g2})).status,404);assert.equal((await f('/theme/package/1.2.27')).status,403);assert.equal(await hash(new Uint8Array(await(await f('/theme/package/1.2.27',{headers:g2})).arrayBuffer())),zh2);
 const path2='/theme/source?releaseId='+rid2+'&apkSha256='+apk2+'&themeSha256='+zh2;const h2=await f(path2,{method:'HEAD',headers:g2});assert.equal(h2.status,200);const receipt2={Authorization:'Bearer '+h2.headers.get('X-Beta-Theme-Source-Receipt')};assert.equal((await f('/theme/catalog',{headers:receipt2})).status,403);assert.equal((await f('/theme/package/1.2.27',{headers:receipt2})).status,403);assert.equal((await f(path2,{headers:receipt})).status,403);

 const rid3='rel-private_beta-2.0.38-597',apk3='d'.repeat(64),g3=await grant({releaseId:rid3,apkSha256:apk3,versionCode:597}),g3old=await grant({releaseId:rid3,apkSha256:apk3,versionCode:594});
 const z3=readFileSync('D:/tingyu/releases/theme-visual-1.2.28/tingyu-theme-1.2.28.zip'),sz3=Buffer.concat([Buffer.from([80,75,3,4]),Buffer.alloc(1300,12)]),zh3=await hash(z3),sh3=await hash(sz3);
 const headers3={...headers,'X-Release-ID':rid3,'X-Apk-SHA256':apk3,'X-Theme-SHA256':zh3,'X-Theme-Version':'1.2.28','X-Theme-Build-ID':'tingyu-theme-1.2.28-5adfccaca8bd-maml','X-Theme-Min-Version-Code':'595','Content-Length':String(z3.length)};
 const invalidBody=Buffer.concat([Buffer.from([80,75,3,4]),Buffer.alloc(1400,11)]),invalidHash=await hash(invalidBody);
 for(const invalid of [{'X-Theme-Min-Version-Code':'591'},{'X-Theme-Min-Version-Code':'594'},{'X-Theme-Version':'1.2.27'},{'X-Theme-Version':'1.2.29'},{'X-Theme-SHA256':'e'.repeat(64)},{'X-Theme-Build-ID':'tingyu-theme-1.2.27-0123456789ab-maml'}])assert.equal((await f('/admin/theme/package',{method:'PUT',headers:{...headers3,'X-Theme-SHA256':invalidHash,'Content-Length':String(invalidBody.length),...invalid},body:invalidBody})).status,400);
 const undersize=Buffer.alloc(999);assert.equal((await f('/admin/theme/package',{method:'PUT',headers:{...headers3,'Content-Length':String(undersize.length)},body:undersize})).status,400);assert.equal(z3.length,10742459);assert.equal(zh3,'2d1413de8378cdb33b09ef00838e1a20805a9214e8adede5074e7fffcb9eac19');assert.equal((await f('/admin/theme/package',{method:'PUT',headers:headers3,body:z3})).status,200);assert.equal((await f('/admin/theme/source',{method:'PUT',headers:{...headers3,'X-Source-SHA256':sh3,'Content-Length':String(sz3.length)},body:sz3})).status,200);
 await db.prepare('UPDATE catalogue_state SET release_id=?,apk_sha256=? WHERE id=1').bind(rid3,apk3).run();
 assert.equal((await f('/theme/catalog',{headers:g2})).status,403);assert.equal((await f('/theme/catalog',{headers:g3old})).status,404);
 const c3=await f('/theme/catalog',{headers:g3});assert.equal(c3.status,200);const e3=await c3.json(),b3=Buffer.from(e3.payload,'base64');assert.ok(verify('sha256',b3,signer.publicKey,Buffer.from(e3.signature,'base64')));const m3=JSON.parse(b3);assert.equal(m3.themeVersion,'1.2.28');assert.equal(m3.minVersionCode,595);assert.equal(m3.themeBuildId,'tingyu-theme-1.2.28-5adfccaca8bd-maml');assert.equal(m3.releaseId,rid3);assert.equal(m3.apkSha256,apk3);assert.equal(m3.sha256,zh3);assert.equal(m3.sourceSha256,sh3);assert.equal(m3.downloadUrl,origin+P+'/theme/package/1.2.28');
 assert.equal((await f('/theme/package/1.2.27',{headers:g3})).status,404);assert.equal((await f('/theme/package/1.2.26',{headers:g3})).status,404);assert.equal((await f('/theme/package/1.2.29',{headers:g3})).status,404);assert.equal((await f('/theme/package/1.2.28')).status,403);assert.equal(await hash(new Uint8Array(await(await f('/theme/package/1.2.28',{headers:g3})).arrayBuffer())),zh3);
 const path3='/theme/source?releaseId='+rid3+'&apkSha256='+apk3+'&themeSha256='+zh3;const h3=await f(path3,{method:'HEAD',headers:g3});assert.equal(h3.status,200);const receipt3={Authorization:'Bearer '+h3.headers.get('X-Beta-Theme-Source-Receipt')};assert.equal((await f('/theme/catalog',{headers:receipt3})).status,403);assert.equal((await f('/theme/package/1.2.28',{headers:receipt3})).status,403);assert.equal((await f(path3,{headers:receipt2})).status,403);

 const rid4='rel-private_beta-2.0.42-601',apk4='e'.repeat(64),g4=await grant({releaseId:rid4,apkSha256:apk4,versionCode:601}),g4old=await grant({releaseId:rid4,apkSha256:apk4,versionCode:600});
 const z4=readFileSync('D:/tingyu/releases/theme-visual-1.2.29/tingyu-theme-1.2.29.zip'),sz4=readFileSync('D:/tingyu/tmp/workshop-second-batch-601/final-theme/tingyu-theme-1.2.29-corresponding-source-verified.zip'),zh4=await hash(z4),sh4=await hash(sz4);
 const h4={...headers,'X-Release-ID':rid4,'X-Apk-SHA256':apk4,'X-Theme-SHA256':zh4,'X-Theme-Version':'1.2.29','X-Theme-Build-ID':'tingyu-theme-1.2.29-8ca66410523f-maml','X-Theme-Min-Version-Code':'601','Content-Length':String(z4.length)};
 assert.equal(zh4,'8cf7f7d404fd97ffa62410cd6a06c494b6b4a3f4f80a2da71db8a09c0713d3f1');
 assert.equal((await f('/admin/theme/package',{method:'PUT',headers:{...h4,'X-Theme-Min-Version-Code':'600','Content-Length':String(z.length)},body:z})).status,400);
 assert.equal((await f('/admin/theme/package',{method:'PUT',headers:h4,body:z4})).status,200);
 assert.equal((await f('/theme/catalog',{headers:g3})).status,200); // previous activation untouched by staging
 await db.prepare('UPDATE catalogue_state SET release_id=?,apk_sha256=? WHERE id=1').bind(rid4,apk4).run();
 assert.equal((await f('/theme/catalog',{headers:g4})).status,404); // no source yet
 assert.equal((await f('/admin/theme/source',{method:'PUT',headers:{...h4,'X-Source-SHA256':sh4,'Content-Length':String(sz4.length)},body:sz4})).status,200);
 assert.equal((await f('/theme/catalog',{headers:g3})).status,403);
 assert.equal((await f('/theme/catalog',{headers:g4old})).status,404);
 const cat4=await f('/theme/catalog',{headers:g4});assert.equal(cat4.status,200);const ev4=await cat4.json(),raw4=Buffer.from(ev4.payload,'base64');assert.ok(verify('sha256',raw4,signer.publicKey,Buffer.from(ev4.signature,'base64')));const m4=JSON.parse(raw4);
 assert.equal(m4.themeVersion,'1.2.29');assert.equal(m4.minVersionCode,601);assert.equal(m4.apkSha256,apk4);assert.equal(m4.sha256,zh4);assert.equal(m4.sourceSha256,sh4);assert.equal(m4.downloadUrl,origin+P+'/theme/package/1.2.29');
 assert.equal((await f('/theme/package/1.2.29')).status,403);assert.equal((await f('/theme/package/1.2.28',{headers:g4})).status,404);assert.equal(await hash(new Uint8Array(await(await f('/theme/package/1.2.29',{headers:g4})).arrayBuffer())),zh4);
 const path4='/theme/source?releaseId='+rid4+'&apkSha256='+apk4+'&themeSha256='+zh4;const hr4=await f(path4,{method:'HEAD',headers:g4});assert.equal(hr4.status,200);const receipt4={Authorization:'Bearer '+hr4.headers.get('X-Beta-Theme-Source-Receipt')};
 assert.equal((await f('/theme/catalog',{headers:receipt4})).status,403);assert.equal((await f('/theme/package/1.2.29',{headers:receipt4})).status,403);
 const rid5='rel-private_beta-2.0.43-602',apk5='f'.repeat(64),g5=await grant({releaseId:rid5,apkSha256:apk5,versionCode:602}),old5=await grant({releaseId:rid5,apkSha256:apk5,versionCode:601}),wrongApk5=await grant({releaseId:rid5,apkSha256:'8'.repeat(64),versionCode:602});
 const z5=readFileSync('D:/tingyu/releases/theme-visual-1.2.30/tingyu-theme-1.2.30.zip'),sz5=readFileSync('D:/tingyu/tmp/workshop-fidelity-602/final-theme/tingyu-theme-1.2.30-corresponding-source-verified-r4.zip'),zh5=await hash(z5),sh5=await hash(sz5);
 assert.equal(z5.length,10877721);assert.equal(zh5,'5edda2020a96d8d58c019d66087cfb73670114ef6fc7ba1023c2fd26a3e26560');assert.equal(sz5.length,12346638);assert.equal(sh5,'03818416a1bcca597312e679a2e8a5f6bf07ddb10d39e4bd23066ab2fcc08762');
 const headers5={...headers,'X-Release-ID':rid5,'X-Apk-SHA256':apk5,'X-Theme-SHA256':zh5,'X-Theme-Version':'1.2.30','X-Theme-Build-ID':'tingyu-theme-1.2.30-9dc57dfc6881-maml','X-Theme-Min-Version-Code':'602','Content-Length':String(z5.length)};
 const source5={...headers5,'X-Source-SHA256':sh5,'Content-Length':String(sz5.length)};
 assert.equal((await f('/admin/theme/source',{method:'PUT',headers:{...source5,'Content-Length':String(sz.length)},body:sz})).status,409);
 for(const invalid of [{'X-Theme-Min-Version-Code':'601'},{'X-Theme-Version':'1.2.29'},{'X-Theme-Build-ID':'tingyu-theme-1.2.30-0123456789ab-maml'},{'X-Theme-Build-ID':'tingyu-theme-1.2.30-c0ef0117234e-maml'}])assert.equal((await f('/admin/theme/package',{method:'PUT',headers:{...headers5,'Content-Length':String(z.length),...invalid},body:z})).status,400);
 assert.equal((await f('/admin/theme/package',{method:'PUT',headers:headers5,body:z5})).status,200);
 assert.equal((await f('/theme/catalog',{headers:g4})).status,200); // staging must not change old current release
 assert.equal((await f('/theme/catalog',{headers:g5})).status,403);
 assert.equal((await f('/admin/theme/source',{method:'PUT',headers:{...source5,'X-Theme-SHA256':zh4,'Content-Length':String(sz.length)},body:sz})).status,409);
 assert.equal((await f('/admin/theme/source',{method:'PUT',headers:source5,body:sz5})).status,200);
 await db.prepare('UPDATE catalogue_state SET release_id=?,apk_sha256=? WHERE id=1').bind(rid5,apk5).run();
 assert.equal((await f('/theme/catalog',{headers:g4})).status,403);assert.equal((await f('/theme/catalog',{headers:g5})).status,200);assert.equal((await f('/theme/catalog',{headers:old5})).status,404);assert.equal((await f('/theme/catalog',{headers:wrongApk5})).status,403);
 const cat5=await f('/theme/catalog',{headers:g5}),e5=await cat5.json(),b5=Buffer.from(e5.payload,'base64');assert.ok(verify('sha256',b5,signer.publicKey,Buffer.from(e5.signature,'base64')));const m5=JSON.parse(b5);
 assert.equal(m5.themeVersion,'1.2.30');assert.equal(m5.themeBuildId,'tingyu-theme-1.2.30-9dc57dfc6881-maml');assert.equal(m5.minVersionCode,602);assert.equal(m5.releaseId,rid5);assert.equal(m5.apkSha256,apk5);assert.equal(m5.sha256,zh5);assert.equal(m5.sourceSha256,sh5);assert.equal(m5.downloadUrl,origin+P+'/theme/package/1.2.30');
 assert.equal((await f('/theme/package/1.2.30')).status,403);assert.equal((await f('/theme/package/1.2.29',{headers:g5})).status,404);assert.equal(await hash(new Uint8Array(await(await f('/theme/package/1.2.30',{headers:g5})).arrayBuffer())),zh5);
 const path5='/theme/source?releaseId='+rid5+'&apkSha256='+apk5+'&themeSha256='+zh5;const head5=await f(path5,{method:'HEAD',headers:g5});assert.equal(head5.status,200);assert.equal(head5.headers.get('X-Source-SHA256'),sh5);const receipt5={Authorization:'Bearer '+head5.headers.get('X-Beta-Theme-Source-Receipt')};assert.equal((await f(path5,{headers:receipt4})).status,403);assert.equal((await f('/theme/catalog',{headers:receipt5})).status,403);assert.equal((await f('/theme/package/1.2.30',{headers:receipt5})).status,403);
 // Rollback to previous release without touching old rows. Existing .29 users
 // regain downloads, and both source-only receipts remain independently usable.
 await db.prepare('UPDATE catalogue_state SET release_id=?,apk_sha256=? WHERE id=1').bind(rid4,apk4).run();assert.equal((await f('/theme/catalog',{headers:g4})).status,200);assert.equal(await hash(new Uint8Array(await(await f('/theme/package/1.2.29',{headers:g4})).arrayBuffer())),zh4);assert.equal((await f('/theme/catalog',{headers:g5})).status,403);
 assert.equal(await hash(new Uint8Array(await(await f(path5,{headers:receipt5})).arrayBuffer())),sh5);assert.equal(await hash(new Uint8Array(await(await f(path4,{headers:receipt4})).arrayBuffer())),sh4);
 await db.prepare('UPDATE catalogue_state SET release_id=?,apk_sha256=? WHERE id=1').bind(rid3,apk3).run();assert.equal(await hash(new Uint8Array(await(await f(path4,{headers:receipt4})).arrayBuffer())),sh4);assert.equal((await f('/theme/catalog',{headers:g3})).status,200);
 await db.prepare('UPDATE catalogue_state SET release_id=?,apk_sha256=? WHERE id=1').bind(rid,apk).run();await bucket.delete(`themes/${rid3}/${apk3}/${zh3}.zip`);assert.equal(await hash(new Uint8Array(await(await f(path3,{headers:receipt3})).arrayBuffer())),sh3);
 await db.prepare('UPDATE catalogue_state SET release_id=?,apk_sha256=? WHERE id=1').bind(rid,apk).run();await bucket.delete(`themes/${rid2}/${apk2}/${zh2}.zip`);assert.equal(await hash(new Uint8Array(await(await f(path2,{headers:receipt2})).arrayBuffer())),sh2);assert.equal(await hash(new Uint8Array(await(await f(path,{headers:receipt})).arrayBuffer())),sh);assert.equal((await f('/theme/catalog',{headers:g2})).status,403);

}finally{await mf.dispose()}});

test('note canonical native string contract',()=>{assert.equal(publicThemeNote(' 文字\r\n'),'文字');assert.equal(publicThemeNote('\r\n'),'主题 1.2.26 更新');assert.equal(publicThemeNote('x\u007fy'),null);assert.equal(publicThemeNote('x\u0000y'),null);assert.equal(publicThemeNote('😀'), '😀');assert.equal(publicThemeNote('\ud800'),null);assert.equal(publicThemeNote('x'.repeat(1001)),null);});

test('finite theme version and minimum map',()=>{assert.equal(themeVersionFor('tingyu-theme-1.2.26-123456789abc-maml',588),'1.2.26');assert.equal(themeVersionFor('tingyu-theme-1.2.27-123456789abc-maml',590),'1.2.27');assert.equal(themeVersionFor('tingyu-theme-1.2.27-123456789abc-maml',588),null);assert.equal(themeVersionFor('tingyu-theme-1.2.28-5adfccaca8bd-maml',594),null);assert.equal(publicThemeNote('\r\n','1.2.27'),'主题 1.2.27 更新')});

test('third finite exact version',()=>{assert.equal(themeVersionFor('tingyu-theme-1.2.28-5adfccaca8bd-maml',595),'1.2.28');assert.equal(themeVersionFor('tingyu-theme-1.2.28-5adfccaca8bd-maml',594),null);assert.equal(themeVersionFor('tingyu-theme-1.2.29-123456789abc-maml',595),null)});

test('second batch finite theme version',()=>{assert.equal(themeVersionFor('tingyu-theme-1.2.29-8ca66410523f-maml',601),'1.2.29');assert.equal(themeVersionFor('tingyu-theme-1.2.29-8ca66410523f-maml',600),null);assert.equal(themeVersionFor('tingyu-theme-1.2.29-123456789abc-maml',601),null);assert.equal(themeVersionFor('tingyu-theme-1.2.30-5fdec92b5375-maml',601),null)});

test('fidelity finite theme binding',()=>{assert.equal(themeVersionFor('tingyu-theme-1.2.30-9dc57dfc6881-maml',602),'1.2.30');assert.equal(themeVersionFor('tingyu-theme-1.2.30-9dc57dfc6881-maml',601),null);assert.equal(themeVersionFor('tingyu-theme-1.2.30-123456789abc-maml',602),null);assert.equal(themeVersionFor('tingyu-theme-1.2.30-c0ef0117234e-maml',602),null)});

test('rear reading theme exact binding',()=>{
 assert.equal(themeVersionFor('tingyu-theme-1.2.34-97b98439be46-maml',612),'1.2.34');
 assert.equal(themeVersionFor('tingyu-theme-1.2.34-97b98439be46-maml',611),null);
 assert.equal(themeVersionFor('tingyu-theme-1.2.34-123456789abc-maml',612),null);
 assert.equal(themeVersionFor('tingyu-theme-1.2.33-31bd5ac620f6-maml',610),'1.2.33');
});

test('motion theme exact binding',()=>{
 assert.equal(themeVersionFor('tingyu-theme-1.2.35-b7ce731fa811-maml',613),'1.2.35');
 assert.equal(themeVersionFor('tingyu-theme-1.2.35-b7ce731fa811-maml',612),null);
 assert.equal(themeVersionFor('tingyu-theme-1.2.35-123456789abc-maml',613),null);
 assert.equal(themeVersionFor('tingyu-theme-1.2.34-97b98439be46-maml',612),'1.2.34');
});

test('contrast theme exact binding',()=>{
 assert.equal(themeVersionFor('tingyu-theme-1.2.36-ff90de9468c3-maml',614),'1.2.36');
 assert.equal(themeVersionFor('tingyu-theme-1.2.36-ff90de9468c3-maml',613),null);
 assert.equal(themeVersionFor('tingyu-theme-1.2.36-123456789abc-maml',614),null);
 assert.equal(themeVersionFor('tingyu-theme-1.2.35-b7ce731fa811-maml',613),'1.2.35');
});

test('new 1.2.38 route serves only an exact protected pair on compatible host',async()=>{
 const mf=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',port:0,modules:protectedWorkerModules,compatibilityDate:'2025-01-01',d1Databases:['WORKSHOP_DB'],r2Buckets:['WORKSHOP_BUCKET'],bindings:{WORKSHOP_ORIGIN:origin,WORKSHOP_ADMIN_SECRET:admin,WORKSHOP_GRANT_SECRET:secret,WORKSHOP_SIGNING_PKCS8:signer.privateKey.export({type:'pkcs8',format:'der'}).toString('base64'),WORKSHOP_MIN_HOST_CODE:'585'}}));
 try{
  const db=await mf.getD1Database('WORKSHOP_DB');
  for(const name of ['schema.sql','schema-preview.sql','schema-preview-permit.sql','schema-theme.sql'])for(const q of readFileSync(new URL(name,import.meta.url),'utf8').split(';'))if(q.trim())await db.prepare(q.trim()).run();
  const releaseId='rel-private_beta-2.0.57-616',apkSha256='6'.repeat(64),grant=async(versionCode)=>({Authorization:'Bearer '+await signed({kind:'workshop_beta_grant_v1',releaseId,apkSha256,versionCode,deviceHash:dev,exp:Date.now()+120000},secret)}),g=await grant(616),old=await grant(615);
  const fixture=Buffer.concat([Buffer.from([80,75,3,4]),Buffer.alloc(1500,13)]),src=Buffer.concat([Buffer.from([80,75,3,4]),Buffer.alloc(1024,42)]),themeSha=await hash(fixture),srcSha=await hash(src);
  const f=(p,i)=>mf.dispatchFetch(origin+P+p,i),h={Authorization:'Bearer '+admin,'Content-Type':'application/zip','X-Release-ID':releaseId,'X-Apk-SHA256':apkSha256,'X-Theme-SHA256':themeSha,'X-Theme-Version':'1.2.38','X-Theme-Build-ID':'tingyu-theme-1.2.38-f809854ecdb3-maml','X-Theme-Min-Version-Code':'616','X-Theme-Changelog-B64':Buffer.from('616 fixture').toString('base64'),'Content-Length':String(fixture.length)};
  assert.equal((await f('/admin/theme/package',{method:'PUT',headers:{...h,'X-Theme-Min-Version-Code':'615'},body:fixture})).status,400);
  assert.equal((await f('/admin/theme/package',{method:'PUT',headers:h,body:fixture})).status,200);
  await db.prepare('UPDATE catalogue_state SET enabled=1,release_id=?,apk_sha256=? WHERE id=1').bind(releaseId,apkSha256).run();
  assert.equal((await f('/theme/catalog',{headers:g})).status,404);
  assert.equal((await f('/admin/theme/source',{method:'PUT',headers:{...h,'X-Source-SHA256':srcSha,'Content-Length':String(src.length)},body:src})).status,200);
  assert.equal((await f('/theme/catalog',{headers:old})).status,404);
  assert.equal((await f('/theme/package/1.2.38')).status,403);
  assert.equal((await f('/theme/package/1.2.37',{headers:g})).status,404);
  const res=await f('/theme/catalog',{headers:g});assert.equal(res.status,200);const e=await res.json(),raw=Buffer.from(e.payload,'base64');assert.ok(verify('sha256',raw,signer.publicKey,Buffer.from(e.signature,'base64')));const doc=JSON.parse(raw);assert.equal(doc.themeVersion,'1.2.38');assert.equal(doc.minVersionCode,616);assert.equal(doc.sha256,themeSha);assert.equal(doc.sourceSha256,srcSha);
  const download=await f('/theme/package/1.2.38',{headers:g});assert.equal(download.status,200);assert.equal(await hash(new Uint8Array(await download.arrayBuffer())),themeSha);
 }finally{await mf.dispose()}
});

for(const host of [618,619])test('v4 1.2.39 theme remains release-scoped for host '+host+' without displacing older beta singleton',async()=>{
 const mf=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',port:0,modules:protectedWorkerModules,compatibilityDate:'2025-01-01',d1Databases:['WORKSHOP_DB'],r2Buckets:['WORKSHOP_BUCKET'],bindings:{WORKSHOP_ORIGIN:origin,WORKSHOP_ADMIN_SECRET:admin,WORKSHOP_GRANT_SECRET:secret,WORKSHOP_SIGNING_PKCS8:signer.privateKey.export({type:'pkcs8',format:'der'}).toString('base64'),WORKSHOP_MIN_HOST_CODE:'585'}}));
 try{
  const db=await mf.getD1Database('WORKSHOP_DB');
  for(const name of ['schema.sql','schema-preview.sql','schema-preview-permit.sql','schema-theme.sql','schema-v4.sql'])for(const q of readFileSync(new URL(name,import.meta.url),'utf8').split(';'))if(q.trim())await db.prepare(q.trim()).run();
  const releaseId='rel-private_beta-2.0.'+(host-559)+'-'+host,apkSha256=host===619?SHARED_V4_RESOURCES.apkSha256:'6'.repeat(64),grant=async(versionCode)=>({Authorization:'Bearer '+await signed({kind:'workshop_beta_grant_v1',releaseId,apkSha256,versionCode,deviceHash:dev,exp:Date.now()+120000},secret)}),g=await grant(host),old=await grant(617),other=await grant(host===618?619:618),future=await grant(621);
  const fixture=Buffer.concat([Buffer.from([80,75,3,4]),Buffer.alloc(1500,13)]),src=Buffer.concat([Buffer.from([80,75,3,4]),Buffer.alloc(1024,42)]),themeSha=await hash(fixture),srcSha=await hash(src);
  const f=(p,i)=>mf.dispatchFetch(origin+P+p,i),h={Authorization:'Bearer '+admin,'Content-Type':'application/zip','X-Release-ID':releaseId,'X-Apk-SHA256':apkSha256,'X-Theme-SHA256':themeSha,'X-Theme-Version':'1.2.39','X-Theme-Build-ID':'tingyu-theme-1.2.39-1421dc95d3ce-maml','X-Theme-Min-Version-Code':'618','X-Theme-Changelog-B64':Buffer.from('618 fixture').toString('base64'),'Content-Length':String(fixture.length)};
  assert.equal((await f('/admin/theme/package',{method:'PUT',headers:{...h,'X-Theme-Min-Version-Code':'617'},body:fixture})).status,400);
  assert.equal((await f('/admin/theme/package',{method:'PUT',headers:h,body:fixture})).status,200);
  await db.prepare('UPDATE catalogue_state SET enabled=1,release_id=?,apk_sha256=? WHERE id=1').bind('rel-private_beta-2.0.57-616','f'.repeat(64)).run();
  assert.equal((await f('/theme/catalog',{headers:g})).status,403);
  assert.equal((await f('/admin/source',{method:'PUT',headers:{...h,'X-Source-SHA256':srcSha,'Content-Length':String(src.length)},body:src})).status,200);
  await db.prepare("INSERT INTO workshop_v4_sets VALUES(?,?,1,?,'live')").bind(releaseId,apkSha256,Date.now()).run();
  assert.equal((await f('/theme/catalog',{headers:g})).status,404);
  assert.equal((await f('/admin/theme/source',{method:'PUT',headers:{...h,'X-Source-SHA256':srcSha,'Content-Length':String(src.length)},body:src})).status,200);
  assert.equal((await f('/theme/catalog',{headers:old})).status,403);
  assert.equal((await f('/theme/catalog',{headers:other})).status,403);
  assert.equal((await f('/theme/catalog',{headers:future})).status,403);
  assert.equal((await f('/theme/package/1.2.39')).status,403);
  assert.equal((await f('/theme/package/1.2.37',{headers:g})).status,404);
  const res=await f('/theme/catalog',{headers:g});assert.equal(res.status,200);const e=await res.json(),raw=Buffer.from(e.payload,'base64');assert.ok(verify('sha256',raw,signer.publicKey,Buffer.from(e.signature,'base64')));const doc=JSON.parse(raw);assert.equal(doc.themeVersion,'1.2.39');assert.equal(doc.minVersionCode,618);assert.equal(doc.sha256,themeSha);assert.equal(doc.sourceSha256,srcSha);
  assert.equal((await db.prepare('SELECT release_id FROM catalogue_state WHERE id=1').first()).release_id,'rel-private_beta-2.0.57-616');
  const download=await f('/theme/package/1.2.39',{headers:g});assert.equal(download.status,200);assert.equal(await hash(new Uint8Array(await download.arrayBuffer())),themeSha);
  if(host===619){
   for(const futureHost of [620,621]){
    const rid='rel-private_beta-2.0.'+(futureHost-559)+'-'+futureHost,apk=(futureHost===620?'e':'f').repeat(64);
    const futureGrant=await signed({kind:'workshop_beta_grant_v1',releaseId:rid,apkSha256:apk,versionCode:futureHost,deviceHash:dev,exp:Date.now()+120000},secret),headers={Authorization:'Bearer '+futureGrant};
    assert.equal((await f('/theme/catalog',{headers})).status,403);
    assert.equal((await f('/admin/source',{method:'PUT',headers:{...h,'X-Release-ID':rid,'X-Apk-SHA256':apk,'X-Source-SHA256':srcSha,'Content-Length':String(src.length)},body:src})).status,200);
    const cr=await f('/theme/catalog',{headers});assert.equal(cr.status,200);const env=await cr.json(),bytes=Buffer.from(env.payload,'base64');assert.ok(verify('sha256',bytes,signer.publicKey,Buffer.from(env.signature,'base64')));
    const cat=JSON.parse(bytes);assert.equal(cat.releaseId,rid);assert.equal(cat.apkSha256,apk);assert.equal(cat.themeVersion,'1.2.39');assert.equal(cat.sha256,themeSha);assert.equal(cat.sourceSha256,srcSha);assert.equal(cat.minVersionCode,618);
    const pkg=await f('/theme/package/1.2.39',{headers});assert.equal(pkg.status,200);assert.equal(await hash(new Uint8Array(await pkg.arrayBuffer())),themeSha);
    const sourcePath='/theme/source?releaseId='+rid+'&apkSha256='+apk+'&themeSha256='+themeSha;
    const receiptResponse=await f(sourcePath,{method:'HEAD',headers});assert.equal(receiptResponse.status,200);assert.equal(receiptResponse.headers.get('X-Apk-SHA256'),apk);
    const receipt=receiptResponse.headers.get('X-Beta-Theme-Source-Receipt');assert.ok(receipt);
    const source=await f(sourcePath,{headers:{Authorization:'Bearer '+receipt}});assert.equal(source.status,200);assert.equal(await hash(new Uint8Array(await source.arrayBuffer())),srcSha);
    const donorPath='/theme/source?releaseId='+releaseId+'&apkSha256='+apkSha256+'&themeSha256='+themeSha;
    assert.equal((await f(donorPath,{headers:{Authorization:'Bearer '+receipt}})).status,403);
    assert.equal((await f(sourcePath,{headers:g})).status,403);
    assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM theme_packages WHERE release_id=?').bind(rid).first()).n,0);
    assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM theme_sources WHERE release_id=?').bind(rid).first()).n,0);
   }
  }

 }finally{await mf.dispose()}
});
