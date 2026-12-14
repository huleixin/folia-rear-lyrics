// Separate the ordered playlist index from the limited track preview in playlist/detail.
const DETAIL_BATCH = 100;
const INDEX_MAX_AGE_MS = 120_000;
const INDEX_CACHE_LIMIT = 8;

const trackId = value => String(value?.id ?? value ?? '');
const bodyCode = body => Number(body?.code ?? 200);

export function createNeteasePlaylistReader({ fetchIndex, fetchDetails }) {
  const cache = new Map();

  async function readIndex(id, cookie, offset) {
    const key = JSON.stringify([String(id), cookie]);
    const now = Date.now();
    const cached = cache.get(key);
    if (cached && now - cached.at < (offset === 0 ? 1000 : INDEX_MAX_AGE_MS)) return cached.request;

    const request = (async () => {
      const { code, playlist } = await fetchIndex(id, cookie);
      if (code !== 200 || !playlist || (!Array.isArray(playlist.trackIds) && !Array.isArray(playlist.tracks))) {
        return { code: code === 200 ? 502 : code };
      }
      const preview = Array.isArray(playlist.tracks) ? playlist.tracks : [];
      const keys = Array.isArray(playlist.trackIds) && playlist.trackIds.length >= preview.length ? playlist.trackIds : preview;
      const ids = keys.map(trackId);
      const total = Math.max(ids.length, Number(playlist.trackCount) || 0);
      return { code, playlist, preview, ids, total };
    })();
    cache.delete(key);
    cache.set(key, { at: now, request });
    while (cache.size > INDEX_CACHE_LIMIT) cache.delete(cache.keys().next().value);
    try {
      const result = await request;
      if (result.code !== 200 && cache.get(key)?.request === request) cache.delete(key);
      return result;
    } catch (error) {
      if (cache.get(key)?.request === request) cache.delete(key);
      throw error;
    }
  }

  async function readPage(id, cookie, limit = 50, offset = 0) {
    offset = Math.max(0, Math.trunc(Number(offset)) || 0);
    const count = Math.max(1, Math.trunc(Number(limit)) || 50);
    const index = await readIndex(id, cookie, offset);
    if (index.code !== 200) return { code: index.code };
    const { ids, total, playlist, preview } = index;
    if (offset >= ids.length && offset < total) {
      // Inaccessible or incomplete upstream index. The caller must retain this raw offset.
      cache.delete(JSON.stringify([String(id), cookie]));
      return { code: 502, total };
    }
    const end = Math.max(offset, Math.min(ids.length, offset + count));
    const pageIds = ids.slice(offset, end);
    const valid = new Set(pageIds.filter(id => /^\d+$/.test(id) && Number(id) > 0));
    const uniqueIds = [...valid];
    const records = new Map();
    const privileges = [];
    for (let i = 0; i < uniqueIds.length; i += DETAIL_BATCH) {
      const details = await fetchDetails(uniqueIds.slice(i, i + DETAIL_BATCH), cookie);
      if (bodyCode(details) !== 200 || !Array.isArray(details?.songs)) {
        return { code: bodyCode(details) === 200 ? 502 : bodyCode(details) };
      }
      for (const song of details.songs) records.set(trackId(song), song);
      if (Array.isArray(details.privileges)) privileges.push(...details.privileges);
    }
    for (const song of preview) {
      const key = trackId(song);
      if (valid.has(key) && !records.has(key)) records.set(key, song);
    }
    return {
      code: 200,
      playlist: { id: playlist.id ?? id, name: playlist.name, coverImgUrl: playlist.coverImgUrl, trackCount: total },
      songs: pageIds.flatMap(key => records.has(key) ? [records.get(key)] : []),
      privileges,
      total,
      nextOffset: end,
      hasMore: end < total,
    };
  }

  return { readPage, invalidate: () => cache.clear() };
}
