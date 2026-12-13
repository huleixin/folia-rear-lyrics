"""Targeted command/tick tests. This is not system or physical AOD rendering."""
import sys,re,math,json,zipfile,xml.etree.ElementTree as E
from pathlib import Path
from urllib.parse import parse_qs,urlsplit
root=E.fromstring(zipfile.ZipFile(sys.argv[1]).read('manifest.xml'))

def ifelse(*args):
 for cond,value in zip(args[0:-1:2],args[1:-1:2]):
  if cond:return value
 return args[-1]

class Runtime:
 def __init__(self):
  self.v={'view_width':976,'view_height':596,'isAodState':1,'time':10000,'time_sys':10000};self.frames=[];self.anim={};self.folme={};self.reports=[];self.frozen=set();self.plays={};self.redraws=0
  self.functions={e.get('name'):e for e in root.findall('Function')};self.vars=root.findall('Var')
  for e in self.vars:
   if e.get('const')=='true':self.v[e.get('name')]=self.eval(e.get('expression','0'))
  self.v['isAodState']=1
 def eval(self,s):
  s=re.sub(r'([#@])([A-Za-z0-9_.]+)',lambda m:'get('+repr(m[2])+','+repr(m[1])+')',s)
  s=s.replace('not(','notf(')
  scope=dict(get=lambda n,t:self.v.get(n,''if t=='@'else 0),notf=lambda a:int(not a),eqs=lambda a,b:int(str(a)==str(b)),eq=lambda a,b:int(a==b),ge=lambda a,b:int(a>=b),gt=lambda a,b:int(a>b),lt=lambda a,b:int(a<b),ifelse=ifelse,substr=lambda s,a,b:s[int(a):int(a)+int(b)],strIndexOf=lambda s,c:s.find(c),len=len,max=max,min=min,abs=abs,sin=math.sin,floor=math.floor,ceil=math.ceil,int=int,formatFloat=lambda fmt,value:fmt%value)
  return eval(s,{'__builtins__':{}},scope)
 def run(self,name):
  if name=='nativeReport':return
  if name=='fxReportSend':
   if self.v.get('aod_diagnostics')and self.v.get('isAodState'):self.reports.append({k:self.v.get('fxReport'+k)for k in ['Event','Engine','Reason','Phase']})
   return
  self.command(self.functions[name])
 def command(self,e):
  if e is None or e.get('condition')and not self.eval(e.get('condition')):return
  tag=e.tag
  if tag=='VariableCommand':self.v[e.get('name')]=self.eval(e.get('expression'));return
  if tag=='IfCommand':self.command(e.find('Consequent'if self.eval(e.get('ifCondition'))else'Alternate'));return
  if tag=='FunctionCommand':
   if not e.get('delay'):self.run(e.get('target'))
   return
  if tag=='FrameRateCommand':self.frames.append(self.eval(e.get('rate')));return
  if tag=='ExternCommand' and e.get('command')=='__requestUpdate':self.redraws+=1;return
  if tag=='AnimationCommand':
   n=e.get('target');cmd=e.get('command');v=root.find("Var[@name='"+n+"']/VariableAnimation")
   if cmd.startswith('play')and v is not None:self.anim[n]=(self.v['time'],int(list(v)[-1].get('time')),v.get('loop')=='true');self.v[n]=0;self.plays[n]=self.plays.get(n,0)+1
   elif cmd=='pause':self.anim.pop(n,None)
   return
  if tag=='FolmeCommand':
   n=e.get('target')
   if e.get('command')=='fromTo':self.folme[n]=self.v['time'];self.v[n+'.x']=976*.42
   if e.get('command')=='cancel':self.folme.pop(n,None)
   return
  for c in e:self.command(c)
 def tick(self,time):
  self.v['time']=self.v['time_sys']=time
  for n,(start,duration,loop)in list(self.anim.items()):
   if n in self.frozen:continue
   t=((time-start)%duration)/duration if loop else min(1,(time-start)/duration)
   self.v[n]=t
  for n,start in self.folme.items():self.v[n+'.x']=976*(.42+.46*min(1,(time-start)/1000))
  for e in self.vars:
   if e.get('const')=='true'or e.find('VariableAnimation')is not None:continue
   n=e.get('name');old=self.v.get(n,0);value=self.eval(e.get('expression','0'));self.v[n]=value
   if e.find('Trigger')is not None and value!=old:self.command(e.find('Trigger'))
 def query(self,index,p,c,n,time,pos,diag=1,allowed=1,enabled=1):
  self.v.update(aod_lineIndex=index,aod_generation=1,aod_serverElapsedMs=time,aod_rowVersion=f'1:{index}',aod_discontinuity=0,aod_renderAllowed=allowed,aod_enabled=enabled,aod_diagnostics=diag,aod_coverKey='',aod_title='Song',aod_artist='Artist',aod_songId='one',aod_previous=p,aod_current=c,aod_next=n,aod_positionMs=pos,aod_playing=1,time=time,time_sys=time)
  for key,size in [('previous',40),('current',68),('next',40)]:self.v['fxMeasure'+key+'.text_height']=size*1.16
  self.run('fxReceive');self.tick(time)

