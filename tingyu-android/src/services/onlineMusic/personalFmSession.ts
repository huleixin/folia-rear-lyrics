// src/services/onlineMusic/personalFmSession.ts
// Unified Personal FM initial progressive fill, session isolation, background replenishment, and queue window maintenance.

import type { SongResult } from '../../types';
import type { OmniProviderId, PersonalFmRequestOptions } from '../../types/onlineMusic';
import { getOnlineProviderIdForSong, getPlaybackSongKey } from '../../utils/appPlaybackGuards';
import {
  applyFmQueueWindow,
  FM_KEEP_HISTORY_TRACKS,
  FM_MAX_QUEUE_LENGTH,
  freshFmSongs,
  resolveFmReplenishOptions,
} from '../../utils/fmQueue';
import { getPersonalFmRequestOptions } from '../../stores/usePersonalFmModeStore';
import { omni } from './omni';

export const FM_INITIAL_TARGET = 20;
export const FM_REPLENISH_THRESHOLD = 8;
export const FM_REPLENISH_TARGET_MIN = 10;
export const FM_REPLENISH_TARGET = 12;
export const FM_REPLENISH_TARGET_MAX = 15;
export const FM_KEEP_HISTORY_COUNT = FM_KEEP_HISTORY_TRACKS;
export const FM_QUEUE_MAX_LENGTH = FM_MAX_QUEUE_LENGTH;

const DEFAULT_BATCH_PAUSE_MS = 120;
const CONSECUTIVE_EMPTY_STOP = 2;
const BACKOFF_BASE_MS = 8_000;
const BACKOFF_MAX_MS = 60_000;

export interface PersonalFmProviderProfile {
  providerId: string;
  supportsLimitParam: boolean;
  initialLimitParam?: number;
  replenishLimitParam?: number;
  initialTargetCount: number;
  replenishTargetCount: number;
  maxInitialBatches: number;
  maxReplenishBatches: number;
  requiresAccount: boolean;
}

const PROVIDER_PROFILES: Record<string, PersonalFmProviderProfile> = {
  netease: {
    providerId: 'netease',
    supportsLimitParam: false,
    initialTargetCount: FM_INITIAL_TARGET,
    replenishTargetCount: FM_REPLENISH_TARGET,
    // NetEase returns ~3 unique tracks per call; up to 7 batches (~21) caps latency while aiming near 20.
    maxInitialBatches: 7,
    maxReplenishBatches: 4,
    requiresAccount: true,
  },
  qq: {
    providerId: 'qq',
    supportsLimitParam: false,
    initialTargetCount: FM_INITIAL_TARGET,
    replenishTargetCount: FM_REPLENISH_TARGET,
    // QQ Guess You Like caps around 5 tracks per upstream call despite num=15.
    maxInitialBatches: 5,
    maxReplenishBatches: 3,
    requiresAccount: true,
  },
  kugou: {
    providerId: 'kugou',
    supportsLimitParam: false,
    initialTargetCount: FM_INITIAL_TARGET,
    replenishTargetCount: FM_REPLENISH_TARGET,
    maxInitialBatches: 5,
    maxReplenishBatches: 3,
    requiresAccount: true,
  },
  bodian: {
    providerId: 'bodian',
    supportsLimitParam: false,
    initialTargetCount: FM_INITIAL_TARGET,
    replenishTargetCount: FM_REPLENISH_TARGET,
    maxInitialBatches: 3,
    maxReplenishBatches: 2,
    requiresAccount: false,
  },
  qishui: {
    providerId: 'qishui',
    supportsLimitParam: true,
    initialLimitParam: 20,
    replenishLimitParam: 15,
    initialTargetCount: FM_INITIAL_TARGET,
    replenishTargetCount: FM_REPLENISH_TARGET_MAX,
    maxInitialBatches: 2,
    maxReplenishBatches: 2,
    requiresAccount: false,
  },
};

