from pathlib import Path
import hashlib,json,zipfile,xml.etree.ElementTree as E
r=Path(__file__).resolve().parents[2];w=r/'theme-stage';dist=w/'dist';b=json.loads((w/'generated/identity.json').read_text());bid=b['deliveryBuildId'];web='web/'+bid+'/'
assets=r/'android/app/src/main/assets/theme';assets.mkdir(parents=True,exist_ok=True)
W=E.Element('Widget',version='2',frameRate='10',screenWidth='1080',scaleByDensity='false',transparentSurface='true')
def var(name,value,kind='string'):E.SubElement(W,'Var',name=name,type=kind,expression=("'"+value+"'")if kind=='string'else value,const='true')
auth='content://io.github.huleixin.tingyu.theme'
for n,v in {'request_uri':auth+'/snapshot?rid=bootstrap','payload':'','life':'init','themeBuildId':b['themeBuildId'],'nativeUri':auth+'/native?event=init&protocol=2&build='+b['themeBuildId'],'nativeEvent':'init'}.items():var(n,v)
for n in ['responseCode','queryMs','request_seq','isAodState','webReady']:var(n,'0','number')
view=E.SubElement(W,'WebView',name='stage',x='0',y='0',w='#view_width',h='#view_height',local='true',cachePage='false',uri=web+'index.html',visibility='not(#isAodState)')
t=E.SubElement(E.SubElement(view,'Triggers'),'Trigger',action='request');E.SubElement(t,'BinderCommand',name='playback',command='refresh')
binders=E.SubElement(W,'VariableBinders');binder=E.SubElement(binders,'ContentProviderBinder',name='playback',uriExp='@request_uri',columns='payload,code,queryMs',queryAtStart='true',updateInterval='-1')
for n,c,k in [('payload','payload','string'),('responseCode','code','number'),('queryMs','queryMs','number')]:E.SubElement(binder,'Variable',name=n,column=c,type=k)
t=E.SubElement(binder,'Trigger');E.SubElement(t,'WebViewCommand',target='stage',command='runjs',params="'window.themeAccept && window.themeAccept(\"' + @payload + '\",' + #queryMs + ')'")
signal=E.SubElement(binders,'ContentProviderBinder',name='stateSignal',uri=auth+'/signal',columns='enabled',queryAtStart='true',updateInterval='-1');E.SubElement(signal,'Variable',name='themeEnabled',column='enabled',type='number');E.SubElement(E.SubElement(signal,'Trigger'),'WebViewCommand',target='stage',command='runjs',condition='not(#isAodState)',params="'window.themeRefresh && window.themeRefresh()'")
native=E.SubElement(binders,'ContentProviderBinder',name='native',uriExp='@nativeUri',columns='code',queryAtStart='true',updateInterval='-1');E.SubElement(native,'Variable',name='nativeCode',column='code',type='number')
fields={'songId':'string','previous':'string','current':'string','next':'string','lineVersion':'string','playing':'number','positionMs':'number','color':'string','style':'number','enabled':'number','offsetX':'number','offsetY':'number','currentSize':'number','inactiveSize':'number'}
aod=E.SubElement(binders,'ContentProviderBinder',name='aod',uri=auth+'/aod',columns=','.join(fields),queryAtStart='true',updateInterval='-1',vigilant='true')
for n,k in fields.items():E.SubElement(aod,'Variable',name='aod_'+n,column=n,type=k)
t=E.SubElement(aod,'Trigger');E.SubElement(t,'FrameRateCommand',rate='2',condition='#isAodState');E.SubElement(t,'FrameRateCommand',rate='0',delay='600',condition='#isAodState');E.SubElement(t,'VariableCommand',name='nativeEvent',type='string',expression="'aod-bound'");E.SubElement(t,'FunctionCommand',target='nativeReport')
f=E.SubElement(W,'Function',name='nativeReport');E.SubElement(f,'VariableCommand',name='nativeUri',type='string',expression="'"+auth+"/native?event=' + @nativeEvent + '&protocol=2&build=' + @themeBuildId");E.SubElement(f,'BinderCommand',name='native',command='refresh')
commands=E.SubElement(W,'ExternalCommands')
for life in ['init','resume','pause','enterAod','exitAod']:
 t=E.SubElement(commands,'Trigger',action=life);run=t
 if life=='resume':run=E.SubElement(t,'MultiCommand',condition='not(#isAodState)')
 E.SubElement(run,'VariableCommand',name='life',type='string',expression="'"+life+"'")
 if life=='enterAod':E.SubElement(run,'VariableCommand',name='isAodState',expression='1');E.SubElement(run,'BinderCommand',name='aod',command='refresh')
 if life=='exitAod':E.SubElement(run,'VariableCommand',name='isAodState',expression='0')
 if life in ('resume','exitAod'):E.SubElement(run,'FrameRateCommand',rate='10')
 E.SubElement(run,'WebViewCommand',target='stage',command='runjs',params="'window.themeLifecycle && window.themeLifecycle(\""+life+"\")'")
 if life in ('pause','enterAod'):E.SubElement(run,'FrameRateCommand',rate='0')
 E.SubElement(run,'VariableCommand',name='nativeEvent',type='string',expression="'"+life+"'");E.SubElement(run,'FunctionCommand',target='nativeReport')