checks=[]
def check(name,condition):assert condition,name;checks.append(name)
r=Runtime();r.query(0,'','A','B',10000,0)
check('bootstrap does not animate old lyrics',not r.v['fxBusy'])
check('bootstrap and ambient cannot lower the probe lease',r.v['fxProbeActive']and r.frames[-1]==30)
start=r.plays['fxProbe'];r.query(0,'','A','B',10100,100)
check('duplicate row does not restart either probe',r.plays['fxProbe']==start)
r.command(root.find("VariableBinders/ContentProviderBinder[@name='fxCover']/Trigger"))
check('cover completion preserves the active probe rate',r.frames[-1]==30)
r.run('fxCoverIdle');check('delayed cover idle cannot stop a probe',r.frames[-1]==30)
r.frozen.add('fxProbe')
for t in [10300,10600,10900,11200]:r.tick(t)
check('independent tick sampler records both mechanisms with a stalled keyframe',all(sum(x['Event']=='probe-property'and x['Engine']==engine for x in r.reports)>=3 for engine in ['probe-keyframe','probe-folme']))
check('stalled probes settle and cancel native animations',not r.v['fxProbeActive']and not r.folme and 'fxProbe'not in r.anim and r.frames[-1]==1)
r.query(0,'','A','B',11300,1300);check('settled duplicate row does not replay probe history',r.plays['fxProbe']==start)
r.query(1,'A','B','C',12000,2000,diag=0);check('valid next row starts a native lyric transition',r.v['fxBusy']and r.frames[-1]==30)
start=r.plays['fxPhase'];r.query(1,'A','B','C',12100,2100,diag=0);check('duplicate snapshot does not restart lyrics',r.plays['fxPhase']==start)
r.tick(12400);check('native completion settles to low frame rate',not r.v['fxBusy']and r.frames[-1]==1)
r.query(4,'D','E','F',13000,15000,diag=0);check('seek skips historical rolling',not r.v['fxBusy'])
r.query(5,'E','F','G',14000,16000,diag=1);r.run('fxReset');check('lifecycle pause cancels probe and ambient leases',not r.v['fxProbeActive']and not r.v['fxAmbientActive']and r.frames[-1]==0)
r.query(6,'F','G','H',15000,17000,allowed=0);check('known-off display has no animation lease',not r.v['fxProbeActive']and not r.v['fxBusy']and r.frames[-1]==0)
check('no animation callback uses an old delayed stop',not any(e.tag=='FunctionCommand'and e.get('delay')and e.get('target')in ['fxProbeEnd','fxDeadline','fxProperty']for e in root.iter()))
check('native text sizes remain 68/40 and no bright-stage modification',root.find("Group[@name='monetAod']/Group[@name='fxStatic']/Group[@name='fxStaticC']/Text").get('size')=='68')
enter=list(root.find("ExternalCommands/Trigger[@action='enterAod']"));check('enterAod idle precedes its binder refresh',next(i for i,e in enumerate(enter)if e.tag=='FrameRateCommand')<next(i for i,e in enumerate(enter)if e.tag=='BinderCommand'))
def event(r, name):
 r.command(root.find("ExternalCommands/Trigger[@action='"+name+"']"))
 r.tick(r.v['time_sys'])

def surfaces(r):
 native=root.find("Group[@name='monetAod']")
 web=bool(r.eval(root.find('WebView').get('visibility')))
 visible=bool(r.eval(native.get('visibility')))
 poster=bool(r.eval(root.find("Group[@name='idlePoster']").get('visibility')))
 return web,visible,poster