const DEFAULT_PROVIDER_PROFILE: PersonalFmProviderProfile = {
  providerId: 'default',
  supportsLimitParam: false,
  initialTargetCount: FM_INITIAL_TARGET,
  replenishTargetCount: FM_REPLENISH_TARGET,
  maxInitialBatches: 3,
  maxReplenishBatches: 2,
  requiresAccount: false,
};

export type PersonalFmBatchFetcher = (
  providerId: string,
  options?: PersonalFmRequestOptions
) => Promise<SongResult[]>;

export type PersonalFmWait = (ms: number) => Promise<void>;

export interface PersonalFmSessionBinding {
  providerId: string;
  accountKey: string;
  mode: string;
  sceneId: string;
  identityKey: string;
}

export interface ProgressiveInitialLoadOptions {
  providerId: string;
  fmOptions?: PersonalFmRequestOptions;
  fetchBatch?: PersonalFmBatchFetcher;
  wait?: PersonalFmWait;
  isCancelled?: () => boolean;
  onBatch?: (allTracks: SongResult[], newTracks: SongResult[], meta: { batchIndex: number; done: boolean }) => void;
}

export interface ProgressiveInitialLoadResult {
  tracks: SongResult[];
  batchesExecuted: number;
  firstBatchCount: number;
  duplicateCount: number;
  done: boolean;
}

export interface PlaybackFmContext {
  isFmMode: boolean;
  currentSong: SongResult | null;
  playQueue: SongResult[];
  setPlayQueue: (queue: SongResult[]) => void;
  getLiveState?: () => { isFmMode: boolean; currentSong: SongResult | null; playQueue: SongResult[] };
  fetchBatch?: PersonalFmBatchFetcher;
  wait?: PersonalFmWait;
  readAccountKey?: (providerId: string) => string;
}

const defaultWait: PersonalFmWait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const defaultFetchBatch: PersonalFmBatchFetcher = (providerId, options) =>
  omni.getProviderPersonalFm(providerId as OmniProviderId, options);

export function getPersonalFmProviderProfile(providerId: string): PersonalFmProviderProfile {
  return PROVIDER_PROFILES[providerId] ?? { ...DEFAULT_PROVIDER_PROFILE, providerId };
}

export function resolveProviderAccountKey(providerId: string): string {
  try {
    const summary = omni.getProviderSummaries().find(item => item.providerId === providerId);
    if (!summary) return 'guest';
    const userId = summary.user?.id !== undefined && summary.user?.id !== null ? String(summary.user.id) : '';
    return userId ? `${summary.status}:${userId}` : String(summary.status || 'guest');
  } catch {
    return 'guest';
  }
}

export function resolveScopedFmOptions(
  providerId: string,
  explicitOptions?: PersonalFmRequestOptions
): PersonalFmRequestOptions | undefined {
  if (providerId === 'netease') {
    const source = explicitOptions ?? getPersonalFmRequestOptions();
    if (!source || !source.mode || source.mode === 'DEFAULT') return undefined;
    return source.mode === 'SCENE_RCMD' && source.submode
      ? { mode: source.mode, submode: source.submode }
      : { mode: source.mode };
  }
  if (providerId === 'qishui') {
    if (!explicitOptions || !explicitOptions.mode || explicitOptions.mode === 'DEFAULT') {
      return undefined;
    }
    if (explicitOptions.mode === 'SCENE_RCMD') {
      const submode = explicitOptions.submode ? String(explicitOptions.submode) : '';
      return /^\d+$/.test(submode) ? { mode: 'SCENE_RCMD', submode } : undefined;
    }
    if (explicitOptions.mode === 'FAMILIAR' || explicitOptions.mode === 'EXPLORE') {
      return { mode: explicitOptions.mode };
    }
    return undefined;
  }
  return undefined;
}

