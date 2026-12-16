package io.github.huleixin.tingyu;

import android.view.WindowManager;
import java.lang.reflect.Field;

/**
 * 主屏窗口刷新率策略：舞台限帧仅作用于舞台自身渲染调度，不再申请锁定整个主窗口或 WebView 刷新率。
 * 启动/桥接调用只清理历史版本可能遗留的窗口刷新率覆盖字段，不修改刘海屏、屏幕常亮或方向等其他显示策略。
 */
final class DisplayFrameRateBridgePolicy {
    static final float CLEARED_FPS = 0f;

    private static final String[] REFRESH_RATE_BOUND_FIELDS = {
        "preferredMinDisplayRefreshRate",
        "preferredMaxDisplayRefreshRate",
    };

    static final class ClearOutcome {
        final boolean windowChanged;
        final float windowPreferred;
        final float windowMin;
        final float windowMax;
        final int windowModeId;

        ClearOutcome(
            boolean windowChanged,
            float windowPreferred,
            float windowMin,
            float windowMax,
            int windowModeId
        ) {
            this.windowChanged = windowChanged;
            this.windowPreferred = windowPreferred;
            this.windowMin = windowMin;
            this.windowMax = windowMax;
            this.windowModeId = windowModeId;
        }
    }

    private DisplayFrameRateBridgePolicy() {
    }

    /** Regardless of legacy positive caps (e.g. 30/60/120), main-window lock stays cleared (0f). */
    static float effectiveWindowRefreshRate(Integer requestedFps) {
        return CLEARED_FPS;
    }

    static boolean shouldClearViewRequestedFrameRate(float currentRequestedFrameRate) {
        return currentRequestedFrameRate != 0f;
    }

    static ClearOutcome clearLegacyWindowRefreshRate(WindowManager.LayoutParams attributes) {
        if (attributes == null) {
            return new ClearOutcome(false, 0f, 0f, 0f, 0);
        }
        boolean changed = false;
        if (attributes.preferredRefreshRate != 0f) {
            attributes.preferredRefreshRate = 0f;
            changed = true;
        }
        for (String name : REFRESH_RATE_BOUND_FIELDS) {
            if (clearFloatFieldIfNonZero(attributes, name)) {
                changed = true;
            }
        }
        if (attributes.preferredDisplayModeId != 0) {
            attributes.preferredDisplayModeId = 0;
            changed = true;
        }
        return new ClearOutcome(
            changed,
            attributes.preferredRefreshRate,
            readFloatField(attributes, "preferredMinDisplayRefreshRate"),
            readFloatField(attributes, "preferredMaxDisplayRefreshRate"),
            attributes.preferredDisplayModeId
        );
    }

    static float readFloatField(Object target, String fieldName) {
        if (target == null) return 0f;
        try {
            Field field = findField(target.getClass(), fieldName);
            if (field == null) return 0f;
            field.setAccessible(true);
            return field.getFloat(target);
        } catch (Throwable ignored) {
            return 0f;
        }
    }

    static boolean clearFloatFieldIfNonZero(Object target, String fieldName) {
        if (target == null) return false;
        try {
            Field field = findField(target.getClass(), fieldName);
            if (field == null) return false;
            field.setAccessible(true);
            if (field.getFloat(target) != 0f) {
                field.setFloat(target, 0f);
                return true;
            }
        } catch (Throwable ignored) {
        }
        return false;
    }

    private static Field findField(Class<?> type, String fieldName) {
        Class<?> current = type;
        while (current != null && current != Object.class) {
            try {
                return current.getDeclaredField(fieldName);
            } catch (NoSuchFieldException ignored) {
                current = current.getSuperclass();
            }
        }
        return null;
    }
}
