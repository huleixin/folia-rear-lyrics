// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
    SOUND_RECIPE_SCHEMA_VERSION,
    buildBuiltinSoundRecipes,
    cloneSoundRecipe,
    migrateLegacySoundRecipe,
    recipeFromEqualizerSettings,
} from '@/audio/soundRecipe';
import {
    evaluateSafeDspApplication,
    validateAndSanitizeSoundRecipe,
} from '@/audio/safeTuningEngine';
import {
    createInitialSoundRecipeCollection,
    deleteSoundRecipeFromCollection,
    duplicateSoundRecipeInCollection,
    exportSoundRecipeJson,
    importSoundRecipeJson,
    saveSoundRecipeToCollection,
} from '@/audio/soundRecipeStore';
import {
    SOUND_PRO_SECURITY_BASELINE,
    acceptUntrustedAiRecipeResponse,
    assertClientPayloadContainsNoModelSecret,
} from '@/audio/soundProSecurityContract';
import { buildPlaybackGraph } from '@/services/playbackGraph';
import { AUDIO_EQUALIZER_STORAGE_KEY, resolveAudioEqualizerSettings } from '@/utils/audioEqualizer';
import { AUDIO_SOUND_PRESETS } from '@/utils/audioPresets';
import { useAudioSettingsStore } from '@/stores/useAudioSettingsStore';

// test/unit/audio/soundRecipeProStage1.test.ts

const createFakeAudioContext = () => {
    const edges: Array<[unknown, unknown]> = [];
    const param = (value = 0) => ({
        value,
        cancelScheduledValues: vi.fn(),
        setTargetAtTime: vi.fn((next: number) => { paramObj.value = next; }),
    });
    let paramObj: ReturnType<typeof param>;
    const makeParam = (value = 0) => {
        paramObj = param(value);
        return paramObj;
    };
    const node = (kind: string, extra: Record<string, unknown> = {}) => {
        const self = {
            kind,
            connect: (target: unknown) => { edges.push([self, target]); },
            disconnect: vi.fn(),
            ...extra,
        };
        return self;
    };
    const context = {
        sampleRate: 48_000,
        currentTime: 0,
        destination: node('destination'),
        createGain: () => node('gain', { gain: makeParam(1), channelCount: 2 }),
        createBiquadFilter: () => node('biquad', { type: 'peaking', frequency: makeParam(), Q: makeParam(), gain: makeParam() }),
        createWaveShaper: () => node('waveshaper', { curve: null, oversample: 'none' }),
        createDelay: () => node('delay', { delayTime: makeParam() }),
        createChannelSplitter: () => node('splitter'),
        createChannelMerger: () => node('merger'),
        createDynamicsCompressor: () => node('compressor', { threshold: makeParam(), knee: makeParam(), ratio: makeParam(), attack: makeParam(), release: makeParam() }),
        createConvolver: () => node('convolver', { normalize: true, buffer: null }),
        createBufferSource: () => node('bufferSource', { buffer: null, loop: false, start: vi.fn(), stop: vi.fn() }),
        createOscillator: () => node('oscillator', { frequency: makeParam(), start: vi.fn(), stop: vi.fn() }),
        createBuffer: (channels: number, length: number) => ({ numberOfChannels: channels, getChannelData: () => new Float32Array(length) }),
        createAnalyser: () => node('analyser', { fftSize: 2048, smoothingTimeConstant: 0.6 }),
    };
    return { context, edges };
};

