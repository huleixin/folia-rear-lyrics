import {readingBounds,placeReadingLayer} from '../../readingSurface.mjs';
import { compileCineramaProgram, findCineramaPlanAtTime } from './cineramaProgram.mjs';
import {
    CINERAMA_IDLE_ANIMATION_FRAME,
    resolveCineramaPresentation,
} from './cineramaAnimation.mjs';
import {
    isCineramaTransitionAdjacent,
    resolveCineramaHandoff,
    resolveCineramaBandEnterPresence,
    resolveCineramaBandExitPresence,
    resolveCineramaRelayDuration,
    resolveCineramaTransitionDuration,
    resolveCineramaTransitionEnterFrame,
    resolveCineramaTransitionExitFrame,
} from './cineramaTransition.mjs';
import { createCineramaStage, resolveCineramaPalette } from './cineramaStage.mjs';
import { buildCineramaLayer, cineramaOutgoingKeepsMoving, readBandStageMetrics } from './cineramaRender.mjs';
import { isCineramaRibbonRelayPair } from './cineramaTreatment.mjs';
import {
    cineramaLayoutWeights,
    cineramaStructureSignature,
    cineramaStyleWeightSignature,
    cineramaStyleWeights,
    resolveCineramaOptions,
} from './cineramaOptions.mjs';
import { CINERAMA_SETTINGS_SCHEMA } from './cineramaSettingsSchema.mjs';

// mods/cinerama/client.mjs
// 巨幕（Cinerama）歌词动画。构建一次舞台屏面，之后每行换一个内容层，由当前时间驱动。
// 行级 enter/hold/exit 包络打在每一层自己的根节点上；层内运动——unit 落位、跑马灯滚动、
// 丝带推进——由 cineramaRender.mjs 自己负责，两边不重叠写同一批属性。
//
// 旋钮只有一个来源：宿主按 schema 渲染表单、校验、持久化，模组走 `ctx.getSettings()` 读值；
// 结构旋钮变化时立即重建当前层，不用等下一行。设置面板与持久化因此都不在模组这一侧
// （见 cineramaSettingsSchema.mjs），模组也不再读写宿主 DOM。
//
// Sub-modules are plain relative ESM imports over folia-mod://. Note the loader
// only versions the *entry* URL (?v=<digest>), so an edited sub-file stays in
// the browser's ES module map until the browsing context is recreated — reload
// the window after touching anything other than this file.

/*
 * 把一帧的旋钮解出来：持久化值来自 `ctx.getSettings()`（宿主已并入缺省），
 * 环境量（画面宽高比、根字号、带盒宽）是**读数**不是旋钮，盖在持久化值之上。
 *
 * `null` / `''` 一律当成「没给」：`Number(null) === 0` 是有限值，会被钳进合法旋钮值，
 * 表现成「样式权重归零」「条数掉到 3」这类静默错值（见 cineramaOptions.resolveCineramaOptions）。
 */
const resolveKnobs = (ctx, { viewportAspect = null, stageMetrics = null } = {}) => {
    const live = {};
    if (viewportAspect !== null) live.viewportAspect = viewportAspect;
    if (stageMetrics) live.stageMetrics = stageMetrics;
    return resolveCineramaOptions(ctx.getSettings(), live);
};

const readViewportAspect = (element) => {
    try {
        const width = element?.clientWidth ?? 0;
        const height = element?.clientHeight ?? 0;
        if (!(width > 0) || !(height > 0)) return null;
        return width / height;
    } catch {
        return null;
    }
};

