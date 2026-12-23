import React, { useRef } from 'react';

// src/components/shared/SafeRangeInput.tsx
// Accessible native range slider for settings panels:
// - Yields vertical touch swipes to scrollable containers (touch-action: pan-y + horizontal intent gate)
// - Ignores plain track taps on touch screens to prevent accidental parameter jumps
// - Preserves standard pointer dragging on desktop mouse and keyboard arrow accessibility
// - Calls onCommit only after interaction finishes so rapid drags never pile up expensive persistence

const TOUCH_DRAG_ARM_PX = 12;

export type SafeRangeInputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange'> & {
    value: number;
    min: number;
    max: number;
    step?: number;
    onValueChange: (value: number) => void;
    onCommit?: () => void;
    valueText?: string;
};

export const SafeRangeInput: React.FC<SafeRangeInputProps> = ({
    value,
    min,
    max,
    step,
    disabled = false,
    className = '',
    style,
    valueText,
    onValueChange,
    onCommit,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onBlur,
    onKeyUp,
    ...rest
}) => {
    const touchDragRef = useRef<{
        pointerId: number;
        startX: number;
        startY: number;
        startValue: number;
        armed: boolean;
    } | null>(null);
    const dirtyRef = useRef(false);

    const flushCommit = () => {
        if (!dirtyRef.current) return;
        dirtyRef.current = false;
        onCommit?.();
    };

    const handlePointerDown = (event: React.PointerEvent<HTMLInputElement>) => {
        onPointerDown?.(event);
        if (disabled || event.pointerType !== 'touch') {
            touchDragRef.current = null;
            return;
        }
        touchDragRef.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            startValue: value,
            armed: false,
        };
    };

    const handlePointerMove = (event: React.PointerEvent<HTMLInputElement>) => {
        onPointerMove?.(event);
        const drag = touchDragRef.current;
        if (!drag || drag.pointerId !== event.pointerId || drag.armed) return;
        const dx = Math.abs(event.clientX - drag.startX);
        const dy = Math.abs(event.clientY - drag.startY);
        if (dx >= TOUCH_DRAG_ARM_PX && dx > dy * 1.2) {
            drag.armed = true;
        }
    };

    const endTouch = (event: React.PointerEvent<HTMLInputElement>, cb?: React.PointerEventHandler<HTMLInputElement>) => {
        cb?.(event);
        const drag = touchDragRef.current;
        touchDragRef.current = null;
        if (!drag || drag.armed) {
            flushCommit();
        } else {
            dirtyRef.current = false;
        }
    };

    const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const drag = touchDragRef.current;
        if (drag && !drag.armed) {
            // Suppress accidental touch-tap or scroll-start jump before horizontal intent is confirmed.
            event.currentTarget.value = String(drag.startValue);
            return;
        }
        const next = Number(event.currentTarget.value);
        if (!Number.isFinite(next)) return;
        dirtyRef.current = true;
        onValueChange(next);
    };

    const accentOverride = style?.accentColor ?? style?.color;
    const progressStyle: React.CSSProperties = {
        ['--ty-range-min' as string]: min,
        ['--ty-range-max' as string]: max,
        ['--ty-range-val' as string]: value,
        ...(accentOverride ? { ['--ty-range-accent' as string]: accentOverride } : {}),
        ...style,
    };

    return (
        <input
            {...rest}
            type="range"
            min={min}
            max={max}
            step={step}
            value={value}
            disabled={disabled}
            aria-valuetext={valueText}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={e => endTouch(e, onPointerUp)}
            onPointerCancel={e => endTouch(e, onPointerCancel)}
            onBlur={e => {
                onBlur?.(e);
                touchDragRef.current = null;
                flushCommit();
            }}
            onKeyUp={e => {
                onKeyUp?.(e);
                flushCommit();
            }}
            onChange={handleChange}
            className={`ty-settings-range ${className}`.trim()}
            style={progressStyle}
        />
    );
};

export default SafeRangeInput;
