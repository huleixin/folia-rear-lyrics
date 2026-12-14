"""Validate the actual built MAML ownership, lease and packaging contracts, not physical rendering."""
import json,zipfile,hashlib,sys,xml.etree.ElementTree as E
from pathlib import Path
report=json.loads(Path(sys.argv[1]).read_text(encoding='utf8'));p=Path(report['output'])
assert hashlib.sha256(p.read_bytes()).hexdigest()==report['sha256']
with zipfile.ZipFile(p)as z:
 assert z.testzip()is None
 root=E.fromstring(z.read('manifest.xml'))
 assert root.find('WebView').get('cachePage')=='true'
 assert '#webFollow'in root.find('WebView').get('visibility')
 assert 'not(#webFollow)' in root.find("Group[@name='monetAod']").get('visibility')
 assert root.find("Var[@name='webLeaseExpired']")is not None
 assert root.find("Var[@name='webIdleFps']")is None
 assert root.find("Function[@name='webWakeIdle']/VariableCommand[@name='isAodState']").get('expression')=='0'
 assert 'eq(#aod_displayState,2)' in root.find("VariableBinders/ContentProviderBinder[@name='aod']/Trigger/FunctionCommand[@target='webWakeIdle']").get('condition')
 assert root.find("Var[@name='webRetryDue']")is not None
 for event in ['pause','enterAod','exitAod','resume']:
  t=root.find("ExternalCommands/Trigger[@action='"+event+"']")
  assert t is not None and t.find('WebViewCommand')is not None
 assert root.find("ExternalCommands/Trigger[@action='pause']/VariableCommand[@name='webDeep']") is not None
 poster=root.find("Group[@name='idlePoster']")
 assert poster is not None and poster.find("Image[@name='poster_bitmap']") is not None
 assert poster.get('alpha','255')=='255'
 viewport=poster.find("Group[@name='standbyFrameViewport']")
 assert viewport.get('clip')=='true' and '#atlasRunning' in viewport.get('visibility')
 assert list(poster).index(viewport)>list(poster).index(poster.find("Image[@name='poster_bitmap']"))
 atlas=viewport.find("Image[@name='atlas_bitmap']")
 assert atlas.get('srcType')=='BitmapVar' and not {'srcX','srcY','srcW','srcH'} & atlas.attrib.keys()
 pages=[node for node in root.iter('ContentProviderBinder') if 'standby-pages' in node.get('uriExp','')]
 if report.get('standbyHdTrial'):
  assert len(pages)==3 and all(e.get('updateInterval')=='-1' for e in pages)
  assert sum('formatFloat' in e.get('uriExp') for e in pages)==2
  assert any(e.get('name')=='standbyHdProbe' and '&page=1' in e.get('uriExp') for e in pages)
  assert poster.find("Text[@name='standbyHdTrialStatus']") is not None
 else:
  assert not pages
 if report.get('standbyDirectTrial') or report.get('standbyDirectVideo'):
  web=root.find("WebView[@name='standbyDirect']")
  assert web.get('layerType')=='bottom' and 'standbyDirectActive' in web.get('visibility')
  assert '#standbyDirectOwnsFrame' in viewport.get('visibility')
  assert b'<video muted autoplay playsinline' in z.read(web.get('uri'))
  js=z.read(web.get('uri').replace('.html','.js'))
  assert b'requestVideoFrameCallback' in js and b'new Blob' in js and b'drawImage' not in js
  assert root.find("VariableBinders/ContentProviderBinder[@name='standbyDirectRequest']").get('columns')=='payload'
  assert root.find("ExternalCommands/Trigger[@action='enterAod']/WebViewCommand[@target='standbyDirect']") is not None
  if report.get('standbyDirectVideo'):
   assert b'/standby-status?phase=playing' in js
   assert root.find("VariableBinders/ContentProviderBinder[@name='standbyPoster']/Variable[@name='poster_revision']") is not None
 backdrop=root.find("Rectangle[@name='aodStageBackdrop']")
 assert backdrop.get('fillColor')=='#ff000000' and backdrop.get('w')=='#view_width' and backdrop.get('h')=='#view_height'
 assert list(root).index(backdrop)<list(root).index(root.find('WebView'))
 assert root.find("Group[@name='monetAod']").get('clip')=='true'
 assert root.find("VariableBinders/ContentProviderBinder[@name='standbyPoster']/Trigger/ExternCommand").get('command')=='__requestUpdate'
 assert '#webBrightReady' in root.find('WebView').get('alpha')
 assert root.find("VariableBinders/ContentProviderBinder[@name='standbyAtlas']").get('updateInterval')=='-1'
 css=b'\n'.join(z.read(n) for n in z.namelist() if n.endswith('.css'))
 assert b'[data-stage-background]{opacity:.55}' in css and b'.theme-slot{filter:brightness(.55)}' not in css
 assert b'html[data-stage-power=AOD]{background:#000!important}' in css.replace(b'"AOD"',b'AOD')
 assert root.find("VariableBinders/ContentProviderBinder[@name='standbyPoster']/Variable[@name='poster_bitmap']").get('type')=='blob.bitmap'
 assert z.read('aod/standby.jpg')==z.read(next(n for n in z.namelist() if n.endswith('standby/night-island.jpg')))
 assert root.find(".//DateTime[@name='idleClock']") is None
 assert root.find("VariableBinders/ContentProviderBinder[@name='aod']/Variable[@name='aod_displayMode']")is not None
 for e in root.iter():
  if e.tag=='ExternalCommand'and e.get('command')=='resume':assert 'not(#webFollow)'in e.get('condition','')
  assert 'WakeLock'not in str(e.attrib)
 manifest=json.loads(p.with_name('source-manifest.json').read_text(encoding='utf8'))
 assert len(manifest['stageIds'])==18 and manifest['visualRewrites']==[]
 for mode in manifest['stageIds']:assert any('/stage-'+mode+'-'in n for n in z.namelist()),mode
 pulse=root.find("Var[@name='webPlaybackSecond']/Trigger/FunctionCommand")
 assert pulse.get('target')=='webRequestDraw' and '#webFollow' not in pulse.get('condition')
 present=root.find("WebView/Triggers/Trigger[@action='aodStageDrawn']/MultiCommand")
 assert present.find('ExternCommand').get('command')=='__requestUpdate' and '#aod_playing' in present.get('condition')
 bound=root.find("VariableBinders/ContentProviderBinder[@name='aod']/Trigger")
 assert bound.find("FunctionCommand[@target='webRequestDraw']") is not None
 assert 'themeAodFrame' in root.find("Function[@name='webRequestDraw']/WebViewCommand").get('params')
 assert report['physicalVerified']is False
probe=Path(report['probe']);assert hashlib.sha256(probe.read_bytes()).hexdigest()==report['probeSha256']
with zipfile.ZipFile(probe)as z:
 assert z.testzip()is None
 assert not any('/assets/'in n for n in z.namelist())
print(json.dumps({'ok':True,'stages':manifest['stageIds'],'mamlLease':True,'singleAodOwner':True,'probeBounded':True,'physicalVerified':False}))
