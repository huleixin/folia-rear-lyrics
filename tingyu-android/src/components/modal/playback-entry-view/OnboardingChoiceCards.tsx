import React from 'react';
import { Check } from 'lucide-react';

// src/components/modal/playback-entry-view/OnboardingChoiceCards.tsx
// 首启引导里「一张示意图 + 标题 + 一行说明」的选项卡片。两页（资料库界面、播放后进入的视图）与设置页的
// 「播放后进入的视图」共用这一份，卡片的边框、底色、选中态才不会各写各的、慢慢走样。

export type OnboardingChoiceArt = React.FC<{ accentColor: string; className?: string }>;

export type OnboardingChoiceCard<Value extends string> = {
    value: Value;
    art: OnboardingChoiceArt;
    title: string;
    /** 标题旁的小标签（例如「经典」「无限」），可选。 */
    tag?: string;
    description: string;
};

type OnboardingChoiceCardsProps<Value extends string> = {
    cards: ReadonlyArray<OnboardingChoiceCard<Value>>;
    value: Value | null;
    onChange: (value: Value) => void;
    isDaylight: boolean;
    accentColor: string;
    /** 每张卡片上带的 data 属性名（值是选项本身），测试与样式按它定位，例如 `data-playback-entry-view`。 */
    dataAttribute: `data-${string}`;
    /** 栅格列数的类名；三张卡片是 `grid-cols-2 sm:grid-cols-3`，两张是 `grid-cols-2`。 */
    gridClassName?: string;
};

export const OnboardingChoiceCards = <Value extends string>({
    cards,
    value,
    onChange,
    isDaylight,
    accentColor,
    dataAttribute,
    gridClassName = 'grid-cols-2 sm:grid-cols-3',
}: OnboardingChoiceCardsProps<Value>) => (
    <div className={`grid ${gridClassName} gap-3`} data-settings-style='{"gap":12,"columns":2}' data-settings-layout="grid">
        {cards.map(({ value: optionValue, art: Art, title, tag, description }) => {
            const isSelected = value === optionValue;
            const frameClass = isSelected
                ? (isDaylight ? 'shadow-sm' : 'bg-white/[0.08]')
                : (isDaylight ? 'bg-black/[0.02] hover:bg-black/[0.04]' : 'bg-white/[0.03] hover:bg-white/[0.06]');

            return (
                <button
                    key={optionValue}
                    type="button"
                    onClick={() => onChange(optionValue)}
                    aria-pressed={isSelected}
                    {...{ [dataAttribute]: optionValue }}
                    className={`text-left rounded-2xl border p-3 transition-colors ${frameClass}`}
                    style={{
                        borderColor: isSelected
                            ? accentColor
                            : 'var(--border-subtle, rgba(128,128,128,0.18))',
                        backgroundColor: isSelected
                            ? `color-mix(in srgb, ${accentColor} 10%, transparent)`
                            : undefined,
                    }}
                 data-settings-style='{"radius":16,"border":true,"tone":"choice","padding":[12,12,12,12]}' data-settings-layout="column">
                    <Art
                        accentColor={accentColor}
                        className={`w-full h-auto rounded-lg ${isDaylight ? 'text-zinc-900' : 'text-zinc-100'}`}
                    />
                    <div className="mt-3 flex items-center gap-1.5 text-sm font-medium" style={{ color: isSelected ? accentColor : 'var(--text-primary)' }} data-settings-style='{"align":"center","gap":8,"font":14,"weight":500,"margin":[0,12,0,0],"tone":"text"}' data-settings-layout="row">
                        {isSelected && (
                            <span data-native-decoration="true" aria-hidden="true" className="inline-flex shrink-0 items-center justify-center">
                                <Check size={14} strokeWidth={2.5} />
                            </span>
                        )}
                        <span data-settings-layout="wrap">{title}</span>
                        {tag && (
                            <span
                                className="rounded-full border px-1.5 py-px text-[10px] font-normal leading-4 opacity-70"
                                style={{ borderColor: isSelected ? accentColor : 'currentColor', color: isSelected ? accentColor : undefined }}
                             data-settings-style='{"radius":64,"border":true,"font":10,"weight":400,"padding":[6,0,6,0]}' data-settings-layout="card">
                                {tag}
                            </span>
                        )}
                    </div>
                    <div className="mt-1 text-[11px] leading-relaxed opacity-70" style={{ color: 'var(--text-secondary)' }} data-settings-style='{"font":11,"tone":"muted","margin":[0,4,0,0]}' data-settings-layout="column">
                        {description}
                    </div>
                </button>
            );
        })}
    </div>
);
