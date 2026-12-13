import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQishuiApi, getQishuiAuthDiagnostics, QISHUI_PREFIX } from '../../../src/nativeBridge/api/qishui.js';
import { normalizeQishuiSong, qishuiImage } from '../../../src/services/onlineMusic/qishui/qishuiNormalize';
import { qishuiPlayback } from '../../../src/services/onlineMusic/qishui/qishuiPlayback';
import { classifyPlaybackError } from '../../../src/services/playbackRecovery/onlinePlaybackFailure';
import { requestQishui } from '../../../src/services/onlineMusic/qishui/qishuiTransport';

function jsonResponse(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
    });
}

function createSignedInSessionStore(isVip = false) {
    // Generate a real test P-256 PKCS#8 key in Node/WebCrypto so qishuiGuardHeaders runs end-to-end.
    return crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']).then(async (pair) => {
        const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
        const b64 = Buffer.from(pkcs8).toString('base64').match(/.{1,64}/g)!.join('\n');
        const guardKey = `-----BEGIN PRIVATE KEY-----\n${b64}\n-----END PRIVATE KEY-----\n`;
        let session: any = {
            version: 1,
            deviceId: '7123456789012345678',
            userId: 'u_test_1',
            user: { id: 'u_test_1', nickname: 'Tester', isVip },
            ticket: 'test-ticket-secret-value',
            guardKey,
            guardCert: 'dGVzdC1jZXJ0',
            guardTsSign: 'dGVzdC10cy1zaWdu',
            accessCode: 'test-access-code',
            openId: 'open-1',
            expiresAt: Date.now() + 6 * 3_600_000,
        };
        return {
            deviceId: session.deviceId,
            revision: 1,
            get: () => session,
            set: (next: any) => { session = next; },
            clear: () => { session = null; },
            readNativeRenewal: async () => false,
            hydrate: async () => {},
        };
    });
}

