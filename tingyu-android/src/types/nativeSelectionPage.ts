import type { PageItem } from './nativePages';
import type { NativePanelActionRow } from './nativePanels';

// Payload for a native full-screen multiselect list with a windowed row model.
export type NativeSelectionRow = PageItem & {
    detail?: string;
    suspected?: boolean;
};

export type NativeSelectionPage = {
    key: string;
    query?: string;
    searchPlaceholder?: string;
    summary?: string;
    notice?: string;
    tools: NativePanelActionRow[];
    toolsStatus?: string;
    footerText?: string;
    footer: NativePanelActionRow[];
    footerSecondary?: NativePanelActionRow;
    interceptBack?: boolean;
    total: number;
    offset: number;
    rowIds?: string[];
    rows: NativeSelectionRow[];
    emptyText?: string;
    checks?: 'leading' | 'trailing';
    confirm?: {
        title: string;
        message: string;
        label: string;
        action: string;
        danger?: boolean;
        cancelLabel?: string;
        secondaryLabel?: string;
        secondaryAction?: string;
        secondaryDanger?: boolean;
    };
    comparison?: { title: string; total: number; offset: number; rows: NativeSelectionRow[] };
};
