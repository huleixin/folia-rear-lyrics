import type { PageSection } from '../../../types/nativePages';

// Mobile web presentation of the same notice projected to Android PageNotice.
export default function MobileDetailNotice({ notice, onRetry }: {
    notice?: PageSection;
    onRetry?: () => void;
}) {
    if (!notice) return null;
    const error = notice.id === 'error';
    return <div className={error ? 'ml-error' : 'ml-empty'} role={error ? 'alert' : 'status'}>
        {notice.text}
        {notice.more && onRetry && <button onClick={onRetry}>{notice.moreLabel}</button>}
    </div>;
}