def bind(r,**values):
 r.v.update(values)
 r.command(root.find("VariableBinders/ContentProviderBinder[@name='aod']/Trigger"))
 r.tick(r.v['time_sys'])

direct=root.find("WebView[@name='standbyDirect']")
if direct is not None:
 viewport=root.find("Group[@name='idlePoster']/Group[@name='standbyFrameViewport']")
 r=Runtime()
 r.v.update(isAodState=0,aod_idle=1,poster_kind='video',poster_id='sample',poster_width=1616,poster_height=1080,
            atlas_id='sample',atlas_frames=48,atlas_duration=3933,atlas_loop=1,aod_displayState=3,aod_renderAllowed=1)
 r.tick(10000)
 binder = root.find("VariableBinders/ContentProviderBinder[@name='standbyAtlas']")
 def demand():return parse_qs(urlsplit(r.eval(binder.get('uriExp'))).query)['bright'][0]
 check('poster until direct frame without atlas generation',r.eval(direct.get('visibility')) and not r.eval(viewport.get('visibility')) and demand()=='0')
 r.v['standbyDirectReady']=1;r.tick(10300)
 check('decoded direct playback covers compatibility and releases its frame cadence',r.eval(direct.get('visibility')) and not r.eval(viewport.get('visibility')) and r.v['atlasFps']==0)
 check('bottom video not masked by bright backdrop',not r.eval(root.find('Rectangle').get('visibility')) and demand()=='0')
 r.v.update(standbyDirectReady=0,standbyDirectFailed=1);r.tick(10400)
 check('failed direct playback resumes moving compatibility',demand()=='1' and not r.eval(direct.get('visibility')) and r.eval(viewport.get('visibility')) and r.v['atlasFps']==12)
 r.v.update(standbyDirectFailed=0,standbyDirectDone=1);r.tick(10500)
 check('completed single play shows the poster without restarting compatibility motion',not r.eval(direct.get('visibility')) and not r.eval(viewport.get('visibility')) and surfaces(r)[2])
 event(r,'enterAod')
 check('standby AOD preserves the static poster and retires direct playback',not r.eval(direct.get('visibility')) and surfaces(r)==(False,False,True) and r.v['atlasFps']==0)
 event(r,'exitAod')
 check('next bright session can try direct playback again',r.eval(direct.get('visibility')) and not r.eval(viewport.get('visibility')) and demand()=='0')
 r.tick(20000)
 check('unresponsive host falls back without global disable',demand()=='1' and not r.eval(direct.get('visibility')))
 r.v.update(poster_id='new',poster_revision='rev')
 r.tick(20100)
 check('new selection gets a fresh session',demand()=='0' and r.eval(direct.get('visibility')))
 r.v.update(poster_kind='photo');r.tick(20200)
 check('photo keeps legacy wallpaper with no video transfer',demand()=='0' and not r.eval(direct.get('visibility')) and surfaces(r)[0])
 bind(r,aod_idle=0,aod_songId='song',aod_title='Playing',aod_enabled=1,aod_displayMode=1)
 event(r,'enterAod')
 check('AOD lyrics compose without the dedicated video surface',not r.eval(direct.get('visibility')) and r.v['webBoot'] and surfaces(r)==(True,False,False))

 if '--standby-only' in sys.argv:
  print(json.dumps(dict(checks=checks,count=len(checks),physicalVerified=False),indent=2))
  sys.exit(0)

