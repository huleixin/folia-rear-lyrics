"""A bottom video surface independent of the lyrics WebView and AOD poster."""
import xml.etree.ElementTree as E


def install_direct_video(root, binders, poster, idle, atlas, stage, uri):
    add = E.SubElement
    for name in ('standbyDirectReady', 'standbyDirectFailed', 'standbyDirectDone'):
        add(root, 'Var', name=name, type='number', const='true', expression='0')
    add(root, 'Var', name='standbyDirectUri', type='string', const='true', expression="''")
    after_session = list(root).index(root.find("Var[@name='atlasVisibleSession']"))+1
    active = E.Element('Var',name='standbyDirectActive',expression='#atlasVisibleSession')
    root.insert(after_session,active)
    root.insert(after_session+1,E.Element('Var',name='standbyDirectOwnsFrame',
               expression='#standbyDirectActive*#standbyDirectReady*not(#standbyDirectFailed+#standbyDirectDone)'))

    def js(trigger, source, **attributes):
        add(trigger, 'WebViewCommand', target='standbyDirect', command='runjs', params=source, **attributes)

    power = add(active, 'Trigger')
    for name in ('standbyDirectReady', 'standbyDirectFailed', 'standbyDirectDone'):
        add(power, 'VariableCommand', name=name, expression='0', type='number', requestUpdate='true')
    js(power, "'window.tingyuStandbySync && window.tingyuStandbySync()'")
    js(poster.find('Trigger'), "'window.tingyuStandbySync && window.tingyuStandbySync(true)'",
       condition='#standbyDirectActive')
    for action in ('enterAod', 'pause'):
        trigger = root.find(f"ExternalCommands/Trigger[@action='{action}']")
        js(trigger, "'window.tingyuStandbyPause && window.tingyuStandbyPause()'")

    receiver = add(binders, 'ContentProviderBinder', name='standbyDirectRequest', uriExp='@standbyDirectUri',
                   columns='payload', queryAtStart='false', updateInterval='-1')
    add(receiver, 'Variable', name='standbyDirectPayload', column='payload', type='string')
    js(add(receiver, 'Trigger'), "'window.tingyuStandbyAccept && window.tingyuStandbyAccept(\"'+@standbyDirectPayload+'\")'",
       condition='#standbyDirectActive')
    web = add(root, 'WebView', name='standbyDirect', x='0', y='0', w='#view_width', h='#view_height',
              local='true', cachePage='true', layerType='bottom',
              visibility='#standbyDirectActive*not(#standbyDirectFailed+#standbyDirectDone)', uri=uri)
    triggers = add(web, 'Triggers')
    add(add(triggers,'Trigger',action='standbyDirectRequest'),'BinderCommand',name='standbyDirectRequest',
        command='refresh',condition='#standbyDirectActive')
    add(add(triggers,'Trigger',action='standbyDirectChanged'),'ExternCommand',command='__requestUpdate')

    # The original poster/atlas stays above the bottom WebView until a decoded
    # video frame advances. The lyrics WebView keeps its established AOD layer.
    for image in idle.findall('Image'):
        image.set('visibility','('+image.get('visibility','1')+')*not(#standbyDirectOwnsFrame)')
    atlas.set('visibility','#atlasRunning*not(#standbyDirectOwnsFrame+#standbyDirectActive*#standbyDirectDone)')
    fps = root.find("Var[@name='atlasFps']")
    fps.set('expression','('+fps.get('expression')+')*not(#standbyDirectOwnsFrame+#standbyDirectActive*#standbyDirectDone)')
    stage.set('visibility',stage.get('visibility').replace('not(#atlasOwnsVideo)',
              'not(#atlasOwnsVideo+#standbyDirectActive*not(#standbyDirectFailed))'))