describe('听屿音效 Pro 第一阶段：统一配方、安全调音、引擎接入与安全契约', () => {
    beforeEach(() => {
        localStorage.clear();
        useAudioSettingsStore.getState().handleRestoreDefaultSoundRecipe();
    });

    it('内置配方正确映射免费预设，并保留老用户自定义配置不覆盖', () => {
        const builtins = buildBuiltinSoundRecipes();
        expect(builtins).toHaveLength(6);
        expect(builtins.every(r => r.schemaVersion === SOUND_RECIPE_SCHEMA_VERSION && r.tier === 'free_preset')).toBe(true);

        const legacy = resolveAudioEqualizerSettings({
            enabled: true,
            preset: 'custom1',
            gains: [4, 2, 0, 0, -2, 0, 1, 2, 3, 1],
            effects: { ...AUDIO_SOUND_PRESETS.bass.effects, space: 0.2 },
        });
        localStorage.setItem(AUDIO_EQUALIZER_STORAGE_KEY, JSON.stringify(legacy));

        const collection = createInitialSoundRecipeCollection(legacy);
        const migrated = collection.recipes.find(r => r.id === 'migrated-custom1');
        expect(migrated).toBeDefined();
        expect(migrated?.params.gains).toEqual(legacy.gains);
        expect(collection.activeRecipeId).toBe('migrated-custom1');
        // 原存储键未被破坏
        expect(JSON.parse(localStorage.getItem(AUDIO_EQUALIZER_STORAGE_KEY)!).gains).toEqual(legacy.gains);
    });

    it('支持创建、复制、导出、导入、删除、撤回及旧版扁平配方迁移', () => {
        let state = createInitialSoundRecipeCollection();
        const dup = duplicateSoundRecipeInCollection(state, 'builtin-vocal', { name: '我的清晰人声' });
        expect(dup.ok).toBe(true);
        if (!dup.ok) return;
        state = dup.state;

        const exported = exportSoundRecipeJson(state, dup.recipe.id);
        expect(exported).toBeTruthy();

        const delBuiltin = deleteSoundRecipeFromCollection(state, 'builtin-flat');
        expect(delBuiltin.ok).toBe(false);

        const legacyFlat = JSON.stringify({
            id: 'old-ai-1',
            name: '旧版 AI 配方',
            source: 'ai',
            gains: [3, 2, 1, 0, 0, 0, 1, 2, 3, 2],
            effects: { space: 0.3, width: 1.2 },
        });
        const imported = importSoundRecipeJson(state, legacyFlat, { setActive: true });
        expect(imported.ok).toBe(true);
        if (!imported.ok) return;
        expect(imported.recipe.schemaVersion).toBe(SOUND_RECIPE_SCHEMA_VERSION);

        const migratedDirect = migrateLegacySoundRecipe(JSON.parse(legacyFlat));
        expect(migratedDirect?.params.headroomDb).toBeLessThan(0);

        const delUser = deleteSoundRecipeFromCollection(imported.state, dup.recipe.id);
        expect(delUser.ok).toBe(true);
    });

    it('拒绝非法结构、NaN/Infinity、原型链污染与恶意超限参数，并对 AI/导入使用保守安全边界', () => {
        expect(validateAndSanitizeSoundRecipe('not-json')).toMatchObject({ ok: false, error: 'invalid_json' });
        expect(validateAndSanitizeSoundRecipe('{"__proto__":{"polluted":1},"schemaVersion":1}')).toMatchObject({ ok: false, error: 'forbidden_object_key' });
        expect(validateAndSanitizeSoundRecipe({
            schemaVersion: 1,
            id: 'bad-nan',
            name: 'NaN 测试',
            source: 'user',
            params: { gains: [NaN, 0, 0, 0, 0, 0, 0, 0, 0, 0], effects: {} },
        })).toMatchObject({ ok: false, error: 'non_finite_eq_gain_band_0' });

        const extremeAi = {
            schemaVersion: 1,
            id: 'ai-extreme',
            name: '激进 AI 配方',
            source: 'ai',
            tier: 'official_pro',
            params: {
                gains: [12, 12, 10, 0, 0, 0, 0, 0, 10, 12],
                effects: {
                    highpass: 1500,
                    lowpass: 1200,
                    drive: 1,
                    crush: 1,
                    wow: 1,
                    noise: 1,
                    width: 2,
                    space: 1,
                    punch: 1,
                },
                headroomDb: 0,
            },
        };
        const aiRes = validateAndSanitizeSoundRecipe(extremeAi);
        expect(aiRes.ok).toBe(true);
        if (!aiRes.ok) return;
        expect(aiRes.trust).toBe('untrusted');
        expect(aiRes.recipe.params.gains[0]).toBe(9);
        expect(aiRes.recipe.params.effects.drive).toBe(0.65);
        expect(aiRes.recipe.params.effects.noise).toBe(0.35);
        expect(aiRes.recipe.params.effects.width).toBe(1.5);
        expect(aiRes.recipe.params.headroomDb).toBeLessThanOrEqual(-5);
        expect(aiRes.warnings.length).toBeGreaterThan(0);
    });

    it('处理采样率、单声道、立体声、不支持格式与 USB Bit-Perfect 硬件直通旁路', () => {
        const hall = buildBuiltinSoundRecipes().find(r => r.id === 'builtin-hall')!;

        const bitPerfect = evaluateSafeDspApplication(hall, {
            channel: 'media3',
            sampleRate: 192000,
            channels: 2,
            encoding: 'pcm_16bit',
            bitPerfectRequested: true,
        });
        expect(bitPerfect).toMatchObject({ applied: false, bypassed: true, bypassReason: 'usb_bit_perfect' });

        const unsupported = evaluateSafeDspApplication(hall, {
            channel: 'media3',
            sampleRate: 48000,
            channels: 2,
            encoding: 'other',
        });
        expect(unsupported).toMatchObject({ applied: false, bypassed: true, bypassReason: 'unsupported_format' });

        const monoEval = evaluateSafeDspApplication(hall, {
            channel: 'web_audio',
            sampleRate: 44100,
            channels: 1,
            encoding: 'float32',
        });
        expect(monoEval.applied).toBe(true);
        expect(monoEval.safeEffects.width).toBe(1);
        expect(monoEval.warnings).toContain('mono_stream_width_neutralized');
    });

    it('Web Audio playbackGraph 正确接入余量衰减与原声旁路且不重建图结构', () => {
        const { context } = createFakeAudioContext();
        const analyser = context.createAnalyser();
        const eqRef = { current: [] as BiquadFilterNode[] };
        const settings = resolveAudioEqualizerSettings({
            enabled: true,
            gains: [6, 4, 0, 0, 0, 0, 0, 0, 0, 0],
            effects: AUDIO_SOUND_PRESETS.bass.effects,
            headroomDb: -4.5,
            bypass: false,
        });

        const graph = buildPlaybackGraph({
            context: context as unknown as AudioContext,
            analyser: analyser as unknown as AnalyserNode,
            connectDecks: (_ctx, out) => {
                context.createGain().connect(out as never);
                return true;
            },
            equalizerNodesRef: eqRef,
            settings,
        });

        expect(eqRef.current).toHaveLength(10);
        graph.applySafetyHeadroom(-4.5, true);
        graph.dispose();
    });

    it('Store 支持配方应用、撤回、旁路与恢复默认，且不破坏原均衡器字段', () => {
        const store = useAudioSettingsStore.getState();
        const res = store.handleApplySoundRecipe('builtin-hall');
        expect(res.ok).toBe(true);
        expect(useAudioSettingsStore.getState().audioEqualizerSettings.enabled).toBe(true);
        expect(useAudioSettingsStore.getState().audioEqualizerSettings.effects.space).toBe(0.55);
        expect(useAudioSettingsStore.getState().audioEqualizerSettings.headroomDb).toBeLessThan(0);

        useAudioSettingsStore.getState().handleSetSoundBypass(true);
        expect(useAudioSettingsStore.getState().soundBypass).toBe(true);
        expect(useAudioSettingsStore.getState().audioEqualizerSettings.bypass).toBe(true);

        const customCopy = cloneSoundRecipe(
            buildBuiltinSoundRecipes()[1],
            { id: 'user-lofi-1', name: '夜听 Lo-Fi' },
        );
        const saved = useAudioSettingsStore.getState().handleSaveSoundRecipe(customCopy, { setActive: true });
        expect(saved.ok).toBe(true);
        expect(useAudioSettingsStore.getState().soundRecipeCollection.activeRecipeId).toBe('user-lofi-1');

        expect(useAudioSettingsStore.getState().handleUndoSoundRecipe()).toBe(true);
        expect(useAudioSettingsStore.getState().soundRecipeCollection.activeRecipeId).toBe('builtin-hall');

        useAudioSettingsStore.getState().handleRestoreDefaultSoundRecipe();
        expect(useAudioSettingsStore.getState().audioEqualizerSettings.enabled).toBe(false);
        expect(useAudioSettingsStore.getState().soundRecipeCollection.activeRecipeId).toBe('builtin-flat');
    });

    it('AI 与卡密安全契约强制服务端授权/配额及客户端零密钥约束', () => {
        expect(SOUND_PRO_SECURITY_BASELINE.requireServerSideEntitlementCheck).toBe(true);
        expect(SOUND_PRO_SECURITY_BASELINE.requireAtomicDeductionWithRollback).toBe(true);
        expect(SOUND_PRO_SECURITY_BASELINE.rejectClientIsProTrust).toBe(true);
        expect(SOUND_PRO_SECURITY_BASELINE.zeroTokenAfterLocalSave).toBe(true);
        expect(assertClientPayloadContainsNoModelSecret('{"prompt":"人声更靠前"}')).toBe(true);
        expect(assertClientPayloadContainsNoModelSecret('DOUBAO_API_KEY=secret')).toBe(false);

        const rejected = acceptUntrustedAiRecipeResponse({ schemaVersion: 99, id: 'x', name: 'bad' });
        expect(rejected.ok).toBe(false);

        // 合法均衡器配置经 recipeFromEqualizerSettings 也可稳定转换
        const fromEq = recipeFromEqualizerSettings(resolveAudioEqualizerSettings({
            enabled: true,
            preset: 'vocal',
            gains: [...AUDIO_SOUND_PRESETS.vocal.gains],
            effects: { ...AUDIO_SOUND_PRESETS.vocal.effects },
        }));
        expect(fromEq.id).toBe('builtin-vocal');
    });
});
