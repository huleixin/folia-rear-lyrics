package io.github.huleixin.tingyu;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import io.github.huleixin.tingyu.chrome.InterfaceAppearance;

/**
 * 统一的安全区内嵌网页登录/授权容器：
 * 1. 从 Window decorView 读取系统栏、刘海/挖孔与 IME 安全区域，结合父容器已吸收的键盘高度避免重复留白；
 * 2. 提供始终可见的顶部导航栏（返回/标题/刷新/关闭），物理隔离网页内容与状态栏/底部手势区；
 * 3. 在展示时统一接管状态栏与导航栏图标深浅色，关闭时交还给主界面主题。
 */
public final class AuthWebViewContainer extends FrameLayout {

    public static final class ComputedInsets {
        public final int top;
        public final int bottom;
        public final int left;
        public final int right;

        public ComputedInsets(int top, int bottom, int left, int right) {
            this.top = top;
            this.bottom = bottom;
            this.left = left;
            this.right = right;
        }
    }

    /**
     * 计算最终安全区域：
     * 主屏 content 监听器（MainSystemBars）在键盘弹出时会设置 paddingBottom = keyboard，
     * 因此底部安全区仅保留未被父容器抵消的系统栏高度，避免键盘上方与手势条出现双倍留白。
     */
    public static ComputedInsets computeInsets(
        int safeTop,
        int safeBottom,
        int safeLeft,
        int safeRight,
        int imeBottom,
        int parentPaddingBottom
    ) {
        int resolvedTop = Math.max(0, safeTop);
        int resolvedLeft = Math.max(0, safeLeft);
        int resolvedRight = Math.max(0, safeRight);
        int targetBottom = Math.max(Math.max(0, safeBottom), Math.max(0, imeBottom));
        int resolvedBottom = Math.max(0, targetBottom - Math.max(0, parentPaddingBottom));
        return new ComputedInsets(resolvedTop, resolvedBottom, resolvedLeft, resolvedRight);
    }

    private static final int BAR_BG = 0xFFF8F9FB;
    private static final int DIVIDER_COLOR = 0xFFE5E7EB;
    private static final int INK_PRIMARY = 0xFF111827;
    private static final int INK_MUTED = 0xFF6B7280;

    private final Activity activity;
    private final LinearLayout columnLayout;
    private final LinearLayout headerWrapper;
    private final FrameLayout webViewSlot;
    private final View bottomSpacer;
    private final TextView titleView;
    private final TextView subtitleView;
    private final TextView backButton;
    private final TextView refreshButton;
    private final TextView closeButton;
    private boolean overlayVisible;

    public AuthWebViewContainer(
        Activity activity,
        String title,
        String subtitle,
        Runnable onBackPressed,
        Runnable onRefreshPressed,
        Runnable onClosePressed
    ) {
        super(activity);
        this.activity = activity;
        setBackgroundColor(BAR_BG);
        setClickable(true);
        setFocusable(true);
        setFocusableInTouchMode(true);

        columnLayout = new LinearLayout(activity);
        columnLayout.setOrientation(LinearLayout.VERTICAL);
        columnLayout.setBackgroundColor(BAR_BG);
        addView(columnLayout, new LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));

        headerWrapper = new LinearLayout(activity);
        headerWrapper.setOrientation(LinearLayout.VERTICAL);
        headerWrapper.setBackgroundColor(BAR_BG);

        LinearLayout toolbar = new LinearLayout(activity);
        toolbar.setOrientation(LinearLayout.HORIZONTAL);
        toolbar.setGravity(Gravity.CENTER_VERTICAL);
        toolbar.setPadding(dp(8), 0, dp(12), 0);

        backButton = createActionButton("←", dp(44), dp(48), 18f, INK_PRIMARY, "返回");
        backButton.setOnClickListener(v -> { if (onBackPressed != null) onBackPressed.run(); });
        toolbar.addView(backButton);

