import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
    Calendar,
    ChevronLeft,
    ChevronRight,
    Clock,
    Compass,
    Disc3,
    Download,
    Play,
    RotateCcw,
    Share2,
    Sparkles,
    Trash2,
    User,
    X,
} from 'lucide-react';
import { useThemeSettingsStore } from '../../../../stores/useThemeSettingsStore';
import { interfaceThemes, resolveInterfaceTheme } from '../../../../theme/interfaceThemes.generated';

function argbToCss(hex8: string): string {
    const clean = hex8.replace(/^#/, '');
    if (clean.length !== 8) return `#${clean}`;
    const a = parseInt(clean.slice(0, 2), 16) / 255;
    const r = parseInt(clean.slice(2, 4), 16);
    const g = parseInt(clean.slice(4, 6), 16);
    const b = parseInt(clean.slice(6, 8), 16);
    return a >= 0.99 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${a.toFixed(2)})`;
}

function useFootprintThemeTokens() {
    const isDaylight = useThemeSettingsStore(state => state.isDaylight);
    const interfaceTheme = useThemeSettingsStore(state => state.interfaceTheme);
    const id = resolveInterfaceTheme(interfaceTheme);
    const mode = isDaylight ? 'light' : 'dark';
    const native = interfaceThemes[id][mode].native;
    return {
        bg: argbToCss(native.surface.hex),
        cardBg: argbToCss(native.card.hex),
        border: argbToCss(native.border.hex),
        text: argbToCss(native.ink.hex),
        muted: argbToCss(native.muted.hex),
        accent: argbToCss(native.accent.hex),
        accentSoft: argbToCss(native.selected.hex),
        isDark: !isDaylight,
    };
}
import {
    formatListeningDurationCn,
    type ListeningEntitySummary,
    type ListeningSummary,
    type NewDiscoveryItem,
} from '../../../../services/listeningStatistics';
import { monthRange } from '../../../core/model/listeningRange';
import type { SongResult } from '../../../../types';
import {
    renderFootprintShareDataUrl,
    saveFootprintShareImage,
    shareFootprintImage,
} from './footprintShareCard';

export type FootprintTab = 'today' | 'month';

export interface ListeningFootprintPageProps {
    open: boolean;
    onClose: () => void;
    tab: FootprintTab;
    onTabChange: (tab: FootprintTab) => void;
    selectedDay: string;
    onSelectDay: (day: string) => void;
    selectedMonth: { year: number; month: number };
    onSelectMonth: (next: { year: number; month: number }) => void;
    calendarMonth: { year: number; month: number };
    onCalendarMonthChange: (next: { year: number; month: number }) => void;
    calendarRecordedDays: Set<string>;
    summary: ListeningSummary;
    longestStreakSeconds: number;
    newDiscoveries: NewDiscoveryItem[];
    activeDays: number;
    recapLines: string[];
    loading: boolean;
    error: boolean;
    onRetry: () => void;
    onPlaySong: (song: SongResult, queue?: SongResult[]) => void;
    onOpenEntity: (entry: ListeningEntitySummary, kind: 'artist' | 'album') => void;
    onClearStats: () => void;
    onGoDiscover: () => void;
}

function formatDayLabel(dayStr: string): string {
    const todayStr = new Date().toLocaleDateString('sv-SE');
    const [y, m, d] = dayStr.split('-').map(Number);
    if (!y || !m || !d) return dayStr;
    return dayStr === todayStr ? `${y}年${m}月${d}日 · 今天` : `${y}年${m}月${d}日`;
}

function formatMonthLabel(year: number, month: number): string {
    const now = new Date();
    const isCur = now.getFullYear() === year && now.getMonth() + 1 === month;
    return isCur ? `${year}年${month}月 · 本月` : `${year}年${month}月`;
}

export default function ListeningFootprintPage(props: ListeningFootprintPageProps) {
    const tokens = useFootprintThemeTokens();
    const [calendarOpen, setCalendarOpen] = useState(false);
    const [activeHour, setActiveHour] = useState<number | null>(null);
    const [activeDayIdx, setActiveDayIdx] = useState<number | null>(null);
    const [sharePreviewUrl, setSharePreviewUrl] = useState<string | null>(null);
    const [shareBusy, setShareBusy] = useState(false);
    const [toast, setToast] = useState<string | null>(null);
    const [confirmClear, setConfirmClear] = useState(false);

    const showToast = (msg: string) => {
        setToast(msg);
        window.setTimeout(() => {
            setToast(prev => (prev === msg ? null : prev));
        }, 2400);
    };

    const now = new Date();
    const todayStr = now.toLocaleDateString('sv-SE');
    const currentHour = now.getHours();
    const currentYear = now.getFullYear();
    const currentMonthNum = now.getMonth() + 1;

    const hourlyValues = useMemo(() => {
        const isToday = props.selectedDay === todayStr;
        const isFutureDay = props.selectedDay > todayStr;
        return props.summary.hourly.map((sec, hour) => {
            if (isFutureDay) return 0;
            if (isToday && hour > currentHour) return 0;
            return Math.max(0, sec);
        });
    }, [props.summary.hourly, props.selectedDay, todayStr, currentHour]);

    const dailyValues = useMemo(() => {
        const mInfo = monthRange(props.selectedMonth.year, props.selectedMonth.month, Date.now());
        const byDay = new Map(props.summary.daily.map(d => [d.day, d.seconds]));
        return mInfo.days.map((day, index) => {
            const isFuture = day > todayStr;
            return {
                day,
                label: String(index + 1),
                seconds: isFuture ? 0 : Math.max(0, byDay.get(day) ?? 0),
            };
        });
    }, [props.summary.daily, props.selectedMonth, todayStr]);

    const handleSafePlay = (song: SongResult, queue: SongResult[]) => {
        try {
            if (!song || !song.id) {
                showToast('该歌曲暂不可播放');
                return;
            }
            props.onPlaySong(song, queue);
        } catch {
            showToast('无法播放该歌曲，可能已下架或本地文件已移除');
        }
    };

    const handleOpenShare = () => {
        try {
            const periodLabel = props.tab === 'today'
                ? formatDayLabel(props.selectedDay).replace(' · 今天', '')
                : formatMonthLabel(props.selectedMonth.year, props.selectedMonth.month).replace(' · 本月', '');
            const dataUrl = renderFootprintShareDataUrl({
                mode: props.tab,
                periodLabel,
                summary: props.summary,
                activeDays: props.activeDays,
                longestStreakSeconds: props.longestStreakSeconds,
                hourlyValues,
                dailyValues,
                recapLines: props.recapLines,
                theme: {
                    bg: tokens.bg,
                    cardBg: tokens.cardBg,
                    border: tokens.border,
                    text: tokens.text,
                    muted: tokens.muted,
                    accent: tokens.accent,
                    accentSoft: tokens.accentSoft,
                    isDark: tokens.isDark,
                },
            });
            setSharePreviewUrl(dataUrl);
        } catch {
            showToast('生成分享图片失败');
        }
    };

    const shareFilename = props.tab === 'today'
        ? `tingyu-footprint-${props.selectedDay}.png`
        : `tingyu-footprint-${props.selectedMonth.year}-${String(props.selectedMonth.month).padStart(2, '0')}.png`;

    if (!props.open || typeof document === 'undefined') return null;

    const maxHourly = Math.max(1, ...hourlyValues);
    const maxDaily = Math.max(1, ...dailyValues.map(d => d.seconds));
    const topSongsLimit = props.tab === 'today' ? 3 : 10;
    const topArtistsLimit = props.tab === 'today' ? 3 : 5;
    const visibleTopSongs = props.summary.topSongs.slice(0, topSongsLimit);
    const visibleTopArtists = props.summary.topArtists.slice(0, topArtistsLimit);

    const calBounds = monthRange(props.calendarMonth.year, props.calendarMonth.month, Date.now());
    const firstWeekday = new Date(props.calendarMonth.year, props.calendarMonth.month - 1, 1).getDay();

    return createPortal(
        <div
            className="fixed inset-0 flex flex-col overflow-hidden"
            style={{ zIndex: 132, background: tokens.bg, color: tokens.text }}
        >
            {/* Top Bar */}
            <header
                className="flex items-center justify-between px-3 shrink-0"
                style={{
                    paddingTop: 'max(10px, env(safe-area-inset-top))',
                    paddingBottom: 10,
                    borderBottom: `1px solid ${tokens.border}`,
                    background: tokens.bg,
                }}
            >
                <button
                    type="button"
                    onClick={props.onClose}
                    aria-label="返回"
                    className="flex items-center gap-1 rounded-xl px-2 py-1.5"
                    style={{ minHeight: 40, color: tokens.text, fontSize: 14, fontWeight: 500 }}
                >
                    <ChevronLeft size={20} />
                    <span>返回</span>
                </button>
                <h1 className="m-0 font-semibold" style={{ fontSize: 17, color: tokens.text }}>
                    听歌足迹
                </h1>
                <button
                    type="button"
                    onClick={() => setCalendarOpen(true)}
                    aria-label="历史日历"
                    className="flex items-center gap-1.5 rounded-xl px-2.5 py-1.5"
                    style={{
                        minHeight: 40,
                        color: tokens.accent,
                        background: tokens.accentSoft,
                        fontSize: 13,
                        fontWeight: 500,
                    }}
                >
                    <Calendar size={16} />
                    <span>历史日历</span>
                </button>
            </header>

            {/* Dual Switcher */}
            <div className="px-4 pt-3 pb-2 shrink-0">
                <div
                    className="grid grid-cols-2 p-1 rounded-2xl"
                    style={{ background: tokens.cardBg, border: `1px solid ${tokens.border}` }}
                >
                    {(['today', 'month'] as const).map(key => {
                        const selected = props.tab === key;
                        return (
                            <button
                                key={key}
                                type="button"
                                onClick={() => {
                                    props.onTabChange(key);
                                    setActiveHour(null);
                                    setActiveDayIdx(null);
                                }}
                                className="rounded-xl py-2 transition-all duration-200"
                                style={{
                                    fontSize: 14,
                                    fontWeight: selected ? 600 : 500,
                                    background: selected ? tokens.accent : 'transparent',
                                    color: selected ? '#ffffff' : tokens.muted,
                                }}
                            >
                                {key === 'today' ? '今日回响' : '月度回响'}
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Main Scrollable Content */}
            <main
                className="flex-1 overflow-y-auto px-4 pb-10"
                style={{ paddingBottom: 'max(36px, env(safe-area-inset-bottom))' }}
            >
                {/* Period Title + Share CTA */}
                <div className="flex items-center justify-between py-2.5">
                    <div>
                        <div style={{ fontSize: 18, fontWeight: 700 }}>
                            {props.tab === 'today'
                                ? formatDayLabel(props.selectedDay)
                                : formatMonthLabel(props.selectedMonth.year, props.selectedMonth.month)}
                        </div>
                        <div style={{ fontSize: 12, color: tokens.muted, marginTop: 2 }}>
                            仅统计设备本地记录的真实有效聆听
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={handleOpenShare}
                        className="flex items-center gap-1.5 rounded-xl px-3 py-2 shrink-0"
                        style={{
                            background: tokens.accentSoft,
                            color: tokens.accent,
                            fontSize: 13,
                            fontWeight: 600,
                        }}
                    >
                        <Share2 size={15} />
                        <span>分享报告</span>
                    </button>
                </div>

                {props.loading ? (
                    <div
                        className="rounded-2xl p-6 text-center mt-2"
                        style={{ background: tokens.cardBg, border: `1px solid ${tokens.border}`, color: tokens.muted, fontSize: 14 }}
                    >
                        正在整理你的听歌足迹…
                    </div>
                ) : props.error ? (
                    <div
                        className="rounded-2xl p-6 text-center mt-2 flex flex-col items-center gap-3"
                        style={{ background: tokens.cardBg, border: `1px solid ${tokens.border}` }}
                    >
                        <div style={{ fontSize: 14, color: tokens.muted }}>读取本地统计失败</div>
                        <button
                            type="button"
                            onClick={props.onRetry}
                            className="flex items-center gap-1.5 rounded-xl px-4 py-2"
                            style={{ background: tokens.accent, color: '#fff', fontSize: 13, fontWeight: 600 }}
                        >
                            <RotateCcw size={14} />
                            <span>重试</span>
                        </button>
                    </div>
                ) : props.summary.plays === 0 ? (
                    <div
                        className="rounded-2xl p-8 text-center mt-2 flex flex-col items-center gap-3"
                        style={{ background: tokens.cardBg, border: `1px solid ${tokens.border}` }}
                    >
                        <Disc3 size={34} style={{ color: tokens.muted, opacity: 0.7 }} />
                        <div style={{ fontSize: 15, fontWeight: 600 }}>
                            {props.tab === 'today' ? '这一天还没有听歌记录' : '这个月还没有听歌记录'}
                        </div>
                        <div style={{ fontSize: 13, color: tokens.muted }}>
                            播放喜欢的歌曲后，听歌足迹会自动为你记录每一次回响
                        </div>
                        <button
                            type="button"
                            onClick={props.onGoDiscover}
                            className="mt-1 rounded-xl px-5 py-2.5"
                            style={{ background: tokens.accent, color: '#fff', fontSize: 13, fontWeight: 600 }}
                        >
                            去发现音乐
                        </button>
                    </div>
                ) : (
                    <div className="flex flex-col gap-3.5 mt-1 transition-opacity duration-200">
                        {/* Core Stats Grid */}
                        <section
                            className={`grid ${props.tab === 'month' ? 'grid-cols-2' : 'grid-cols-3'} gap-2.5`}
                        >
                            <div
                                className="rounded-2xl p-3.5"
                                style={{ background: tokens.cardBg, border: `1px solid ${tokens.border}` }}
                            >
                                <div style={{ fontSize: 12, color: tokens.muted }}>
                                    {props.tab === 'today' ? '今日听歌时长' : '本月听歌时长'}
                                </div>
                                <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>
                                    {formatListeningDurationCn(props.summary.seconds)}
                                </div>
                            </div>
                            <div
                                className="rounded-2xl p-3.5"
                                style={{ background: tokens.cardBg, border: `1px solid ${tokens.border}` }}
                            >
                                <div style={{ fontSize: 12, color: tokens.muted }}>听过歌曲数</div>
                                <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>
                                    {props.summary.songs} 首
                                </div>
                            </div>
                            <div
                                className="rounded-2xl p-3.5"
                                style={{ background: tokens.cardBg, border: `1px solid ${tokens.border}` }}
                            >
                                <div style={{ fontSize: 12, color: tokens.muted }}>有效播放次数</div>
                                <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>
                                    {props.summary.plays} 次
                                </div>
                            </div>
                            {props.tab === 'month' && (
                                <div
                                    className="rounded-2xl p-3.5"
                                    style={{ background: tokens.cardBg, border: `1px solid ${tokens.border}` }}
                                >
                                    <div style={{ fontSize: 12, color: tokens.muted }}>听歌天数</div>
                                    <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>
                                        {props.activeDays} 天
                                    </div>
                                </div>
                            )}
                        </section>

                        {/* 24h or Daily Bar Chart */}
                        <section
                            className="rounded-2xl p-4"
                            style={{ background: tokens.cardBg, border: `1px solid ${tokens.border}` }}
                        >
                            <div className="flex items-center justify-between mb-3">
                                <div className="flex items-center gap-1.5" style={{ fontSize: 14, fontWeight: 600 }}>
                                    <Clock size={16} style={{ color: tokens.accent }} />
                                    <span>{props.tab === 'today' ? '24 小时听歌分布' : '每日听歌趋势'}</span>
                                </div>
                                <div style={{ fontSize: 12, color: tokens.accent }}>
                                    {props.tab === 'today'
                                        ? activeHour !== null
                                            ? `${String(activeHour).padStart(2, '0')}:00 · ${formatListeningDurationCn(hourlyValues[activeHour] ?? 0)}`
                                            : '点击柱条查看时段'
                                        : activeDayIdx !== null && dailyValues[activeDayIdx]
                                            ? `${dailyValues[activeDayIdx].day.slice(5)} · ${formatListeningDurationCn(dailyValues[activeDayIdx].seconds)}`
                                            : '点击柱条查看单日'}
                                </div>
                            </div>
                            {props.tab === 'today' ? (
                                <div>
                                    <div className="flex items-end gap-1" style={{ height: 96 }}>
                                        {hourlyValues.map((sec, hour) => {
                                            const hPct = sec > 0 ? Math.max(8, Math.round((sec / maxHourly) * 100)) : 4;
                                            const selected = activeHour === hour;
                                            return (
                                                <button
                                                    key={hour}
                                                    type="button"
                                                    aria-label={`${hour}点`}
                                                    onClick={() => setActiveHour(hour)}
                                                    className="flex-1 h-full flex items-end justify-center"
                                                >
                                                    <div
                                                        className="w-full rounded-t transition-all duration-200"
                                                        style={{
                                                            height: `${hPct}%`,
                                                            background: selected
                                                                ? tokens.accent
                                                                : sec > 0
                                                                    ? tokens.accent
                                                                    : tokens.border,
                                                            opacity: selected ? 1 : sec > 0 ? 0.72 : 0.45,
                                                        }}
                                                    />
                                                </button>
                                            );
                                        })}
                                    </div>
                                    <div className="flex justify-between mt-1.5" style={{ fontSize: 10, color: tokens.muted }}>
                                        <span>00:00</span>
                                        <span>06:00</span>
                                        <span>12:00</span>
                                        <span>18:00</span>
                                        <span>24:00</span>
                                    </div>
                                </div>
                            ) : (
                                <div>
                                    <div className="flex items-end gap-[2px]" style={{ height: 100 }}>
                                        {dailyValues.map((item, idx) => {
                                            const hPct = item.seconds > 0 ? Math.max(8, Math.round((item.seconds / maxDaily) * 100)) : 4;
                                            const selected = activeDayIdx === idx;
                                            return (
                                                <button
                                                    key={item.day}
                                                    type="button"
                                                    aria-label={item.day}
                                                    onClick={() => setActiveDayIdx(idx)}
                                                    className="flex-1 h-full flex items-end justify-center"
                                                >
                                                    <div
                                                        className="w-full rounded-t transition-all duration-200"
                                                        style={{
                                                            height: `${hPct}%`,
                                                            background: item.seconds > 0 ? tokens.accent : tokens.border,
                                                            opacity: selected ? 1 : item.seconds > 0 ? 0.75 : 0.4,
                                                        }}
                                                    />
                                                </button>
                                            );
                                        })}
                                    </div>
                                    <div className="flex justify-between mt-1.5" style={{ fontSize: 10, color: tokens.muted }}>
                                        <span>1日</span>
                                        <span>10日</span>
                                        <span>20日</span>
                                        <span>{dailyValues.length}日</span>
                                    </div>
                                </div>
                            )}
                        </section>

                        {/* Month Longest Streak + Recap Copy */}
                        {props.tab === 'month' && (
                            <section
                                className="rounded-2xl p-4 flex flex-col gap-2.5"
                                style={{ background: tokens.cardBg, border: `1px solid ${tokens.border}` }}
                            >
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-1.5" style={{ fontSize: 14, fontWeight: 600 }}>
                                        <Sparkles size={16} style={{ color: tokens.accent }} />
                                        <span>月度回顾</span>
                                    </div>
                                    {props.longestStreakSeconds >= 60 && (
                                        <span
                                            className="rounded-full px-2.5 py-0.5"
                                            style={{
                                                fontSize: 11,
                                                fontWeight: 600,
                                                background: tokens.accentSoft,
                                                color: tokens.accent,
                                            }}
                                        >
                                            最长连续 {formatListeningDurationCn(props.longestStreakSeconds)}
                                        </span>
                                    )}
                                </div>
                                <div className="flex flex-col gap-1.5">
                                    {props.recapLines.map((line, i) => (
                                        <p key={i} className="m-0" style={{ fontSize: 13, lineHeight: '20px', color: tokens.muted }}>
                                            {line}
                                        </p>
                                    ))}
                                </div>
                            </section>
                        )}

                        {/* Top Songs (Text-only, playable) */}
                        <section
                            className="rounded-2xl p-4"
                            style={{ background: tokens.cardBg, border: `1px solid ${tokens.border}` }}
                        >
                            <div className="flex items-center justify-between mb-2.5">
                                <span style={{ fontSize: 14, fontWeight: 600 }}>
                                    {props.tab === 'today' ? '今日最常听歌曲 Top 3' : '本月最常听歌曲 Top 10'}
                                </span>
                                <span style={{ fontSize: 11, color: tokens.muted }}>点击可播放</span>
                            </div>
                            <div className="flex flex-col divide-y" style={{ borderColor: tokens.border }}>
                                {visibleTopSongs.map((item, idx) => (
                                    <button
                                        key={`${item.song.id}-${idx}`}
                                        type="button"
                                        onClick={() => handleSafePlay(item.song, visibleTopSongs.map(s => s.song))}
                                        className="flex items-center justify-between py-2.5 text-left w-full"
                                    >
                                        <div className="flex items-center gap-3 min-w-0 flex-1 pr-2">
                                            <span
                                                className="w-5 text-center shrink-0 font-bold"
                                                style={{ fontSize: 13, color: idx < 3 ? tokens.accent : tokens.muted }}
                                            >
                                                {idx + 1}
                                            </span>
                                            <div className="min-w-0 flex-1">
                                                <div className="truncate font-medium" style={{ fontSize: 14 }}>
                                                    {item.song.name}
                                                </div>
                                                <div className="truncate" style={{ fontSize: 12, color: tokens.muted, marginTop: 1 }}>
                                                    {item.song.artists?.map(a => a.name).filter(Boolean).join(' / ') || '未知歌手'}
                                                </div>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0">
                                            <span style={{ fontSize: 12, color: tokens.muted }}>
                                                {formatListeningDurationCn(item.seconds)} · {item.plays}次
                                            </span>
                                            <Play size={14} style={{ color: tokens.accent }} />
                                        </div>
                                    </button>
                                ))}
                            </div>
                        </section>

                        {/* Top Artists */}
                        {visibleTopArtists.length > 0 && (
                            <section
                                className="rounded-2xl p-4"
                                style={{ background: tokens.cardBg, border: `1px solid ${tokens.border}` }}
                            >
                                <div className="flex items-center gap-1.5 mb-2.5" style={{ fontSize: 14, fontWeight: 600 }}>
                                    <User size={16} style={{ color: tokens.accent }} />
                                    <span>{props.tab === 'today' ? '今日最常听歌手 Top 3' : '本月最常听歌手 Top 5'}</span>
                                </div>
                                <div className="flex flex-col gap-2">
                                    {visibleTopArtists.map((artist, idx) => (
                                        <button
                                            key={artist.key}
                                            type="button"
                                            onClick={() => props.onOpenEntity(artist, 'artist')}
                                            className="flex items-center justify-between py-1.5 text-left w-full"
                                        >
                                            <div className="flex items-center gap-2.5 min-w-0">
                                                <span
                                                    className="w-5 text-center shrink-0 font-semibold"
                                                    style={{ fontSize: 13, color: idx < 3 ? tokens.accent : tokens.muted }}
                                                >
                                                    {idx + 1}
                                                </span>
                                                <span className="truncate font-medium" style={{ fontSize: 14 }}>
                                                    {artist.name}
                                                </span>
                                            </div>
                                            <span className="shrink-0" style={{ fontSize: 12, color: tokens.muted }}>
                                                {formatListeningDurationCn(artist.seconds)} · {artist.plays}次
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            </section>
                        )}

                        {/* New Discoveries */}
                        <section
                            className="rounded-2xl p-4"
                            style={{ background: tokens.cardBg, border: `1px solid ${tokens.border}` }}
                        >
                            <div className="flex items-center justify-between mb-2">
                                <div className="flex items-center gap-1.5" style={{ fontSize: 14, fontWeight: 600 }}>
                                    <Compass size={16} style={{ color: tokens.accent }} />
                                    <span>{props.tab === 'today' ? '今日新发现歌曲' : '本月新发现歌曲'}</span>
                                </div>
                                <span style={{ fontSize: 12, color: tokens.muted }}>
                                    {props.newDiscoveries.length} 首
                                </span>
                            </div>
                            {props.newDiscoveries.length === 0 ? (
                                <div style={{ fontSize: 12, color: tokens.muted }}>
                                    {props.tab === 'today' ? '今天听到的歌以前都曾陪伴过你' : '本月尚未发现新的未听曲目'}
                                </div>
                            ) : (
                                <div className="flex flex-col divide-y" style={{ borderColor: tokens.border }}>
                                    {props.newDiscoveries.map((item, idx) => (
                                        <button
                                            key={`${item.songKey}-${idx}`}
                                            type="button"
                                            onClick={() => handleSafePlay(item.song, props.newDiscoveries.map(d => d.song))}
                                            className="flex items-center justify-between py-2 text-left w-full"
                                        >
                                            <div className="min-w-0 flex-1 pr-2">
                                                <div className="truncate font-medium" style={{ fontSize: 14 }}>
                                                    {item.song.name}
                                                </div>
                                                <div className="truncate" style={{ fontSize: 12, color: tokens.muted }}>
                                                    {item.song.artists?.map(a => a.name).filter(Boolean).join(' / ') || '未知歌手'}
                                                </div>
                                            </div>
                                            <span className="shrink-0" style={{ fontSize: 12, color: tokens.muted }}>
                                                {formatListeningDurationCn(item.seconds)}
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </section>

                        {/* Clear Local Stats */}
                        <div className="pt-2 flex justify-center">
                            {confirmClear ? (
                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => { setConfirmClear(false); props.onClearStats(); }}
                                        className="rounded-xl px-3.5 py-2"
                                        style={{ background: '#ef4444', color: '#fff', fontSize: 12, fontWeight: 600 }}
                                    >
                                        确认清空本地听歌记录
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setConfirmClear(false)}
                                        className="rounded-xl px-3.5 py-2"
                                        style={{ background: tokens.cardBg, color: tokens.muted, fontSize: 12 }}
                                    >
                                        取消
                                    </button>
                                </div>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => setConfirmClear(true)}
                                    className="flex items-center gap-1.5 py-2 px-3 rounded-xl"
                                    style={{ fontSize: 12, color: tokens.muted }}
                                >
                                    <Trash2 size={13} />
                                    <span>清除本地听歌统计</span>
                                </button>
                            )}
                        </div>
                    </div>
                )}
            </main>

            {/* History Calendar / Month Picker Modal */}
            {calendarOpen && (
                <div
                    className="fixed inset-0 flex items-end sm:items-center justify-center p-4"
                    style={{ zIndex: 140, background: 'rgba(0,0,0,0.48)' }}
                    onClick={() => setCalendarOpen(false)}
                >
                    <div
                        className="w-full max-w-md rounded-3xl p-4"
                        style={{ background: tokens.bg, border: `1px solid ${tokens.border}` }}
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between mb-3">
                            <span style={{ fontSize: 16, fontWeight: 700 }}>
                                {props.tab === 'today' ? '选择历史日期' : '选择历史月份'}
                            </span>
                            <button
                                type="button"
                                onClick={() => setCalendarOpen(false)}
                                className="p-1.5 rounded-xl"
                                style={{ color: tokens.muted }}
                            >
                                <X size={18} />
                            </button>
                        </div>

                        {props.tab === 'today' ? (
                            <div>
                                <div className="flex items-center justify-between mb-3">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const prevM = props.calendarMonth.month === 1
                                                ? { year: props.calendarMonth.year - 1, month: 12 }
                                                : { year: props.calendarMonth.year, month: props.calendarMonth.month - 1 };
                                            props.onCalendarMonthChange(prevM);
                                        }}
                                        className="p-2 rounded-xl"
                                        style={{ background: tokens.cardBg }}
                                    >
                                        <ChevronLeft size={16} />
                                    </button>
                                    <span style={{ fontSize: 14, fontWeight: 600 }}>
                                        {props.calendarMonth.year}年{props.calendarMonth.month}月
                                    </span>
                                    <button
                                        type="button"
                                        disabled={
                                            props.calendarMonth.year > currentYear
                                            || (props.calendarMonth.year === currentYear && props.calendarMonth.month >= currentMonthNum)
                                        }
                                        onClick={() => {
                                            const nextM = props.calendarMonth.month === 12
                                                ? { year: props.calendarMonth.year + 1, month: 1 }
                                                : { year: props.calendarMonth.year, month: props.calendarMonth.month + 1 };
                                            props.onCalendarMonthChange(nextM);
                                        }}
                                        className="p-2 rounded-xl disabled:opacity-35"
                                        style={{ background: tokens.cardBg }}
                                    >
                                        <ChevronRight size={16} />
                                    </button>
                                </div>
                                <div className="grid grid-cols-7 gap-1 text-center mb-1.5" style={{ fontSize: 11, color: tokens.muted }}>
                                    {['日', '一', '二', '三', '四', '五', '六'].map(w => <div key={w}>{w}</div>)}
                                </div>
                                <div className="grid grid-cols-7 gap-1">
                                    {Array.from({ length: firstWeekday }).map((_, i) => <div key={`empty-${i}`} />)}
                                    {calBounds.days.map((dayStr, i) => {
                                        const isFuture = dayStr > todayStr;
                                        const isSelected = dayStr === props.selectedDay;
                                        const hasData = props.calendarRecordedDays.has(dayStr);
                                        return (
                                            <button
                                                key={dayStr}
                                                type="button"
                                                disabled={isFuture}
                                                onClick={() => {
                                                    props.onSelectDay(dayStr);
                                                    setActiveHour(null);
                                                    setCalendarOpen(false);
                                                }}
                                                className="flex flex-col items-center justify-center rounded-xl py-1.5 disabled:opacity-30"
                                                style={{
                                                    background: isSelected ? tokens.accent : 'transparent',
                                                    color: isSelected ? '#fff' : tokens.text,
                                                    fontSize: 13,
                                                    fontWeight: isSelected ? 700 : 500,
                                                }}
                                            >
                                                <span>{i + 1}</span>
                                                <span
                                                    className="w-1 h-1 rounded-full mt-0.5"
                                                    style={{
                                                        background: hasData
                                                            ? (isSelected ? '#fff' : tokens.accent)
                                                            : 'transparent',
                                                    }}
                                                />
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        ) : (
                            <div>
                                <div className="flex items-center justify-between mb-3">
                                    <button
                                        type="button"
                                        onClick={() => props.onCalendarMonthChange({ year: props.calendarMonth.year - 1, month: props.calendarMonth.month })}
                                        className="p-2 rounded-xl"
                                        style={{ background: tokens.cardBg }}
                                    >
                                        <ChevronLeft size={16} />
                                    </button>
                                    <span style={{ fontSize: 15, fontWeight: 600 }}>{props.calendarMonth.year} 年</span>
                                    <button
                                        type="button"
                                        disabled={props.calendarMonth.year >= currentYear}
                                        onClick={() => props.onCalendarMonthChange({ year: props.calendarMonth.year + 1, month: props.calendarMonth.month })}
                                        className="p-2 rounded-xl disabled:opacity-35"
                                        style={{ background: tokens.cardBg }}
                                    >
                                        <ChevronRight size={16} />
                                    </button>
                                </div>
                                <div className="grid grid-cols-3 gap-2">
                                    {Array.from({ length: 12 }, (_, i) => i + 1).map(m => {
                                        const isFuture = props.calendarMonth.year > currentYear
                                            || (props.calendarMonth.year === currentYear && m > currentMonthNum);
                                        const isSelected = props.selectedMonth.year === props.calendarMonth.year && props.selectedMonth.month === m;
                                        return (
                                            <button
                                                key={m}
                                                type="button"
                                                disabled={isFuture}
                                                onClick={() => {
                                                    props.onSelectMonth({ year: props.calendarMonth.year, month: m });
                                                    setActiveDayIdx(null);
                                                    setCalendarOpen(false);
                                                }}
                                                className="rounded-xl py-3 disabled:opacity-30"
                                                style={{
                                                    background: isSelected ? tokens.accent : tokens.cardBg,
                                                    color: isSelected ? '#fff' : tokens.text,
                                                    border: `1px solid ${tokens.border}`,
                                                    fontSize: 14,
                                                    fontWeight: isSelected ? 600 : 500,
                                                }}
                                            >
                                                {m}月
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* 9:16 Share Image Preview Modal */}
            {sharePreviewUrl && (
                <div
                    className="fixed inset-0 flex flex-col items-center justify-center p-4"
                    style={{ zIndex: 145, background: 'rgba(0,0,0,0.72)' }}
                    onClick={() => setSharePreviewUrl(null)}
                >
                    <div
                        className="w-full max-w-sm flex flex-col items-center gap-3"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="w-full flex justify-end">
                            <button
                                type="button"
                                onClick={() => setSharePreviewUrl(null)}
                                className="p-2 rounded-full"
                                style={{ background: 'rgba(255,255,255,0.16)', color: '#fff' }}
                            >
                                <X size={18} />
                            </button>
                        </div>
                        <img
                            src={sharePreviewUrl}
                            alt="听歌足迹分享卡片"
                            className="rounded-2xl shadow-2xl object-contain"
                            style={{ maxHeight: '68vh', aspectRatio: '9 / 16' }}
                        />
                        <div className="grid grid-cols-2 gap-2.5 w-full">
                            <button
                                type="button"
                                disabled={shareBusy}
                                onClick={async () => {
                                    setShareBusy(true);
                                    try {
                                        const mode = await saveFootprintShareImage(sharePreviewUrl, shareFilename);
                                        showToast(mode === 'native' ? '已保存到系统相册（Pictures/Tingyu）' : '已下载图片');
                                    } catch {
                                        showToast('保存图片失败，请重试');
                                    } finally {
                                        setShareBusy(false);
                                    }
                                }}
                                className="flex items-center justify-center gap-1.5 rounded-2xl py-3"
                                style={{ background: tokens.cardBg, color: tokens.text, fontSize: 14, fontWeight: 600 }}
                            >
                                <Download size={16} />
                                <span>保存到相册</span>
                            </button>
                            <button
                                type="button"
                                disabled={shareBusy}
                                onClick={async () => {
                                    setShareBusy(true);
                                    try {
                                        await shareFootprintImage(sharePreviewUrl, shareFilename, '分享我的听屿听歌足迹');
                                    } catch {
                                        showToast('拉起系统分享失败');
                                    } finally {
                                        setShareBusy(false);
                                    }
                                }}
                                className="flex items-center justify-center gap-1.5 rounded-2xl py-3"
                                style={{ background: tokens.accent, color: '#fff', fontSize: 14, fontWeight: 600 }}
                            >
                                <Share2 size={16} />
                                <span>系统分享</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Toast */}
            {toast && (
                <div
                    className="fixed left-1/2 -translate-x-1/2 bottom-8 rounded-full px-4 py-2 shadow-lg"
                    style={{ zIndex: 150, background: 'rgba(15, 23, 42, 0.9)', color: '#fff', fontSize: 13 }}
                >
                    {toast}
                </div>
            )}
        </div>,
        document.body,
    );
}
