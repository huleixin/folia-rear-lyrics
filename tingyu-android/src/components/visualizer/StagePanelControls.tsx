import React from 'react';
import { useTranslation } from 'react-i18next';
import SettingsRow, { SettingsToggle } from '../modal/settings/SettingsRow';
import { TemperaRangeControl } from './tempera/TemperaSettingsControls';

// Mode controls reuse the semantic rows consumed by Compose settings.
export type SettingsGroupDef = { id: string; titleKey: string };
export const percent = (value: number) => Math.round(value * 100) + '%';
export const times = (value: number) => value.toFixed(2) + '×';
export function Group({ def, foot, children }: React.PropsWithChildren<{ def: SettingsGroupDef; foot?: string }>) {
    const { t } = useTranslation();
    const onlyChild = React.Children.count(children) === 1 ? React.Children.toArray(children)[0] : null;
    const repeatsRowTitle = React.isValidElement<{ label?: string }>(onlyChild) && onlyChild.props.label === t(def.titleKey);
    return <section id={def.id} className="space-y-3 rounded-2xl border border-current/10" data-settings-layout="card" data-settings-style='{"gap":8,"radius":16}'>
        {!repeatsRowTitle && <h3 className="px-4 pt-4 text-sm font-medium" data-settings-layout="wrap" data-settings-style='{"padding":[16,16,16,0],"font":14,"weight":500}'>{t(def.titleKey)}</h3>}
        {children}{foot && <p className="px-4 pb-4 text-xs opacity-60" data-settings-layout="wrap" data-settings-style='{"padding":[16,0,16,16],"font":12,"tone":"muted"}'>{foot}</p>}
    </section>;
}
export function Row({ label, note, children }: React.PropsWithChildren<{ label: string; note?: string }>) {
    return <SettingsRow title={label} description={note} dividerClass="border-current/10">{children}</SettingsRow>;
}
export function Segmented<T extends string>({ value, options, onChange, disabled }: {
    value: T; options: { value: T; label: string }[]; onChange: (value: T) => void; disabled?: boolean;
}) {
    return <div className={`flex gap-1 rounded-2xl p-1 ${options.length > 3 ? "flex-wrap" : ""}`} data-settings-layout={options.length <= 3 ? "segment" : "wrap"} data-settings-style='{"tone":"choice","gap":4,"radius":14,"padding":[4,4,4,4]}'>
        {options.map(option => <button type="button" key={option.value} disabled={disabled} aria-pressed={value === option.value}
            data-settings-layout="row" data-settings-style='{"minHeight":44,"radius":12,"tone":"choice","padding":[4,4,4,4],"font":12,"center":true}'
            onClick={() => onChange(option.value)} className="min-w-0 flex-1 whitespace-nowrap overflow-hidden text-ellipsis rounded-xl px-1 py-2 text-xs disabled:opacity-40"
            style={{ backgroundColor: value === option.value ? 'var(--bg-secondary)' : 'transparent', fontWeight: value === option.value ? 600 : 400 }}>{option.label}</button>)}
    </div>;
}
export function SliderRow({ label, note, value, min, max, step, format, onChange, onDragStart, onDragEnd, disabled }: {
    label: string; note?: string; value: number; min: number; max: number; step?: number;
    format?: (value: number) => string; onChange: (value: number) => void; onDragStart?: () => void; onDragEnd?: () => void; disabled?: boolean;
}) {
    return <div className="px-4 py-3" data-settings-layout="column" data-settings-style='{"padding":[16,12,16,12],"gap":8}'>
        {note && <p className="text-xs opacity-60" data-settings-layout="wrap" data-settings-style='{"font":12,"tone":"muted"}'>{note}</p>}
        <TemperaRangeControl label={label} value={value} min={min} max={max} step={step} formatValue={format} disabled={disabled}
            onChange={onChange} rangeInputClass="w-full" onPointerDown={onDragStart} onPointerUp={onDragEnd} onPointerCancel={onDragEnd}/>
    </div>;
}
export function ToggleRow({ label, note, checked, onChange, disabled }: { label: string; note?: string; checked: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
    return <SettingsRow title={label} description={note} dividerClass="border-current/10" control={
        <SettingsToggle checked={checked} onChange={() => onChange(!checked)} offClass="bg-current/20" disabled={disabled} ariaLabel={label}/>}/>;
}

export function Select<T extends string>({value, options, onChange}: {value: T; options: {value:T;label:string}[];onChange:(value:T)=>void}) {
    return <select className="rounded-xl bg-transparent p-2" value={value} onChange={event => onChange(event.target.value as T)}>
        {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>;
}
