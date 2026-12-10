"""Native AOD probes and tick-owned refresh leases; never a WebView animation."""
import xml.etree.ElementTree as E

def install(root):
 def el(p,t,**a):return E.SubElement(p,t,{k:str(v)for k,v in a.items()})
 def var(n,v='0',t='number',constant=True):return el(root,'Var',name=n,type=t,expression=v,**({'const':'true'}if constant else {}))
 def setv(p,n,v,t='number'):return el(p,'VariableCommand',name=n,expression=v,type=t,requestUpdate='true')
 def fn(n):return root.find("Function[@name='"+n+"']")
 def call(p,n,**kw):return el(p,'FunctionCommand',target=n,**kw)
 # Replace old delayed probe/completion callbacks; no old timer can end a new lease.
 retired={'fxProbeStart','fxProbeMid','fxProbeEnd','fxProperty','fxDeadline'}
 for p in root.iter():
  for c in list(p):
   if c.tag=='FunctionCommand'and c.get('target')in retired:p.remove(c)
   if c.tag=='VariableCommand'and c.get('name')=='fxProbeNeeded':p.remove(c)
 for c in list(root):
  if c.get('name')in retired|{'fxProbe','fxProbeNeeded','fxProbeActive'}:root.remove(c)
 g=root.find("Group[@name='monetAod']")
 for c in list(g):
  if c.get('name')=='fxDiagnosticProbe':g.remove(c)
 var('fxProbeActive');var('fxProbeStarted');var('fxProbeSeenRow',"''",'string');var('fxProbeLastEnabled')
 var('fxReportEngine',"'lyrics-keyframe'",'string');var('fxReportSource',"'tick'",'string');var('fxReportReason',"'none'",'string')
 var('fxReportPhase');var('fxReportX');var('fxReportY');var('fxLyricsSampled')
 var('fxCallbackResume');var('fxProbeLayoutReported');var('fxProbeFirstTick');var('fxProbeTickStart');var('fxProbeBucket')
 # One coordinate space: metadata and lyrics share the safe-area center.
 var('fxSafeCenter','#view_width*(.33+.635/2)',constant=False)
 header=g.find("Group[@name='aodSongInformation']");header.set('x','#fxSafeCenter');header.set('pivotX','0');header.set('pivotY','0')
 for t in header.findall('Text'):t.set('x',t.get('x').replace('#view_width*(.33+.635/2)','0'));t.set('alignV','top')
 image=header.find("Image[@name='fxCoverDisplay']");image.set('x','-#view_width*.635/2')
 # Wake the renderer in the binder callback, before waiting for a layout tick.
 receive=fn('fxReceive');changed=receive.find('IfCommand/Consequent')
 receive.insert(0,E.Element('VariableCommand',{'name':'fxCallbackResume','expression':'0','type':'number'}))
 receive.insert(1,E.Element('FunctionCommand',{'target':'fxReset','condition':'#isAodState*(not(#aod_enabled)+not(#aod_renderAllowed))'}))
 wake='#isAodState*#aod_enabled*#aod_renderAllowed'
 changed.insert(0,E.Element('FrameRateCommand',{'rate':'30','condition':wake}))
 changed.insert(1,E.Element('ExternalCommand',{'command':'resume','condition':wake}))
 changed.insert(2,E.Element('VariableCommand',{'name':'fxCallbackResume','expression':'1','type':'number','condition':wake}))
 for f in [fn('fxApply'),fn('fxAmbientStart')]:
  for p in f.iter():
   for c in list(p):
    if c.tag=='ExternalCommand'and c.get('command')=='resume':p.remove(c)
 for c in changed.findall('VariableCommand'):
  if c.get('name')=='fxSequence':c.set('requestUpdate','true')
 # enterAod's terminal rate=0 must not overwrite a synchronous binder response.
 enter=root.find("ExternalCommands/Trigger[@action='enterAod']")
 for c in list(enter):
  if c.tag=='FrameRateCommand':enter.remove(c);enter.insert(0,c)
 # All refresh reductions use the current lease, never a captured delayed state.
 idle=el(root,'Function',name='fxIdleRate')
 el(idle,'FrameRateCommand',rate='ifelse(#fxBusy+#fxProbeActive,30,ifelse(#fxAmbientActive*#aod_renderAllowed,1,0))',condition='#isAodState')
 for e in fn('fxFinish').iter('FrameRateCommand'):e.set('rate','ifelse(#fxProbeActive,30,ifelse(#fxAmbientActive*#aod_renderAllowed,1,0))')
 for e in fn('fxApply').findall('IfCommand/Alternate/FrameRateCommand'):e.set('rate','ifelse(#fxProbeActive,30,ifelse(#fxAmbientActive*#aod_renderAllowed,1,0))')
 for e in fn('fxAmbientStart').iter('FrameRateCommand'):e.set('condition','not(#fxBusy)*not(#fxProbeActive)*#aod_renderAllowed*#aod_enabled')
 for e in fn('fxApply').iter('FunctionCommand'):
  if e.get('target')=='fxAmbientStart':e.set('condition',e.get('condition','1')+'*#aod_enabled')
 for e in root.findall("VariableBinders/ContentProviderBinder[@name='fxCover']/Trigger/FrameRateCommand"):e.set('rate','ifelse(#fxBusy+#fxProbeActive,30,2)')
 for e in fn('fxApply').iter('IfCommand'):
  if '#fxWant*#isAodState' in e.get('ifCondition',''):e.set('ifCondition',e.get('ifCondition')+'*#aod_enabled')
 for c in fn('fxApply').iter('VariableCommand'):
  if c.get('name')=='fxStart':c.set('expression','#time')
 watch=var('fxTimeout','#fxBusy*ge(#time-#fxStart,550)',constant=False)
 gate=el(watch,'Trigger');call(gate,'fxWatchdog',condition='#fxBusy*ge(#time-#fxStart,550)')
 # Structured receipts: command / native property / unknown frame submission / unverified physical display.
 send=fn('fxReportSend');send.clear();send.set('name','fxReportSend')
 uri="'content://io.github.huleixin.tingyu.theme/aod-report?event='+@fxReportEvent+'&build='+@themeBuildId+'&engine='+@fxReportEngine+'&source='+@fxReportSource+'&reason='+@fxReportReason+'&row='+@aod_rowVersion+'&phase='+max(0,min(1,#fxReportPhase))+'&x='+#fxReportX+'&y='+#fxReportY+'&time='+#time+'&triggers='+#fxAnimationCount+'&requestedFps='+ifelse(#fxBusy+#fxProbeActive,30,ifelse(#fxAmbientActive,1,0))"
 setv(send,'fxReportUri',uri,'string');el(send,'BinderCommand',name='fxReport',command='refresh',condition='#aod_diagnostics*#isAodState')
 def report(p,event,engine='lyrics-keyframe',source='tick',reason='none',phase='#fxPhase',x='#fxSafeCenter',y='#fxCY'):
  setv(p,'fxReportEvent',"'"+event+"'",'string');setv(p,'fxReportEngine',"'"+engine+"'",'string');setv(p,'fxReportSource',"'"+source+"'",'string');setv(p,'fxReportReason',reason if reason.startswith('ifelse(')else"'"+reason+"'",'string')
  for n,v in [('Phase',phase),('X',x),('Y',y)]:setv(p,'fxReport'+n,v)
  call(p,'fxReportSend',condition='#aod_diagnostics')
 # Previous start/end reports already call the sender; set their explicit context first.
 for name in ['fxApply','fxFinish','fxCoverIdle']:
  f=fn(name)
  for p in f.iter():
   for c in list(p):
    if c.tag=='FunctionCommand'and c.get('target')=='fxReportSend':p.remove(c)
 begin=fn('fxApply').find('IfCommand/Consequent');setv(begin,'fxLyricsSampled','0');report(begin,'start',source='provider-row')
 end=fn('fxFinish').find('IfCommand/Consequent');report(end,'end',reason="ifelse(ge(#fxPhase,.999),'complete','timeout')")
 alternate=fn('fxApply').find('IfCommand/Alternate');report(alternate,'settle',reason="ifelse(not(#fxArmed),'bootstrap',ifelse(not(#aod_playing),'paused','seek-or-resume'))")
 watchdog=el(root,'Function',name='fxWatchdog');report(watchdog,'watchdog',reason='timeout');call(watchdog,'fxFinish')
 sample=var('fxLyricsMid','#fxBusy*ge(#fxPhase,.25)*not(#fxLyricsSampled)',constant=False)
 trigger=el(sample,'Trigger');multi=el(trigger,'MultiCommand',condition='#fxBusy*ge(#fxPhase,.25)*not(#fxLyricsSampled)');setv(multi,'fxLyricsSampled','1');report(multi,'property')
 # Independent one-second keyframe and Folme dots, only when diagnostics is enabled.
 phase=el(root,'Var',name='fxProbe',type='number');a=el(phase,'VariableAnimation',initPause='true',loop='false');el(a,'AniFrame',value='0',time='0',easeType='CubicEaseOut');el(a,'AniFrame',value='1',time='1000')
 var('fxProbeBin','-1');var('fxProbeLastBin','-1')
 visible='#aod_diagnostics*#fxProbeActive'
 left='#view_width*.42';right='#view_width*.88';span='#view_width*.46'
 el(g,'Circle',name='fxKeyDot',x=left+'+'+span+'*#fxProbe',y='#view_height*.73',r='14',fillColor='#ffe5edff',alpha='255-100*#fxProbe',visibility=visible)
 el(g,'Circle',name='fxFolmeDot',x=left,y='#view_height*.84',r='14',fillColor='#ffb2ead6',alpha='255',folmeMode='true',visibility=visible)
 for label,y in [('关键帧','#view_height*.73-32'),('Folme','#view_height*.84-32')]:el(g,'Text',x=left,y=y,text=label,size='22',color='#ffe5edff',visibility=visible)
 el(root,'FolmeState',name='fxProbeFrom',x=left,alpha='255');el(root,'FolmeState',name='fxProbeTo',x=right,alpha='155');el(root,'FolmeConfig',name='fxProbeEase',ease='0,1000')
 check=el(root,'Function',name='fxProbeCheck');q=el(check,'MultiCommand',condition="#isAodState*#aod_enabled*#aod_diagnostics*#aod_renderAllowed*not(#fxProbeActive)*(not(eqs(@fxProbeSeenRow,@aod_rowVersion))+not(#fxProbeLastEnabled))")
 setv(q,'fxProbeActive','1');setv(q,'fxProbeStarted','#aod_serverElapsedMs');setv(q,'fxProbeSeenRow','@aod_rowVersion','string');setv(q,'fxProbeLastBin','-1');setv(q,'fxProbeLayoutReported','0');setv(q,'fxProbeFirstTick','1')
 el(q,'FrameRateCommand',rate='30');el(q,'ExternalCommand',command='resume',condition='not(#fxCallbackResume)');el(q,'AnimationCommand',target='fxProbe',command='play(0,1000)');el(q,'FolmeCommand',target='fxFolmeDot',command='cancel');el(q,'FolmeCommand',target='fxFolmeDot',command='fromTo',states="'fxProbeFrom','fxProbeTo'",config="'fxProbeEase'")
 report(q,'probe-start','probe-keyframe','provider-row',phase='0',x=left,y='#view_height*.73');report(q,'probe-start','probe-folme','provider-row',phase='0',x=left,y='#view_height*.84')
 setv(check,'fxProbeLastEnabled','#aod_diagnostics');call(receive,'fxProbeCheck')
 # Sampling is driven by real native ticks, not Timer callbacks or high-frequency Provider polling.
 sampler=el(root,'Function',name='fxProbeSample')
 layout=el(sampler,'MultiCommand',condition='not(#fxProbeLayoutReported)');setv(layout,'fxProbeLayoutReported','1');report(layout,'probe-layout','probe-keyframe',phase='#fxProbe',x='#aodSongInformation.actual_x',y='#aodSongInformation.actual_y')
 report(sampler,'probe-property','probe-keyframe',phase='#fxProbe',x='#fxKeyDot.actual_x',y='#fxKeyDot.actual_y')
 report(sampler,'probe-property','probe-folme',phase='(#fxFolmeDot.x-'+left+')/('+span+')',x='#fxFolmeDot.actual_x',y='#fxFolmeDot.actual_y')
 tick=el(root,'Function',name='fxProbeTick')
 first=el(tick,'MultiCommand',condition='#fxProbeFirstTick');setv(first,'fxProbeTickStart','#time');setv(first,'fxProbeFirstTick','0')
 setv(tick,'fxProbeBucket','floor((#time-#fxProbeTickStart)/250)')
 q=el(tick,'MultiCommand',condition='not(eq(#fxProbeBucket,#fxProbeLastBin))');setv(q,'fxProbeLastBin','#fxProbeBucket');call(q,'fxProbeSample')
 q=el(tick,'MultiCommand',condition='ge(#time-#fxProbeTickStart,1100)')
 report(q,'probe-end','probe-keyframe',phase='#fxProbe',x='#fxKeyDot.actual_x',y='#fxKeyDot.actual_y',reason="ifelse(ge(#fxProbe,.999),'complete','timeout')");report(q,'probe-end','probe-folme',phase='(#fxFolmeDot.x-'+left+')/('+span+')',x='#fxFolmeDot.actual_x',y='#fxFolmeDot.actual_y',reason="ifelse(ge(#fxFolmeDot.x,#view_width*.879),'complete','timeout')")
 setv(q,'fxProbeActive','0');el(q,'AnimationCommand',target='fxProbe',command='pause');el(q,'FolmeCommand',target='fxFolmeDot',command='cancel');call(q,'fxIdleRate')
 watcher=var('fxProbeWatch','#fxProbeActive*#time',constant=False);watcher.set('threshold','1');call(el(watcher,'Trigger'),'fxProbeTick',condition='#fxProbeActive')
 reset=fn('fxReset');setv(reset,'fxProbeActive','0');setv(reset,'fxProbeLastEnabled','0');el(reset,'AnimationCommand',target='fxProbe',command='pause');el(reset,'FolmeCommand',target='fxFolmeDot',command='cancel')
 # Decorations occupy little pixel area but remain observable at rear-display scale.
 for e in g.find("Group[@name='fxDecoration']"):
  if e.tag=='Circle':e.set('r','4.5');e.set('alpha','72+22*sin(#fxAmbient*6.2831853)+ifelse(#fxBusy,18*sin(#fxPhase*3.14159265),0)');e.set('y',e.get('y').replace('+6*sin','+12*sin'))
  else:e.set('w','3');e.set('alpha','72+ifelse(#fxBusy,28*sin(#fxPhase*3.14159265),0)');e.set('h',e.get('h').replace('+2*(1+sin','+4*(1+sin'))
 # ContentProviderBinder.startQuery cancels its previous AsyncTask. Give different
 # engines and event types separate binders so concurrent receipts cannot cancel
 # one another. No polling or new Provider route is introduced.
 covergate=fn('fxCoverIdle').find('MultiCommand')
 if covergate is not None:report(covergate,'cover-bound','ambient',phase='0',x='#fxCoverDisplay.actual_x',y='#fxCoverDisplay.actual_y')
 binders=root.find('VariableBinders');old=binders.find("ContentProviderBinder[@name='fxReport']");binders.remove(old)
 for c in list(send):
  if c.tag=='BinderCommand':send.remove(c)
 channels={'lyrics-keyframe':['start','end','property','watchdog','settle'],'probe-keyframe':['probe-start','probe-property','probe-end','probe-layout'],'probe-folme':['probe-start','probe-property','probe-end'],'ambient':['cover-bound']}
 for i,(engine,events)in enumerate(channels.items()):
  for event in events:
   name='fxReceipt'+str(i)+event.replace('-','');uri_name=name+'Uri';var(uri_name,"''",'string')
   b=el(binders,'ContentProviderBinder',name=name,uriExp='@'+uri_name,columns='code',queryAtStart='false',updateInterval='0')
   el(b,'Variable',name=name+'Code',column='code',type='number')
   q=el(send,'MultiCommand',condition="#aod_diagnostics*#isAodState*eqs(@fxReportEngine,'"+engine+"')*eqs(@fxReportEvent,'"+event+"')")
   setv(q,uri_name,'@fxReportUri','string');el(q,'BinderCommand',name=name,command='refresh')
 # Scalar animation updates before shapes; measured property samples run after them.
 root.remove(g);root.append(g)
 root.remove(watcher);root.append(watcher)