export function tagFmSongsWithSession(
  songs: readonly SongResult[],
  providerId: string,
  fmOptions?: PersonalFmRequestOptions
): SongResult[] {
  const mode = fmOptions?.mode || 'DEFAULT';
  const sceneId = fmOptions?.mode === 'SCENE_RCMD' && fmOptions.submode ? String(fmOptions.submode) : '';
  return songs.map(song => {
    if (song.sourceRef?.kind !== 'online') return song;
    const prevData = (song.sourceRef.providerData ?? {}) as Record<string, unknown>;
    const existingScene = typeof prevData.qishuiSceneId === 'string' ? prevData.qishuiSceneId : '';
    const effectiveScene = providerId === 'qishui' ? (sceneId || existingScene) : sceneId;
    return {
      ...song,
      sourceRef: {
        ...song.sourceRef,
        providerData: {
          ...prevData,
          fmProviderId: song.sourceRef.providerId || providerId,
          fmMode: mode,
          ...(effectiveScene ? { fmSceneId: effectiveScene } : {}),
          ...(providerId === 'qishui' && effectiveScene ? { qishuiSceneId: effectiveScene } : {}),
        },
      },
    };
  });
}

export function resolveFmBindingFromContext(
  song: SongResult | null | undefined,
  readAccountKey: (providerId: string) => string = resolveProviderAccountKey
): PersonalFmSessionBinding | null {
  const providerId = getOnlineProviderIdForSong(song);
  if (!providerId) return null;
  const restored = resolveFmReplenishOptions(song);
  const scoped = resolveScopedFmOptions(providerId, restored);
  const mode = scoped?.mode || 'DEFAULT';
  const sceneId = scoped?.mode === 'SCENE_RCMD' && scoped.submode ? String(scoped.submode) : '';
  const accountKey = readAccountKey(providerId);
  return {
    providerId,
    accountKey,
    mode,
    sceneId,
    identityKey: `${providerId}|${accountKey}|${mode}|${sceneId}`,
  };
}

/**
 * 渐进式初始加载：首批结果返回后立刻回调（不阻塞首曲播放），
 * 若未达 20 首且平台支持连续批拉，则后台礼貌分批补充并严格去重。
 */
export async function loadInitialPersonalFmProgressive(
  options: ProgressiveInitialLoadOptions
): Promise<ProgressiveInitialLoadResult> {
  const {
    providerId,
    fmOptions,
    fetchBatch = defaultFetchBatch,
    wait = defaultWait,
    isCancelled = () => false,
    onBatch,
  } = options;
  const profile = getPersonalFmProviderProfile(providerId);
  const scopedOptions = resolveScopedFmOptions(providerId, fmOptions);
  const requestOptions: PersonalFmRequestOptions | undefined = profile.supportsLimitParam
    ? { ...(scopedOptions ?? {}), limit: profile.initialLimitParam ?? FM_INITIAL_TARGET }
    : scopedOptions;

  const collected: SongResult[] = [];
  const seenKeys = new Set<string>();
  let batchesExecuted = 0;
  let firstBatchCount = 0;
  let duplicateCount = 0;
  let zeroNewStreak = 0;

  while (batchesExecuted < profile.maxInitialBatches && collected.length < profile.initialTargetCount) {
    if (isCancelled()) {
      return { tracks: collected, batchesExecuted, firstBatchCount, duplicateCount, done: false };
    }
    if (batchesExecuted > 0) {
      await wait(DEFAULT_BATCH_PAUSE_MS);
      if (isCancelled()) {
        return { tracks: collected, batchesExecuted, firstBatchCount, duplicateCount, done: false };
      }
    }

    let rawBatch: SongResult[];
    try {
      rawBatch = await fetchBatch(providerId, requestOptions);
    } catch (error) {
      // First batch failure surfaces to UI; later batch errors preserve already fetched playable tracks.
      if (batchesExecuted === 0) throw error;
      break;
    }

    if (isCancelled()) {
      return { tracks: collected, batchesExecuted, firstBatchCount, duplicateCount, done: false };
    }

    batchesExecuted += 1;
    const tagged = tagFmSongsWithSession(rawBatch || [], providerId, scopedOptions);
    if (batchesExecuted === 1) {
      firstBatchCount = tagged.length;
    }

    const added: SongResult[] = [];
    for (const song of tagged) {
      const key = getPlaybackSongKey(song);
      if (!key) continue;
      if (seenKeys.has(key)) {
        duplicateCount += 1;
        continue;
      }
      seenKeys.add(key);
      collected.push(song);
      added.push(song);
    }

    if (added.length === 0) {
      zeroNewStreak += 1;
    } else {
      zeroNewStreak = 0;
    }

    const reachedTarget = collected.length >= profile.initialTargetCount;
    const reachedCap = batchesExecuted >= profile.maxInitialBatches;
    const staleUpstream = zeroNewStreak >= CONSECUTIVE_EMPTY_STOP || (batchesExecuted === 1 && tagged.length === 0);
    const done = reachedTarget || reachedCap || staleUpstream;

    if (added.length > 0 || batchesExecuted === 1) {
      onBatch?.([...collected], added, { batchIndex: batchesExecuted, done });
    }

    if (done) {
      return { tracks: collected, batchesExecuted, firstBatchCount, duplicateCount, done: true };
    }
  }

  return { tracks: collected, batchesExecuted, firstBatchCount, duplicateCount, done: true };
}

