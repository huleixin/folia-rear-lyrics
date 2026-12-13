"""A bottom video surface independent of the lyrics WebView and AOD poster."""
import xml.etree.ElementTree as E


def install_direct_video(root, binders, poster, idle, atlas, stage, uri):
    add = E.SubElement
    for name in ('standbyDirectReady', 'standbyDirectFailed', 'standbyDirectDone'):
        add(root, 'Var', name=name, type='number', const='true', expression='0')
    add(root, 'Var', name='standbyDirectUri', type='string', const='true', expression="''")
    add(root, 'Var', name='standbyDirectLogUri', type='string', const='true', expression="''")
    add(root, 'Var', name='standbyDirectLease', const='true', expression='0')
    add(root, 'Var', name='standbyDedicated', const='true', expression='1')

    def before_atlas(name, expression, **attrs):
        node = E.Element('Var', name=name, expression=expression, **attrs)
        root.insert(list(root).index(root.find("Var[@name='atlasOwnsVideo']")), node)
        return node

    active = before_atlas('standbyDirectActive', '#atlasVisibleSession')
    session = before_atlas('standbyDirectSession',
                           "ifelse(#standbyDirectActive,@poster_id+@poster_revision,'')", type='string')
    before_atlas('standbyDirectWaiting',
                 '#standbyDirectActive*not(#standbyDirectReady+#standbyDirectFailed+#standbyDirectDone)')
    # Lost WebView / missing bridge: expire only this attempt. A packet refreshes
    # the lease, so a long transfer making progress does not count as a failure.
    fallback = before_atlas('standbyUseAtlas',
        '#standbyDirectActive*gt(#standbyDirectFailed+#standbyDirectWaiting*gt(#time-#standbyDirectLease,8000),0)')
    before_atlas('standbyDirectOwnsFrame',
        '#standbyDirectActive*#standbyDirectReady*not(#standbyUseAtlas+#standbyDirectDone)')

    # Preserve poster ownership until an actual frame advances. Never prepare the
    # atlas in parallel. A stale cached atlas cannot take over a new session.
    root.find("Var[@name='atlasOwnsVideo']").set('expression',
        '#atlasVisibleSession*not(#standbyUseAtlas*#atlas_failed)')
    ready = root.find("Var[@name='atlasReady']")
    ready.set('expression', '#standbyUseAtlas*'+ready.get('expression'))
    query = binders.find("ContentProviderBinder[@name='standbyAtlas']")
    query.set('uriExp',query.get('uriExp').replace('#atlasVisibleSession','#standbyUseAtlas'))
    handoff = add(fallback, 'Trigger')
    add(handoff, 'BinderCommand', name='standbyAtlas', command='refresh')
    add(handoff, 'WebViewCommand', target='standbyDirect', command='runjs',
        params="'window.tingyuStandbyPause && window.tingyuStandbyPause(true)'", condition='#standbyUseAtlas')
    # Keep only a low-rate watchdog while waiting for a WebView to respond.
    fps = root.find("Var[@name='atlasFps']")
    fps.set('expression','ifelse(#standbyDirectWaiting*not(#standbyUseAtlas),2,'+fps.get('expression')+')')

    def js(trigger, source, **attributes):
        add(trigger, 'WebViewCommand', target='standbyDirect', command='runjs', params=source, **attributes)

    power = add(session, 'Trigger')
    add(power, 'VariableCommand', name='standbyDirectLease', expression='#time')
    for name in ('standbyDirectReady', 'standbyDirectFailed', 'standbyDirectDone'):
        add(power, 'VariableCommand', name=name, expression='0', type='number', requestUpdate='true')
    js(power, "'window.tingyuStandbySync && window.tingyuStandbySync()'")
    js(poster.find('Trigger'), "'window.tingyuStandbySync && window.tingyuStandbySync(true)'",
       condition='#standbyDirectActive')
    for action in ('enterAod', 'pause'):
        trigger = root.find(f"ExternalCommands/Trigger[@action='{action}']")
        js(trigger, "'window.tingyuStandbyPause && window.tingyuStandbyPause()'")

    add(binders, 'ContentProviderBinder', name='standbyDirectLog', uriExp='@standbyDirectLogUri',
        columns='payload', queryAtStart='false', updateInterval='-1')
    receiver = add(binders, 'ContentProviderBinder', name='standbyDirectRequest', uriExp='@standbyDirectUri',
                   columns='payload', queryAtStart='false', updateInterval='-1')
    add(receiver, 'Variable', name='standbyDirectPayload', column='payload', type='string')
    js(add(receiver, 'Trigger'), "'window.tingyuStandbyAccept && window.tingyuStandbyAccept(\"'+@standbyDirectPayload+'\")'",
       condition='#standbyDirectActive')
    web = add(root, 'WebView', name='standbyDirect', x='0', y='0', w='#view_width', h='#view_height',
              local='true', cachePage='true', layerType='bottom',
              visibility='#standbyDirectActive*not(#standbyUseAtlas+#standbyDirectDone)', uri=uri)
    triggers = add(web, 'Triggers')
    request = add(triggers, 'Trigger', action='standbyDirectRequest')
    add(request, 'VariableCommand', name='standbyDirectLease', expression='#time',
        condition='#standbyDirectActive*not(#standbyUseAtlas)')
    add(request, 'BinderCommand', name='standbyDirectRequest', command='refresh',
        condition='#standbyDirectActive*not(#standbyUseAtlas)')
    add(add(triggers,'Trigger',action='standbyDirectTrace'),'BinderCommand',name='standbyDirectLog',command='refresh')
    add(add(triggers,'Trigger',action='standbyDirectChanged'),'ExternCommand',command='__requestUpdate')

    # The original poster/atlas stays above the bottom WebView until a decoded
    # video frame advances. The lyrics WebView keeps its established AOD layer.
    for image in idle.findall('Image'):
        image.set('visibility','('+image.get('visibility','1')+')*not(#standbyDirectOwnsFrame)')
    atlas.set('visibility','#atlasRunning*not(#standbyDirectOwnsFrame+#standbyDirectActive*#standbyDirectDone)')
    # This opaque bright-mode fill sits above a bottom-layer WebView.
    backing = root.find("Rectangle[@visibility='not(#isAodState)']")
    backing.set('visibility','not(#isAodState+#standbyDirectOwnsFrame)')