const mountCinerama = (element, ctx) => {
    /*
     * 调色板先解算：屏面的颜色与「亮还是暗」都从主题派生，而「亮暗」要靠一个临时
     * 探针节点让浏览器把主题色解析成 rgb 才量得准——探针挂在模组自己的挂载点里
     * （`element`，读完立刻摘），不碰宿主的其它节点。
     */
    let palette = resolveCineramaPalette(ctx.getTheme(), element);
    /*
     * 透明表面（播放页透明 / OBS 浏览器源 / 模组导出窗口）与宿主背景都由 `ctx.getSurface()` 给：
     *   - `transparent` 为真时不画屏面（一块不透明的墙会把整帧变成实心矩形）；
     *   - `hostBackground` 为真时宿主已经在后面画了「背景类型」定义的背景，屏面的**填充**让位
     *     （扫描线/暗角仍在），否则那层墙会把用户选的背景整块盖住。
     */
    const surface = ctx.getSurface();
    let hostBackground = Boolean(surface.hostBackground);
    const stage = createCineramaStage(element, palette, {
        transparentSurface: Boolean(surface.transparent),
        hostBackground,
    });

    // Main subtitles keep the camera/clock-safe reading container.
    stage.textHost.style.containerType = 'size';
    stage.textHost.style.overflow = 'hidden';
    let contentBounds = null;
    let placeContent = () => {};
    const offReading = ctx.onResize(({width,height}) => {
        contentBounds = readingBounds(ctx,width,height);
        placeReadingLayer(stage.textHost, contentBounds);
        placeContent(contentBounds);
    });
    // The approved crossed collage remains full-panel. Rear marquee furniture
    // also uses physical screen edges, while its main subtitle has a separate
    // reading viewport inside the same layer (and the same transition slots).
    const fullRibbonHost = document.createElement('div');
    fullRibbonHost.dataset.cineramaFullRibbon = 'true';
    fullRibbonHost.style.cssText = 'position:absolute;inset:0;overflow:hidden;container-type:size;pointer-events:none;';
    stage.textHost.parentElement.append(fullRibbonHost);
    const fullFrameHost = document.createElement('div');
    fullFrameHost.dataset.cineramaFullFrame = 'true';
    fullFrameHost.style.cssText = fullRibbonHost.style.cssText;
    stage.textHost.parentElement.append(fullFrameHost);
    const fullRibbon = (plan) => ctx.getSurface().target==='rear'&&plan?.style==='ribbon-collage';
    const appendLayer = (layer,plan) => {
        const host=fullRibbon(plan)&&layer.kind==='ribbon-collage'?fullRibbonHost:
            layer.contentViewport?fullFrameHost:stage.textHost;
        host.append(layer.root);
        host.parentElement.append(host);
    };

    /*
     * 两个来源都可能缺席（导出窗口、设置预览）；resolveKnobs 全部回落缺省。
     * 画面宽高比顺带每帧实测：大字报的横向可用宽度要它（可用框的 vw 折成 vh），
     * 量不到时解析层回落 16:9。
     */
    const readOptions = () => resolveKnobs(ctx, {
        /*
         * 量 **root**（整个舞台）而不是 textHost（屏面）：大字报的横向预算写的是
         * 「舞台宽度的一个百分比」，要的是舞台宽高比。屏体现在铺满舞台，两者恰好相等。
         */
        viewportAspect: readViewportAspect(stage.textHost),
        // 周期要的环境量：只在字体到位 / 窗口缩放时才变，一次性跟着这份快照下发。
        stageMetrics: readBandStageMetrics(stage.textHost),
    });

    /*
     * 样式是**编译期**按权重抽的（要「相邻不重复」就只能逐行串着定），所以 program
     * 必须带着当前权重编一次；权重后来被拖动时由 paint 里的签名比对重编（见下）。
     */
    const compileProgram = () => {
        const knobs = readOptions();
        const song = ctx.song;
        return compileCineramaProgram(
            ctx.lines ?? [],
            `${song?.title ?? ''}|${song?.artist ?? ''}`,
            {
                title: song?.title ?? null,
                // 两条编译期轴各自一组权重：样式（排版本体）与排版（落点）。
                styleWeights: cineramaStyleWeights(knobs),
                layoutWeights: cineramaLayoutWeights(knobs),
            },
        );
    };
    let program = compileProgram();
    let documentKey = ctx.lyricDocumentKey ?? ctx.lines;
    let lastPaintTime = null;

    /*
     * Per-frame writes go through a last-value cache: the painter runs on
     * every motion tick, and re-assigning an identical string still costs a
     * style invalidation on an element this large.
     *
     * 包络写在**每一层自己的根节点**上，不再打在 stage.textHost 上：
     * 转场那一段里两层同时在屏上，各自要写各的（见 renderPlan / paint）。
     */
    const createEnvelopeWriter = (node) => {
        const last = new Map();
        return (property, value) => {
            if (last.get(property) === value) return;
            last.set(property, value);
            node.style[property] = value;
        };
    };

    /*
     * 转场包络写在哪一层：`envelope` 是**内容层**（不含跑马灯带），
     * 只有它该吃 opacity / transform（见 cineramaRender.buildCineramaLayer）。
     * 兜底层没有这一层，退回自己的根节点。
     */
    const envelopeRoot = (layer) => layer.envelope ?? layer.root;

    /*
     * 跑马灯带单独一套包络，**只写不透明度**。
     *
     * 带是屏级家具：整段转场里几何必须恒定（它不参与包络的 transform）。
     * 两层同时在屏上时，两份带上的字叠在同一圈上会互相穿插，所以交接
     * 只能按「退场方前半场淡出、进入方后半场淡入」——两个半场互斥，
     * 任何一帧只有一条带在屏上。见 cineramaTransition 的
     * resolveCineramaBandExitPresence / EnterPresence。
     */
    const bandWriter = (layer) => (layer.bands ? createEnvelopeWriter(layer.bands) : null);
    const applyBandOpacity = (writer, presence) => {
        if (!writer) return;
        writer('opacity', presence.toFixed(3));
    };

    // 帧形状只有转场层那一种，恒等帧与它同形状，所以这里不需要按来源分叉。
    const applyFrame = (set, frame) => {
        set('opacity', frame.opacity.toFixed(3));
        set('transform', `translate3d(${(frame.x * 100).toFixed(2)}%, ${(frame.y * 100).toFixed(2)}%, 0) scale(${frame.scale.toFixed(3)})`);
        set('filter', frame.blur > 0.01 ? `blur(${frame.blur.toFixed(2)}px)` : 'none');
        set('clipPath', frame.clip ?? 'none');
    };

    /*
     * 当前层根节点该显示哪一帧。形态只有转场那一套，所以这里只是把「行窗口的相位」
     * 翻成转场的 enter / exit 帧；恒等帧按定义不带任何形态。
     */
    const resolveLayerFrame = ({ plan, relayIn }, phase, progress) => {
        /*
         * 'pre'（时间早于本行起点）当前**不可达**——`findCineramaPlanAtTime` 只在
         * `time >= plan.startTime` 时返回这一行，而 `plan.startTime === window.startTime`。
         * 仍显式按「还没出现」处理：将来若给行加 lead-in（窗口起点早于行起点），
         * 落进恒等帧就是整屏满不透明地提前出现。
         */
        if (phase === 'pre') return { ...CINERAMA_IDLE_ANIMATION_FRAME, opacity: 0 };
        if (phase === 'exit') return resolveCineramaTransitionExitFrame(plan.transition, progress, plan.seed);
        if (phase !== 'enter') return CINERAMA_IDLE_ANIMATION_FRAME;
        // 接力（relayIn）的入场由丝带自己演，根包络必须保持恒等。
        return relayIn
            ? CINERAMA_IDLE_ANIMATION_FRAME
            : resolveCineramaTransitionEnterFrame(plan.transition, progress, plan.seed);
    };

    /*
     * 兜底层：建层失败时用最朴素的一行文字顶上。paint() 里抛异常会被时钟订阅链吞掉
     * 并断开订阅，表现是整屏冻住而不是「这一句没效果」，所以这里必须兜住。
     */
    const buildFallbackLayer = (plan) => {
        const root = document.createElement('div');
        root.style.cssText = [
            'position:absolute', 'inset:0', 'display:flex', 'align-items:center',
            'justify-content:center', 'text-align:center', 'white-space:pre-wrap',
            // 注意：这一层的 px 上界是**故意留着**的——它是不参与面板倍率的异常兜底
            // （`buildCineramaLayer` 抛错时的替补），只有这一处可以这样写。
            // 正式路径一律「只兜 px 下限」：见 TUNING.smallType 那条注释，
            // vh 旁边挂绝对 px 上界会在高屏上把倍率的顶部吃掉。
            'padding:0 8%', `color:${palette.screenText}`, 'font-size:clamp(20px, 11vh, 236px)',
        ].join(';');
        root.textContent = plan.line?.fullText || plan.line?.translation || plan.line?.romanization || '';
        return { root, update: () => root.textContent.trim() ? 1 : 0 };
    };

    /*
     * 两个槽位：**当前行**与**正在退场的上一行**。
     * 转场的那一段里两层同时在屏上（见 cineramaTransition），所以「整屏一个内容节点」
     * 不再成立——旧层要先留着当退出方，两层各写各的包络。
     */
    let renderedIndex = -1;
    let structureKey = '';
    let weightKey = cineramaStyleWeightSignature(readOptions());
    let current = null;
    // 逐帧失败只告警一次（换一行才重新允许），避免按帧刷屏。
    let paintFailed = false;
    let outgoing = null;
    let updateFailed = false;
    placeContent = (bounds) => {
        for (const slot of [outgoing, current]) {
            if (slot?.layer.contentViewport) placeReadingLayer(slot.layer.contentViewport, bounds);
        }
    };

    const disposeSlot = (slot) => {
        if (!slot) return;
        slot.layer.dispose?.();
        slot.layer.root.remove();
    };

    // Build the new slot before releasing the old one. Only a sequential
    // playback boundary may reuse an outgoing slot; a seek/rebuild is atomic.
    const renderPlan = (plan, timeSec, rebuild, continuous) => {
        const previous = current;
        const priorOutgoing = outgoing;
        const sequential = !rebuild && continuous && previous?.plan.index + 1 === plan.index;
        // Keep a normal dissolve even across instrumental gaps. Ribbon relay
        // stays limited to its original tightly adjacent pairs.
        const handoffRelay = sequential && isCineramaTransitionAdjacent(previous.plan, plan)
            && isCineramaRibbonRelayPair(previous.plan, plan);
        let handoff = sequential ? {
            plan: previous.plan,
            layer: previous.layer,
            set: previous.set,
            setBands: bandWriter(previous.layer),
            boundary: plan.startTime,
            duration: handoffRelay
                ? resolveCineramaRelayDuration(previous.plan, plan)
                : resolveCineramaTransitionDuration(previous.plan, plan),
            relay: handoffRelay,
            keepUpdating: cineramaOutgoingKeepsMoving(previous.layer),
        } : null;
        let layer;
        /*
         * relay 的两半相互独立，链中间的一行会同时拿到：
         *   - enter：这一行入场时的贴新编排。staged = 屏上真有一个正在退的
         *     上一行（正常播放跨过边界）；seek 直接落进这一行时不播，丝带全部就位。
         *     丝带定义本身（继承 + 贴新）与 staged 无关，永远按 plan.prevPlan 解算。
         *   - exit：这一行退给下一行时的撕走/让位划分（下一行也是紧邻的丝带才成立）。
         */
        const nextPlan = program.plans[plan.index + 1] ?? null;
        const relayEnter = plan.prevPlan && isCineramaRibbonRelayPair(plan.prevPlan, plan)
            ? {
                boundary: plan.startTime,
                duration: resolveCineramaRelayDuration(plan.prevPlan, plan),
                staged: Boolean(handoff?.relay) && handoff.plan === plan.prevPlan,
            }
            : null;
        const relayExit = nextPlan && isCineramaRibbonRelayPair(plan, nextPlan)
            ? {
                boundary: nextPlan.startTime,
                duration: resolveCineramaRelayDuration(plan, nextPlan),
                nextPlan,
            }
            : null;
        const relay = relayEnter || relayExit ? { enter: relayEnter, exit: relayExit } : null;
        try {
            // 层内 update 每帧都要读旋钮：走本帧快照，别再去量一次 clientWidth。
            const read=fullRibbon(plan)?fullOptionsForFrame:optionsForFrame;
            const rear = ctx.getSurface().target === 'rear';
            layer = buildCineramaLayer({ plan, palette, options:read(), getOptions:read, relay,
                getBandOptions: rear ? fullOptionsForFrame : read,
                contentBounds: rear && !fullRibbon(plan) ? contentBounds : null, retainTail: Boolean(nextPlan) });
        } catch (error) {
            console.warn('[cinerama] layer build failed, falling back to plain line', error);
            layer = buildFallbackLayer(plan);
        }
        // The first actual update needs an attached DOM for ribbon measurement.
        // Attach and prepare the candidate first; no empty teardown between them.
        let initialPresence = 0;
        try {
            appendLayer(layer, plan);
            initialPresence = layer.update(nextPlan ? Math.min(timeSec, plan.window.endTime) : timeSec);
        } catch (error) {
            layer.dispose?.();
            layer.root.remove();
            console.warn('[cinerama] initial layer update failed', error);
            layer = buildFallbackLayer(plan);
            appendLayer(layer, plan);
            initialPresence = layer.update(timeSec);
        }
        const candidate = {
            plan, layer,
            set: createEnvelopeWriter(envelopeRoot(layer)),
            setBands: bandWriter(layer),
            relayIn: Boolean(relayEnter?.staged),
            presented: false,
        };
        // Reflow/recolour/late lyric replacement has no outgoing transition
        // when the replacement can paint immediately. Otherwise keep an already
        // legible same-track image until the synchronous candidate develops one.
        const presentation = resolveCineramaPresentation(plan.window, timeSec, Boolean(nextPlan));
        const candidatePresence = initialPresence * resolveLayerFrame(candidate, presentation.phase, presentation.progress).opacity;
        if (rebuild && continuous && previous?.presented && candidatePresence < .18
            && (nextPlan || timeSec < plan.window.endTime)) {
            handoff = { plan: previous.plan, layer: previous.layer, set: previous.set,
                setBands: bandWriter(previous.layer), boundary: timeSec,
                duration: .14, relay: false, keepUpdating: false };
        }
        disposeSlot(priorOutgoing);
        if (!handoff) disposeSlot(previous);
        outgoing = handoff;
        current = candidate;
        renderedIndex = plan.index;
        // 换了一行就重新允许告警：否则第一次 update 失败之后，后面所有行的失败
        // 都静默过去，排障时只剩一条日志。
        updateFailed = false;
        paintFailed = false;
    };

    /*
     * 每帧只解析一次快照：readOptions 要量 clientWidth/clientHeight（强制同步布局），
     * 而层内 update 还会各自再读一次（带丝带的行一帧能读三四次，且夹在样式写入
     * 之间 = layout thrashing）。同一份里还带着周期要的环境量（根字号 / 视口 / 带盒宽），
     * 层内因此不必再读布局。这里按「帧计数」缓存，同一帧内所有人共用一份。
     */
    let frameOptions = null;
    let fullFrameOptions = null;
    const fullOptionsForFrame = () => {
        if(!fullFrameOptions)fullFrameOptions=resolveKnobs(ctx,{viewportAspect:readViewportAspect(fullRibbonHost),stageMetrics:readBandStageMetrics(fullRibbonHost)});
        return fullFrameOptions;
    };
    const optionsForFrame = () => {
        if (!frameOptions) frameOptions = readOptions();
        return frameOptions;
    };

    let lastTheme = ctx.getTheme();

    const paintFrame = (timeSec) => {
        // 时间不是有限值（NaN 来自未初始化的时钟 / 坏数据）时别动画面：
        // 下面的比较全是 false，最终会把两层都拆掉、整屏空白。
        if (!Number.isFinite(timeSec)) return;
        frameOptions = null;
        fullFrameOptions = null;
        /*
         * 换主题（亮 ↔ 暗）宿主不会重跑 mount（mount 的依赖只跟歌词走），
         * 而屏面、文字色都从主题派生——所以这里每帧比对一次
         * 主题对象，变了就重新解算、重刷屏面、并重建当前层。
         * 主题走 getter：mount 之后宿主不会再换一份快照。
         */
        const continuous = lastPaintTime !== null && timeSec >= lastPaintTime - .02
            && timeSec - lastPaintTime <= 1.25;
        lastPaintTime = timeSec;
        let rebuild = false;
        const nextDocument = ctx.lyricDocumentKey ?? ctx.lines;
        if (nextDocument !== documentKey) {
            documentKey = nextDocument;
            program = compileProgram();
            rebuild = true;
        }
        const theme = ctx.getTheme();
        if (theme !== lastTheme) {
            lastTheme = theme;
            palette = resolveCineramaPalette(theme, element);
            stage.applyPalette(palette);
            rebuild = true;
        }
        /*
         * 「背景类型」换了（用户在设置里切背景）与换主题同理：宿主重绘的是它自己那一层，
         * mount 不会因此重跑，所以这里也每帧比对。只翻屏面填充的开关，不重建舞台——
         * textHost 上挂着正在放的内容层，重建会把它们一起拆掉。
         */
        const nextHostBackground = Boolean(ctx.getSurface().hostBackground);
        if (nextHostBackground !== hostBackground) {
            hostBackground = nextHostBackground;
            stage.applyScreenFill(!hostBackground);
        }
        const options = optionsForFrame();
        /*
         * 样式权重变了要**重编 program**：每一行的样式都可能换，重建当前层只是把
         * 这一句重排一次，后面那些行拿到的还是旧权重抽出来的结论。
         * 权重签名之外其余结构旋钮不影响编译，所以只在这里比对权重。
         */
        const nextWeightKey = cineramaStyleWeightSignature(options);
        if (nextWeightKey !== weightKey) {
            weightKey = nextWeightKey;
            program = compileProgram();
            rebuild = true;
        }
        const key = cineramaStructureSignature(options);
        if (key !== structureKey) {
            structureKey = key;
            rebuild = true;
        }
        const plan = findCineramaPlanAtTime(program, timeSec);
        if (!plan) {
            if (renderedIndex !== -1) {
                disposeSlot(outgoing);
                outgoing = null;
                disposeSlot(current);
                current = null;
                renderedIndex = -1;
            }
            return;
        }
        if (rebuild || plan.index !== renderedIndex) renderPlan(plan, timeSec, rebuild, continuous);
        if (!current) return;

        const next = program.plans[current.plan.index + 1];
        // Keep the last complete pose during inter-line silence, including when
        // seeking into it or repainting a paused frame. A true final outro may
        // still fade to background, as can an intro with no preceding lyric.
        const { phase, progress, time: heldTime } = resolveCineramaPresentation(current.plan.window, timeSec, Boolean(next));
        const currentFrame = resolveLayerFrame(current, phase, progress);
        applyFrame(current.set, currentFrame);
        let presence = 0;
        try {
            presence = current.layer.update(heldTime) * currentFrame.opacity;
        } catch (error) {
            if (!updateFailed) {
                updateFailed = true;
                console.warn('[cinerama] layer update failed, falling back to plain line', error);
            }
            const previous = current;
            const layer = buildFallbackLayer(previous.plan);
            appendLayer(layer, previous.plan);
            current = { plan: previous.plan, layer, set: createEnvelopeWriter(envelopeRoot(layer)), setBands: bandWriter(layer) };
            applyFrame(current.set, currentFrame);
            presence = layer.update(heldTime) * currentFrame.opacity;
            disposeSlot(previous);
        }

        // Do not retire the outgoing image before the incoming content itself is
        // legible. Root opacity alone is not sufficient: Hero chunks and a ribbon
        // awaiting layout can remain fully transparent after the root enters.
        current.presented = Number.isFinite(presence) && presence >= .02;
        if (outgoing) {
            const elapsed = timeSec - outgoing.boundary;
            const handoff = resolveCineramaHandoff(elapsed, outgoing.duration, presence);
            if (!continuous || elapsed < 0 || handoff.complete || !next && timeSec >= current.plan.window.endTime) {
                disposeSlot(outgoing);
                outgoing = null;
            } else {
                const progress = handoff.progress;
                applyFrame(outgoing.set, outgoing.relay
                    ? CINERAMA_IDLE_ANIMATION_FRAME
                    : resolveCineramaTransitionExitFrame(outgoing.plan.transition, progress, outgoing.plan.seed));
                applyBandOpacity(outgoing.setBands, resolveCineramaBandExitPresence(progress));
                if (outgoing.relay || outgoing.keepUpdating) {
                    try {
                        // Prevent an internal relay from tearing away the last
                        // visible image before its replacement can be measured.
                        outgoing.layer.update(outgoing.relay && presence < .18 ? outgoing.boundary - .001 : timeSec);
                    } catch (error) {
                        console.warn('[cinerama] exit update failed; retaining last painted frame', error);
                    }
                }
            }
        }
        const bandEnterWindow = current.plan.prevPlan && outgoing?.plan === current.plan.prevPlan
            ? outgoing.duration : 0;
        let bandPresence = 1;
        if (phase === 'pre') bandPresence = 0;
        else if (bandEnterWindow > 0 && timeSec < current.plan.startTime + bandEnterWindow) {
            bandPresence = resolveCineramaBandEnterPresence((timeSec - current.plan.startTime) / bandEnterWindow);
        } else if (phase === 'exit') bandPresence = resolveCineramaBandExitPresence(progress);
        applyBandOpacity(current.setBands, bandPresence);

    };

    /*
     * 逐帧函数抛异常的代价是**订阅链断开**：时钟的订阅会整条掉线，表现是
     * 整屏冻住而不是「这一句没效果」（文件上面几处注释都在说这件事）。里面那些 try
     * 只管各自那一步的降级，所以这里再包一层兜住整帧——包括首次的那次 paint，
     * 它在订阅建立之前跑，抛了连 unsubscribe 都不存在。
     */
    const paint = (timeSec) => {
        try {
            paintFrame(timeSec);
        } catch (error) {
            /*
             * 只报第一次，换一行再允许报：整帧持续报错时按帧刷日志会把控制台淹掉，
             * 与上面 `updateFailed` 同一个口径（那里是每次 update 失败只报一次）。
             */
            if (!paintFailed) {
                paintFailed = true;
                console.warn('[cinerama] paint failed, keeping the frame loop alive', error);
            }
        }
    };

    /*
     * 卸载（换歌 / 切模式 / 关窗口）必须走「拆槽位」这条路：层里的 ResizeObserver
     * 只有 `layer.dispose()` 断得开（丝带 / 四边环 / 双带各一个，
     * 见 cineramaRender），而 `stage.dispose()` 只是把根节点摘掉——那些观察器会继续
     * 强引用着已脱离文档的整棵子树。
     */
    const disposeLayers = () => {
        disposeSlot(outgoing);
        outgoing = null;
        disposeSlot(current);
        current = null;
        renderedIndex = -1;
    };

    // Static preview and reduced-motion hosts still receive lyric/document
    // updates, but StageRuntime never schedules an idle playback loop for them.
    const paintForContext = (timeSec) => {
        if (ctx.staticMode) {
            const index = ctx.staticLineIndex ?? 0;
            const plan = program.plans[index] ?? program.plans[0];
            const line = ctx.lines?.[index];
            const start = Number.isFinite(line?.startTime) ? line.startTime : plan?.window.startTime;
            paint(Number.isFinite(start) ? start + .25 : 0);
        } else paint(timeSec);
    };
    paintForContext(ctx.lyricTime.get());
    const offTime = ctx.onLyricTime(paintForContext);
    const offChanges = ctx.onChange(() => paintForContext(ctx.lyricTime.get()));

    return () => {
        offTime();
        offChanges();
        disposeLayers();
        offReading();
        stage.dispose();
    };
};

export default function activate(folium) {
    folium.registries.visualizers.register({
        id: 'cinerama-screen',
        label: { 'zh-CN': '巨幕', en: 'Cinerama' },
        order: 430,
        settings: CINERAMA_SETTINGS_SCHEMA,
        mount: (container, ctx) => mountCinerama(container, ctx),
    });
}