describe('Qishui playback recovery, error classification, and cover normalization', () => {
    beforeEach(() => {
        vi.restoreAllMocks();
    });
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('uses client_token (+ common_params.user_id) on /media/mget/ when signed in and falls back via /search/ + url_player_info when mget omits player_info', async () => {
        const sessions = await createSignedInSessionStore(false);
        const requests: Array<{ url: string; accessToken: string | null; guardCert: string | null; userId?: string }> = [];

        vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
            const url = String(input);
            const headers = new Headers(init?.headers);
            const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
            requests.push({
                url,
                accessToken: headers.get('access-token'),
                guardCert: headers.get('bd-ticket-guard-client-cert'),
                userId: body?.common_params?.user_id,
            });
            if (url.includes(`${QISHUI_PREFIX}/client/token/get/`)) {
                return jsonResponse({ err_no: 0, client_token: 'clt.test.client.token' });
            }
            if (url.includes(`${QISHUI_PREFIX}/media/mget/`)) {
                return jsonResponse({
                    err_no: 0,
                    data: {
                        media_list: [{
                            media_id: '6849420749619382274',
                            media_type: 'track',
                            track_entity: {
                                base_info: { id: '6849420749619382274', name: '医生', duration_ms: 243069 },
                                related_info: { artist_links: [{ id: '1', name: '许嵩' }] },
                                commerce_info: {
                                    playable_condition: '1 == 1',
                                    payment_type: 2,
                                    icon_info: { type: '' },
                                    quality_map: {
                                        lossless: { play_detail: { condition: 'benefit_play_lossless && membership_type == "svip"' } },
                                    },
                                },
                                // Upstream omitted player_info on /media/mget/
                            },
                        }],
                    },
                });
            }
            if (url.includes(`${QISHUI_PREFIX}/search/`)) {
                return jsonResponse({
                    err_no: 0,
                    data: {
                        result_groups: [{
                            data: [{
                                entity: {
                                    track: {
                                        base_info: { id: '6849420749619382274', name: '医生' },
                                        player_info: {
                                            full: {
                                                video_model_info: {
                                                    expire_at: Math.floor(Date.now() / 1000) + 3600,
                                                    video_model: JSON.stringify({
                                                        video_list: [{
                                                            main_url: 'https://v95-test.365yg.com/encrypted.mp4',
                                                            video_meta: { quality: 'lossless', bitrate: 892230 },
                                                            encrypt_info: { encrypt: true, spade_a: 'drm' },
                                                        }],
                                                    }),
                                                    url_player_info: 'https://vod-luna.douyin.com/?Action=GetPlayInfo',
                                                },
                                            },
                                        },
                                    },
                                },
                            }],
                        }],
                    },
                });
            }
            if (url.startsWith('https://vod-luna.douyin.com/')) {
                return jsonResponse({
                    Result: {
                        Data: {
                            PlayInfoList: [{
                                MainPlayUrl: 'https://v95-test.365yg.com/plain-medium.m4a',
                                Quality: 'medium',
                                Bitrate: 65425,
                                EncryptionMethod: '',
                                PlayAuth: '',
                            }],
                        },
                    },
                });
            }
            throw new Error(`Unexpected fetch URL: ${url}`);
        }));

        const logs: string[] = [];
        vi.spyOn(console, 'info').mockImplementation((msg: unknown) => { logs.push(String(msg)); });
        vi.spyOn(console, 'warn').mockImplementation((msg: unknown) => { logs.push(String(msg)); });
        const api = createQishuiApi(sessions as any);

        const res = await api.request('audio', { id: '6849420749619382274', quality: 'lossless', queryHint: '医生 许嵩' }) as any;
        expect(res.ok).toBe(true);
        expect(res.data.url).toBe('https://v95-test.365yg.com/plain-medium.m4a');
        expect(res.data.quality).toBe('standard');
        expect(res.data.qualityFallbackReason).toBe('different-tier');

        const mgetReq = requests.find(r => r.url.includes('/media/mget/'));
        expect(mgetReq?.accessToken).toBe('clt.test.client.token');
        expect(mgetReq?.guardCert).toBeNull();
        expect(mgetReq?.userId).toBe('u_test_1');

        // Verify diagnostics contain zero credential leakage
        expect(logs.join('\n')).not.toContain('test-ticket-secret-value');
        expect(logs.join('\n')).not.toContain('test-access-code');
    });

    it('reuses session-scoped player_info cached from feed before falling back to search', async () => {
        const sessions = await createSignedInSessionStore(false);
        let searchCalls = 0;

        vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
            const url = String(input);
            if (url.includes(`${QISHUI_PREFIX}/client/token/get/`)) {
                return jsonResponse({ err_no: 0, client_token: 'clt.test.feed.token' });
            }
            if (url.includes(`${QISHUI_PREFIX}/feed/song-tab/`)) {
                return jsonResponse({
                    err_no: 0,
                    data: {
                        has_more: false,
                        items: [{
                            entity: {
                                media: {
                                    track_entity: {
                                        base_info: { id: '7491240970701719568', name: '流光记', duration_ms: 285309 },
                                        player_info: {
                                            full: {
                                                video_model_info: {
                                                    expire_at: Math.floor(Date.now() / 1000) + 3600,
                                                    url_player_info: 'https://vod-luna.douyin.com/?Action=GetPlayInfo&id=feed',
                                                },
                                            },
                                        },
                                    },
                                },
                            },
                        }],
                    },
                });
            }
            if (url.includes(`${QISHUI_PREFIX}/media/mget/`)) {
                return jsonResponse({
                    err_no: 0,
                    data: {
                        media_list: [{
                            media_id: '7491240970701719568',
                            track_entity: {
                                base_info: { id: '7491240970701719568', name: '流光记' },
                                commerce_info: { playable_condition: '1 == 1' },
                            },
                        }],
                    },
                });
            }
            if (url.includes(`${QISHUI_PREFIX}/search/`)) {
                searchCalls += 1;
                return jsonResponse({ err_no: 0, data: { result_groups: [] } });
            }
            if (url.startsWith('https://vod-luna.douyin.com/')) {
                return jsonResponse({
                    Result: { Data: { PlayInfoList: [{ MainPlayUrl: 'https://v95-test.365yg.com/from-feed.m4a', Quality: 'higher', Bitrate: 132000 }] } },
                });
            }
            throw new Error(`Unexpected fetch: ${url}`);
        }));

        const api = createQishuiApi(sessions as any);
        const feedRes = await api.request('feed', { queue: 'fm', first: true, count: 5 }) as any;
        expect(feedRes.ok).toBe(true);
        // player_info must never leak across bridge
        expect(feedRes.data.items[0].player_info).toBeUndefined();

        const audioRes = await api.request('audio', { id: '7491240970701719568', quality: 'lossless' }) as any;
        expect(audioRes.ok).toBe(true);
        expect(audioRes.data.url).toBe('https://v95-test.365yg.com/from-feed.m4a');
        expect(audioRes.data.quality).toBe('high');
        expect(searchCalls).toBe(0);
    });

    it('distinguishes membership-required, entitlement-required, and invalid-response instead of conflating into not-playable', async () => {
        const sessions = await createSignedInSessionStore(false);
        let scenario: 'svip' | 'encrypted-free' | 'missing-free' = 'svip';

        vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
            const url = String(input);
            if (url.includes(`${QISHUI_PREFIX}/client/token/get/`)) {
                return jsonResponse({ err_no: 0, client_token: 'clt.test.err.token' });
            }
            if (url.includes(`${QISHUI_PREFIX}/media/mget/`)) {
                if (scenario === 'svip') {
                    return jsonResponse({
                        err_no: 0,
                        data: {
                            media_list: [{
                                media_id: '7254910651402438657',
                                track_entity: {
                                    base_info: { id: '7254910651402438657', name: '想你时风起' },
                                    commerce_info: { icon_info: { type: 'svip' }, payment_type: 3, playable_condition: "membership_type == 'svip'" },
                                },
                            }],
                        },
                    });
                }
                if (scenario === 'encrypted-free') {
                    return jsonResponse({
                        err_no: 0,
                        data: {
                            media_list: [{
                                media_id: '111',
                                track_entity: {
                                    base_info: { id: '111', name: 'Encrypted Free' },
                                    commerce_info: { playable_condition: '1 == 1', payment_type: 2 },
                                    player_info: {
                                        full: {
                                            video_model_info: {
                                                video_model: JSON.stringify({
                                                    video_list: [{ main_url: 'https://v95-test.365yg.com/x.mp4', video_meta: { quality: 'medium' }, encrypt_info: { encrypt: true } }],
                                                }),
                                            },
                                        },
                                    },
                                },
                            }],
                        },
                    });
                }
                return jsonResponse({
                    err_no: 0,
                    data: {
                        media_list: [{
                            media_id: '222',
                            track_entity: {
                                base_info: { id: '222', name: 'Missing Player' },
                                commerce_info: { playable_condition: '1 == 1', payment_type: 2 },
                            },
                        }],
                    },
                });
            }
            if (url.includes(`${QISHUI_PREFIX}/search/`)) {
                return jsonResponse({ err_no: 0, data: { result_groups: [{ data: [] }] } });
            }
            throw new Error(`Unexpected fetch: ${url}`);
        }));

        const api = createQishuiApi(sessions as any);

        const svipRes = await api.request('audio', { id: '7254910651402438657', quality: 'lossless' }) as any;
        expect(svipRes.ok).toBe(false);
        if (!svipRes.ok) {
            expect(svipRes.error.code).toBe('membership-required');
            expect(svipRes.error.likelyCause).toBe('membership');
        }

        scenario = 'encrypted-free';
        const encRes = await api.request('audio', { id: '111', quality: 'lossless' }) as any;
        expect(encRes.ok).toBe(false);
        if (!encRes.ok) expect(encRes.error).toMatchObject({ code: 'unsupported', qualityFallbackReason: 'integration-unsupported' });

        scenario = 'missing-free';
        const missingRes = await api.request('audio', { id: '222', quality: 'lossless' }) as any;
        expect(missingRes.ok).toBe(false);
        if (!missingRes.ok) expect(missingRes.error.code).toBe('invalid-response');
    });

    it('rewrites douyinpic ~tplv-...-image.image covers to ~...-resize:480:480.image and preserves album fallbacks', () => {
        const fromStruct = qishuiImage({
            uri: 'tos-cn-v-2774c002/oYmtxfXxPgIZDtAEAegECiBQcB8FEo71qLJYAD',
            urls: ['https://p3-luna.douyinpic.com/img/'],
            template_prefix: 'tplv-b829550vbb',
        });
        expect(fromStruct).toBe('https://p3-luna.douyinpic.com/img/tos-cn-v-2774c002/oYmtxfXxPgIZDtAEAegECiBQcB8FEo71qLJYAD~tplv-b829550vbb-resize:480:480.image');

        const fromRaw = qishuiImage('https://p6-luna.douyinpic.com/img/tos-cn-v-2774c002/abc~tplv-b829550vbb-image.image');
        expect(fromRaw).toBe('https://p6-luna.douyinpic.com/img/tos-cn-v-2774c002/abc~tplv-b829550vbb-resize:480:480.image');

        const song = normalizeQishuiSong({
            base_info: { id: '7706065947728922630', name: '牡丹亭', duration_ms: 193870 },
            related_info: {
                artist_links: [{ id: '10', name: '张远' }],
                album_link: {
                    id: '20',
                    name: '牡丹亭',
                    url_cover: { uri: 'tos-cn-v-2774c002/fallback', urls: ['https://p3-luna.douyinpic.com/img/'], template_prefix: 'tplv-b829550vbb' },
                },
            },
        });
        expect(song.album?.coverUrl).toBe('https://p3-luna.douyinpic.com/img/tos-cn-v-2774c002/fallback~tplv-b829550vbb-resize:480:480.image');
    });

    it('propagates membership-required details from bridge error through QishuiRequestError into classifyPlaybackError', async () => {
        vi.stubGlobal('window', {
            electron: {
                qishuiRequest: vi.fn(async () => ({
                    ok: false,
                    error: {
                        code: 'membership-required',
                        message: 'Qishui track requires VIP membership',
                        stage: 'resolve-url',
                        likelyCause: 'membership',
                        signInMayHelp: false,
                    },
                })),
            },
        });
        let caught: unknown;
        try {
            await requestQishui('audio', { id: '7254910651402438657', quality: 'lossless' });
        } catch (error) {
            caught = error;
        }
        const failure = classifyPlaybackError(caught, { stage: 'resolve-url', providerId: 'qishui' });
        expect(failure.reason).toBe('membership-required');
        expect(failure.providerCode).toBe('membership-required');
        expect(failure.hint).toBe('maybe-membership');
    });

    it('forwards queryHint and entitlement fallback reason in qishuiPlayback.getAudioSource', async () => {
        vi.stubGlobal('window', {
            electron: {
                qishuiRequest: vi.fn(async (_op: string, params: Record<string, unknown>) => {
                    expect(params.queryHint).toBe('医生 许嵩');
                    expect(params.quality).toBe('hires');
                    return {
                        ok: true,
                        data: {
                            url: 'https://v95-test.365yg.com/plain-medium.m4a',
                            quality: 'standard',
                            fetchedAt: Date.now(),
                            preview: false,
                            qualityFallbackReason: 'entitlement',
                        },
                    };
                }),
            },
        });
        const source = await qishuiPlayback.getAudioSource({
            id: '6849420749619382274',
            name: '医生',
            artists: [{ id: '1', name: '许嵩' }],
            sourceRef: { kind: 'online', providerId: 'qishui', mediaId: '6849420749619382274' },
        } as any, 'master');
        expect(source?.reportedQuality).toBe('standard');
        expect(source?.qualityFallbackReason).toBe('entitlement');
        expect(source?.requestedQuality).toBe('hires');
    });

    it('separates ticket-guard (/me/*) from client_token (/playlist/detail/, /media/mget/) across liked_songs and audio while signed in', async () => {
        const sessions = await createSignedInSessionStore(false);
        const seen: Array<{ path: string; token: string | null; guardCert: string | null }> = [];
        let clientTokenSeq = 0;

        vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
            const u = new URL(String(input));
            const headers = new Headers(init?.headers);
            const path = u.pathname;
            seen.push({ path, token: headers.get('access-token'), guardCert: headers.get('bd-ticket-guard-client-cert') });

            if (path.endsWith('/client/token/get/')) {
                clientTokenSeq += 1;
                return jsonResponse({ err_no: 0, client_token: `clt.seq.${clientTokenSeq}` });
            }
            if (path.endsWith('/me/playlist/')) {
                // Account endpoint: MUST carry ticket-guard headers.
                expect(headers.get('access-token')).toBe('test-ticket-secret-value');
                expect(headers.get('bd-ticket-guard-client-cert')).toBe('dGVzdC1jZXJ0');
                return jsonResponse({
                    err_no: 0,
                    data: {
                        playlists: [{ base_info: { id: '7355826127141437452', owner_id: 'u_test_1', type: 1, name: '我喜欢' } }],
                        has_more: false,
                    },
                });
            }
            if (path.endsWith('/playlist/detail/')) {
                // Public/catalog endpoint: MUST NOT carry user ticket (Douyin returns 28001003 for ticket here).
                if (headers.get('bd-ticket-guard-client-cert')) {
                    return jsonResponse({ err_no: 28001003, err_msg: 'access_token无效' });
                }
                expect(headers.get('access-token')).toBe('clt.seq.1');
                return jsonResponse({
                    err_no: 0,
                    data: {
                        media_entities: [{ track_entity: { base_info: { id: '6849420749619382274', name: '医生' } } }],
                        has_more: false,
                    },
                });
            }
            if (path.endsWith('/media/mget/')) {
                if (headers.get('bd-ticket-guard-client-cert')) {
                    return jsonResponse({ err_no: 28001003, err_msg: 'access_token无效' });
                }
                // Simulate first client_token expiring (28001003) -> auto refresh to clt.seq.2 and succeed.
                if (headers.get('access-token') === 'clt.seq.1') {
                    return jsonResponse({ err_no: 28001003, err_msg: 'access_token无效' });
                }
                return jsonResponse({
                    err_no: 0,
                    data: {
                        media_list: [{
                            media_id: '6849420749619382274',
                            track_entity: {
                                base_info: { id: '6849420749619382274', name: '医生' },
                                player_info: {
                                    full: {
                                        video_model_info: {
                                            video_model: JSON.stringify({
                                                video_list: [{ main_url: 'https://v95-test.365yg.com/ok.m4a', video_meta: { quality: 'medium', bitrate: 65000 } }],
                                            }),
                                        },
                                    },
                                },
                            },
                        }],
                    },
                });
            }
            throw new Error(`Unexpected fetch: ${path}`);
        }));

        const api = createQishuiApi(sessions as any);
        const likedRes = await api.request('liked_songs') as any;
        expect(likedRes.ok).toBe(true);
        expect(likedRes.data.ids).toEqual(['6849420749619382274']);

        const audioRes = await api.request('audio', { id: '6849420749619382274', quality: 'lossless' }) as any;
        expect(audioRes.ok).toBe(true);
        expect(audioRes.data.url).toBe('https://v95-test.365yg.com/ok.m4a');

        // Confirm gateway client_token persistent failure is classified 'unavailable', NOT expired user session.
        vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
            const path = new URL(String(input)).pathname;
            if (path.endsWith('/client/token/get/')) return jsonResponse({ err_no: 0, client_token: 'clt.bad' });
            return jsonResponse({ err_no: 28001003, err_msg: 'access_token无效' });
        }));
        const api2 = createQishuiApi(sessions as any);
        const badRes = await api2.request('audio', { id: '6849420749619382274', quality: 'high' }) as any;
        expect(badRes.ok).toBe(false);
        expect(badRes.error.code).toBe('unavailable');
    });

    it('surfaces partial collections, failureStage, and upstreamCode in recoverQishuiLibraryAccount', async () => {
        vi.resetModules();
        const mem = new Map<string, string>();
        const ls = {
            getItem: (k: string) => mem.get(k) ?? null,
            setItem: (k: string, v: string) => { mem.set(k, v); },
            removeItem: (k: string) => { mem.delete(k); },
        };
        vi.stubGlobal('localStorage', ls);
        vi.stubGlobal('window', { localStorage: ls });

        const { recoverQishuiLibraryAccount, formatQishuiRecoveryDiagnosticLines } = await import('../../../src/hooks/useQishuiLibrary');
        const { OnlineProviderError } = await import('../../../src/types/onlineMusic');
        const store = (await import('../../../src/stores/useOnlineProviderAccountStore')).useOnlineProviderAccountStore;
        store.getState().clearAccount('qishui');

        const user = { id: 'u_test_1', nickname: 'Tester' };
        const pl = { providerId: 'qishui' as const, type: 'playlist' as const, id: 'p1', name: 'Owned', isOwned: true };
        const ok = await recoverQishuiLibraryAccount({
            availability: { configured: true },
            capabilities: { auth: true, userLibrary: true, likes: true } as any,
            cachedUser: user,
            cachedLikes: ['old-1'],
            checkLoginStatus: async () => user,
            loadSnapshot: async () => null,
            saveSnapshot: async () => 1000,
            clearSnapshot: async () => {},
            loadPlaylistPage: async () => ({ items: [pl], hasMore: false, nextOffset: 1 }),
            loadLikedSongIds: async () => {
                throw new OnlineProviderError('unavailable', 'Qishui rejected the request', 'qishui', undefined, undefined, undefined, { upstreamCode: '28001003' });
            },
            getLatestLikes: () => ['old-1'],
            updateAccount: patch => store.getState().updateAccount('qishui', patch),
            clearAccount: err => store.getState().clearAccount('qishui', err),
        });

        expect(ok).toBe(false);
        expect(store.getState().accounts.qishui.collections).toEqual([pl]);
        const lines = formatQishuiRecoveryDiagnosticLines().join('\n');
        expect(lines).toContain('failureStage: likes');
        expect(lines).toContain('upstreamCode: 28001003');
    });

    it('renews guard ticket once when an account endpoint returns 28001003 instead of failing immediately', async () => {
        const sessions = await createSignedInSessionStore(false);
        let meCalls = 0;
        let ticketRenewCalls = 0;
        let playlistCalls = 0;

        vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
            const u = new URL(String(input));
            const headers = new Headers(init?.headers);
            if (u.href.includes('/passport/open/get_access_ticket/')) {
                ticketRenewCalls += 1;
                return new Response(JSON.stringify({ err_no: 0 }), {
                    status: 200,
                    headers: {
                        'content-type': 'application/json',
                        'bd-ticket-guard-server-data': btoa(JSON.stringify({
                            ticket: 'renewed-ticket-value',
                            ts_sign: 'renewed-ts-sign',
                            client_cert: 'dGVzdC1jZXJ0',
                        })),
                    },
                });
            }
            if (u.pathname.endsWith('/me/info/')) {
                meCalls += 1;
                return jsonResponse({
                    err_no: 0,
                    data: { my_info: { id: 'u_test_1', nickname: 'Tester', is_vip: false } },
                });
            }
            if (u.pathname.endsWith('/me/playlist/')) {
                playlistCalls += 1;
                if (playlistCalls === 1 && headers.get('access-token') === 'test-ticket-secret-value') {
                    return jsonResponse({ err_no: 28001003, err_msg: 'access_token无效' });
                }
                expect(headers.get('access-token')).toBe('renewed-ticket-value');
                return jsonResponse({
                    err_no: 0,
                    data: { playlists: [{ base_info: { id: 'pl-1', type: 0, name: 'Test' } }], has_more: false },
                });
            }
            if (u.pathname.endsWith('/me/collection/mixed/')) {
                return jsonResponse({ err_no: 0, data: { mixed_collections: [], has_more: false } });
            }
            throw new Error(`Unexpected URL: ${u.href}`);
        }));

        const api = createQishuiApi(sessions as any);
        const res = await api.request('user_playlists') as any;
        expect(res.ok).toBe(true);
        expect(ticketRenewCalls).toBe(1);
        expect(meCalls).toBe(1);
        expect(playlistCalls).toBe(2);
        expect(sessions.get()?.ticket).toBe('renewed-ticket-value');
        expect(getQishuiAuthDiagnostics().renewAttempted).toBe(true);
    });

    it('re-syncs native Qishui credentials on same-user QR re-login and clears native RAM when session is absent', async () => {
        vi.resetModules();
        const storageMap = new Map<string, string>();
        const ls = {
            getItem: (k: string) => storageMap.get(k) ?? null,
            setItem: (k: string, v: string) => { storageMap.set(k, v); },
            removeItem: (k: string) => { storageMap.delete(k); },
        };
        vi.stubGlobal('localStorage', ls);
        vi.stubGlobal('window', { localStorage: ls });
        const setResolverCredentials = vi.fn(async () => ({ configured: true }));
        vi.doMock('../../../src/platform/tingyuPlayback', () => ({
            getTingyuPlayback: () => ({ setResolverCredentials }),
        }));
        vi.doMock('../../../src/utils/platform', async (orig) => {
            const actual = await orig<typeof import('../../../src/utils/platform')>();
            return { ...actual, isAndroidNativeRuntime: () => true };
        });

        const { syncQishuiResolverCredentials } = await import('../../../src/services/nativePlaylistSync');
        const { useOnlineProviderAccountStore } = await import('../../../src/stores/useOnlineProviderAccountStore');

        // 1. Missing session clears native RAM instead of returning silently.
        await syncQishuiResolverCredentials(false);
        expect(setResolverCredentials).toHaveBeenCalledWith({ providerId: 'qishui', values: {} });

        // 2. Re-login with same user.id but updated lastUpdatedAt pushes fresh ticket to native.
        setResolverCredentials.mockClear();
        useOnlineProviderAccountStore.getState().updateAccount('qishui', {
            status: 'authenticated',
            user: { id: 'u_same', nickname: 'SameUser' },
            hydration: 'ready',
            freshness: 'fresh',
            lastUpdatedAt: 1000,
        });
        storageMap.set('qishuiSessionV1', JSON.stringify({
            version: 1, userId: 'u_same', ticket: 'ticket-v2', guardKey: 'gk', guardCert: 'gc', guardTsSign: 'gt',
        }));
        storageMap.set('qishuiDeviceId', '7123456789012345678');
        useOnlineProviderAccountStore.getState().updateAccount('qishui', {
            status: 'authenticated',
            user: { id: 'u_same', nickname: 'SameUser' },
            hydration: 'ready',
            freshness: 'fresh',
            lastUpdatedAt: 2000,
        });
        await new Promise(r => setTimeout(r, 20));
        expect(setResolverCredentials.mock.calls.some(
            ([arg]: any[]) => arg?.providerId === 'qishui' && String(arg?.values?.session || '').includes('ticket-v2'),
        )).toBe(true);
        vi.doUnmock('../../../src/platform/tingyuPlayback');
        vi.doUnmock('../../../src/utils/platform');
    });
});
