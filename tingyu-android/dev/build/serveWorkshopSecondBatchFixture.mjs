import {generateKeyPairSync,createHash,sign,randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {resolve,isAbsolute,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {validateStage} from '../../feedback-server/src/stage-workshop-format.mjs';
import {validateStaticWebp} from '../../feedback-server/src/stage-workshop-stable.mjs';
const root=process.argv[2],repo=fileURLToPath(new URL('../..',import.meta.url));
if(!root||!isAbsolute(root))throw Error('Provide an absolute isolated local pack directory');
const inside=relative(repo,resolve(root));
if(!inside||(!inside.startsWith('..')&&!isAbsolute(inside)))throw Error('Fixture directory must be outside repository');
const receipt=JSON.parse(readFileSync(resolve(root,'receipt.json')));
const hashes=[];const packages=new Map();
const prefix='/api/stage-workshop/test/';
const entries=[];
for(const r of receipt.receipts){
    const bytes=readFileSync(resolve(root,r.file));const validated=await validateStage(bytes);
    if(validated.sha256!==r.sha256||validated.size!==r.size||validated.manifest.sourceCommit!==receipt.sourceCommit)throw Error('artifact_integrity');
    const thumb=readFileSync(resolve(root,r.preview));validateStaticWebp(thumb);
    const hash=createHash('sha256').update(thumb).digest('hex');if(hash!==r.previewSha256)throw Error('preview_integrity');
    const path=prefix+'packages/'+encodeURIComponent(r.id)+'/'+validated.manifest.versionCode;
    packages.set(path,bytes);
    entries.push({manifest:validated.manifest,downloadUrl:'http://10.0.2.2:48769'+path,size:bytes.length,sha256:r.sha256,preview:{mime:'image/webp',width:320,height:200,sha256:hash,base64:thumb.toString('base64')}});
}
const key=generateKeyPairSync('ec',{namedCurve:'P-256'});
const publicKey=key.publicKey.export({format:'der',type:'spki'}).toString('base64');
const token=randomBytes(32).toString('base64url');
const now=Date.now();const payload=Buffer.from(JSON.stringify({schemaVersion:1,sequence:1,issuedAt:now,expiresAt:now+24*3600*1000,channel:'test',entries,revoked:[]}));
const envelope=Buffer.from(JSON.stringify({payload:payload.toString('base64'),signature:sign('sha256',payload,key.privateKey).toString('base64')}));
const server=createServer((req,res)=>{
    const path=req.url;const catalog=path===prefix+'catalog';const pack=packages.get(path);
    if(req.method!=='GET'||(!catalog&&!pack)){res.writeHead(404,{'Content-Length':0});return res.end();}
    if(!catalog&&req.headers.authorization!=='Bearer '+token){res.writeHead(403,{'Content-Length':0});return res.end();}
    const bytes=catalog?envelope:pack;res.writeHead(200,{'Content-Length':bytes.length,'Content-Type':catalog?'application/json':'application/zip','Cache-Control':'no-store'});res.end(bytes);
});
server.listen(48769,'127.0.0.1',()=>{
 writeFileSync(resolve(root,'qa-local-driver.json'),JSON.stringify({publicKey,token,url:'http://10.0.2.2:48769'+prefix+'catalog'}));
 console.log('Isolated test-only workshop fixture listening, '+entries.length+' signed pack entries, no production trust credentials.');
});