# Native Monet rear rail adaptation from verified integration. No Web rendering during AOD.
group=E.SubElement(W,'Group',name='monetAod',visibility='#isAodState*#aod_enabled',x='#aod_offsetX',y='#aod_offsetY')
E.SubElement(group,'Rectangle',x='0',y='0',w='#view_width',h='#view_height',fillColor='#ff000000')
E.SubElement(group,'Image',x='0',y='0',w='#view_width',h='#view_height',src='aod/atmosphere.png',colorFilter='@aod_color',alpha='70',visibility='not(#aod_style)')
for name,y,size,alpha,weight in [('previous','.20','42','50','500'),('current','.43','54','170','600'),('next','.73','42','50','500')]:E.SubElement(group,'Text',x='#view_width*.315',y='#view_height*'+y,w='#view_width*.65',h='#view_height*.24',textExp='@aod_'+name,size='#aod_currentSize' if name=='current' else '#aod_inactiveSize',color='@aod_color',alpha=alpha,fontFamily='sans-serif',fontWeight=weight,multiLine='true',spacingMult='1.12',alignV='center',textAlign='left')
E.indent(W);xml=E.tostring(W,encoding='utf-8',xml_declaration=True)
html=(dist/'index.html').read_text(encoding='utf8').replace('<head>','<head><script>window.TINGYU_THEME_BUILD='+json.dumps(b)+';</script>')
# Build identity is embedded into the actual standalone theme document.
files={'manifest.xml':xml,'description.xml':f'<?xml version="1.0" encoding="utf-8"?><MIUI-Theme><title>听屿背屏主题</title><designer>听屿</designer><author>听屿</author><version>{b["version"]}</version><uiVersion>1</uiVersion></MIUI-Theme>'.encode('utf-8'),web+'index.html':html.encode(),web+'core.js':(w/'core.js').read_bytes()}
for p in (dist/'assets').rglob('*'):
 if p.is_file():
  content=p.read_bytes()
  if p.suffix=='.css':
   content=content.decode().replace('https://cdn.jsdmirror.cn/npm/@fontsource/noto-serif-sc@5.2.9/files/','../fonts/').encode()
  files[web+'assets/'+p.relative_to(dist/'assets').as_posix()]=content
for p in (w/'fonts').glob('*.woff2'):files[web+'fonts/'+p.name]=p.read_bytes()
# Static, locally authored dim gradient is bundled, not regenerated on the phone.
files['aod/atmosphere.png']=(w/'atmosphere.png').read_bytes()
for p in (w/'licenses').glob('*.txt'):files['licenses/'+p.name]=p.read_bytes()
path=assets/'tingyu-theme.zip'
with zipfile.ZipFile(path,'w',zipfile.ZIP_DEFLATED,compresslevel=9)as z:
 for name,content in sorted(files.items()):z.writestr(name,content)
with zipfile.ZipFile(path)as z:assert z.testzip() is None;E.fromstring(z.read('manifest.xml'))
sha=hashlib.sha256(path.read_bytes()).hexdigest();b.update(sha256=sha,bytes=path.stat().st_size)
(assets/'metadata.json').write_text(json.dumps(b,ensure_ascii=False,indent=2),encoding='utf8')
java=r/'android/app/src/main/java/io/github/huleixin/tingyu/ThemeRearBuild.java'
java.write_text('package io.github.huleixin.tingyu;\nfinal class ThemeRearBuild {static final String THEME="'+b['themeBuildId']+'", RENDERER="'+b['rendererBuildId']+'", VERSION="'+b['version']+'", SHA256="'+sha+'";static final int PROTOCOL=2;}\n',encoding='utf8')
(r/'.release-work/theme-mode/theme-package.json').write_text(json.dumps(b,ensure_ascii=False,indent=2),encoding='utf8');print(json.dumps(b,ensure_ascii=False))
