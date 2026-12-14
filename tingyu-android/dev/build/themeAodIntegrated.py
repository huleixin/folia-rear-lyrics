import xml.etree.ElementTree as E
from themeAodNative import build_aod as previous

def build_aod(root):
 # The baseline ZIP may already contain AOD hooks; replace them, never accumulate callbacks.
 for trigger in root.findall('ExternalCommands/Trigger')+[root.find("VariableBinders/ContentProviderBinder[@name='aod']/Trigger")]:
  if trigger is not None:
   for c in list(trigger):
    if c.tag=='FunctionCommand'and c.get('target')in ['fxReceive','fxReset']:trigger.remove(c)
 previous(root)
 def el(p,t,**a):return E.SubElement(p,t,{k:str(v)for k,v in a.items()})
 def var(n,v='0',t='number'):return el(root,'Var',name=n,type=t,expression=v,const='true')
 def setv(p,n,v,t='number'):return el(p,'VariableCommand',name=n,type=t,expression=v,requestUpdate='true')
 def fn(n):return root.find("Function[@name='"+n+"']")
 def call(p,n,**a):return el(p,'FunctionCommand',target=n,**a)
 aod=root.find("VariableBinders/ContentProviderBinder[@name='aod']")
 fields={'discontinuity':'number','title':'string','artist':'string','coverKey':'string','lineIndex':'number','generation':'number','serverElapsedMs':'number','rowVersion':'string','renderAllowed':'number','diagnostics':'number'}
 aod.set('columns',aod.get('columns')+','+','.join(fields))
 for n,t in fields.items():el(aod,'Variable',name='aod_'+n,type=t,column=n)
 root.find("Var[@name='fxIncomingToken']").set('expression','@aod_rowVersion')
 root.find("Var[@name='fxIncomingIndex']").set('expression','#aod_lineIndex')
 root.find("Var[@name='aodInfoVisible']").set('expression',"not(eqs(@aod_title,''))")
 for e in root.iter():
  for k,v in list(e.attrib.items()):
   if '@aodInfoTitle'in v or '@aodInfoArtist'in v:e.set(k,v.replace('@aodInfoTitle','@aod_title').replace('@aodInfoArtist','@aod_artist'))
 var('fxLastDiscontinuity')
 for command in fn('fxReceive').iter('VariableCommand'):
  if command.get('name')=='fxWant':command.set('expression',command.get('expression')+'*(#aod_discontinuity==#fxLastDiscontinuity)')
 setv(fn('fxApply'),'fxLastDiscontinuity','#aod_discontinuity')
 # Binder callbacks run before derived Var ticks. Never read cached incoming aliases here.
 for element in root.iter():
  for key,value in list(element.attrib.items()):
   element.set(key,value.replace('@fxIncomingToken','@aod_rowVersion').replace('#fxIncomingIndex','#aod_lineIndex').replace('@fxIncomingGeneration',"substr(@aod_rowVersion,0,strIndexOf(@aod_rowVersion,':'))"))
 for name in ['fxIncomingToken','fxIncomingIndex','fxIncomingGeneration']:
  stale=root.find("Var[@name='"+name+"']")
  if stale is not None:root.remove(stale)
 # Native VariableAnimation is supported by the actual VariableElement class.
 progress=root.find("Group[@name='fxProgress']");root.remove(progress)
 for e in list(root):
  if e.tag in ('FolmeState','FolmeConfig')and e.get('name','').startswith('fx'):root.remove(e)
 phase=el(root,'Var',name='fxPhase',type='number');anim=el(phase,'VariableAnimation',loop='false',initPause='true');el(anim,'AniFrame',value='0',time='0',easeType='CubicEaseOut');el(anim,'AniFrame',value='1',time='360')
 for parent in root.iter():
  for e in list(parent):
   if e.tag=='FolmeCommand'and e.get('target')=='fxProgress':
    command='play(0,360)'if e.get('command')=='fromTo'else'pause';e.tag='AnimationCommand';e.attrib.clear();e.set('target','fxPhase');e.set('command',command)
 for e in root.iter():
  for k,v in list(e.attrib.items()):e.set(k,v.replace('#fxProgress.y','#fxPhase'))
 # Native elapsed anchor avoids stale #time_sys in a zero-frame provider callback.
 for e in root.iter('VariableCommand'):
  if e.get('name')=='fxLastWall':e.set('expression','#aod_serverElapsedMs')
 for e in root.iter('IfCommand'):
  c=e.get('ifCondition','')
  if '#fxWant*#isAodState'in c:e.set('ifCondition',c.replace('#time_sys-#fxLastWall','#aod_serverElapsedMs-#fxLastWall')+'*#aod_renderAllowed')
 # External resume only when the display is already on/dozing; never a physical wake request.
 begin=next(e for e in fn('fxApply').iter('Consequent'))
 begin.insert(0,E.Element('ExternalCommand',{'command':'resume','condition':'#isAodState*#aod_renderAllowed'}))
 for e in fn('fxReceive').iter('FrameRateCommand'):e.set('condition','#isAodState*#aod_renderAllowed')
 el(fn('fxReceive'),'FrameRateCommand',rate='0',condition='#isAodState*not(#aod_renderAllowed)')
 for trigger in root.findall('ExternalCommands/Trigger'):
  if trigger.get('action')=='resume':
   for e in trigger.findall('FunctionCommand'):
    if e.get('target')=='fxReset':e.set('condition','not(#isAodState)')
 # One-Hz native ambient micro-motion, paused by lifecycle; no spectrum sampling.
 var('fxAmbientActive');ambient=el(root,'Var',name='fxAmbient');aa=el(ambient,'VariableAnimation',loop='true',initPause='true');el(aa,'AniFrame',value='0',time='0');el(aa,'AniFrame',value='1',time='12000')
 el(fn('fxReset'),'AnimationCommand',target='fxAmbient',command='pause');setv(fn('fxReset'),'fxAmbientActive','0')
 start=el(root,'Function',name='fxAmbientStart');el(start,'ExternalCommand',command='resume',condition='#isAodState*#aod_renderAllowed');el(start,'AnimationCommand',target='fxAmbient',command='play');setv(start,'fxAmbientActive','1');el(start,'FrameRateCommand',rate='1',condition='not(#fxBusy)*#aod_renderAllowed')
 call(fn('fxApply'),'fxAmbientStart',condition='#isAodState*#aod_renderAllowed*not(#fxAmbientActive)')
 for e in fn('fxFinish').iter('FrameRateCommand'):e.set('rate','ifelse(#fxAmbientActive*#aod_renderAllowed,1,0)')
 for e in root.find("Group[@name='monetAod']/Group[@name='fxDecoration']"):
  if e.tag=='Circle':
   e.set('r','2.5');e.set('alpha','26+18*sin(#fxAmbient*6.2831853)+ifelse(#fxBusy,22*sin(#fxPhase*3.14159265),0)');e.set('y',e.get('y')+'+6*sin(#fxAmbient*6.2831853)')
  else:e.set('alpha','24+ifelse(#fxBusy,20*sin(#fxPhase*3.14159265),0)');e.set('h',e.get('h')+'+2*(1+sin(#fxAmbient*6.2831853))')
 # Independent, clearly visible diagnostic graph probe.
 var('fxProbeActive');var('fxProbeNeeded');pv=el(root,'Var',name='fxProbe');pa=el(pv,'VariableAnimation',loop='false',initPause='true');el(pa,'AniFrame',value='0',time='0',easeType='CubicEaseOut');el(pa,'AniFrame',value='1',time='360')
 fn('fxReceive').insert(0,E.Element('VariableCommand',{'name':'fxProbeNeeded','expression':'not(#fxArmed)*#aod_diagnostics*#aod_renderAllowed','type':'number'}))
 probe=el(root,'Function',name='fxProbeStart');setv(probe,'fxProbeActive','1');el(probe,'AnimationCommand',target='fxProbe',command='play(0,360)');el(probe,'FrameRateCommand',rate='30');call(probe,'fxProbeMid',delay='180');call(probe,'fxProbeEnd',delay='400')
 mid=el(root,'Function',name='fxProbeMid');end=el(root,'Function',name='fxProbeEnd');setv(end,'fxProbeActive','0');el(end,'FrameRateCommand',rate='ifelse(#fxBusy,30,ifelse(#fxAmbientActive*#aod_renderAllowed,1,0))')
 call(fn('fxApply'),'fxProbeStart',condition='#fxProbeNeeded*#isAodState');setv(fn('fxApply'),'fxProbeNeeded','0')
 reset=fn('fxReset');setv(reset,'fxProbeActive','0');el(reset,'AnimationCommand',target='fxProbe',command='pause')
 g=root.find("Group[@name='monetAod']");el(g,'Rectangle',name='fxDiagnosticProbe',x='#view_width*.35+64*#fxProbe',y='#view_height-38',w='16',h='8',fillColor='@aod_color',alpha='190-90*#fxProbe',visibility='#aod_diagnostics*#fxProbeActive')
 # Bounded native execution/property receipts. Explicitly not physical-frame evidence.
 var('fxAnimationCount');begin.insert(0,E.Element('VariableCommand',{'name':'fxAnimationCount','expression':'#fxAnimationCount+1','type':'number'}))
 var('fxReportEvent',"'property'",'string');var('fxReportUri',"''",'string')
 binders=root.find('VariableBinders');report=el(binders,'ContentProviderBinder',name='fxReport',uriExp='@fxReportUri',columns='code',queryAtStart='false',updateInterval='-1');el(report,'Variable',name='fxReportCode',type='number',column='code')
 rf=el(root,'Function',name='fxReportSend');setv(rf,'fxReportUri',"'content://io.github.huleixin.tingyu.theme/aod-report?event='+@fxReportEvent+'&build='+@themeBuildId+'&phase='+max(0,min(1,ifelse(eqs(@fxReportEvent,'probe-property'),#fxProbe,#fxPhase)))+'&triggers='+#fxAnimationCount+'&requestedFps='+ifelse(#fxBusy+#fxProbeActive,30,ifelse(#fxAmbientActive,1,0))",'string');el(rf,'BinderCommand',name='fxReport',command='refresh',condition='#aod_diagnostics')
 def report_event(parent,event):setv(parent,'fxReportEvent',"'"+event+"'",'string');call(parent,'fxReportSend',condition='#aod_diagnostics')
 report_event(begin,'start');call(begin,'fxProperty',delay='180')
 prop=el(root,'Function',name='fxProperty');report_event(el(prop,'MultiCommand',condition='#fxBusy'),'property')
 report_event(fn('fxFinish').find('IfCommand/Consequent'),'end')
 deadline=fn('fxDeadline')
 for e in list(deadline):deadline.remove(e)
 deadlineGate=el(deadline,'MultiCommand',condition='#fxBusy*ge(#time_sys-#fxStart,500)');report_event(deadlineGate,'watchdog');call(deadlineGate,'fxFinish')
 report_event(probe,'probe-start');midGate=el(mid,'MultiCommand',condition='#fxProbeActive');report_event(midGate,'probe-property')
 # Completion is driven by the native animated scalar, plus a bounded fallback.
 completed=el(root,'Var',name='fxCompleted',expression='#fxBusy*ge(#fxPhase,.999)',threshold='1');call(el(completed,'Trigger'),'fxFinish',condition='#fxBusy*ge(#fxPhase,.999)')
 # Artwork binder decodes the one small PNG only when its immutable key changes.
 var('fxCoverRequest',"''",'string');var('fxCoverBound',"''",'string')
 cover=el(binders,'ContentProviderBinder',name='fxCover',uriExp="'content://io.github.huleixin.tingyu.theme/aod-cover?key='+@aod_coverKey",columns='bitmap,key',queryAtStart='false',updateInterval='-1');el(cover,'Variable',name='fxCoverBitmap',column='bitmap',type='blob.bitmap');el(cover,'Variable',name='fxCoverBound',column='key',type='string')
 ct=el(cover,'Trigger');el(ct,'FrameRateCommand',rate='ifelse(#fxBusy,30,2)',condition='#isAodState*#aod_renderAllowed');call(ct,'fxCoverIdle',delay='100')
 idle=el(root,'Function',name='fxCoverIdle');el(idle,'FrameRateCommand',rate='ifelse(#fxAmbientActive*#aod_renderAllowed,1,0)',condition='#isAodState*not(#fxBusy)*not(#fxProbeActive)')
 cf=el(root,'Function',name='fxCoverCheck');yes=el(cf,'MultiCommand',condition="not(eqs(@fxCoverRequest,@aod_coverKey))");setv(yes,'fxCoverRequest','@aod_coverKey','string');setv(yes,'fxCoverBound',"''",'string');el(yes,'BinderCommand',name='fxCover',command='refresh',condition="not(eqs(@aod_coverKey,''))")
 call(fn('fxReceive'),'fxCoverCheck')
 el(root,'Image',name='fxCoverLoader',src='fxCoverBitmap',srcType='BitmapVar',x='-20000',y='0',w='96',h='96',alpha='0')
 ready="not(eqs(@aod_coverKey,''))*eqs(@fxCoverBound,@aod_coverKey)*gt(#fxCoverLoader.bmp_width,0)"
 header=g.find("Group[@name='aodSongInformation']");el(header,'Image',name='fxCoverDisplay',src='fxCoverBitmap',srcType='BitmapVar',x='#view_width*(.33+.635/2)-#view_width*.635/2',y='0',w='96',h='96',cornerRadius='14',alpha='190',visibility=ready)
 report_event(el(idle,'MultiCommand',condition=ready),'cover-bound')
 root.find("Var[@name='fxHeaderH']").set('expression',"ifelse(#aodInfoVisible,max(96,44*1.16+ifelse(eqs(@aod_artist,''),0,34*1.16+6)),0)")
 # Center the bounded cover+metadata composition; absent image leaves centered text.
 for text in header.findall('Text'):
  text.set('x','#view_width*(.33+.635/2)+ifelse('+ready+',60,0)');text.set('w','#view_width*.635-ifelse('+ready+',120,0)')
 # Keep hidden measurements, native animated scalars and commits ahead of the visible layer.
 root.remove(g);root.append(g)
 from themeAodProbes import install
 install(root)
