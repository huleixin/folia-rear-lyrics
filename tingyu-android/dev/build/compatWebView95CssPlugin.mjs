import postcss from 'postcss';

// dev/build/compatWebView95CssPlugin.mjs
// Android 12 head units (e.g. BYD DiLink 5.0) can still ship WebView Chromium 95.
// Tailwind v4 emits `@layer` blocks (Chromium 99+) and `dvh`/`translate:`/`scale:` rules
// (Chromium 104-108+), causing WebView 95 to discard entire utility stylesheets.
// This Capacitor-only post-build transform unwraps `@layer` in cascade order and emits
// safe pre-declarations / `@supports` fallbacks so layout and lyric stages render intact.

const DVH_UNIT_RE = /(-?\d*\.?\d+)dvh\b/gi;
const TW_TRANSLATE_DECL_RE = /^var\(--tw-translate-x\)\s+var\(--tw-translate-y\)$/;
const TW_SCALE_DECL_RE = /^var\(--tw-scale-x\)\s+var\(--tw-scale-y\)$/;

const unwrapLayerRules = (root) => {
    root.walkAtRules('layer', (atRule) => {
        if (!atRule.nodes || atRule.nodes.length === 0) {
            atRule.remove();
            return;
        }
        unwrapLayerRules(atRule);
        atRule.replaceWith(...atRule.nodes);
    });
};

const addDvhAndTransformFallbacks = (root) => {
    const translateRules = [];
    const scaleRules = [];

    root.walkRules((rule) => {
        let hasTransform = false;
        let translateDecl = null;
        let scaleDecl = null;
        const propsSeen = new Set();

        for (const node of [...rule.nodes]) {
            if (node.type !== 'decl') continue;
            propsSeen.add(node.prop);
            if (node.prop === 'transform') hasTransform = true;
            if (node.prop === 'translate' && TW_TRANSLATE_DECL_RE.test(node.value.trim())) {
                translateDecl = node;
            }
            if (node.prop === 'scale' && TW_SCALE_DECL_RE.test(node.value.trim())) {
                scaleDecl = node;
            }
            if (DVH_UNIT_RE.test(node.value)) {
                DVH_UNIT_RE.lastIndex = 0;
                const fallbackValue = node.value.replace(DVH_UNIT_RE, '$1vh');
                const alreadyHasFallback = rule.some(
                    (sibling) => sibling !== node && sibling.type === 'decl' && sibling.prop === node.prop && sibling.value === fallbackValue,
                );
                if (!alreadyHasFallback) {
                    node.cloneBefore({ value: fallbackValue });
                }
            }
        }

        if (!hasTransform && translateDecl && rule.parent?.type === 'root') {
            translateRules.push(rule.selector);
        }
        if (!hasTransform && scaleDecl && rule.parent?.type === 'root') {
            scaleRules.push(rule.selector);
        }
    });

    if (translateRules.length > 0) {
        const supports = postcss.atRule({ name: 'supports', params: 'not (translate: 0)' });
        for (const selector of translateRules) {
            supports.append(
                postcss.rule({ selector }).append(
                    postcss.decl({ prop: 'transform', value: 'translate(var(--tw-translate-x, 0), var(--tw-translate-y, 0))' }),
                ),
            );
        }
        root.append(supports);
    }

    if (scaleRules.length > 0) {
        const supports = postcss.atRule({ name: 'supports', params: 'not (scale: 1)' });
        for (const selector of scaleRules) {
            supports.append(
                postcss.rule({ selector }).append(
                    postcss.decl({ prop: 'transform', value: 'scale(var(--tw-scale-x, 1), var(--tw-scale-y, 1))' }),
                ),
            );
        }
        root.append(supports);
    }
};

export function transformCssForWebView95(css) {
    const root = postcss.parse(css);
    unwrapLayerRules(root);
    addDvhAndTransformFallbacks(root);
    return root.toString();
}

export function compatWebView95CssPlugin() {
    return {
        name: 'tingyu-compat-webview95-css',
        enforce: 'post',
        apply: 'build',
        generateBundle(_options, bundle) {
            for (const asset of Object.values(bundle)) {
                if (asset.type !== 'asset' || !asset.fileName.endsWith('.css')) continue;
                const source = typeof asset.source === 'string'
                    ? asset.source
                    : Buffer.from(asset.source).toString('utf8');
                asset.source = transformCssForWebView95(source);
            }
        },
    };
}
