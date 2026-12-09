import { Capacitor } from '@capacitor/core';
import type { ListeningSummary } from '../../../../services/listeningStatistics';
import { formatListeningDurationCn } from '../../../../services/listeningStatistics';

export interface ShareCardTheme {
    bg: string;
    cardBg: string;
    border: string;
    text: string;
    muted: string;
    accent: string;
    accentSoft: string;
    isDark: boolean;
}

export interface FootprintSharePayload {
    mode: 'today' | 'month';
    periodLabel: string;
    summary: ListeningSummary;
    activeDays: number;
    longestStreakSeconds: number;
    hourlyValues: number[];
    dailyValues: Array<{ label: string; seconds: number }>;
    recapLines: string[];
    theme: ShareCardTheme;
}

function drawRoundedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
}

function wrapTextLines(
    ctx: CanvasRenderingContext2D,
    text: string,
    maxWidth: number,
    maxLines: number,
): string[] {
    const chars = Array.from(text);
    const lines: string[] = [];
    let current = '';
    for (const ch of chars) {
        const test = current + ch;
        if (ctx.measureText(test).width > maxWidth && current) {
            lines.push(current);
            current = ch;
            if (lines.length >= maxLines) break;
        } else {
            current = test;
        }
    }
    if (current && lines.length < maxLines) {
        lines.push(current);
    } else if (current && lines.length === maxLines) {
        const last = lines[maxLines - 1];
        lines[maxLines - 1] = last.length > 1 ? `${last.slice(0, -1)}…` : last;
    }
    return lines;
}

