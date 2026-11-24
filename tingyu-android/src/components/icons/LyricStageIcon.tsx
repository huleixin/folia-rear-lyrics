import { forwardRef } from 'react';
import type { LucideProps } from 'lucide-react';

// The settings semantic source and web entrances share the confirmed lyric stage vector.
export const LyricStageIcon = forwardRef<SVGSVGElement, LucideProps>(function LyricStageIcon(
    { size = 24, color = 'currentColor', className = '', ...props }, ref,
) {
    return <svg ref={ref} xmlns="http://www.w3.org/2000/svg" width={size} height={size}
        viewBox="0 0 64 64" fill="none" className={`lucide lucide-lyric-stage ${className}`} {...props}>
        <g stroke={color} strokeWidth="3" strokeLinecap="round">
            <path d="M12 20 H40 M12 31 H31 M12 42 H24" />
            <path d="M47 23 Q47 37 59 37 Q47 37 47 51 Q47 37 35 37 Q47 37 47 23Z" strokeWidth="2.5" />
        </g>
    </svg>;
});