r=Runtime()
r.v.update(isAodState=0,aod_idle=1,aod_enabled=1,aod_displayState=3,aod_renderAllowed=1,aod_displayMode=1)
event(r,'enterAod')
check('active idle AOD redraws the native poster with no ongoing cadence',surfaces(r)==(False,False,True) and r.frames[-1]==0 and r.redraws>0)
poster=root.find("Group[@name='idlePoster']/Image[@name='poster_bitmap']")
default_poster=root.find("Group[@name='idlePoster']/Image[@name='defaultPoster']")
check('pending poster row paints only the bundled fallback',r.eval(default_poster.get('visibility')) and not r.eval(poster.get('visibility')))
r.v.update(poster_id='saved-image',poster_width=600,poster_height=900,poster_zoom=2,poster_x=.2,poster_y=.75)
check('available custom poster replaces the default layer',r.eval(poster.get('visibility')) and not r.eval(default_poster.get('visibility')))
w,h,x,y=[r.eval(poster.get(key)) for key in ('w','h','x','y')]
check('portrait crop matches saved bright wallpaper framing',abs(w-1952)<.01 and abs(h-2928)<.01 and abs(x+195.2)<.01 and abs(y+1749)<.01)
r.v.update(poster_id='default')
check('restored or unreadable custom poster draws only the default',r.eval(default_poster.get('visibility')) and not r.eval(poster.get('visibility')))
r.tick(21000)
check('idle never expires a nonexistent web lease',not r.v['webAodFailed'])
event(r,'pause');bind(r,aod_displayState=4,aod_renderAllowed=0)
check('suspended idle still owns a native static poster',surfaces(r)==(False,False,True) and r.frames[-1]==0)
bind(r,aod_displayState=1,aod_enabled=0)
check('host owns static AOD even with lyrics disabled',surfaces(r)==(False,False,True))
event(r,'resume')
check('resume with stale OFF waits for panel ON',surfaces(r)==(False,False,True))
bind(r,aod_displayState=2,aod_renderAllowed=1)
check('a fresh ON row replaces the AOD poster even when exitAod is missing',surfaces(r)==(True,False,True) and r.v['life']=='exitAod')
event(r,'enterAod');bind(r,aod_displayState=2)
check('a stale ON row at AOD entry cannot restart the wallpaper',surfaces(r)==(False,False,True))
bind(r,aod_displayState=0,aod_renderAllowed=0)
event(r,'resume')
bind(r,aod_idle=0,aod_enabled=1,aod_displayState=0,aod_songId='one',aod_title='Title')
check('song can start during an idle AOD pause without a second enter event',r.v['life']=='enterAod' and bool(r.v['webBoot']))
check('undiscoverable private display can start the WebView during host AOD',surfaces(r)==(True,True,False))
view=root.find('WebView')
check('preparing stage retains full compositor bounds',r.eval(view.get('x'))==0)
r.v.update(webAodReady=1,webAodAck=1,webAodSong='old',webAodBeat=23);r.tick(24000)
check('old song cannot displace native lyrics',r.eval(view.get('x'))==0 and not r.v['webFollow'])
r.v.update(webAodSong='one',webAodBeat=25);r.tick(25000)
check('current committed stage takes full width',surfaces(r)==(True,False,False) and r.eval(view.get('x'))==0)
bound=root.find("VariableBinders/ContentProviderBinder[@name='aod']/Trigger")
push=bound.find("FunctionCommand[@target='webRequestDraw']")
drawn=view.find("Triggers/Trigger[@action='aodStageDrawn']/MultiCommand")
r.v.update(webAodAck=0,webFollow=0,aod_playing=1)
check('first provider row reaches playing stage before layout or web acknowledgement',r.eval(push.get('condition')) and r.eval(drawn.get('condition')))
for key,value in [('aod_displayMode',0),('aod_playing',0),('aod_idle',1),('isAodState',0),('aod_displayState',1),('webAodFailed',1)]:
 old=r.v.get(key,0);r.v[key]=value
 check('outstanding stage pulse and redraw respect '+key,not r.eval(push.get('condition')) and not r.eval(drawn.get('condition')))
 r.v[key]=old
r.v.update(webAodAck=1,webFollow=1)
bind(r,aod_renderAllowed=1,aod_displayState=3)
event(r,'pause')
check('pausing bright surface during active doze preserves follow mode',r.v['life']=='enterAod' and surfaces(r)==(True,False,False))
for t in range(26000,56000,1000):
 r.tick(t);r.command(drawn)
 assert surfaces(r)==(True,False,False) and not r.v['webAodFailed']
