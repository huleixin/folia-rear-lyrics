package io.github.huleixin.tingyu;

import android.app.Activity;
import android.graphics.Color;
import android.os.Build;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsAnimationCompat;
import java.util.List;
import java.util.HashSet;
import java.util.Set;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSObject;

// android/app/src/main/java/top/izuna/foliamajor/MainSystemBars.java
/** Main-phone policy only. RearLyricsActivity keeps its independent immersive display window. */
final class MainSystemBars {
    private MainSystemBars() {}
    private static Insets latestSafe = Insets.NONE;
    private static float density = 1f;
    private static volatile boolean systemBarsVisible = true;
    private static boolean stageVisible;

    /**
     * Decides whether {@code android.R.id.content} resizes for the IME (legacy WebView-only routes)
     * or stays full-screen so Compose passes {@code WindowInsets.ime} directly to the active leaf
     * {@code imePadding()} without resizing WebView or recomposing the scene root on every frame.
     */
    static final class ImeDispatchPolicy {
        private final Set<Object> activeAnimations = new HashSet<>();
        private int currentParentPaddingBottom;
        private int settledImeBottom;

        void onPrepare(Object animationToken) {
            if (animationToken != null) activeAnimations.add(animationToken);
        }

        boolean isAnimating() {
            return !activeAnimations.isEmpty();
        }

        boolean hasAnimation(Object animationToken) {
            return animationToken != null && activeAnimations.contains(animationToken);
        }

        int getCurrentParentPaddingBottom() {
            return currentParentPaddingBottom;
        }

        int getSettledImeBottom() {
            return settledImeBottom;
        }

        int onApplyWindowInsets(int targetImeBottom, boolean parentHandlesIme) {
            settledImeBottom = Math.max(0, targetImeBottom);
            if (!parentHandlesIme) {
                currentParentPaddingBottom = 0;
                return 0;
            }
            if (!activeAnimations.isEmpty()) {
                return currentParentPaddingBottom;
            }
            currentParentPaddingBottom = settledImeBottom;
            return currentParentPaddingBottom;
        }

        int onProgress(int animatedImeBottom, boolean parentHandlesIme) {
            if (!parentHandlesIme) {
                currentParentPaddingBottom = 0;
                return 0;
            }
            currentParentPaddingBottom = Math.max(0, animatedImeBottom);
            return currentParentPaddingBottom;
        }

        int onEnd(Object animationToken, Integer rootSettledImeBottom, boolean parentHandlesIme) {
            activeAnimations.remove(animationToken);
            if (rootSettledImeBottom != null) {
                settledImeBottom = Math.max(0, rootSettledImeBottom);
            }
            if (!parentHandlesIme) {
                currentParentPaddingBottom = 0;
                return 0;
            }
            if (activeAnimations.isEmpty()) {
                currentParentPaddingBottom = settledImeBottom;
            }
            return currentParentPaddingBottom;
        }

        static int consumeMask(int safeTypes, int imeType, boolean parentHandlesIme) {
            return parentHandlesIme ? (safeTypes | imeType) : safeTypes;
        }
    }

    private static void applyParentImeState(
        Activity activity,
        View view,
        int paddingBottomPx,
        int settledImeBottomPx,
        boolean parentHandlesIme
    ) {
        int clampedPadding = parentHandlesIme ? Math.max(0, paddingBottomPx) : 0;
        float currentDensity = view.getResources().getDisplayMetrics().density;
        density = currentDensity > 0f ? currentDensity : density;
        io.github.huleixin.tingyu.chrome.ComposeChromeHost shell = ((MainActivity) activity).getNativeShell();
        if (shell != null) {
            shell.setImeVisible(settledImeBottomPx > 0);
            shell.setImeInset(parentHandlesIme ? (clampedPadding / density) : 0f);
        }
        if (view.getPaddingBottom() != clampedPadding) view.setPadding(0, 0, 0, clampedPadding);
    }

    static void setStageVisible(Activity activity, boolean visible) {
        if (stageVisible == visible) return;
        stageVisible = visible;
        if (!visible) systemBarsVisible = true;
        applyVisibility(activity);
    }

    static JSObject getInsets() {
        JSObject result = new JSObject();
        result.put("top", latestSafe.top / density);
        result.put("bottom", latestSafe.bottom / density);
        result.put("left", latestSafe.left / density);
        result.put("right", latestSafe.right / density);
        return result;
    }

    static void setVisible(Activity activity, boolean visible) {
        if (!(activity instanceof MainActivity)) return;
        systemBarsVisible = visible || !stageVisible;
        applyVisibility(activity);
    }

