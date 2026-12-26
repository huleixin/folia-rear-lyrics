from pathlib import Path
import os,zipfile,json,hashlib,xml.etree.ElementTree as E,shutil
r=Path(__file__).resolve().parents[2];w=r/'theme-stage';dist=w/'dist'
version=os.environ.get('TINGYU_THEME_VERSION','1.2.10');out=Path(os.environ.get('TINGYU_THEME_OUTPUT_DIR','D:/tingyu/releases/theme-visual-'+version));out.mkdir(parents=True,exist_ok=True)
min_code=int(os.environ.get('TINGYU_THEME_MIN_CODE','478'))
standby_direct=os.environ.get('TINGYU_THEME_DIRECT_VIDEO','1' if min_code>=515 else '0')=='1'
baseline=Path(os.environ.get('TINGYU_THEME_BASELINE','D:/tingyu/releases/theme-visual-1.0.6/tingyu-theme-1.0.6.zip'))
b=json.loads((w/'generated/identity.json').read_text(encoding='utf8'));manifest=json.loads((r/'.release-work/theme-mode/source-manifest.json').read_text(encoding='utf8'))
fingerprint=hashlib.sha256()
for p in sorted(dist.rglob('*')):
 if p.is_file():fingerprint.update(p.relative_to(dist).as_posix().encode());fingerprint.update(p.read_bytes())
fingerprint.update((r/'dev/build/themeAodNative.py').read_bytes());fingerprint.update((r/'dev/build/themeAodIntegrated.py').read_bytes());fingerprint.update((w/'maml-host.js').read_bytes());fingerprint.update(Path(__file__).read_bytes());resource='tingyu-theme-'+version+'-'+fingerprint.hexdigest()[:12]
for source in ('themeAodStage.py','themeAodProbes.py'):
 fingerprint.update((r/'dev/build'/source).read_bytes())
if standby_direct:
 for p in (r/'dev/build/themeStandbyDirect.py',w/'standby-direct.html',w/'standby-direct.js'):
  fingerprint.update(p.read_bytes())
resource='tingyu-theme-'+version+'-'+fingerprint.hexdigest()[:12]
b.update(resourceVersion=version,resourceBuildId=resource,themeBuildId=resource+'-maml',htmlBuildId=resource+'-html',version=version,rendererVersion=b['rendererBuildId'],minAppVersion=os.environ.get('TINGYU_THEME_MIN_APP','1.5.262'),minVersionCode=min_code)
with zipfile.ZipFile(baseline) as z:files={n:z.read(n) for n in z.namelist() if not n.startswith('web/')}
root=E.fromstring(files['manifest.xml']);view=root.find('WebView');web='web/'+resource+'/'
# 主题模式底部白边：WebView 最后一两行物理像素可能落在页面绘制区外，露出 widget 宿主底色。
# 在 WebView 下面垫一层不透明黑，AOD 下与 WebView 一起隐藏。
backdrop=E.Element('Rectangle',{'x':'0','y':'0','w':'#view_width','h':'#view_height','fillColor':'#ff09090b','visibility':'not(#isAodState)'})
root.insert(list(root).index(view),backdrop)
view.set('uri',web+'index.html')
root.find("Var[@name='themeBuildId']").set('expression',"'"+b['themeBuildId']+"'")
root.find("Var[@name='nativeUri']").set('expression',"'content://io.github.huleixin.tingyu.theme/native?event=init&protocol=2&build="+b['themeBuildId']+"'")
from themeAodIntegrated import build_aod
build_aod(root)
from themeAodStage import install
install(root,direct_video_uri=web+'standby-direct.html' if standby_direct else None)
for old in list(root.findall('Var')):
 if old.get('name') in ('aodVisualBuildId','themeResourceBuildId'):root.remove(old)
E.SubElement(root,'Var',name='themeResourceBuildId',type='string',expression="'"+resource+"'",const='true')
E.indent(root);files['manifest.xml']=E.tostring(root,encoding='utf-8',xml_declaration=True)
desc=E.fromstring(files['description.xml']);desc.find('version').text=version;files['description.xml']=E.tostring(desc,encoding='utf-8',xml_declaration=True)
html=(dist/'index.html').read_text(encoding='utf8').replace('<head>','<head><script>window.TINGYU_THEME_BUILD='+json.dumps(b)+';</script>')
html=html.replace('<head>','<head><script>window.maml=parent.maml;</script>')
files[web+'renderer.html']=html.encode()
host="""<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'self';script-src 'self' 'unsafe-inline';style-src 'self' 'unsafe-inline';frame-src 'self';connect-src 'none';object-src 'none'"><script>window.TINGYU_THEME_BUILD="""+json.dumps(b)+"""</script><style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#09090b}iframe{position:absolute;left:0;top:0;border:0;background:#09090b;transform-origin:0 0}</style></head><body><iframe id="renderer" title="听屿完整歌词舞台"></iframe><script src="host.js"></script></body></html>"""
files[web+'index.html']=host.encode();files[web+'host.js']=(w/'maml-host.js').read_bytes();files[web+'core.js']=(w/'core.js').read_bytes()
if standby_direct:
 for name in ('standby-direct.html','standby-direct.js'):files[web+name]=(w/name).read_bytes()