check('thirty acknowledged seconds preserve committed stage beyond original lease',True)
bind(r,aod_displayState=4,aod_renderAllowed=0);r.command(drawn)
check('paused host with a matching playing stage uses provider rows in suspended doze',surfaces(r)==(True,False,False) and r.frames[-1]==0)
bind(r,aod_displayState=3,aod_renderAllowed=1);bind(r,aod_playing=0)
check('playback pause retires the outstanding draw before a later resume',not r.v['webDrawPending'])
bind(r,aod_playing=1)
r.tick(65000)
check('suspended host does not time out a committed stage',surfaces(r)==(True,False,False) and not r.v['webAodFailed'])
event(r,'resume');bind(r,aod_displayState=3,aod_renderAllowed=1)
r.tick(73001);r.tick(73002)
check('stalled WebView releases its surface',surfaces(r)==(False,True,False) and r.v['webAodFailed'])
r.tick(77002)
check('timed out stage gets one active retry',r.v['webRetried'] and not r.v['webAodFailed'])
r.command(drawn)
check('new draw after retry can restore the stage',not r.v['webDrawPending'])
bind(r,aod_songId='two')
check('new song retries even after earlier fallback',surfaces(r)==(True,True,False) and not r.v['webAodFailed'])
r.tick(86000);r.tick(86001)
check('cold startup with no first frame also times out',surfaces(r)==(False,True,False) and r.v['webAodFailed'])
bind(r,aod_displayMode=0)
check('simple mode retains native song information',surfaces(r)==(False,True,False))
bind(r,aod_enabled=0)
check('disabled lyrics do not display a paused song',surfaces(r)==(False,False,False))
bind(r,aod_idle=1,aod_title='cached',aod_songId='')
check('confirmed stop overrides stale title and shows poster',surfaces(r)==(False,False,True) and not r.v['aodHasText'])
bind(r,aod_idle=0,aod_enabled=1,aod_displayMode=1,aod_songId='three',aod_renderAllowed=0,aod_displayState=4)
event(r,'enterAod');bind(r)
check('explicit host entry can prepare a stage in DOZE_SUSPEND',bool(r.v['webBoot']))
event(r,'pause')
check('suspended host relinquishes DOZE_SUSPEND stage',surfaces(r)==(False,True,False))
event(r,'exitAod');event(r,'resume')
check('waking restores normal stage coordinates',surfaces(r)[0] and r.eval(view.get('x'))==0)
# Use the reported 3.93-second source timing to verify the native presentation clock.
r=Runtime()
r.v.update(isAodState=0,aod_idle=1,poster_kind='video',poster_id='sample',poster_width=1616,poster_height=1080)
r.tick(10000)
check('waiting for native MP4 keeps the poster and hides the WebView',surfaces(r)==(False,False,True) and not r.v['atlasRunning'])
if 'standbyUseAtlas' in r.v:r.v['standbyDirectFailed']=1
r.v.update(atlas_id='sample',atlas_frames=48,atlas_duration=3933,atlas_width=390,atlas_height=260,atlas_stride=6,atlas_loop=1)
r.tick(10100);r.tick(10300)
viewport=root.find("Group[@name='idlePoster']/Group[@name='standbyFrameViewport']")
atlas=viewport.find("Image[@name='atlas_bitmap']")
check('native atlas advances inside the clipped bright compositor',r.eval(viewport.get('visibility')) and r.eval(atlas.get('x'))<0 and r.v['atlasFps']==12)

def check_atlas_cells():
 geometry=Runtime()
 for width,height,zoom,anchor_x,anchor_y,frames,stride in (
  (1616,1080,1,.5,.5,48,6),
  (1616,1080,2.5,.2,.75,47,6),
  (600,900,1.9,.8,.15,49,8),
  (976,596,1,.5,.5,2,1),
 ):
  geometry.v.update(poster_width=width,poster_height=height,poster_zoom=zoom,
                    poster_x=anchor_x,poster_y=anchor_y,atlas_frames=frames,atlas_stride=stride)
  assert all(viewport.get(key)==poster.get(key) for key in ('x','y','w','h'))
  # Every visible sample must come from the expected cell, including when
  # a saved crop, display scale, or partially filled last row is involved.
  for scale in (.75,1,1.5,2):
   def bounds(element):
    return tuple(geometry.eval(element.get(key))*scale for key in ('x','y','w','h'))
   left,top,tile_w,tile_h=bounds(viewport)
   visible_l,visible_t=max(0,left),max(0,top)
   visible_r=min(geometry.v['view_width']*scale,left+tile_w)
   visible_b=min(geometry.v['view_height']*scale,top+tile_h)
   assert visible_l<visible_r and visible_t<visible_b
   rows=math.ceil(frames/stride)
   for frame in range(frames):
    geometry.v['atlasFrame']=frame
    x,y,w,h=bounds(atlas)
    assert math.isclose(w/stride,tile_w) and math.isclose(h/rows,tile_h)
    for sample in (.001,.5,.999):
     px=visible_l+(visible_r-visible_l)*sample
     py=visible_t+(visible_b-visible_t)*sample
     col=math.floor((px-left-x)/(w/stride))
     row=math.floor((py-top-y)/(h/rows))
     assert (row,col)==divmod(frame,stride),(frame,scale,row,col)
 return True