        LinearLayout titleCol = new LinearLayout(activity);
        titleCol.setOrientation(LinearLayout.VERTICAL);
        titleCol.setPadding(dp(4), 0, dp(8), 0);
        LinearLayout.LayoutParams titleColParams = new LinearLayout.LayoutParams(
            0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f
        );
        titleView = new TextView(activity);
        titleView.setText(title == null ? "" : title);
        titleView.setTextColor(INK_PRIMARY);
        titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15.5f);
        titleView.getPaint().setFakeBoldText(true);
        titleView.setSingleLine(true);
        titleView.setEllipsize(TextUtils.TruncateAt.END);
        titleCol.addView(titleView);

        subtitleView = new TextView(activity);
        subtitleView.setText(subtitle == null ? "" : subtitle);
        subtitleView.setTextColor(INK_MUTED);
        subtitleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f);
        subtitleView.setSingleLine(true);
        subtitleView.setEllipsize(TextUtils.TruncateAt.END);
        subtitleView.setVisibility(subtitle == null || subtitle.isEmpty() ? GONE : VISIBLE);
        titleCol.addView(subtitleView);
        toolbar.addView(titleCol, titleColParams);

        refreshButton = createActionButton("↻", dp(40), dp(44), 18f, INK_MUTED, "刷新");
        refreshButton.setOnClickListener(v -> { if (onRefreshPressed != null) onRefreshPressed.run(); });
        toolbar.addView(refreshButton);

        closeButton = new TextView(activity);
        closeButton.setText("关闭");
        closeButton.setTextColor(Color.WHITE);
        closeButton.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f);
        closeButton.getPaint().setFakeBoldText(true);
        closeButton.setGravity(Gravity.CENTER);
        closeButton.setContentDescription("关闭");
        GradientDrawable closeBg = new GradientDrawable();
        closeBg.setColor(INK_PRIMARY);
        closeBg.setCornerRadius(dp(16));
        closeButton.setBackground(closeBg);
        closeButton.setPadding(dp(14), 0, dp(14), 0);
        LinearLayout.LayoutParams closeParams = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, dp(32)
        );
        closeParams.leftMargin = dp(4);
        closeButton.setMinimumWidth(dp(56));
        closeButton.setOnClickListener(v -> { if (onClosePressed != null) onClosePressed.run(); });
        toolbar.addView(closeButton, closeParams);

        headerWrapper.addView(toolbar, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, dp(52)
        ));

        View topDivider = new View(activity);
        topDivider.setBackgroundColor(DIVIDER_COLOR);
        headerWrapper.addView(topDivider, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, Math.max(1, dp(1) / 2)
        ));

        columnLayout.addView(headerWrapper, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT
        ));

        webViewSlot = new FrameLayout(activity);
        webViewSlot.setBackgroundColor(Color.WHITE);
        columnLayout.addView(webViewSlot, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f
        ));

        View bottomDivider = new View(activity);
        bottomDivider.setBackgroundColor(DIVIDER_COLOR);
        columnLayout.addView(bottomDivider, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, Math.max(1, dp(1) / 2)
        ));

        bottomSpacer = new View(activity);
        bottomSpacer.setBackgroundColor(BAR_BG);
        columnLayout.addView(bottomSpacer, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, 0
        ));

        // MainSystemBars 在 android.R.id.content 消费了 WindowInsets，这里同时监听 layout 变化并直接从 decorView 读取根 Insets。
        View.OnLayoutChangeListener layoutListener = (v, left, top, right, bottom, oldL, oldT, oldR, oldB) -> applyInsets();
        addOnLayoutChangeListener(layoutListener);
        ViewCompat.setOnApplyWindowInsetsListener(this, (v, insets) -> {
            applyInsetsFrom(insets);
            return insets;
        });

        setVisibleMode(false);
    }

    private TextView createActionButton(String symbol, int widthPx, int heightPx, float sp, int color, String desc) {
        TextView btn = new TextView(activity);
        btn.setText(symbol);
        btn.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        btn.setTextColor(color);
        btn.setGravity(Gravity.CENTER);
        btn.setContentDescription(desc);
        btn.setLayoutParams(new LinearLayout.LayoutParams(widthPx, heightPx));
        return btn;
    }

    public void attachWebView(WebView webView) {
        if (webView == null) return;
        ViewGroup parent = (ViewGroup) webView.getParent();
        if (parent != null && parent != webViewSlot) {
            parent.removeView(webView);
        }
        if (webView.getParent() == null) {
            webViewSlot.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            ));
        }
    }

    public void setHeaderSubtitle(String subtitle) {
        if (subtitleView == null) return;
        String text = subtitle == null ? "" : subtitle;
        subtitleView.setText(text);
        subtitleView.setVisibility(text.isEmpty() ? GONE : VISIBLE);
    }

    public boolean isOverlayVisible() {
        return overlayVisible;
    }

    public void setVisibleMode(boolean visible) {
        overlayVisible = visible;
        if (visible) {
            setAlpha(1f);
            setLayoutParams(new LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            ));
            setVisibility(VISIBLE);
            headerWrapper.setVisibility(VISIBLE);
            bottomSpacer.setVisibility(VISIBLE);
            bringToFront();
            requestFocus();
            applyInsets();
            syncSystemBars(true);
        } else {
            setAlpha(0.01f);
            setLayoutParams(new LayoutParams(1, 1));
            headerWrapper.setVisibility(GONE);
            bottomSpacer.setVisibility(GONE);
            syncSystemBars(false);
        }
    }

    public void applyInsets() {
        Window window = activity.getWindow();
        if (window == null) return;
        WindowInsetsCompat rootInsets = ViewCompat.getRootWindowInsets(window.getDecorView());
        if (rootInsets != null) {
            applyInsetsFrom(rootInsets);
        }
    }

    private void applyInsetsFrom(WindowInsetsCompat sourceInsets) {
        if (!overlayVisible || sourceInsets == null) return;
        int safeTypes = WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout();
        Insets safe = sourceInsets.getInsetsIgnoringVisibility(safeTypes);
        Insets tappable = sourceInsets.getInsetsIgnoringVisibility(WindowInsetsCompat.Type.tappableElement());
        Insets ime = sourceInsets.isVisible(WindowInsetsCompat.Type.ime())
            ? sourceInsets.getInsets(WindowInsetsCompat.Type.ime())
            : Insets.NONE;
        View parent = getParent() instanceof View ? (View) getParent() : null;
        int parentBottom = parent != null ? parent.getPaddingBottom() : 0;
        ComputedInsets resolved = computeInsets(
            safe.top,
            Math.max(safe.bottom, tappable.bottom),
            safe.left,
            safe.right,
            ime.bottom,
            parentBottom
        );

        if (headerWrapper.getPaddingTop() != resolved.top) {
            headerWrapper.setPadding(0, resolved.top, 0, 0);
        }
        if (columnLayout.getPaddingLeft() != resolved.left || columnLayout.getPaddingRight() != resolved.right) {
            columnLayout.setPadding(resolved.left, 0, resolved.right, 0);
        }
        ViewGroup.LayoutParams lp = bottomSpacer.getLayoutParams();
        if (lp != null && lp.height != resolved.bottom) {
            lp.height = resolved.bottom;
            bottomSpacer.setLayoutParams(lp);
        }
    }

    private void syncSystemBars(boolean showingAuthOverlay) {
        Window window = activity.getWindow();
        if (window == null) return;
        if (showingAuthOverlay) {
            WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
            if (controller != null) {
                controller.setAppearanceLightStatusBars(true);
                controller.setAppearanceLightNavigationBars(true);
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                window.setNavigationBarContrastEnforced(false);
            }
        } else {
            InterfaceAppearance.applyBars(activity);
        }
    }

    private int dp(int value) {
        float density = activity.getResources().getDisplayMetrics().density;
        return Math.round(value * density);
    }
}
