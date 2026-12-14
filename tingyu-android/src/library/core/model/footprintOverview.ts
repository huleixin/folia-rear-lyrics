import type { ListeningSessionRecord } from '../../../types/listeningStatistics';

export interface FootprintOverviewData {
    todaySeconds: number;
    todaySongs: number;
    monthSeconds: number;
}

export function calendarOverviewWindow(now = Date.now()) {
    const date = new Date(now);
    const year = date.getFullYear(), month = date.getMonth(), day = date.getDate();
    const todayFrom = new Date(year, month, day).getTime();
    const monthFrom = new Date(year, month, 1).getTime();
    const nextDay = new Date(year, month, day + 1).getTime();
    return { key: JSON.stringify([todayFrom, monthFrom, nextDay, date.getTimezoneOffset()]), todayFrom, monthFrom, nextDay, to: now + 1 };
}

/** The card only needs clipped totals and a distinct song count, not the full report's charts. */
export function summarizeOverview(records: readonly ListeningSessionRecord[], bounds: ReturnType<typeof calendarOverviewWindow>): FootprintOverviewData {
    let today = 0, month = 0;
    const songs = new Set<string>();
    for (const record of records) {
        const seconds = (from: number) => {
            const overlap = Math.min(record.endedAt, bounds.to) - Math.max(record.startedAt, from);
            if (overlap <= 0) return 0;
            const length = record.endedAt - record.startedAt;
            return length <= 1000 ? record.seconds : record.seconds * overlap / length;
        };
        month += seconds(bounds.monthFrom);
        const playedToday = seconds(bounds.todayFrom);
        if (playedToday > 0) { today += playedToday; songs.add(record.songKey); }
    }
    return { todaySeconds: Math.round(today), todaySongs: songs.size, monthSeconds: Math.round(month) };
}
