import { useEffect, useRef } from 'react';

// NativeOrderSetting.tsx: one semantic adapter for the existing native drag ordering control.
export default function NativeOrderSetting({ title, ids, labels, subtitles, onChange, inline = false }: {
    inline?: boolean; title: string; ids: string[]; labels: Record<string, string>; subtitles?:Record<string,string>; onChange: (ids: string[]) => void;
}) {
    const root = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const element = root.current;
        const apply = (event: Event) => {
            const value: unknown = (event as CustomEvent).detail;
            if (Array.isArray(value) && value.length === ids.length && new Set(value).size === ids.length
                && value.every(id => ids.includes(id))) onChange(value);
        };
        element?.addEventListener('tingyu-native-order', apply);
        return () => element?.removeEventListener('tingyu-native-order', apply);
    }, [ids, onChange]);
    return <div ref={root} aria-label={title} data-native-order={JSON.stringify(ids)} data-native-order-inline={inline?'true':undefined} data-native-order-labels={JSON.stringify(labels)} data-native-order-subtitles={JSON.stringify(subtitles??{})}>
        {ids.map((id, index) => <div key={id}>{index + 1}. {labels[id] ?? id}
            {[-1, 1].map(direction => <button key={direction} type="button" disabled={index + direction < 0 || index + direction >= ids.length}
                aria-label={`${direction < 0 ? '上移' : '下移'} ${labels[id] ?? id}`} onClick={() => {
                    const next = [...ids]; [next[index], next[index + direction]] = [next[index + direction], next[index]]; onChange(next);
                }}>{direction < 0 ? '↑' : '↓'}</button>)}
        </div>)}
    </div>;
}