for p in dist.rglob('*'):
 if not p.is_file() or p.name in ('index.html','module-audit.json'):continue
 raw=p.read_bytes()
 if p.suffix=='.css':raw=raw.decode().replace('https://cdn.jsdmirror.cn/npm/@fontsource/noto-serif-sc@5.2.9/files/','../fonts/').encode()
 files[web+p.relative_to(dist).as_posix()]=raw
for name in ['surface.js','night-island.jpg','night-island.mp4']:
 files[web+'standby/'+name]=(r/'android/app/src/main/assets/standby'/name).read_bytes()
for p in (w/'fonts').glob('*.woff2'):files[web+'fonts/'+p.name]=p.read_bytes()
files['aod/standby.jpg']=files[web+'standby/night-island.jpg']
files.pop('aod/atmosphere.png',None)
files['theme-resource.json']=json.dumps(b,ensure_ascii=False,indent=2).encode()
files['aod/BUILD.json']=json.dumps({'resourceBuildId':resource,'layout':'measured text_height; centered group','physicalVerified':False}).encode()
assert any(n.endswith('/nebbia-strokes.json') for n in files)
assert any('licenses/nebbia-strokes/ARPHICPL.TXT' in n for n in files)
for name,raw in files.items():
 if name.endswith(('.xml','.js','.html','.css')):assert b'io.github.tingyu.themepoc' not in raw and '原创链路测试'.encode() not in raw,name
path=out/('tingyu-theme-'+version+'.zip')
with zipfile.ZipFile(path,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
 for name,raw in sorted(files.items()):
  info=zipfile.ZipInfo(name,date_time=(2026,1,1,0,0,0));z.writestr(info,raw,compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
with zipfile.ZipFile(path) as z:assert z.testzip() is None
# Small independent probe must be installed and measured before accepting production AOD.
probe=dict(files);pr=E.fromstring(files['manifest.xml'])
v=pr.find("VariableBinders/ContentProviderBinder[@name='aod']/Variable[@name='aod_displayMode']");v.set('name','probeIgnoredMode')
E.SubElement(pr,'Var',name='aod_displayMode',expression='1',const='true')
# The standalone visual probe has its own rendered content even without playback.
pr.find("Var[@name='webAodHasFrame']").set('expression','#webAodReady')
probe['manifest.xml']=E.tostring(pr,encoding='utf-8',xml_declaration=True)
probe[web+'renderer.html']=(w/'probe.html').read_bytes()
probe_path=out/('tingyu-theme-'+version+'-aod-probe.zip')
with zipfile.ZipFile(probe_path,'w',zipfile.ZIP_DEFLATED) as z:
 for name,raw in sorted(probe.items()):
  if not name.startswith(web) or name in [web+'index.html',web+'host.js',web+'renderer.html']:z.writestr(name,raw)
rollback=out/'tingyu-theme-1.1.3-rollback.zip';shutil.copy2(Path(os.environ.get('TINGYU_THEME_ROLLBACK','D:/tingyu/releases/theme-stable-1.1.3/tingyu-theme-1.1.3.zip')),rollback)
report=dict(output=str(path),themeVersion=version,resourceBuildId=resource,compatibilityThemeBuildId=b['themeBuildId'],rendererBuildId=b['rendererBuildId'],protocolVersion=2,minAppVersion=b['minAppVersion'],minVersionCode=b['minVersionCode'],sha256=hashlib.sha256(path.read_bytes()).hexdigest(),bytes=path.stat().st_size,uncompressedBytes=sum(map(len,files.values())),entries=len(files),stageCount=len(manifest['stageIds']),visualRewrites=0,physicalVerified=False,aodStageIntegration='all-registry-entries; hardware-pending',probe=str(probe_path),probeSha256=hashlib.sha256(probe_path.read_bytes()).hexdigest(),rollback=str(rollback))
if standby_direct:report['standbyDirectVideo']=True
(out/'build-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8');shutil.copy2(r/'.release-work/theme-mode/source-manifest.json',out/'source-manifest.json')
print(json.dumps(report,ensure_ascii=False))