interface InternalPlaybackFmSession {
  generation: number;
  binding: PersonalFmSessionBinding | null;
  seenKeys: Set<string>;
  inFlight: Promise<SongResult[]> | null;
  consecutiveErrors: number;
  consecutiveEmptyRounds: number;
  backoffUntil: number;
}

const activeSession: InternalPlaybackFmSession = {
  generation: 0,
  binding: null,
  seenKeys: new Set<string>(),
  inFlight: null,
  consecutiveErrors: 0,
  consecutiveEmptyRounds: 0,
  backoffUntil: 0,
};

function resetSessionState(binding: PersonalFmSessionBinding | null, initialQueue: readonly SongResult[] = []): number {
  activeSession.generation += 1;
  activeSession.binding = binding;
  activeSession.seenKeys = new Set(initialQueue.map(getPlaybackSongKey).filter(Boolean));
  activeSession.inFlight = null;
  activeSession.consecutiveErrors = 0;
  activeSession.consecutiveEmptyRounds = 0;
  activeSession.backoffUntil = 0;
  return activeSession.generation;
}

export function endPersonalFmPlaybackSession(): void {
  resetSessionState(null, []);
}

export function getActivePersonalFmSessionState() {
  return {
    generation: activeSession.generation,
    binding: activeSession.binding,
    seenCount: activeSession.seenKeys.size,
    replenishing: Boolean(activeSession.inFlight),
    consecutiveErrors: activeSession.consecutiveErrors,
    consecutiveEmptyRounds: activeSession.consecutiveEmptyRounds,
    backoffUntil: activeSession.backoffUntil,
  };
}

function syncSessionForPlayback(
  binding: PersonalFmSessionBinding,
  playQueue: readonly SongResult[]
): number {
  if (!activeSession.binding || activeSession.binding.identityKey !== binding.identityKey) {
    return resetSessionState(binding, playQueue);
  }
  for (const song of playQueue) {
    const key = getPlaybackSongKey(song);
    if (key) activeSession.seenKeys.add(key);
  }
  return activeSession.generation;
}

function readLiveSnapshot(ctx: PlaybackFmContext) {
  if (ctx.getLiveState) return ctx.getLiveState();
  return {
    isFmMode: ctx.isFmMode,
    currentSong: ctx.currentSong,
    playQueue: ctx.playQueue,
  };
}

