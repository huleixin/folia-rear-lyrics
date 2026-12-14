import xml.etree.ElementTree as E

def build_aod(root):
 g=root.find("Group[@name='monetAod']")
 for child in list(g):g.remove(child)
 for child in list(root):
  name=child.get('name','')
  if name.startswith('fx') or name=='aodInfoVisible':root.remove(child)
 def el(parent,tag,**attrs):return E.SubElement(parent,tag,{k:str(v) for k,v in attrs.items()})
 def var(n,v='0',t='number',const=False):return el(root,'Var',name=n,type=t,expression=v,**({'const':'true'}if const else {}))
 def setv(p,n,v,t='number'):return el(p,'VariableCommand',name=n,type=t,expression=v)
 def fun(n):return el(root,'Function',name=n)
 def call(p,n,**kw):return el(p,'FunctionCommand',target=n,**kw)
 def branch(p,expr):q=el(p,'IfCommand',ifCondition=expr);return el(q,'Consequent'),el(q,'Alternate')
 strings=['ShownP','ShownC','ShownN','OldP','OldC','OldN','Song','Token','Generation']
 for n in strings:var('fx'+n,"''",'string',True)
 for n in ['Armed','Busy','Sequence','Want','Index','LastWall','LastPos','LastPlaying','Start','OldPY','OldCY','OldNY','PY','CY','NY','OldCH','CurrentH','LastHeader','Fallback','OldFallback']:
  var('fx'+n,'0',const=True)
 var('fxIncomingToken',"strReplaceAll(@aod_lineVersion,':[0-9]+$','')",'string')
 var('fxIncomingGeneration',"substr(@aod_lineVersion,0,strIndexOf(@aod_lineVersion,':'))",'string')
 var('fxIncomingIndex',"eval(substr(@fxIncomingToken,strIndexOf(@fxIncomingToken,':')+1,len(@fxIncomingToken)-strIndexOf(@fxIncomingToken,':')-1))")
 var('aodInfoVisible',"eqs(@aodInfoSongId,@aod_songId)*not(eqs(@aodInfoTitle,''))")
 # Only three hidden metrics, measured at the final font size before layout commit.
 for key,size in [('previous',40),('current',68),('next',40)]:
  el(root,'Text',name='fxMeasure'+key,x='-20000',y='0',w='#view_width*.635',size=size,textExp='@aod_'+key,multiLine='true',spacingMult='1.16',alpha='0',fontFamily='sans-serif',bold='true' if key=='current'else'false')
 var('fxNewPH','max(#fxMeasureprevious.text_height,40*1.16)');var('fxNewCH','max(#fxMeasurecurrent.text_height,68*1.16)');var('fxNewNH','max(#fxMeasurenext.text_height,40*1.16)')
 # Song header is independent of the lyric group's per-line geometry.
 var('fxHeaderH',"ifelse(#aodInfoVisible,44*1.16+ifelse(eqs(@aodInfoArtist,''),0,34*1.16+6),0)")
 var('fxAreaTop','#view_height*.09+#fxHeaderH+ifelse(#aodInfoVisible,30,0)')
 var('fxAreaBottom','#view_height-32');var('fxCenter','(#fxAreaTop+#fxAreaBottom)/2')
 var('fxNewPY','#fxCenter-(#fxNewPH+#fxNewCH+#fxNewNH+28)/2')
 var('fxNewCY','#fxNewPY+#fxNewPH+14');var('fxNewNY','#fxNewCY+#fxNewCH+14')
 # Folme animates one native progress property. No JavaScript or repeating timer.
 el(root,'Group',name='fxProgress',folmeMode='true',y='1')
 el(root,'FolmeState',name='fxZero',y='0');el(root,'FolmeState',name='fxOne',y='1')
 el(root,'FolmeConfig',name='fxEase',ease='6,360',onComplete="'fxFinish'")
 def folme(p,cmd,**kw):return el(p,'FolmeCommand',target='fxProgress',command=cmd,**kw)
 cancel=fun('fxCancel');folme(cancel,'cancel');setv(cancel,'fxBusy','0')
 finish=fun('fxFinish');yes,no=branch(finish,'#fxBusy');setv(yes,'fxBusy','0');folme(yes,'setTo',states="'fxOne'");el(yes,'FrameRateCommand',rate='0',condition='#isAodState')
 deadline=fun('fxDeadline');el(deadline,'FunctionCommand',target='fxFinish',condition='#fxBusy*ge(#time_sys-#fxStart,500)')
 reset=fun('fxReset');call(reset,'fxCancel');setv(reset,'fxArmed','0');el(reset,'FrameRateCommand',rate='0',condition='#isAodState')
 receive=fun('fxReceive')
 changed="not(eqs(@fxToken,@fxIncomingToken))*#isAodState"
 corrected="not(eqs(@fxShownC,@aod_current))+not(eqs(@fxShownP,@aod_previous))+not(eqs(@fxShownN,@aod_next))"
 yes,no=branch(receive,'('+changed+')+('+corrected+')+not(#fxArmed)+not(eqs(@fxSong,@aod_songId))')
 eligible="not(#fxBusy)*#fxArmed*#isAodState*eqs(@fxSong,@aod_songId)*eqs(@fxGeneration,@fxIncomingGeneration)*(#fxIncomingIndex==#fxIndex+1)*#aod_playing*#fxLastPlaying*eqs(@fxShownC,@aod_previous)*eqs(@fxShownN,@aod_current)"
 setv(yes,'fxWant',eligible);setv(yes,'fxOldFallback','#fxFallback');call(yes,'fxCancel')
 for dst,src in [('OldP','ShownP'),('OldC','ShownC'),('OldN','ShownN')]:setv(yes,'fx'+dst,'@fx'+src,'string')
 for dst,src in [('OldPY','PY'),('OldCY','CY'),('OldNY','NY'),('OldCH','CurrentH')]:setv(yes,'fx'+dst,'#fx'+src)
 for dst,src in [('ShownP','previous'),('ShownC','current'),('ShownN','next')]:setv(yes,'fx'+dst,'@aod_'+src,'string')
 for dst,src in [('Song','aod_songId'),('Token','fxIncomingToken'),('Generation','fxIncomingGeneration')]:setv(yes,'fx'+dst,'@'+src,'string')
 setv(yes,'fxIndex','#fxIncomingIndex');setv(yes,'fxSequence','#fxSequence+1');el(yes,'FrameRateCommand',rate='30',condition='#isAodState')
 apply=fun('fxApply')
 for dst,src in [('PY','NewPY'),('CY','NewCY'),('NY','NewNY'),('CurrentH','NewCH')]:setv(apply,'fx'+dst,'#fx'+src)
 # Wrapping changes topology: use bounded displacement/fade rather than shrinking text.
 setv(apply,'fxFallback','gt(#fxOldCH,68*1.3)+gt(#fxNewCH,68*1.3)+gt(#fxNewPH,40*1.3)+gt(#fxNewNH,40*1.3)')
 y,n=branch(apply,'#fxWant*#isAodState*lt(#time_sys-#fxLastWall,12000)*lt(abs((#aod_positionMs-#fxLastPos)-(#time_sys-#fxLastWall)),1500)')
 setv(y,'fxBusy','1');setv(y,'fxStart','#time_sys');folme(y,'fromTo',states="'fxZero','fxOne'",config="'fxEase'");el(y,'FrameRateCommand',rate='30');call(y,'fxDeadline',delay='550')
 folme(n,'setTo',states="'fxOne'");el(n,'FrameRateCommand',rate='0',condition='#isAodState');setv(apply,'fxArmed','1')
 for dst,src in [('LastWall','time_sys'),('LastPos','aod_positionMs'),('LastPlaying','aod_playing')]:setv(apply,'fx'+dst,'#'+src)
 el(g,'Rectangle',x='0',y='0',w='#view_width',h='#view_height',fillColor='#ff000000')
 header=el(g,'Group',name='aodSongInformation',visibility='#aodInfoVisible',y='#view_height*.09')
 for name,value,size,y,alpha in [('aodSongTitle','aodInfoTitle',44,'0',190),('aodSongArtist','aodInfoArtist',34,'44*1.16+6',155)]:
  el(header,'Text',name=name,textExp='@'+value,size=size,y=y,x='#view_width*(.33+.635/2)',w='#view_width*.635',align='center',fontFamily='sans-serif-medium',color='#ffd4ded9',alpha=alpha,multiLine='false',visibility="not(eqs(@"+value+",''))")
 p='#fxProgress.y'
 def text(parent,name,content,size,y,alpha,bold=False,scale='1'):
  row=el(parent,'Group',name=name,x='#view_width*(.33+.635/2)',y=y,scaleX=scale,scaleY=scale,pivotX='0',pivotY='0',alpha=alpha)
  el(row,'Text',textExp=content,size=size,x='0',y='0',w='#view_width*.635',align='center',alignV='top',multiLine='true',spacingMult='1.16',fontFamily='sans-serif'if bold else'sans-serif-medium',bold='true'if bold else'false',color='@aod_color')
 static=el(g,'Group',name='fxStatic',visibility='not(#fxBusy)')
 for key,size,y,alpha,bold in [('P',40,'#fxPY',165,False),('C',68,'#fxCY',235,True),('N',40,'#fxNY',165,False)]:text(static,'fxStatic'+key,'@fxShown'+key,size,y,alpha,bold)
 rolling=el(g,'Group',name='fxRolling',visibility='#fxBusy*not(#fxFallback)')
 text(rolling,'fxLeaving','@fxOldP',40,'#fxOldPY-24*'+p,'165*(1-'+p+')')
 text(rolling,'fxDemoting','@fxOldC',68,'#fxOldCY+(#fxPY-#fxOldCY)*'+p,'235-70*'+p,True,'1+(40/68-1)*'+p)
 text(rolling,'fxPromoting','@fxShownC',68,'#fxOldNY+(#fxCY-#fxOldNY)*'+p,'165+70*'+p,True,'40/68+(1-40/68)*'+p)
 text(rolling,'fxArriving','@fxShownN',40,'#fxNY+22*(1-'+p+')','165*'+p)
 fallback=el(g,'Group',name='fxWrappedFade',visibility='#fxBusy*#fxFallback')
 for key,size,y,alpha,bold in [('P',40,'#fxPY',165,False),('C',68,'#fxCY',235,True),('N',40,'#fxNY',165,False)]:
  text(fallback,'fxFadeOld'+key,'@fxOld'+key,size,'#fxOld'+('PY'if key=='P'else'CY'if key=='C'else'NY')+'-12*'+p,str(alpha)+'*(1-'+p+')',bold)
  text(fallback,'fxFadeNew'+key,'@fxShown'+key,size,y+'+12*(1-'+p+')',str(alpha)+'*'+p,bold)
 deco=el(g,'Group',name='fxDecoration')
 for i,(x,y) in enumerate([(.39,.32),(.91,.39),(.44,.84),(.86,.83)]):el(deco,'Circle',x=f'#view_width*{x}',y=f'#view_height*{y}-ifelse(#fxBusy,5*sin({p}*3.14159265),0)',r='1.7',fillColor='@aod_color',alpha=f'ifelse(#fxBusy,24*sin({p}*3.14159265),0)')
 for i in range(7):el(deco,'Rectangle',x=f'#view_width*(.6475)+{(i-3)*8}',y='#view_height-18',w='2',h=f'2+ifelse(#fxBusy,{3+i%3}*sin({p}*3.14159265),0)',fillColor='@aod_color',alpha=f'ifelse(#fxBusy,26*sin({p}*3.14159265),8)')
 # Tick after measurement elements. Counter avoids edge-trigger loss when rate returns to zero.
 watch=var('fxLayoutWatch','#fxSequence');watch.set('threshold','1');call(el(watch,'Trigger'),'fxApply')
 binder=root.find("VariableBinders/ContentProviderBinder[@name='aod']/Trigger")
 for child in list(binder):
  if child.tag=='FrameRateCommand':binder.remove(child)
 binder.insert(0,E.Element('FunctionCommand',{'target':'fxReceive'}))
 for trigger in root.findall('ExternalCommands/Trigger'):
  if trigger.get('action')in ['init','resume','pause','enterAod','exitAod']:trigger.insert(0,E.Element('FunctionCommand',{'target':'fxReset'}))

 # Native tick order: measure -> layout/animation commit -> visible rows, no stale first frame.
 root.remove(g);root.append(g)
