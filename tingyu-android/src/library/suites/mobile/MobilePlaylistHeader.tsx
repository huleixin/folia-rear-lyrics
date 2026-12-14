import React from 'react';
import { ChevronDown, Heart, Play, Plus, Shuffle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { LibraryCollectionDescriptor } from '../../core/contracts/collection';
import type { ProviderCollection } from '../../../types/onlineMusic';
import type { CollectionActions } from '../../core/bindings/useCollectionActions';
import type { LibraryCapability } from '../../core/contracts/capability';
import { omni } from '../../../services/onlineMusic/omni';
import MobileArtwork from './MobileArtwork';

// src/library/suites/mobile/MobilePlaylistHeader.tsx
// 集合详情共用歌单母版；播放与收藏动作由各自的控制器提供。
export default function MobilePlaylistHeader({
    collection, detail, name, count, actions, scope, enqueueScope = scope, subscription, children,
}: {
    collection: LibraryCollectionDescriptor;
    detail?: Partial<Pick<ProviderCollection, 'creator' | 'artists' | 'description' | 'coverUrl'>> | null;
    name: string;
    count?: number;
    actions: Pick<CollectionActions, 'playScope' | 'shuffleScope' | 'enqueueScope'>;
    scope: LibraryCapability;
    enqueueScope?: LibraryCapability;
    subscription?: { enabled: boolean; selected: boolean; toggle: () => void };
    children?: React.ReactNode;
}) {
    const { t } = useTranslation();
    const creator = detail?.creator ?? collection.creator;
    const artist = (detail?.artists ?? collection.artists)?.map(item => item.name).filter(Boolean).join('、');
    const description = detail?.description || collection.description;
    const source = collection.source === 'online'
        ? collection.providerId === 'discovery' ? undefined : omni.getProviderLabel(collection.providerId)
        : t(collection.source === 'local' ? 'search.sourceLocal' : 'search.sourceNavidrome');
    const descriptionCopy = description && <span>{description}</span>;
    return <header className="ml-playlist-header">
        <div className="ml-playlist-hero">
            <MobileArtwork scene="detail" src={detail?.coverUrl || collection.coverUrl} className="ml-playlist-cover" priority />
            <div className="ml-playlist-info">
                <h1 title={name}>{name}</h1>
                {count != null && <p className="ml-playlist-count">{t('mobileLibrary.trackCount', { count })}</p>}
                {(creator?.nickname || artist || source) && <div className="ml-playlist-creator">
                    {creator?.avatarUrl && <MobileArtwork src={creator.avatarUrl} priority />}
                    <span>{creator?.nickname || artist || source}</span>
                </div>}
            </div>
        </div>
        {description && (description.length > 80 || description.includes('\n')
            ? <details className="ml-playlist-description" key={description}>
                <summary aria-label={t('mobileLibrary.playlistDescription')}>{descriptionCopy}<ChevronDown size={16} /></summary>
            </details>
            : <p className="ml-playlist-description">{descriptionCopy}</p>)}
        <div className="ml-playlist-actions">
            <button className="ml-playlist-play" disabled={!scope.enabled} onClick={actions.playScope}>
                <Play size={20} fill="currentColor" />{t('mobileLibrary.playAll')}
            </button>
            <div className="ml-playlist-auxiliary">
                {scope.supported && <button
                    className="ml-playlist-action" disabled={!scope.enabled}
                    onClick={actions.shuffleScope} aria-label={t('mobileLibrary.shufflePlay')} title={t('mobileLibrary.shufflePlay')}
                ><Shuffle size={20} /></button>}
                {enqueueScope.supported && <button
                    className="ml-playlist-action" disabled={!enqueueScope.enabled}
                    onClick={actions.enqueueScope} aria-label={t('mobileLibrary.enqueue')} title={t('mobileLibrary.enqueue')}
                ><Plus size={24} /></button>}
                {subscription && <button
                    className="ml-playlist-action" disabled={!subscription.enabled} aria-pressed={subscription.selected}
                    onClick={subscription.toggle} aria-label={t(subscription.selected ? 'mobileLibrary.saved' : 'mobileLibrary.save')}
                    title={t(subscription.selected ? 'mobileLibrary.saved' : 'mobileLibrary.save')}
                ><Heart size={24} fill={subscription.selected ? 'currentColor' : 'none'} /></button>}
            </div>
        </div>
        {children ?? <div className="ml-playlist-song-heading">
            <h2><span>{t('mobileLibrary.playlistSongs')}</span>{count != null && <small>{count}</small>}</h2>
        </div>}
    </header>;
}
