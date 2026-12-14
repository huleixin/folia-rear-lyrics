import React from 'react';
import { useTranslation } from 'react-i18next';
import ThemedDialog from './ThemedDialog';

// src/components/shared/ConfirmDialog.tsx

export interface ConfirmDialogProps {
    isOpen: boolean;
    nativeStatic?: boolean;
    presenceOwner?: 'self' | 'parent';
    title: string;
    description?: React.ReactNode;
    confirmText?: string;
    cancelText?: string;
    confirmVariant?: 'primary' | 'danger';
    isDaylight?: boolean;
    onConfirm: () => void;
    onClose: () => void;
}

// 渲染应用内统一样式的确认弹窗
const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
    isOpen,
    nativeStatic,
    presenceOwner,
    title,
    description,
    confirmText,
    cancelText,
    confirmVariant = 'primary',
    isDaylight = false,
    onConfirm,
    onClose,
}) => {
    const { t } = useTranslation();

    const cancelClass = isDaylight
        ? 'bg-black/[0.04] hover:bg-black/[0.08] border-black/10 text-zinc-800'
        : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/15 text-zinc-100';

    const confirmStyle: React.CSSProperties = confirmVariant === 'danger'
        ? {
            backgroundColor: 'var(--if-danger, var(--ty-color-danger, #dc2626))',
            color: '#ffffff',
        }
        : {
            backgroundColor: `var(--if-button, ${isDaylight ? 'var(--it-tokens-color-accent-light, #246e55)' : 'var(--it-tokens-color-accent-dark, #9fe0c4)'})`,
            color: `var(--if-onAccent, ${isDaylight ? 'var(--it-tokens-color-on-accent-light, #ffffff)' : 'var(--it-tokens-color-on-accent-dark, #04231b)'})`,
        };

    const defaultConfirmLabel = t('status.confirm') !== 'status.confirm' ? t('status.confirm') : t('ui.confirm');
    const defaultCancelLabel = t('status.cancel') !== 'status.cancel' ? t('status.cancel') : t('ui.cancel');

    return (
        <ThemedDialog
            motionKind="standard"
            presenceOwner={presenceOwner}
            isOpen={isOpen}
            nativeStatic={nativeStatic}
            onClose={onClose}
            isDaylight={isDaylight}
            title={title}
            description={typeof description === 'string' ? description : undefined}
            footer={(
                <>
                    <button
                        type="button"
                        onClick={onClose}
                        data-ty-action="secondary"
                        className={`rounded-full border px-5 py-2.5 text-sm font-medium transition-colors ${cancelClass}`}
                     data-settings-style='{"radius":64,"border":true,"font":14,"weight":500,"padding":[20,10,20,10]}' data-settings-layout="row">
                        {cancelText || defaultCancelLabel}
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            onConfirm();
                        }}
                        style={confirmStyle}
                        data-ty-action={confirmVariant}
                        className="rounded-full px-5 py-2.5 text-sm font-semibold shadow-sm transition-opacity hover:opacity-90"
                     data-settings-style='{"radius":64,"font":14,"weight":600,"tone":"primary","padding":[20,10,20,10]}' data-settings-layout="row">
                        {confirmText || defaultConfirmLabel}
                    </button>
                </>
            )}
        >
            {typeof description !== 'string' && description}
        </ThemedDialog>
    );
};

export default ConfirmDialog;
