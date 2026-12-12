import OperationPanel from '../../../../components/shared/OperationPanel';
import { PREHIDE_COMPOSE_CHROME } from '../../../../services/nativeChrome';
import React from 'react';
import { ListMusic, Sparkles } from 'lucide-react';
import MobileSheet from '../../../../components/shared/MobileSheet';
import { useLibraryOrganization } from '../../../core/state/useLibraryOrganization';
import { useOwnedPlaylistSettings } from '../../../../services/ownedPlaylistService';
import { useSheetThemeTokens } from './sheetThemeTokens';

export function LibraryDisplayGroupRows({
    compact = false,
}: {
    compact?: boolean;
}) {
    const tokens = useSheetThemeTokens();
    const ownedEnabled = useOwnedPlaylistSettings(state => state.enabled);
    const showOwnedGroup = useLibraryOrganization(state => state.showOwnedGroup !== false);
    const showSmartGroup = useLibraryOrganization(state => state.showSmartGroup !== false);
    const patch = useLibraryOrganization(state => state.patch);

    return (
        <div data-settings-layout="column" data-settings-style='{"gap":8}'>
            <div
                className="text-xs font-semibold px-1"
                style={{ color: tokens.muted }}
                data-settings-style='{"font":12,"weight":600,"tone":"muted"}'
                data-settings-layout="column"
            >
                歌单分组
            </div>
            <div
                className="rounded-xl overflow-hidden"
                style={{ background: tokens.cardBg, border: `1px solid ${tokens.border}` }}
                data-settings-style='{"radius":12,"border":true}'
                data-settings-layout="card"
            >
                {/* Row 1: 显示我的歌单 */}
                <div
                    className={`flex items-center justify-between gap-3 ${compact ? 'px-3.5 py-3' : 'p-4'} border-b`}
                    style={{ borderColor: tokens.border, minHeight: 62 }}
                    data-settings-style='{"align":"between","gap":12,"divider":true,"padding":[14,12,14,12]}'
                    data-settings-layout="row"
                >
                    <div className="flex items-center gap-3 min-w-0 flex-1" data-settings-style='{"align":"center","gap":12,"grow":true}' data-settings-layout="row">
                        <div
                            className="flex items-center justify-center rounded-xl shrink-0"
                            style={{
                                width: 36,
                                height: 36,
                                background: 'var(--ty-fn-playback-surface, rgba(100, 168, 232, 0.14))',
                                color: 'var(--ty-fn-playback, #23588F)',
                                opacity: ownedEnabled ? 1 : 0.45,
                            }}
                        >
                            <ListMusic size={20} />
                        </div>
                        <div className="min-w-0 flex-1" data-settings-style='{"gap":2,"grow":true}' data-settings-layout="column">
                            <div
                                style={{ fontSize: 15, fontWeight: 500, color: tokens.text, opacity: ownedEnabled ? 1 : 0.55 }}
                                data-settings-style='{"font":14,"weight":500,"tone":"text"}'
                                data-settings-layout="column"
                            >
                                显示我的歌单
                            </div>
                            <div
                                style={{ fontSize: 12, color: tokens.muted, marginTop: 2 }}
                                data-settings-style='{"font":12,"tone":"muted"}'
                                data-settings-layout="column"
                            >
                                {ownedEnabled
                                    ? '显示自己创建的跨平台歌单'
                                    : '已在「听屿自建歌单」功能开关中关闭，重新开启后恢复此偏好'}
                            </div>
                        </div>
                    </div>
                    <button
                        type="button"
                        role="switch"
                        aria-checked={showOwnedGroup}
                        aria-label="显示我的歌单"
                        disabled={!ownedEnabled}
                        onClick={() => patch({ showOwnedGroup: !showOwnedGroup })}
                        className="shrink-0 rounded-full p-0.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        style={{
                            width: 46,
                            height: 28,
                            background: showOwnedGroup && ownedEnabled ? tokens.accent : tokens.border,
                        }}
                        data-settings-style='{"width":46,"height":28,"radius":64,"padding":[2,2,2,2]}'
                        data-settings-layout="column"
                    >
                        <div
                            className="rounded-full bg-white shadow-sm transition-transform"
                            style={{
                                width: 24,
                                height: 24,
                                transform: showOwnedGroup ? 'translateX(18px)' : 'translateX(0px)',
                            }}
                            data-settings-style='{"width":24,"height":24,"radius":64}'
                            data-settings-layout="column"
                        />
                    </button>
                </div>

                {/* Row 2: 显示智能歌单 */}
                <div
                    className={`flex items-center justify-between gap-3 ${compact ? 'px-3.5 py-3' : 'p-4'}`}
                    style={{ minHeight: 62 }}
                    data-settings-style='{"align":"between","gap":12,"padding":[14,12,14,12]}'
                    data-settings-layout="row"
                >
                    <div className="flex items-center gap-3 min-w-0 flex-1" data-settings-style='{"align":"center","gap":12,"grow":true}' data-settings-layout="row">
                        <div
                            className="flex items-center justify-center rounded-xl shrink-0"
                            style={{
                                width: 36,
                                height: 36,
                                background: 'var(--ty-fn-lyrics-surface, rgba(173, 139, 217, 0.14))',
                                color: 'var(--ty-fn-lyrics, #634295)',
                            }}
                        >
                            <Sparkles size={20} />
                        </div>
                        <div className="min-w-0 flex-1" data-settings-style='{"gap":2,"grow":true}' data-settings-layout="column">
                            <div
                                style={{ fontSize: 15, fontWeight: 500, color: tokens.text }}
                                data-settings-style='{"font":14,"weight":500,"tone":"text"}'
                                data-settings-layout="column"
                            >
                                显示智能歌单
                            </div>
                            <div
                                style={{ fontSize: 12, color: tokens.muted, marginTop: 2 }}
                                data-settings-style='{"font":12,"tone":"muted"}'
                                data-settings-layout="column"
                            >
                                显示系统自动生成的歌单
                            </div>
                        </div>
                    </div>
                    <button
                        type="button"
                        role="switch"
                        aria-checked={showSmartGroup}
                        aria-label="显示智能歌单"
                        onClick={() => patch({ showSmartGroup: !showSmartGroup })}
                        className="shrink-0 rounded-full p-0.5 transition-colors"
                        style={{
                            width: 46,
                            height: 28,
                            background: showSmartGroup ? tokens.accent : tokens.border,
                        }}
                        data-settings-style='{"width":46,"height":28,"radius":64,"padding":[2,2,2,2]}'
                        data-settings-layout="column"
                    >
                        <div
                            className="rounded-full bg-white shadow-sm transition-transform"
                            style={{
                                width: 24,
                                height: 24,
                                transform: showSmartGroup ? 'translateX(18px)' : 'translateX(0px)',
                            }}
                            data-settings-style='{"width":24,"height":24,"radius":64}'
                            data-settings-layout="column"
                        />
                    </button>
                </div>
            </div>
            <div
                className="px-1"
                style={{ fontSize: 12, color: tokens.muted }}
                data-settings-style='{"font":12,"tone":"muted"}'
                data-settings-layout="column"
            >
                隐藏分组不会删除歌单或影响正在播放的音乐。
            </div>
        </div>
    );
}