    private static void applyVisibility(Activity activity) {
        Window window = activity.getWindow();
        if (window == null) return;
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
        if (systemBarsVisible) {
            controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_DEFAULT);
            controller.show(WindowInsetsCompat.Type.systemBars());
        } else {
            controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            controller.hide(WindowInsetsCompat.Type.systemBars());
        }
    }

    @SuppressWarnings("deprecation")
    static boolean apply(Activity activity) {
        if (!(activity instanceof MainActivity)) return false;
        Window window = activity.getWindow();
        View decor = window.getDecorView();
        // Android 15+ enforces edge-to-edge for targetSdk 35+, but older versions still need
        // the window to opt in. This also clears the legacy translucent-bar flags and keeps
        // the status / navigation bars transparent on every supported API.
        WindowCompat.enableEdgeToEdge(window);
        WindowCompat.setDecorFitsSystemWindows(window, false);
        window.clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN
            | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS
            | WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS
            | WindowManager.LayoutParams.FLAG_TRANSLUCENT_NAVIGATION);
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setNavigationBarContrastEnforced(false);
            window.setStatusBarContrastEnforced(false);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams attributes = window.getAttributes();
            attributes.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(attributes);
        }
        decor.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        // Keep edge-to-edge system areas backed by the same full-bleed WebView surface.
        // A fixed native tint creates visible bands over page gradients and stage backdrops.
        // 但「首帧之前」decor 透明 = 合成器清成黑色（录屏 68736 的纯黑卡片）：这段时间交给
        // BootSurfaceTint 用页面底色顶着，Compose 首帧一出来就交还透明。
        io.github.huleixin.tingyu.chrome.BootSurfaceTint.applyDecor(activity, decor);
        // Capacitor's SystemBars automatic decor padding is disabled in capacitor.config.json.
        // Clear a previous layout pass before the single content listener reserves keyboard space.
        decor.setPadding(0, 0, 0, 0);
        io.github.huleixin.tingyu.chrome.InterfaceAppearance.applyBars(activity);
        applyVisibility(activity);
        View content = activity.findViewById(android.R.id.content);
        if (content != null) {
            final ImeDispatchPolicy imePolicy = new ImeDispatchPolicy();
            // Background is full bleed; JS reserves a safe inner content rectangle exactly once.
            ViewCompat.setOnApplyWindowInsetsListener(content, (view, insets) -> {
                int safeTypes = WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout();
                // A transient system-bar reveal must not resize the lyric renderer.
                Insets safe = insets.getInsetsIgnoringVisibility(safeTypes);
                float nextDensity = view.getResources().getDisplayMetrics().density;
                if (!safe.equals(latestSafe) || density != nextDensity) {
                    latestSafe = safe;
                    density = nextDensity;
                    FoliaNativePlugin.emitMainWindowInsets(getInsets());
                }
                io.github.huleixin.tingyu.chrome.ComposeChromeHost shell = ((MainActivity) activity).getNativeShell();
                if (shell != null) shell.setSafeInsets(safe.top / nextDensity, safe.bottom / nextDensity);
                boolean parentHandlesIme = shell == null || shell.usesParentImePadding();
                int keyboard = insets.isVisible(WindowInsetsCompat.Type.ime()) ? insets.getInsets(WindowInsetsCompat.Type.ime()).bottom : 0;
                int padding = imePolicy.onApplyWindowInsets(keyboard, parentHandlesIme);
                applyParentImeState(activity, view, padding, keyboard, parentHandlesIme);
                int consumeMask = ImeDispatchPolicy.consumeMask(safeTypes, WindowInsetsCompat.Type.ime(), parentHandlesIme);
                return new WindowInsetsCompat.Builder(insets).setInsets(consumeMask, Insets.NONE).build();
            });
            ViewCompat.setWindowInsetsAnimationCallback(content,
                new WindowInsetsAnimationCompat.Callback(WindowInsetsAnimationCompat.Callback.DISPATCH_MODE_CONTINUE_ON_SUBTREE) {
                    @Override public void onPrepare(WindowInsetsAnimationCompat animation) {
                        if ((animation.getTypeMask() & WindowInsetsCompat.Type.ime()) == 0) return;
                        imePolicy.onPrepare(animation);
                        io.github.huleixin.tingyu.chrome.ComposeChromeHost shell = ((MainActivity) activity).getNativeShell();
                        if (shell != null) shell.setImeAnimationRunning(true);
                    }
                    @Override public WindowInsetsCompat onProgress(WindowInsetsCompat insets, List<WindowInsetsAnimationCompat> running) {
                        io.github.huleixin.tingyu.chrome.ComposeChromeHost shell = ((MainActivity) activity).getNativeShell();
                        boolean parentHandlesIme = shell == null || shell.usesParentImePadding();
                        if (parentHandlesIme) {
                            boolean hasRunningIme = false;
                            for (int i = 0; i < running.size(); i++) {
                                if ((running.get(i).getTypeMask() & WindowInsetsCompat.Type.ime()) != 0) {
                                    hasRunningIme = true;
                                    break;
                                }
                            }
                            if (hasRunningIme || imePolicy.isAnimating()) {
                                int animatedBottom = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom;
                                int nextPadding = imePolicy.onProgress(animatedBottom, true);
                                applyParentImeState(activity, content, nextPadding, imePolicy.getSettledImeBottom(), true);
                            }
                        }
                        int safeTypes = WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout();
                        int consumeMask = ImeDispatchPolicy.consumeMask(safeTypes, WindowInsetsCompat.Type.ime(), parentHandlesIme);
                        return new WindowInsetsCompat.Builder(insets).setInsets(consumeMask, Insets.NONE).build();
                    }
                    @Override public void onEnd(WindowInsetsAnimationCompat animation) {
                        if (!imePolicy.hasAnimation(animation)) return;
                        io.github.huleixin.tingyu.chrome.ComposeChromeHost shell = ((MainActivity) activity).getNativeShell();
                        boolean parentHandlesIme = shell == null || shell.usesParentImePadding();
                        WindowInsetsCompat root = ViewCompat.getRootWindowInsets(content);
                        Integer rootSettled = root != null
                            ? (root.isVisible(WindowInsetsCompat.Type.ime()) ? root.getInsets(WindowInsetsCompat.Type.ime()).bottom : 0)
                            : null;
                        int settled = imePolicy.onEnd(animation, rootSettled, parentHandlesIme);
                        if (!imePolicy.isAnimating()) {
                            applyParentImeState(activity, content, settled, imePolicy.getSettledImeBottom(), parentHandlesIme);
                        }
                        if (shell != null) shell.setImeAnimationRunning(imePolicy.isAnimating());
                    }
                });
            ViewCompat.requestApplyInsets(content);
        }
        return true;
    }
}
