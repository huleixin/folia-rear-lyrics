"""Opt-in production-stage host with a bounded native fallback lease; no display wake commands."""
import xml.etree.ElementTree as E

def install(root, direct_video_uri=None):
 def el(p,t,**a):return E.SubElement(p,t,{k:str(v)for k,v in a.items()})
 def setv(p,n,v,t='number'):return el(p,'VariableCommand',name=n,expression=v,type=t,requestUpdate='true')
 def call(p,n,**a):return el(p,'FunctionCommand',target=n,**a)
 def js(p,expr,**a):return el(p,'WebViewCommand',target='stage',command='runjs',params=expr,**a)
 for n,v,t in [('webDynamicFps','0','number'),('webAodBeat','0','number'),('webIdleSlept','0','number'),('webIdleResume','0','number'),('webRetryAt','0','number'),('webRetried','0','number'),('webAodAck','0','number'),('webAodReady','0','number'),('webAodSong',"''",'string'),('webTrialSong',"''",'string'),('webAodFailed','0','number'),('webDeep','0','number'),('webHostPaused','0','number'),('webAodFailure',"''",'string')]:
  el(root,'Var',name=n,expression=v,type=t,const='true')
 # A private Xiaomi display can be absent from the application's DisplayManager list (UNKNOWN).
 # An explicit host AOD event permits one bounded trial in that case.
 has_song='not(#aod_idle)*gt(len(@aod_songId),0)'
 wallpaper_idle='not('+has_song+')'
 same_song="#webAodReady*"+has_song+"*eqs(@webAodSong,@aod_songId)"
 row_driven='gt(eq(#aod_displayState,4)+eq(#aod_displayState,0),0)*#webHostPaused*#isAodState*'+same_song
 # Active doze can still present frames after the bright surface's pause callback.
 active_host='gt(#aod_renderAllowed+eq(#aod_displayState,0)*not(#webHostPaused),0)'
 renderable='gt('+active_host+'+eq(#aod_displayState,4)*not(#webHostPaused)+'+row_driven+',0)'
 can_start='#aod_enabled*#aod_displayMode*'+has_song+'*'+renderable
 candidate='#isAodState*not(#webDeep)*'+can_start
 eligible=candidate+'*not(#webAodFailed)'
 claimed="#webAodAck*#webAodReady*gt(len(@aod_songId),0)*eqs(@webAodSong,@aod_songId)"
 # Evaluate ownership before either surface's visibility in the same tick.
 def before_view(name,expr):
  root.insert(list(root).index(root.find('WebView')),E.Element('Var',{'name':name,'expression':expr}))
 before_view('webAodHasFrame',claimed)
 before_view('webFollow',eligible+'*#webAodHasFrame')
 before_view('webBoot',eligible+'*not(#webFollow)')
 before_view('webRetryWaiting',candidate+'*#webAodFailed*not(#webRetried)*gt(#webRetryAt,0)*'+active_host)
 has_text='gt(len(@aod_title)+len(@aod_previous)+len(@aod_current)+len(@aod_next),0)*'+has_song
 before_view('aodHasText',has_text)
 for name in ('webStandbyReady','atlasStart'):
  el(root,'Var',name=name,type='number',expression='0',const='true')
 bright_idle='not(#isAodState)*not(#webDeep)*'+wallpaper_idle
 wants_atlas=bright_idle+"*eqs(@poster_kind,'video')"
 before_view('atlasVisibleSession',wants_atlas)
 atlas_switch=el(root.find("Var[@name='atlasVisibleSession']"),'Trigger')
 el(atlas_switch,'BinderCommand',name='standbyAtlas',command='refresh')
 before_view('atlasOwnsVideo','#atlasVisibleSession*not(#atlas_failed)')
 before_view('atlasReady',"#atlasOwnsVideo*gt(#atlas_frames,1)*eqs(@atlas_id,@poster_id)")
 atlas_ready=el(root.find("Var[@name='atlasReady']"),'Trigger')
 setv(atlas_ready,'atlasStart','#time')
 before_view('atlasElapsed','max(0,#time-#atlasStart)')
 before_view('atlasRunning','#atlasReady*gt(#atlas_loop+lt(#atlasElapsed,#atlas_duration),0)')
 before_view('atlasFrame','min(#atlas_frames-1,floor((#atlasElapsed%max(1,#atlas_duration))*#atlas_frames/max(1,#atlas_duration)))')
 before_view('atlasFps','ifelse(#atlasRunning,min(12,ceil(#atlas_frames*1000/max(1,#atlas_duration))),0)')
 cadence=el(root.find("Var[@name='atlasFps']"),'Trigger')
 el(cadence,'FrameRateCommand',rate='#atlasFps',condition='#atlasOwnsVideo')
 before_view('webBrightReady',same_song+'+'+wallpaper_idle+'*#webStandbyReady')
 view=root.find('WebView')
 # The full stage must keep the same compositor bounds across wake and AOD.
 view.set('x','0')
 view.set('visibility','not(#webDeep)*gt(not(#isAodState)*not(#atlasOwnsVideo)+#webBoot+#webFollow,0)')
 view.set('alpha','255*ifelse(#isAodState,#webFollow,gt(#webBrightReady,0))')
 view.set('cachePage','true')
 native=root.find("Group[@name='monetAod']")
 # The host can pause its WebView in DOZE or DOZE_SUSPEND while still displaying native content.
 # 精简歌词只作为回退：仅在“精简歌词”显示方式，或舞台连续失败 600ms 后出现。
 # 双击息屏会立即进入 AOD，舞台尚在启动，原先原生歌词会先亮一帧再被舞台替换。
 fallback_index=list(root).index(root.find('WebView'))
 fallback_at=E.Element('Var',{'name':'webFallbackAt','expression':'0','type':'number'})
 root.insert(fallback_index,fallback_at)
 fallback_edge=E.Element('Var',{'name':'webFallbackEdge','expression':'#webAodFailed','threshold':'1','type':'number'})
 root.insert(fallback_index+1,fallback_edge)
 el(el(fallback_edge,'Trigger'),'VariableCommand',name='webFallbackAt',expression='#time',
    condition='#webAodFailed*not(#webFallbackAt)')
 before_view('webFallbackReady','#webAodFailed*gt(#webFallbackAt,0)*ge(#time-#webFallbackAt,600)')
 native.set('visibility','#isAodState*'+has_song+'*#aod_enabled*not(#webFollow)*(not(#aod_displayMode)+#webFallbackReady)')
 native.attrib.update(x='0',y='0',w='#view_width',h='#view_height',clip='true')
 # Burn-in shifts apply to lyrics. A fixed backing covers the whole panel,
 # including the transparent edges of the WebView stage during its shift.
 base=native.find('Rectangle')
 native.remove(base)
 base.attrib.update(name='aodStageBackdrop',visibility='#isAodState*'+has_song)
 root.insert(list(root).index(view),base)
 for group in native.findall('Group'):
  group.set('visibility','('+group.get('visibility','1')+')*#aodHasText')
  for axis in ('x','y'):
   group.set(axis,'('+group.get(axis,'0')+')+#aod_offset'+axis.upper())
 for key,column in [('P','previous'),('C','current'),('N','next')]:
  row=native.find("Group[@name='fxStatic']/Group[@name='fxStatic"+key+"']")
  row.set('y','ifelse(#webDeep,#fxNew'+key+'Y,#fx'+key+'Y)')
  row.find('Text').set('textExp','ifelse(#webDeep,@aod_'+column+',@fxShown'+key+')')
 # The bundled default and a delivered custom poster are exclusive. A row with a
 # custom ID is returned only when the provider can supply its matching JPEG.
 binders=root.find('VariableBinders')
 poster=el(binders,'ContentProviderBinder',name='standbyPoster',uri='content://io.github.huleixin.tingyu.theme/aod-poster',
            columns='bitmap,id,width,height,x,y,zoom,kind',queryAtStart='true',updateInterval='-1',vigilant='true')
 for col,kind in [('bitmap','blob.bitmap'),('id','string'),('width','double'),('height','double'),('x','double'),('y','double'),('zoom','double'),('kind','string')]:
  el(poster,'Variable',name='poster_'+col,column=col,type=kind)
 if direct_video_uri:
  poster.set('columns',poster.get('columns')+',revision')
  el(poster,'Variable',name='poster_revision',column='revision',type='string')
 el(el(poster,'Trigger'),'ExternCommand',command='__requestUpdate',condition='#isAodState*'+wallpaper_idle)
 atlas=el(binders,'ContentProviderBinder',name='standbyAtlas',
          uriExp="'content://io.github.huleixin.tingyu.theme/standby-atlas?bright='+ifelse(#atlasVisibleSession,'1','0')",
          columns='bitmap,id,frames,stride,width,height,duration,loop,failed',queryAtStart='false',updateInterval='-1',vigilant='true')
 for col,kind in [('bitmap','blob.bitmap'),('id','string')]+[(n,'number') for n in ('frames','stride','width','height','duration','loop','failed')]:
  el(atlas,'Variable',name='atlas_'+col,column=col,type=kind)
 setv(el(atlas,'Trigger'),'atlasStart','#time')
 idle=E.Element('Group',name='idlePoster',
                visibility='ifelse(#isAodState,'+wallpaper_idle+',gt(#atlasOwnsVideo+not(#webBrightReady),0))')
 def image_bounds(w,h,x,y,zoom):
  scale='max(#view_width/('+w+'),#view_height/('+h+'))*('+zoom+')'
  width='('+w+')*'+scale;height='('+h+')*'+scale
  return dict(w=width,h=height,x='(#view_width-('+width+'))*('+x+')',y='(#view_height-('+height+'))*('+y+')')
 default="eqs(@poster_id,'default')"
 custom="gt(len(@poster_id),0)*not("+default+")"
 el(idle,'Image',name='defaultPoster',src='aod/standby.jpg',visibility='not('+custom+')',
    **image_bounds('900','600','ifelse('+default+',#poster_x,.5)','ifelse('+default+',#poster_y,.5)','ifelse('+default+',max(1,#poster_zoom),1)'))
 frame_bounds=image_bounds('max(1,#poster_width)','max(1,#poster_height)','#poster_x','#poster_y','max(1,#poster_zoom)')
 el(idle,'Image',name='poster_bitmap',src='poster_bitmap',srcType='BitmapVar',visibility=custom,**frame_bounds)
 # Keep the frame mask and atlas placement in the same MAML coordinate space.
 # BitmapVar source rectangles can sample neighboring cells on the rear host.
 frame_viewport=el(idle,'Group',name='standbyFrameViewport',clip='true',visibility='#atlasRunning',**frame_bounds)
 columns='max(1,#atlas_stride)'
 rows='max(1,ceil(#atlas_frames/'+columns+'))'
 frame_width='('+frame_bounds['w']+')'
 frame_height='('+frame_bounds['h']+')'
 el(frame_viewport,'Image',name='atlas_bitmap',src='atlas_bitmap',srcType='BitmapVar',align='left',alignV='top',
    x='-(#atlasFrame%'+columns+')*'+frame_width,y='-floor(#atlasFrame/'+columns+')*'+frame_height,
    w=columns+'*'+frame_width,h=rows+'*'+frame_height,
    alpha='ifelse(#atlas_loop,255,min(255,max(0,(#atlas_duration-#atlasElapsed)*255/120)))')
 root.insert(list(root).index(view),idle)
 el(native,'Text',name='webCompatibility',x='#view_width*.6475',y='#view_height*.94',w='#view_width*.63',align='center',size='22',color='#ffb6c8c0',text='舞台息屏兼容受限，已回退精简歌词',visibility='#aod_displayMode*#webAodFailed*#aodHasText')
 binder=root.find("VariableBinders/ContentProviderBinder[@name='aod']")
 for n in ['displayMode','displayState','idle']:
  binder.set('columns',binder.get('columns')+','+n);el(binder,'Variable',name='aod_'+n,type='number',column=n)
 # DOZE_SUSPEND remains provider-row driven. Active DOZE may request frames
 # only during timed lyric movement. The host is free to clamp this request.
 host_rate='ifelse('+row_driven+',1,max(1,min(30,#webDynamicFps)))'
 fps_var=el(root,'Var',name='webHostCadence',expression=host_rate,threshold='1')
 el(el(fps_var,'Trigger'),'FrameRateCommand',rate=host_rate,condition=eligible)
 standby=el(view.find('Triggers'),'Trigger',action='standbyState')
 el(standby,'ExternCommand',command='__requestUpdate')
 # Native animation and WebView never own the visible AOD surface together.
 for element in root.iter():
  if element.tag=='FrameRateCommand':element.set('rate','ifelse(#webDeep,0,ifelse(#webFollow,'+host_rate+',max(#webBoot,'+element.get('rate')+')))')
  if element.tag=='ExternalCommand'and element.get('command')=='resume':element.set('condition','('+element.get('condition','1')+')*not(#webFollow)*not(#webDeep)')
 for parent in root.iter():
  for command in parent.findall('FunctionCommand'):
   if command.get('target')=='fxReceive':command.set('condition','('+command.get('condition','1')+')*not(#webFollow)*not(#webDeep)')
 trigger=binder.find('Trigger')
 trigger.find("FunctionCommand[@target='fxReceive']").set('condition','#isAodState*#aod_enabled*not(#webFollow)*not(#webDeep)*'+has_text)
 call(trigger,'fxReset',condition='#isAodState*not(#aod_enabled*('+has_text+'))*(#fxArmed+#fxAmbientActive+#fxProbeActive)')
 # Restart a trial only for a new song or newly enabled policy, never on each lyric update.
 start=E.Element('MultiCommand',{'condition':candidate+'*not(eqs(@webTrialSong,@aod_songId))'})
 setv(start,'webTrialSong','@aod_songId','string');setv(start,'webRetried','0');setv(start,'webRetryAt','0')
 setv(start,'webAodAck','0');setv(start,'webAodFailed','0')
 setv(start,'webDrawPending','0')
 trigger.insert(0,start)
 trigger.insert(1,E.Element('VariableCommand',{'name':'webTrialSong','expression':"''",'type':'string','condition':'#aod_idle+not(#aod_displayMode)+not(gt(len(@aod_songId),0))'}))
 trigger.insert(2,E.Element('FrameRateCommand',{'rate':host_rate,'condition':eligible}))
 # In Xiaomi MAML, arithmetic products have a numeric value but evaluateStr()
 # can return null. Explicit string branches keep every runjs argument present.
 flag=lambda condition:"ifelse("+condition+",'1','0')"
 policy="'window.themeAodState && window.themeAodState('+#aod_displayMode+','+"+flag(can_start)+"+','+#aod_displayState+','+#webAodFailed+','+"+flag(row_driven)+"+','+"+flag(wallpaper_idle)+"+')'"
 # Some hosts send resume before the display row catches up, or omit exitAod entirely.
 # Ignore a stale ON sample from the entry edge until there is a resume or a real sleep/wake.
 idle_aod='#isAodState*'+wallpaper_idle
 before_view('nativeIdleAod',idle_aod)
 el(el(root.find("Var[@name='nativeIdleAod']"),'Trigger'),'ExternCommand',command='__requestUpdate',condition='#isAodState')
 el(trigger,'VariableCommand',name='webIdleSlept',expression='1',condition=idle_aod+'*gt(eq(#aod_displayState,1)+eq(#aod_displayState,3)+eq(#aod_displayState,4),0)')
 wake_condition=idle_aod+'*eq(#aod_displayState,2)*gt(#webIdleSlept+#webIdleResume,0)'
 call(trigger,'webWakeIdle',condition=wake_condition)
 wake=el(root,'Function',name='webWakeIdle')
 for name in ['isAodState','webDeep','webHostPaused','webIdleSlept','webIdleResume']:
  setv(wake,name,'0')
 setv(wake,'life',"'exitAod'",'string')
 el(wake,'BinderCommand',name='standbyAtlas',command='refresh')
 el(wake,'FrameRateCommand',rate='10')
 js(wake,"'window.themeLifecycle && window.themeLifecycle(\"exitAod\")'")
 setv(wake,'nativeEvent',"'exitAod'",'string');call(wake,'nativeReport')
 js(trigger,policy,condition='not(#webDeep)')
 boot_var=root.find("Var[@name='webBoot']");boot_var.set('threshold','1')
 boot=el(boot_var,'Trigger')
 js(boot,policy,condition='#webBoot')
 js(boot,"'window.themeLifecycle && window.themeLifecycle(\"enterAod\")'",condition='#webBoot')
 # Use the host clock already running for the AOD lease. WebView timers and RAF may be frozen.
 setv(trigger,'webRowAt','#time')
 # The first provider callback can run before the next layout tick. In particular,
 # enterAod cleared webAodAck, so requiring webFollow would wait for WebView RAF.
 pulse=eligible+'*#aod_playing'
 monitored=pulse+'*'+active_host+'*not(#webHostPaused)'
 el(trigger,'VariableCommand',name='webDrawPending',expression='0',condition='not('+monitored+')')
 command="'window.themeAodFrame && window.themeAodFrame('+#aod_generation+','+#aod_serverElapsedMs+','+#aod_positionMs+','+max(0,#time-#webRowAt)+')'"
 draw=el(root,'Function',name='webRequestDraw')
 pending=el(draw,'MultiCommand',condition=monitored+'*not(#webDrawPending)')
 setv(pending,'webDrawSince','#time');setv(pending,'webDrawPending','1')
 js(draw,command)
 call(trigger,'webRequestDraw',condition=pulse)
 tick=el(root,'Var',name='webPlaybackSecond',expression='ifelse('+pulse+',floor(#time/1000),0)',threshold='1')
 call(el(tick,'Trigger'),'webRequestDraw',condition=pulse+'*not('+row_driven+')')
 # WebView.runjs posts to Android's UI thread. Request the host update AFTER the
 # page advances the committed stage, rather than only when the provider row arrives.
 present=el(view.find('Triggers'),'Trigger',action='aodStageDrawn')
 accepted=el(present,'MultiCommand',condition=pulse+'*'+same_song)
 setv(accepted,'webDrawPending','0')
 el(accepted,'ExternCommand',command='__requestUpdate')
 signal=root.find("VariableBinders/ContentProviderBinder[@name='stateSignal']/Trigger/WebViewCommand")
 signal.set('condition',view.get('visibility'))
 for event in ['init','resume','pause','enterAod','exitAod']:
  t=root.find("ExternalCommands/Trigger[@action='"+event+"']")
  for c in list(t):t.remove(c)
  if event in ['enterAod','exitAod']:setv(t,'isAodState','1'if event=='enterAod'else'0')
  # Host AOD may outlive the bright surface and change from idle to playing without a resume.
  # During that session the provider policy suspends JS for simple, idle, OFF and DOZE_SUSPEND.
  if event in ['init','resume','pause','exitAod']:setv(t,'webHostPaused','1' if event=='pause' else '0')
  if event=='pause':setv(t,'webDrawPending','0')
  setv(t,'webDeep','not(#isAodState)' if event=='pause' else '0')
  if event=='enterAod':
   setv(t,'webIdleSlept','0');setv(t,'webIdleResume','0')
   setv(t,'webDrawPending','0')
   setv(t,'webAodAck','0');setv(t,'webTrialSong',"''",'string');setv(t,'webRetryAt','0');setv(t,'webRetried','0');setv(t,'webAodFailed','0');setv(t,'webAodFailure',"''",'string');setv(t,'webFallbackAt','0')
  value="ifelse(#isAodState,'enterAod','resume')"if event=='resume'else"'"+event+"'"
  if event=='pause':value="ifelse(#webDeep,'pause','enterAod')"
  if event=='resume':
   el(t,'VariableCommand',name='webIdleResume',expression='1',condition=idle_aod)
  setv(t,'life',value,'string')
  setv(t,'webStandbyReady','0')
  el(t,'FrameRateCommand',rate='ifelse(#webDeep,0,ifelse(#isAodState,#webFollow,10))')
  el(t,'BinderCommand',name='aod',command='refresh',condition='not(#webDeep)')
  el(t,'BinderCommand',name='standbyAtlas',command='refresh')
  if event=='resume':call(t,'webWakeIdle',condition=wake_condition)
  js(t,policy)
  js(t,"'window.themeLifecycle && window.themeLifecycle(\"'+@life+'\")'")
  call(t,'fxReset');call(t,'fxReceive',condition='#isAodState*#aod_enabled*#aodHasText*not(#webFollow)*not(#webDeep)')
  el(t,'FrameRateCommand',rate=host_rate,condition=eligible)
  setv(t,'nativeEvent',"'"+event+"'",'string');call(t,'nativeReport')
  if event in ('enterAod','pause'):
   el(t,'ExternCommand',command='__requestUpdate',condition=idle_aod)
 # A quiet or suspended stage owes no frames. Watch the first outstanding draw.
 expired=monitored+'*#webDrawPending*ge(#time-#webDrawSince,8000)'
 watch=el(root,'Var',name='webLeaseExpired',expression=expired,threshold='1')
 t=el(watch,'Trigger');q=el(t,'MultiCommand',condition=expired)
 setv(q,'webDrawPending','0')
 setv(q,'webRetryAt','#time+4000')
 setv(q,'webAodFailed','1')
 setv(q,'webAodFailure',"'stage draw receipt timeout'",'string')
 setv(q,'nativeEvent',"'aod-draw-timeout'",'string');call(q,'nativeReport')
 call(q,'fxReceive')
 # Try once per song/AOD session, only while the host can accept frames.
 retry='#webRetryWaiting*ge(#time,#webRetryAt)'
 t=el(el(root,'Var',name='webRetryDue',expression=retry,threshold='1'),'Trigger')
 attempt=el(t,'MultiCommand',condition=retry)
 setv(attempt,'webRetried','1');setv(attempt,'webAodAck','0')
 setv(attempt,'webAodFailed','0');setv(attempt,'webFallbackAt','0')
 setv(attempt,'nativeEvent',"'aod-stage-retry'",'string');call(attempt,'nativeReport')
 js(attempt,policy)
 js(attempt,"'window.themeLifecycle && window.themeLifecycle(\"enterAod\")'")
 # Failure from any renderer uses exactly the same native fallback path.
 watch=el(root,'Var',name='webFallbackWatch',expression='#isAodState*#webAodFailed*not(#webDeep)',threshold='1')
 call(el(watch,'Trigger'),'fxReceive',condition='#isAodState*#webAodFailed*not(#webDeep)')

 # A stopped Web renderer must not keep polling behind the native fallback surface.
 js(q,"'window.themeSuspendForFallback && window.themeSuspendForFallback()'")
 t=watch.find('Trigger')
 js(t,"'window.themeSuspendForFallback && window.themeSuspendForFallback()'",condition='#isAodState*#webAodFailed*not(#webDeep)')
 for e in root.iter('FrameRateCommand'):
  e.set('rate','ifelse(#webDeep+'+idle_aod+',0,ifelse(#atlasOwnsVideo,#atlasFps,ifelse(#webRetryWaiting,1,ifelse('+row_driven+'*#webFollow,0,'+e.get('rate')+'))))')
 if direct_video_uri:
  from themeStandbyDirect import install_direct_video
  install_direct_video(root,binders,poster,idle,frame_viewport,view,direct_video_uri)
