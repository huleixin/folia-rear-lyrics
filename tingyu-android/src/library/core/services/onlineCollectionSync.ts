// src/library/core/services/onlineCollectionSync.ts
// Background paging for large online collections (GridView fills the rest after the first page).
// (Moved from components/folia-grid: the paging loop is collection IO, not grid presentation.)
//
// 进度按上游的原始 offset 推进，而不是按去重后的条数：上游歌单里可能有重复条目，
// 拿去重后的长度去比 total 永远到不了终点，只能白跑请求直到撞上安全上限。
// 单页失败先按退避重试，还失败才把中断点交回调用方，由界面决定怎么展示和续传。

export type CollectionSyncPage<T> = {
    items: T[];
    total?: number;
    hasMore: boolean;
    nextOffset: number;
};

export type CollectionSyncResult<T> =
    | { status: 'complete'; items: T[]; offset: number }
    | { status: 'failed'; items: T[]; offset: number; error: unknown }
    | { status: 'cancelled'; items: T[]; offset: number };

export type CollectionSyncOptions<T> = {
    initialItems: T[];
    /** Raw upstream offset to continue from; duplicates make it differ from `initialItems.length`. */
    startOffset: number;
    total?: number;
    fetchPage: (offset: number) => Promise<CollectionSyncPage<T>>;
    getKey: (item: T) => string;
    /** Checked after every await; a newer sync or an unmount makes the old one stop quietly. */
    isCancelled: () => boolean;
    onPage: (items: T[], offset: number, hasMore: boolean, total?: number) => void;
    wait?: (ms: number) => Promise<void>;
    retryDelaysMs?: readonly number[];
};

/** 打开时先取的那一页；够首屏铺满，又不至于让大歌单的首次请求太慢。 */
export const ONLINE_COLLECTION_FIRST_PAGE_SIZE = 150;
/** 后台补页每次取的条数。 */
export const ONLINE_COLLECTION_BACKGROUND_PAGE_SIZE = 300;

export const COLLECTION_SYNC_PAGE_INTERVAL_MS = 100;
export const COLLECTION_SYNC_RETRY_DELAYS_MS = [500, 1500, 4000] as const;
const defaultWait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

class SyncCancelled extends Error {}

// Fetches one page, retrying with backoff; throws the last error once retries run out.
const fetchPageWithRetry = async <T>(
    offset: number,
    options: CollectionSyncOptions<T>,
    wait: (ms: number) => Promise<void>,
): Promise<CollectionSyncPage<T>> => {
    const retryDelays = options.retryDelaysMs ?? COLLECTION_SYNC_RETRY_DELAYS_MS;
    for (let attempt = 0; ; attempt++) {
        try {
            return await options.fetchPage(offset);
        } catch (error) {
            if (options.isCancelled()) throw new SyncCancelled();
            if (attempt >= retryDelays.length) throw error;
            console.warn(`Collection sync page at offset ${offset} failed, retrying (${attempt + 1}/${retryDelays.length})`, error);
            await wait(retryDelays[attempt]);
            if (options.isCancelled()) throw new SyncCancelled();
        }
    }
};

// Pages through the rest of a collection until the upstream offset reaches total or runs dry.
export const syncRemainingCollectionPages = async <T>(
    options: CollectionSyncOptions<T>,
): Promise<CollectionSyncResult<T>> => {
    const wait = options.wait ?? defaultWait;
    let total = options.total;
    const items: T[] = [];
    const seen = new Set<string>();
    const append = (batch: T[]) => {
        for (const item of batch) {
            const key = options.getKey(item);
            if (seen.has(key)) continue;
            seen.add(key);
            items.push(item);
        }
    };
    append(options.initialItems);
    let offset = options.startOffset;
    const interrupted = (message: string): CollectionSyncResult<T> => ({ status: 'failed', items, offset, error: new Error(message) });

    for (;;) {

        await wait(COLLECTION_SYNC_PAGE_INTERVAL_MS);
        if (options.isCancelled()) return { status: 'cancelled', items, offset };

        let page: CollectionSyncPage<T>;
        try {
            page = await fetchPageWithRetry(offset, options, wait);
        } catch (error) {
            if (error instanceof SyncCancelled || options.isCancelled()) {
                return { status: 'cancelled', items, offset };
            }
            return { status: 'failed', items, offset, error };
        }
        if (options.isCancelled()) return { status: 'cancelled', items, offset };
        if (Number.isSafeInteger(page.total) && page.total! >= 0) total = page.total;
        if (!Number.isSafeInteger(page.nextOffset) || page.nextOffset < offset ||
            (page.nextOffset === offset && (page.hasMore || page.items.length > 0))) {
            return interrupted(`歌单分页游标未前进（${offset}）`);
        }
        const previousLength = items.length;
        append(page.items);
        if (page.hasMore && total === undefined && items.length === previousLength) {
            return interrupted(`平台重复返回相同歌单内容（${offset}）`);
        }
        offset = page.nextOffset;
        const short = !page.hasMore && total !== undefined && offset < total;
        if (items.length !== previousLength || page.hasMore) options.onPage(items.slice(), offset, page.hasMore || short, total);
        if (options.isCancelled()) return { status: 'cancelled', items, offset };
        if (short) return interrupted(`平台标注 ${total} 首，当前只读取到第 ${offset} 首`);
        if (!page.hasMore) return { status: 'complete', items, offset };
    }
};