/** Render a 1080x1920 (9:16) text-and-chart-only PNG data URL locally with zero network assets. */
export function renderFootprintShareDataUrl(payload: FootprintSharePayload): string {
    const W = 1080;
    const H = 1920;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');

    const { theme, mode, periodLabel, summary, activeDays, longestStreakSeconds, hourlyValues, dailyValues, recapLines } = payload;

    // Background + subtle top accent glow
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, W, H);
    const grad = ctx.createRadialGradient(W * 0.85, 160, 20, W * 0.85, 160, 760);
    grad.addColorStop(0, theme.isDark ? 'rgba(96, 165, 250, 0.16)' : 'rgba(59, 130, 246, 0.10)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    const padX = 68;
    const contentW = W - padX * 2;
    let y = 96;

    // Header: Brand + Badge
    ctx.fillStyle = theme.accent;
    ctx.font = '600 30px sans-serif';
    ctx.fillText('听屿 · 听歌足迹', padX, y);

    const badgeText = mode === 'today' ? '今日回响' : '月度回响';
    ctx.font = '600 26px sans-serif';
    const badgeW = ctx.measureText(badgeText).width + 40;
    drawRoundedRect(ctx, W - padX - badgeW, y - 34, badgeW, 48, 24);
    ctx.fillStyle = theme.accentSoft;
    ctx.fill();
    ctx.fillStyle = theme.accent;
    ctx.fillText(badgeText, W - padX - badgeW + 20, y - 1);

    y += 74;
    ctx.fillStyle = theme.text;
    ctx.font = '700 56px sans-serif';
    ctx.fillText(periodLabel, padX, y);

    y += 56;
    // Hero stats card
    drawRoundedRect(ctx, padX, y, contentW, 250, 32);
    ctx.fillStyle = theme.cardBg;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = theme.border;
    ctx.stroke();

    const stats = mode === 'today'
        ? [
            { label: '今日聆听', value: formatListeningDurationCn(summary.seconds) },
            { label: '听过歌曲', value: `${summary.songs} 首` },
            { label: '有效播放', value: `${summary.plays} 次` },
        ]
        : [
            { label: '本月聆听', value: formatListeningDurationCn(summary.seconds) },
            { label: '听过歌曲', value: `${summary.songs} 首` },
            { label: '听歌天数', value: `${activeDays} 天` },
        ];
    const colW = contentW / stats.length;
    stats.forEach((st, idx) => {
        const cx = padX + colW * idx + 36;
        ctx.fillStyle = theme.muted;
        ctx.font = '500 26px sans-serif';
        ctx.fillText(st.label, cx, y + 84);
        ctx.fillStyle = theme.text;
        ctx.font = '700 42px sans-serif';
        const lines = wrapTextLines(ctx, st.value, colW - 48, 1);
        ctx.fillText(lines[0] || st.value, cx, y + 156);
    });
    if (mode === 'month' && longestStreakSeconds >= 60) {
        ctx.fillStyle = theme.muted;
        ctx.font = '500 24px sans-serif';
        ctx.fillText(`有效播放 ${summary.plays} 次 · 最长连续聆听 ${formatListeningDurationCn(longestStreakSeconds)}`, padX + 36, y + 216);
    } else if (mode === 'today') {
        ctx.fillStyle = theme.muted;
        ctx.font = '500 24px sans-serif';
        ctx.fillText(`涉及 ${summary.artists} 位歌手 · 记录仅保存在本地`, padX + 36, y + 216);
    }

    y += 286;
    // Chart card
    drawRoundedRect(ctx, padX, y, contentW, 270, 32);
    ctx.fillStyle = theme.cardBg;
    ctx.fill();
    ctx.strokeStyle = theme.border;
    ctx.stroke();

    ctx.fillStyle = theme.text;
    ctx.font = '600 28px sans-serif';
    ctx.fillText(mode === 'today' ? '24 小时分布' : '每日聆听趋势', padX + 36, y + 54);

    const bars = mode === 'today'
        ? hourlyValues.map((v, i) => ({ label: i % 6 === 0 ? `${String(i).padStart(2, '0')}` : '', value: v }))
        : dailyValues.map((d, i) => ({ label: i === 0 || (i + 1) % 5 === 0 ? d.label : '', value: d.seconds }));
    const maxVal = Math.max(1, ...bars.map(b => b.value));
    const chartX = padX + 36;
    const chartY = y + 86;
    const chartW = contentW - 72;
    const chartH = 122;
    const gap = Math.max(4, Math.floor(chartW * 0.008));
    const barW = Math.max(6, (chartW - gap * (bars.length - 1)) / bars.length);

    bars.forEach((b, idx) => {
        const bx = chartX + idx * (barW + gap);
        const h = b.value > 0 ? Math.max(10, Math.round((b.value / maxVal) * chartH)) : 6;
        const by = chartY + chartH - h;
        drawRoundedRect(ctx, bx, by, barW, h, Math.min(6, barW / 2));
        ctx.fillStyle = b.value > 0 ? theme.accent : theme.border;
        ctx.fill();
        if (b.label) {
            ctx.fillStyle = theme.muted;
            ctx.font = '500 20px sans-serif';
            ctx.fillText(b.label, bx, chartY + chartH + 34);
        }
    });

    y += 306;
    // Top Songs Card (text-only)
    const topSongs = summary.topSongs.slice(0, mode === 'today' ? 3 : 5);
    const songsCardH = 112 + Math.max(1, topSongs.length) * 86;
    drawRoundedRect(ctx, padX, y, contentW, songsCardH, 32);
    ctx.fillStyle = theme.cardBg;
    ctx.fill();
    ctx.strokeStyle = theme.border;
    ctx.stroke();

    ctx.fillStyle = theme.text;
    ctx.font = '600 30px sans-serif';
    ctx.fillText(mode === 'today' ? '今日最常听歌曲' : '本月最常听歌曲', padX + 36, y + 58);

    if (topSongs.length === 0) {
        ctx.fillStyle = theme.muted;
        ctx.font = '400 26px sans-serif';
        ctx.fillText('暂无足够听歌记录', padX + 36, y + 122);
    } else {
        topSongs.forEach((item, idx) => {
            const rowY = y + 122 + idx * 86;
            ctx.fillStyle = idx < 3 ? theme.accent : theme.muted;
            ctx.font = '700 28px sans-serif';
            ctx.fillText(String(idx + 1).padStart(2, '0'), padX + 36, rowY);

            ctx.fillStyle = theme.text;
            ctx.font = '600 28px sans-serif';
            const titleLines = wrapTextLines(ctx, item.song.name || '未知歌曲', contentW - 280, 1);
            ctx.fillText(titleLines[0] || '', padX + 94, rowY);

            const artistNames = item.song.artists?.map(a => a.name).filter(Boolean).join(' / ') || '未知歌手';
            ctx.fillStyle = theme.muted;
            ctx.font = '400 22px sans-serif';
            const artistLines = wrapTextLines(ctx, artistNames, contentW - 280, 1);
            ctx.fillText(artistLines[0] || '', padX + 94, rowY + 32);

            const durText = formatListeningDurationCn(item.seconds);
            ctx.font = '500 24px sans-serif';
            const durW = ctx.measureText(durText).width;
            ctx.fillText(durText, W - padX - 36 - durW, rowY + 6);
        });
    }

    y += songsCardH + 34;
    // Recap / Top Artists card
    if (y + 240 < H - 120) {
        const recapBlockLines: string[] = [];
        if (mode === 'month' && recapLines.length > 0) {
            ctx.font = '400 26px sans-serif';
            for (const line of recapLines.slice(0, 3)) {
                recapBlockLines.push(...wrapTextLines(ctx, line, contentW - 72, 2));
            }
        } else if (summary.topArtists.length > 0) {
            const artistSummary = summary.topArtists.slice(0, 3).map((a, i) => `${i + 1}. ${a.name}（${formatListeningDurationCn(a.seconds)}）`).join('   ');
            ctx.font = '400 26px sans-serif';
            recapBlockLines.push(...wrapTextLines(ctx, artistSummary, contentW - 72, 3));
        }

        if (recapBlockLines.length > 0) {
            const boxH = 104 + recapBlockLines.length * 40;
            drawRoundedRect(ctx, padX, y, contentW, boxH, 32);
            ctx.fillStyle = theme.cardBg;
            ctx.fill();
            ctx.strokeStyle = theme.border;
            ctx.stroke();

            ctx.fillStyle = theme.text;
            ctx.font = '600 28px sans-serif';
            ctx.fillText(mode === 'month' ? '月度回响寄语' : '最常听歌手', padX + 36, y + 54);

            ctx.fillStyle = theme.muted;
            ctx.font = '400 25px sans-serif';
            recapBlockLines.forEach((line, idx) => {
                ctx.fillText(line, padX + 36, y + 102 + idx * 40);
            });
        }
    }

    // Footer
    ctx.fillStyle = theme.muted;
    ctx.font = '500 24px sans-serif';
    ctx.fillText('听屿 Tingyu · 本地统计生成', padX, H - 64);

    return canvas.toDataURL('image/png');
}