check('visible atlas samples never cross into an adjacent cell at any clip frame',check_atlas_cells())
r.tick(14133)
check('native loop advances from the beginning after the clip ends',r.v['atlasRunning'] and r.v['atlasFrame']<3)
r.v['atlas_loop']=0;r.tick(14200)
check('native single play returns to the poster with no animation cadence',not r.v['atlasRunning'] and r.v['atlasFps']==0 and surfaces(r)[2])
event(r,'enterAod')
check('idle AOD cannot run a populated atlas',not r.v['atlasRunning'] and r.v['atlasFps']==0 and surfaces(r)==(False,False,True))
event(r,'exitAod')
if 'standbyUseAtlas' in r.v:r.v['standbyDirectFailed']=1
r.tick(14300)
check('next bright session restarts the native clip',r.v['atlasRunning'] and r.v['atlasFrame']<4)
r.v.update(aod_idle=0,aod_songId='song',webAodReady=0);r.tick(14400)
check('new song waits behind the poster until a matching stage frame',surfaces(r)[2] and r.eval(view.get('alpha'))==0)
r.v.update(webAodSong='song',webAodReady=1);r.tick(14500)
check('matching Web frame retires the poster and opens the stage',not surfaces(r)[2] and r.eval(view.get('alpha'))==255)

r=Runtime()
r.v.update(isAodState=0,aod_idle=0,aod_songId='',aod_title='Stale',aod_enabled=0,aod_displayState=3,
           poster_kind='video',poster_id='default',poster_width=900,poster_height=600)
r.tick(10000)
check('bundled island requests the working native video path without a song',r.v['atlasVisibleSession'] and r.v['atlasOwnsVideo'])
if 'standbyUseAtlas' in r.v:r.v['standbyDirectFailed']=1
r.v.update(atlas_id='default',atlas_frames=72,atlas_duration=6000,atlas_width=320,atlas_height=213,atlas_stride=7,atlas_loop=1)
r.tick(10100)
r.tick(10300)
check('bundled island advances with a valid native atlas',r.v['atlasRunning'] and r.v['atlasFrame']>0)
event(r,'enterAod')
check('no-song AOD draws the bundled poster even before a fresh idle flag',surfaces(r)==(False,False,True) and r.v['atlasFps']==0)
prev_redraws=r.redraws
poster_binder=root.find("VariableBinders/ContentProviderBinder[@name='standbyPoster']/Trigger")
r.v.update(poster_id='selected');r.command(poster_binder)
check('delayed custom poster requests a single repaint at zero cadence',r.redraws==prev_redraws+1 and r.eval(poster.get('visibility')) and r.v['atlasFps']==0)
bind(r,aod_songId='one',aod_title='Now playing',aod_enabled=1,aod_displayMode=1,aod_renderAllowed=1)
background=root.find("Rectangle[@name='aodStageBackdrop']")
native=root.find("Group[@name='monetAod']")
lyrics=native.find("Group[@name='fxStatic']")
for x,y in [(-3,-4),(0,0),(3,4)]:
 r.v.update(aod_offsetX=x,aod_offsetY=y)
 assert [r.eval(background.get(key)) for key in ('x','y','w','h')]==[0,0,976,596]
 assert [r.eval(native.get(key)) for key in ('x','y')]==[0,0]
 assert [r.eval(lyrics.get(key)) for key in ('x','y')]==[x,y]
check('burn-in shifts move native lyrics while the black background covers every edge',bool(r.eval(background.get('visibility'))))
r.v.update(webAodReady=1,webAodAck=1,webAodSong='one');r.tick(10800)
check('opaque stage backing stays visible when the WebView takes over',r.v['webFollow'] and r.eval(background.get('visibility')) and not surfaces(r)[1])
bind(r,aod_songId='',aod_idle=1)
check('stopping after a WebView stage reveals static wallpaper instead of the backing',surfaces(r)==(False,False,True) and not r.eval(background.get('visibility')))

