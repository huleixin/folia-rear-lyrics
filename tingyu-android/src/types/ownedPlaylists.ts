import type { SongResult } from '../types';
import type { PlaybackSourceRef } from './onlineMusic';

export interface PlaylistImportOrigin {
    source: string;
    collectionId: string;
    name: string;
}

export interface OwnedPlaylistInput {
    song: SongResult;
    accountScope?: string;
    origin?: PlaylistImportOrigin;
}

export interface OwnedPlaylist {
    id: string;
    name: string;
    description: string;
    createdAt: number;
    updatedAt: number;
    trackCount: number;
    inheritedCover?: string;
    customCover?: Blob;
    firstTrackCover?: string;
}

export interface OwnedPlaylistSource {
    identity: string;
    scope?: string;
    song: SongResult & { sourceRef: Exclude<PlaybackSourceRef, { kind: 'stage' }> };
    origins: PlaylistImportOrigin[];
}

export interface OwnedPlaylistEntry {
    id: string;
    playlistId: string;
    position: number;
    addedAt: number;
    primaryIdentity: string;
    sources: OwnedPlaylistSource[];
    suspectedDuplicate?: boolean;
}

export interface PlaylistAddResult {
    read: number;
    added: number;
    skipped: number;
    merged: number;
    userMerged?: number;
    linked: number;
    suspected: number;
    failed: number;
}