type FoliaImageBridge = {
    saveImageToGallery?: (opts: { base64: string; filename: string }) => Promise<{ ok?: boolean }>;
    shareImageFile?: (opts: { base64: string; filename: string; title: string }) => Promise<void>;
};

function getFoliaNativeBridge(): FoliaImageBridge | null {
    const plugins = (Capacitor as unknown as { Plugins?: Record<string, FoliaImageBridge> })?.Plugins;
    return plugins?.FoliaNative ?? null;
}

export async function saveFootprintShareImage(dataUrl: string, filename: string): Promise<'native' | 'download'> {
    const bridge = getFoliaNativeBridge();
    if (Capacitor.isNativePlatform() && typeof bridge?.saveImageToGallery === 'function') {
        await bridge.saveImageToGallery({ base64: dataUrl, filename });
        return 'native';
    }
    const anchor = document.createElement('a');
    anchor.href = dataUrl;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    return 'download';
}

export async function shareFootprintImage(dataUrl: string, filename: string, title: string): Promise<void> {
    const bridge = getFoliaNativeBridge();
    if (Capacitor.isNativePlatform() && typeof bridge?.shareImageFile === 'function') {
        await bridge.shareImageFile({ base64: dataUrl, filename, title });
        return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        const res = await fetch(dataUrl);
        const blob = await res.blob();
        const file = new File([blob], filename, { type: 'image/png' });
        await navigator.share({ title, files: [file] });
        return;
    }
    await saveFootprintShareImage(dataUrl, filename);
}