async function runReplenishRound(
  ctx: PlaybackFmContext,
  binding: PersonalFmSessionBinding,
  generation: number,
  targetCount: number,
): Promise<SongResult[]> {
  if (activeSession.generation !== generation || Date.now() < activeSession.backoffUntil) {
    return [];
  }

  const profile = getPersonalFmProviderProfile(binding.providerId);
  const fetchBatch = ctx.fetchBatch ?? defaultFetchBatch;
  const wait = ctx.wait ?? defaultWait;
  const readAccountKey = ctx.readAccountKey ?? resolveProviderAccountKey;
  const scopedOptions = resolveScopedFmOptions(binding.providerId, {
    mode: binding.mode,
    submode: binding.sceneId || null,
  });
  const requestOptions: PersonalFmRequestOptions | undefined = profile.supportsLimitParam
    ? { ...(scopedOptions ?? {}), limit: profile.replenishLimitParam ?? FM_REPLENISH_TARGET_MAX }
    : scopedOptions;

  const isStillValid = (): boolean => {
    if (activeSession.generation !== generation) return false;
    const live = readLiveSnapshot(ctx);
    if (!live.isFmMode || !live.currentSong) return false;
    const liveBinding = resolveFmBindingFromContext(live.currentSong, readAccountKey);
    return Boolean(liveBinding && liveBinding.identityKey === binding.identityKey);
  };

  const collected: SongResult[] = [];
  let batches = 0;
  let zeroNewStreak = 0;

  try {
    while (batches < profile.maxReplenishBatches && collected.length < targetCount) {
      if (!isStillValid()) return [];
      if (batches > 0) {
        await wait(DEFAULT_BATCH_PAUSE_MS);
        if (!isStillValid()) return [];
      }

      let rawBatch: SongResult[];
      try {
        rawBatch = await fetchBatch(binding.providerId, requestOptions);
      } catch (error) {
        if (collected.length === 0) throw error;
        break;
      }
      if (!isStillValid()) return [];
      batches += 1;

      const tagged = tagFmSongsWithSession(rawBatch || [], binding.providerId, scopedOptions);
      const liveQueueKeys = new Set([...readLiveSnapshot(ctx).playQueue, ...collected].map(getPlaybackSongKey));
      let addedThisBatch = 0;

      for (const song of tagged) {
        const key = getPlaybackSongKey(song);
        if (!key || liveQueueKeys.has(key) || activeSession.seenKeys.has(key)) {
          continue;
        }
        liveQueueKeys.add(key);
        collected.push(song);
        addedThisBatch += 1;
      }

      if (addedThisBatch === 0) {
        zeroNewStreak += 1;
        if (zeroNewStreak >= CONSECUTIVE_EMPTY_STOP) break;
      } else {
        zeroNewStreak = 0;
      }
    }

    if (!isStillValid()) return [];

    if (collected.length === 0) {
      activeSession.consecutiveEmptyRounds += 1;
      const delay = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * Math.pow(2, Math.min(3, activeSession.consecutiveEmptyRounds - 1)));
      activeSession.backoffUntil = Date.now() + delay;
      return [];
    }

    activeSession.consecutiveErrors = 0;
    activeSession.consecutiveEmptyRounds = 0;
    activeSession.backoffUntil = 0;

    const latest = readLiveSnapshot(ctx);
    const deduped = freshFmSongs(latest.playQueue, collected);
    if (deduped.length === 0) return [];

    const currentKey = latest.currentSong ? getPlaybackSongKey(latest.currentSong) : '';
    const merged = applyFmQueueWindow(
      [...latest.playQueue, ...deduped],
      currentKey,
      FM_KEEP_HISTORY_COUNT,
      FM_QUEUE_MAX_LENGTH
    );
    for (const song of deduped) activeSession.seenKeys.add(getPlaybackSongKey(song));
    ctx.setPlayQueue(merged);
    return deduped;
  } catch (error) {
    if (activeSession.generation === generation) {
      activeSession.consecutiveErrors += 1;
      const delay = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * Math.pow(2, Math.min(3, activeSession.consecutiveErrors - 1)));
      activeSession.backoffUntil = Date.now() + delay;
    }
    throw error;
  }
}

