import type { SongResult } from '../../types';
import type { DiscoverySettings } from '../../stores/useDiscoverySettingsStore';
import { getPlaybackSongKey } from '../../utils/appPlaybackGuards';
import { normalizeMusicName } from '../musicIdentity';
import { decayedPreference, type PreferenceMap } from './preferences';
import { rankDiscovery, stableHash, type TimeRadarContext } from './ranking';
import type { SelectHomeRecommendations } from './homeRecommendationPool';

// Build interest signals from actual listening, favorites and artist relationships already in the library.
export function createHomeRecommendationSelection(
    preferences: PreferenceMap, settings: DiscoverySettings, history: TimeRadarContext, librarySongs: SongResult[],
): SelectHomeRecommendations {
    const historyBySong = new Map(librarySongs.map(song => [getPlaybackSongKey(song), song]));
    return (songs, limit, seed, repeats) => {
        const now = Date.now();
        const artistInterest = new Map<string, number>();
        const interest = (key: string) => {
            const preference = preferences[key], session = history.sessionStats?.get(key);
            const lastPlayed = Math.max(preference?.lastPlayed ?? 0, session?.lastPlayed ?? 0);
            const listens = Math.max(preference?.listens ?? 0, session?.plays ?? 0);
            const liked = preference?.liked || history.likedKeys?.has(key);
            const recent = lastPlayed ? Math.pow(.5, Math.max(0, now - lastPlayed) / (14 * 86_400_000)) : 0;
            return { familiar: Boolean(liked || listens), liked,
                boost: (liked ? 9 : 0) + recent * Math.min(12, 4 + listens) };
        };
        for (const key of new Set([...Object.keys(preferences), ...historyBySong.keys()])) {
            const preference = preferences[key];
            if (preference?.blocked) continue;
            const { familiar, boost } = interest(key);
            const strength = Math.max(0, decayedPreference(preference, now) + boost);
            if (!familiar || strength <= 0) continue;
            const names = historyBySong.get(key)?.artists.map(artist => artist.name) ?? preference?.artists ?? [];
            for (const name of names) {
                const artist = normalizeMusicName(name);
                if (artist) artistInterest.set(artist, Math.max(artistInterest.get(artist) ?? 0, strength));
            }
        }

        const ranked = rankDiscovery(songs, preferences, settings, 'heart', seed, now, Math.min(120, songs.length));
        // Rank scores determine sampling odds. The seed changes the draw on each new generation.
        const candidates = ranked.flatMap(({ song, score }) => {
            const key = getPlaybackSongKey(song);
            const { familiar, liked, boost } = interest(key);
            if (repeats && !(liked || familiar && boost >= 5)) return [];
            const artists = song.artists.map(artist => normalizeMusicName(artist.name)).filter(Boolean);
            const affinity = Math.max(0, ...artists.map(artist => artistInterest.get(artist) ?? 0));
            const bucket = familiar ? 0 : affinity > 0 ? 1 : 2;
            const relatedTitle = normalizeMusicName(song.name).split(/[(【\[]/, 1)[0].trim();
            const title = JSON.stringify([artists[0], relatedTitle]);
            const random = Math.min(1 - 1e-7, Math.max(1e-7, stableHash(seed + ':draw:' + key)));
            const priority = (score + boost + Math.min(10, affinity * .35)) / 8 - Math.log(-Math.log(random));
            return [{ song, bucket, artists, title, priority }];
        });

        const weights = [1 + settings.familiarity, .6 + settings.crossArtist, .4 + settings.exploration];
        const total = weights.reduce((sum, weight) => sum + weight, 0);
        const used = [0, 0, 0];
        const counts = new Map<string, number>(), titles = new Set<string>();
        const selected: SongResult[] = [];
        let previousArtists: string[] = [];
        while (selected.length < limit && candidates.length) {
            // Reassign a missing category's share to the categories that still have real candidates.
            const buckets = new Set(candidates.map(candidate => candidate.bucket));
            const bucket = [...buckets].sort((a, b) =>
                ((weights[b] - weights[a]) / total) * (selected.length + 1) - used[b] + used[a])[0];
            const value = (item: typeof candidates[number]) => item.priority
                - Math.max(0, ...item.artists.map(artist => (counts.get(artist) ?? 0) * 2.5 + (previousArtists.includes(artist) ? 3 : 0)))
                - (titles.has(item.title) ? 6 : 0);
            let best = -1;
            for (let index = 0; index < candidates.length; index++) {
                if (candidates[index].bucket === bucket && (best < 0 || value(candidates[index]) > value(candidates[best]))) best = index;
            }
            const [item] = candidates.splice(best, 1);
            selected.push(item.song);
            used[bucket]++;
            titles.add(item.title);
            for (const artist of item.artists) counts.set(artist, (counts.get(artist) ?? 0) + 1);
            previousArtists = item.artists;
        }
        return selected;
    };
}
