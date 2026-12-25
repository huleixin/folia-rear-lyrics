const assert=require('node:assert/strict');
const path=require('node:path');
const {registerHooks}=require('node:module');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'../..');
registerHooks({resolve:(specifier,context,nextResolve)=>specifier.startsWith('@tingyu/')?nextResolve(pathToFileURL(path.join(root,'src',specifier.slice(8)+'.ts')).href,context):nextResolve(specifier,context)});
(async()=>{
const {projectThemeWorkshop:project}=await import(pathToFileURL(path.join(root,'theme-stage/workshopDescriptor.ts')).href);
const stage={renderer:'lyrics-scene-v1',color:'#FFFFFF',accentColor:'#89AAFF',backgroundColor:'#101820',shape:'circle',gradient:{color:'#345678',direction:'diagonal'},layers:[{kind:'rings',color:'#ABCDEF',opacity:.9,count:12,x:.5,y:.5,size:.3,spread:.3,motion:'pulse',speed:.8,reactivity:.5}]};
const wire={id:'ext:qa.future-stage',versionCode:7,generation:3,target:'rear',scope:'manual',songIdentity:null,stage,settings:{audioReactive:true,scale:1,showLyrics:false,shape:'circle'}};
const binding={session:'qa',generation:4,transactionId:'qa-tx',songId:'qa-song',leaseMs:30000};
const snapshot={enabled:true,workshopThemeAbi:1,session:binding.session,generation:binding.generation,transactionId:binding.transactionId,songId:binding.songId,themeBinding:binding,workshopRearStage:wire};
const tests=[];function check(name,change,expected){const input=JSON.parse(JSON.stringify(snapshot));change(input);assert.equal(!!project(input,100),expected,name);tests.push(name);}
check('actual native wire shape with nested bounded scene',()=>{},true);
check('unknown remote property rejected',s=>s.workshopRearStage.stage.layers[0].url='https://fixture.invalid/script',false);
check('nested gradient field rejected',s=>s.workshopRearStage.stage.gradient.code='x',false);
check('invalid layer count rejected',s=>s.workshopRearStage.stage.layers[0].count=61,false);
check('invalid setting rejected instead of clamped',s=>s.workshopRearStage.settings.scale=99,false);
check('invalid reserved renderer id rejected',s=>s.workshopRearStage.id='ext:tingyu.hz52',false);
check('ordinary legacy geometry rejected',s=>s.workshopRearStage.stage={renderer:'lyrics-geometry-v1',color:'#FFFFFF',accentColor:'#89AAFF',backgroundColor:'#101820',shape:'circle'},false);
check('wrong owner transaction rejected',s=>s.themeBinding.transactionId='other',false);
check('expired/invalid lease duration rejected',s=>s.themeBinding.leaseMs=30001,false);
check('pending snapshot rejected',s=>s.pending=true,false);
check('extra font asset rejected',s=>s.workshopRearStage.fontAsset={size:1},false);
check('fixed 52Hz remains accepted',s=>{s.workshopRearStage={id:'ext:tingyu.hz52',versionCode:2,generation:1,target:'rear',scope:'manual',songIdentity:null,stage:{renderer:'hz52-canvas-v1'},settings:{transparentBackground:false,reach:1,beatSensitivity:1,sensitivity:1,opacity:.8,fontScale:1}}},true);
console.log(`${tests.length}/${tests.length} theme workshop descriptor checks passed`);

})().catch(e=>{console.error(e);process.exitCode=1;});
