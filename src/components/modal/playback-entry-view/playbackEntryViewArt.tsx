import React from 'react';

// src/components/modal/playback-entry-view/playbackEntryViewArt.tsx
// The diagrams the entry-view prompt and the settings section share (one per PlaybackEntryView).
//
// Inline SVG rather than an asset: both are a handful of rectangles, they have to pick up the
// current theme's accent colour, and shipping them as files would put a network fetch in front of
// a modal that opens exactly once.

export type ArtProps = {
    /** The playing/selected element's colour; everything else is drawn in `currentColor`. */
    accentColor: string;
    className?: string;
};

export const FRAME_PROPS = {
    x: 1,
    y: 1,
    width: 158,
    height: 98,
    rx: 10,
    fill: 'none',
    stroke: 'currentColor',
    strokeOpacity: 0.18,
    strokeWidth: 2,
} as const;

/** Player/Lyrics view: album cover, synced lyric lines beside it, progress bar & player controls underneath. */
export const PlayerViewArt: React.FC<ArtProps> = ({ accentColor, className }) => (
    <svg data-settings-art data-settings-style='{"aspect":1.6}' viewBox="0 0 160 100" className={className} role="presentation" aria-hidden="true">
        <rect {...FRAME_PROPS} />
        <rect x="70" y="9" width="20" height="3" rx="1.5" fill="currentColor" fillOpacity="0.2" />
        <rect x="16" y="19" width="42" height="42" rx="7" fill={accentColor} fillOpacity="0.88" />
        <rect x="68" y="21" width="46" height="5" rx="2.5" fill="currentColor" fillOpacity="0.28" />
        <rect x="68" y="32" width="60" height="4.5" rx="2.25" fill="currentColor" fillOpacity="0.2" />
        <rect x="68" y="42" width="74" height="6" rx="3" fill={accentColor} fillOpacity="0.92" />
        <rect x="68" y="53" width="52" height="4.5" rx="2.25" fill="currentColor" fillOpacity="0.2" />
        <rect x="16" y="70" width="128" height="3" rx="1.5" fill="currentColor" fillOpacity="0.16" />
        <rect x="16" y="70" width="56" height="3" rx="1.5" fill={accentColor} fillOpacity="0.88" />
        <rect x="48" y="80" width="10" height="7" rx="2.5" fill="currentColor" fillOpacity="0.26" />
        <rect x="73" y="78" width="14" height="11" rx="5.5" fill={accentColor} fillOpacity="0.88" />
        <rect x="102" y="80" width="10" height="7" rx="2.5" fill="currentColor" fillOpacity="0.26" />
    </svg>
);

const LATTICE_COLUMNS = 4;
const LATTICE_ROWS = 3;
const TILE_WIDTH = 30;
const TILE_HEIGHT = 22;
const TILE_GAP = 6;
const FOCUSED_COLUMN = 1;
const FOCUSED_ROW = 1;

/** Lattice view: the whole queue as a poster wall, with the playing poster lifted out of it. */
export const LatticeViewArt: React.FC<ArtProps> = ({ accentColor, className }) => (
    <svg data-settings-art data-settings-style='{"aspect":1.6}' viewBox="0 0 160 100" className={className} role="presentation" aria-hidden="true">
        <rect {...FRAME_PROPS} />
        {Array.from({ length: LATTICE_ROWS }).flatMap((_, row) => (
            Array.from({ length: LATTICE_COLUMNS }).map((__, column) => {
                const isFocused = row === FOCUSED_ROW && column === FOCUSED_COLUMN;
                const x = 11 + column * (TILE_WIDTH + TILE_GAP);
                const y = 11 + row * (TILE_HEIGHT + TILE_GAP);
                if (isFocused) {
                    // Drawn oversized and centred on its own cell, which is how the wall marks the
                    // song that is actually sounding.
                    return (
                        <rect
                            key={`${row}-${column}`}
                            x={x - 4}
                            y={y - 4}
                            width={TILE_WIDTH + 8}
                            height={TILE_HEIGHT + 8}
                            rx="5"
                            fill={accentColor}
                            fillOpacity="0.9"
                        />
                    );
                }
                return (
                    <rect
                        key={`${row}-${column}`}
                        x={x}
                        y={y}
                        width={TILE_WIDTH}
                        height={TILE_HEIGHT}
                        rx="4"
                        fill="currentColor"
                        fillOpacity={0.16}
                    />
                );
            })
        ))}
    </svg>
);

const STAY_ROWS = [0, 1, 2];
const STAY_PLAYING_ROW = 1;

/**
 * Stay on current page: stays in the music list, highlights the playing track row,
 * and shows playback in the bottom mini-player without opening a full-screen view.
 */
export const StayViewArt: React.FC<ArtProps> = ({ accentColor, className }) => (
    <svg data-settings-art data-settings-style='{"aspect":1.6}' viewBox="0 0 160 100" className={className} role="presentation" aria-hidden="true">
        <rect {...FRAME_PROPS} />
        <rect x="14" y="10" width="62" height="6" rx="3" fill="currentColor" fillOpacity="0.18" />
        <rect x="122" y="10" width="24" height="6" rx="3" fill="currentColor" fillOpacity="0.12" />
        {STAY_ROWS.map((row) => {
            const y = 21 + row * 18;
            const isPlaying = row === STAY_PLAYING_ROW;
            return (
                <g key={row}>
                    {isPlaying && (
                        <rect
                            x="11"
                            y={y - 2}
                            width="138"
                            height="16"
                            rx="5"
                            fill={accentColor}
                            fillOpacity="0.14"
                        />
                    )}
                    <rect
                        x="14"
                        y={y}
                        width="12"
                        height="12"
                        rx="3"
                        fill={isPlaying ? accentColor : 'currentColor'}
                        fillOpacity={isPlaying ? 0.9 : 0.18}
                    />
                    <rect
                        x="32"
                        y={y + 2}
                        width={isPlaying ? 62 : row === 0 ? 54 : 48}
                        height="4"
                        rx="2"
                        fill={isPlaying ? accentColor : 'currentColor'}
                        fillOpacity={isPlaying ? 0.92 : 0.24}
                    />
                    <rect
                        x="32"
                        y={y + 8}
                        width={isPlaying ? 38 : 30}
                        height="2.5"
                        rx="1.25"
                        fill="currentColor"
                        fillOpacity={isPlaying ? 0.28 : 0.14}
                    />
                    {isPlaying && (
                        <>
                            <rect x="135" y={y + 2} width="2.5" height="8" rx="1.25" fill={accentColor} fillOpacity="0.9" />
                            <rect x="140" y={y + 2} width="2.5" height="8" rx="1.25" fill={accentColor} fillOpacity="0.9" />
                        </>
                    )}
                </g>
            );
        })}
        <rect x="12" y="76" width="136" height="15" rx="6" fill="currentColor" fillOpacity="0.1" />
        <rect x="16" y="79" width="9" height="9" rx="2.5" fill={accentColor} fillOpacity="0.9" />
        <rect x="30" y="81.5" width="44" height="3.5" rx="1.75" fill="currentColor" fillOpacity="0.3" />
        <rect x="134" y="80" width="2.5" height="7" rx="1.25" fill="currentColor" fillOpacity="0.38" />
        <rect x="139" y="80" width="2.5" height="7" rx="1.25" fill="currentColor" fillOpacity="0.38" />
    </svg>
);