export default function LibraryDisplaySettingsSheet({
    open,
    onClose,
}: {
    open: boolean;
    onClose: () => void;
}) {
    const ownedEnabled=useOwnedPlaylistSettings(state=>state.enabled);
    const showOwned=useLibraryOrganization(state=>state.showOwnedGroup!==false);
    const showSmart=useLibraryOrganization(state=>state.showSmartGroup!==false);
    const patch=useLibraryOrganization(state=>state.patch);
    if(PREHIDE_COMPOSE_CHROME)return <OperationPanel id="library-display" panel={open?{
        title:'资料库显示设置',subtitle:'歌单分组',blocks:[
            {kind:'toggle',id:'owned',label:'显示我的歌单',icon:'list-music',disabled:!ownedEnabled,value:showOwned,
                hint:ownedEnabled?'显示自己创建的跨平台歌单':'已在「听屿自建歌单」功能开关中关闭，重新开启后恢复此偏好'},
            {kind:'toggle',id:'smart',label:'显示智能歌单',icon:'sparkles',value:showSmart,hint:'按规则自动整理歌曲'},
            {kind:'note',id:'notice',text:'隐藏分组不会删除歌单或影响正在播放的音乐。'},
        ]}:null} onClose={onClose} onAction={(id,payload)=>{
            if(id==='owned'&&ownedEnabled)patch({showOwnedGroup:payload?.text==='1'});
            if(id==='smart')patch({showSmartGroup:payload?.text==='1'});
        }}/>;
    if (!open) return null;
    return (
        <MobileSheet title="资料库显示设置" onClose={onClose}>
            <div className="pb-6 pt-1">
                <LibraryDisplayGroupRows compact />
            </div>
        </MobileSheet>
    );
}
