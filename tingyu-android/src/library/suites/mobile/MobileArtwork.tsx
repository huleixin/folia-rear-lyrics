import React from 'react';
import { coverForScene, type CoverScene } from '../../../utils/coverUrl';
import { Disc3 } from 'lucide-react';

// src/library/suites/mobile/MobileArtwork.tsx
export default function MobileArtwork({
    src,
    className = '',
    priority = false,
    scene = 'list',
}: {
    src?: string | null;
    className?: string;
    priority?: boolean;
    scene?: CoverScene;
}) {
    const ref = React.useRef<HTMLSpanElement>(null);
    const [width, setWidth] = React.useState(0);
    const measured = scene === 'home' || scene === 'detail';
    // Only the few responsive hero/grid cards are observed, never a long song list.
    React.useLayoutEffect(() => {
        const el = ref.current;
        if (!measured || !el) return;
        const measure = () => setWidth(Math.ceil(el.getBoundingClientRect().width));
        measure();
        if (typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        return () => observer.disconnect();
    }, [measured]);
    const requested = measured && !width ? '' : coverForScene(src, scene, measured ? width || undefined : undefined);
    return (
        <span ref={ref} className={`ml-art ${className}`} aria-hidden="true">
            <Disc3 size={26} />
            {requested && (
                <img
                    key={requested}
                    src={requested}
                    alt=""
                    loading={priority ? 'eager' : 'lazy'}
                    decoding="async"
                    onError={(event) => {
                        const img = event.currentTarget;
                        if (src && requested !== src && !img.dataset.usedFallback) {
                            img.dataset.usedFallback = '1';
                            img.src = src;
                        } else {
                            img.hidden = true;
                        }
                    }}
                />
            )}
        </span>
    );
}
