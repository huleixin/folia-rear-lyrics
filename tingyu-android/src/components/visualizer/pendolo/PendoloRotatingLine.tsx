import React from 'react';
import { motion, useTransform, type MotionValue } from 'framer-motion';
import { resolvePendoloRotatingLineOpacity } from './pendoloTimeline';

// src/components/visualizer/pendolo/PendoloRotatingLine.tsx

const PENDOLO_STAND_FADE_DEG = 65;
const PENDOLO_STAND_HIDE_DEG = 75;
const resolvePendoloStandEdgeFade = (angleDeg: number) => Math.max(
    0,
    Math.min(1, (PENDOLO_STAND_HIDE_DEG - Math.abs(angleDeg)) / (PENDOLO_STAND_HIDE_DEG - PENDOLO_STAND_FADE_DEG)),
);

export interface PendoloStandUp {
    rotationDeg: MotionValue<number>;
    tiltDeg: number;
}

interface PendoloRotatingLineProps {
    wheelRotationDeg: MotionValue<number>;
    mirrored?: boolean;
    railWidth?: number;
    baseAngleDeg: number;
    baseOpacity: number;
    left: number;
    top: number;
    standUp?: PendoloStandUp;
    fontFamily: string;
    fontWeight: number;
    canSeek: boolean;
    interactive?: boolean;
    onClick: React.MouseEventHandler<HTMLDivElement>;
    children: React.ReactNode;
}

/** Keeps lyrics hidden outside the unwrapped visible arc while the wheel preserves its full rotation. */
const PendoloRotatingLine: React.FC<PendoloRotatingLineProps> = ({
    wheelRotationDeg,
    mirrored = false,
    railWidth = 0,
    baseAngleDeg,
    baseOpacity,
    left,
    top,
    standUp,
    fontFamily,
    fontWeight,
    canSeek,
    interactive = true,
    onClick,
    children,
}) => {
    const opacity = useTransform(wheelRotationDeg, rotationDeg => {
        const unmirrored = mirrored ? -rotationDeg : rotationDeg;
        let base = resolvePendoloRotatingLineOpacity(baseAngleDeg, unmirrored, baseOpacity);
        if (standUp) base *= resolvePendoloStandEdgeFade(baseAngleDeg + unmirrored);
        return base;
    });
    const standPointerEvents = useTransform(opacity, value => (value < 0.01 ? 'none' : 'auto'));

    return (
        <motion.div
            className={`absolute pointer-events-auto ${canSeek ? 'cursor-pointer' : ''}`}
            style={{
                ...(mirrored ? { right: railWidth - left } : { left }),
                top,
                transformOrigin: `${mirrored ? 'right' : 'left'} ${standUp ? 'top' : 'center'}`,
                ...(standUp ? { rotate: standUp.rotationDeg, rotateX: standUp.tiltDeg } : null),
                opacity,
                fontFamily,
                fontWeight,
                pointerEvents: !interactive ? 'none' : (standUp ? standPointerEvents : 'auto'),
            }}
            onClick={onClick}
        >
            {children}
        </motion.div>
    );
};

export default React.memo(PendoloRotatingLine);