/**
 * 在播放推进时检查当前 FM 队列：若剩余未播 ≤ 8 首则后台静默补充 10~15 首，
 * 若超过最大队列长度则安全裁去超出 20 首的旧已播历史。
 */
export function checkAndSchedulePersonalFmReplenish(ctx: PlaybackFmContext): Promise<SongResult[]> | null {
  const readAccountKey = ctx.readAccountKey ?? resolveProviderAccountKey;
  const snapshot = readLiveSnapshot(ctx);
  if (!snapshot.isFmMode || !snapshot.currentSong || snapshot.playQueue.length === 0) {
    if (activeSession.binding) {
      endPersonalFmPlaybackSession();
    }
    return null;
  }

  const binding = resolveFmBindingFromContext(snapshot.currentSong, readAccountKey);
  if (!binding) return null;

  const generation = syncSessionForPlayback(binding, snapshot.playQueue);
  const currentKey = getPlaybackSongKey(snapshot.currentSong);
  const currentIndex = snapshot.playQueue.findIndex(song => getPlaybackSongKey(song) === currentKey);
  if (currentIndex < 0) return null;

  const remainingUpcoming = snapshot.playQueue.length - 1 - currentIndex;
  if (remainingUpcoming > FM_REPLENISH_THRESHOLD) {
    // Even if replenish isn't needed yet, still enforce the 20-history / 120-max window cleanly.
    if (snapshot.playQueue.length > FM_QUEUE_MAX_LENGTH && currentIndex > FM_KEEP_HISTORY_COUNT) {
      const windowed = applyFmQueueWindow(snapshot.playQueue, currentKey, FM_KEEP_HISTORY_COUNT, FM_QUEUE_MAX_LENGTH);
      if (windowed.length !== snapshot.playQueue.length) {
        ctx.setPlayQueue(windowed);
      }
    }
    return null;
  }

  if (activeSession.inFlight) {
    return activeSession.inFlight;
  }
  if (Date.now() < activeSession.backoffUntil) {
    return null;
  }

  const profile = getPersonalFmProviderProfile(binding.providerId);
  const task = runReplenishRound(ctx, binding, generation, profile.replenishTargetCount)
    .catch(error => {
      console.warn('[PersonalFmSession] Background replenish failed:', error);
      return [] as SongResult[];
    })
    .finally(() => {
      if (activeSession.generation === generation && activeSession.inFlight === task) {
        activeSession.inFlight = null;
      }
    });

  activeSession.inFlight = task;
  return task;
}

/**
 * 切歌抵达队列末尾时的即时续歌入口：复用进行中的同会话补歌请求，或立即触发新一轮。
 */
export async function ensurePersonalFmNextTracks(
  ctx: PlaybackFmContext,
  overrideBindingSong?: SongResult | null
): Promise<SongResult[]> {
  const readAccountKey = ctx.readAccountKey ?? resolveProviderAccountKey;
  const live = readLiveSnapshot(ctx);
  if (!live.isFmMode) return [];
  const anchorSong = overrideBindingSong ?? live.currentSong;
  const binding = resolveFmBindingFromContext(anchorSong, readAccountKey);
  if (!binding) return [];

  const generation = syncSessionForPlayback(binding, live.playQueue);
  if (activeSession.inFlight) return activeSession.inFlight;

  const profile = getPersonalFmProviderProfile(binding.providerId);
  const task = runReplenishRound(ctx, binding, generation, profile.replenishTargetCount)
    .finally(() => {
      if (activeSession.generation === generation && activeSession.inFlight === task) {
        activeSession.inFlight = null;
      }
    });
  activeSession.inFlight = task;
  return task;
}