if root.find("Var[@name='standbyHdActive']") is not None:
 r=Runtime()
 r.v.update(view_width=904,view_height=572,isAodState=0,aod_idle=1,poster_kind='video',poster_id='sample',
            poster_width=1616,poster_height=1080,atlas_id='sample',atlas_frames=10,atlas_duration=1000,atlas_loop=1)
 r.tick(10000)
 compatibility=root.find("Group[@name='idlePoster']/Group[@name='standbyFrameViewport']")
 badge=root.find("Group[@name='idlePoster']/Text[@name='standbyHdTrialStatus']")

 def request(lane):
  binder=root.find(f"VariableBinders/ContentProviderBinder[@name='standbyHd{lane}']")
  return {k:values[0] for k,values in parse_qs(urlsplit(r.eval(binder.get('uriExp'))).query).items()}

 def hd_reply(lane,page,bitmap_width=1808,media_id='sample',frames=10):
  r.v.update({f'standbyHd{lane}_page':page,f'standbyHd{lane}_id':media_id,
              f'standbyHd{lane}_frames':frames,f'standbyHd{lane}Loader.bmp_width':bitmap_width})

 probe=root.find("VariableBinders/ContentProviderBinder[@name='standbyHdProbe']")
 check('Xiaomi 17 Pro starts with one fixed producer request at panel resolution',
       parse_qs(urlsplit(r.eval(probe.get('uriExp'))).query)=={'bright':['1'],'page':['1'],'w':['904'],'h':['572']}
       and request('A')['page']=='0' and request('B')['page']=='0')
 check('no HD response keeps the running legacy frame visible',r.eval(compatibility.get('visibility')) and r.eval(badge.get('textExp'))=='等应用回应')
 r.v['standbyHdProbe_state']='preparing';r.tick(10050)
 check('waiting for the first page is distinct from a missing response',r.eval(badge.get('textExp'))=='正在生成' and request('A')['page']=='0')
 r.v.update(standbyHdProbe_state='ready',standbyHdProbe_page=1,standbyHdProbe_id='sample');r.tick(10075)
 check('the first prepared page opens both paging lanes',request('A')['page']=='1' and request('B')['page']=='2')
 hd_reply('A',1,bitmap_width=0);r.tick(10100)
 check('metadata alone cannot hide the moving compatibility layer',r.eval(compatibility.get('visibility')) and not r.v['standbyHdReady'] and r.eval(badge.get('textExp'))=='等位图')
 hd_reply('A',1,media_id='old-clip');r.tick(10125)
 check('a different clip cannot take over standby',r.eval(compatibility.get('visibility')))
 hd_reply('A',1);r.tick(10150)
 check('the matching decoded page uses the same continuing clock above the moving fallback',r.v['standbyHdAReady'] and r.v['atlasFrame']==1 and r.eval(compatibility.get('visibility')) and r.eval(badge.get('textExp'))=='高清 904×572')
 r.tick(10430)
 check('the first missing next page falls back to the current frame rather than freezing',r.v['atlasFrame']==4 and r.eval(compatibility.get('visibility')) and request('A')['page']=='3')
 hd_reply('B',2);r.tick(10500)
 check('late page resumes HD without restarting the video',r.v['standbyHdBReady'] and r.v['atlasFrame']==5 and r.v['atlasStart']==10000)
 hd_reply('A',3);r.tick(10810)
 check('the partial final page displays a valid frame and prefetches page one',r.v['standbyHdAReady'] and r.v['atlasFrame']==8 and request('B')['page']=='1')
 hd_reply('B',1);r.tick(11030)
 check('odd-page loop uses the second lane on its first page',r.v['standbyHdBReady'] and r.v['atlasFrame']==0 and request('A')['page']=='2')
 redraws=r.redraws
 event(r,'enterAod')
 check('idle AOD with delivered HD pages still draws only the poster and retires both queries',
       request('A')['bright']=='0' and request('B')['page']=='0' and not r.v['standbyHdReady'] and surfaces(r)==(False,False,True) and r.redraws>redraws)
 event(r,'exitAod')
 bind(r,aod_idle=0,aod_songId='song',aod_title='Playing',aod_enabled=1,aod_displayState=3,aod_displayMode=1,aod_renderAllowed=1)
 event(r,'enterAod')
 check('playing AOD is independent of the HD standby pages',not r.v['standbyHdActive'] and r.v['webBoot'] and r.eval(background.get('visibility')))

print(json.dumps({'passed':checks,'count':len(checks),'environment':'command/tick model, not MAML rendering or physical AOD'},ensure_ascii=False,indent=2))
