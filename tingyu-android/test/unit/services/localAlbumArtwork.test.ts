import { expect, it } from 'vitest';
import type { LocalSong } from '@/types';
import type { LocalLibraryAssignment, LocalLibraryEntity } from '@/types/localLibrary';
import { buildLocalLibraryIndex } from '@/utils/localLibraryIndex';
import { createLocalAlbumArtworkLookup } from '@/utils/localAlbumArtwork';
import { buildLocalQueue } from '@/services/playbackAdapters';

const song = (id: string, artist: string, url?: string, props: Partial<LocalSong> = {}): LocalSong => ({
    id, title: id, duration: 120000, filePath: '/music/' + id, fileName: id, titleOrigin: 'import',
    importedMetadata: { title: id, titleSource: 'filename', artistNames: artist ? [artist] : [], albumName: 'Same Title' },
    ...(url ? { onlineMetadata: { source: 'qq', coverUrl: url, artists: [], matchMode: 'manual', matchedAt: 0 } } : {}),
    ...props,
} as LocalSong);
const cover = (s: LocalSong) => s.onlineMetadata?.coverUrl ?? null;
const entity = (id: string): LocalLibraryEntity => ({
    id, kind: 'album', displayName: 'Same Title', aliases: [], normalizedAliases: [], createdAt: 0, updatedAt: 0,
});
const assigned = (id: string, album: string, manually = false): LocalLibraryAssignment => ({
    songId: id, albumEntityId: album, artistEntityIds: [], artistOrigin: 'import', albumOrigin: manually ? 'manual' : 'import', updatedAt: 0,
});

it('keeps track artwork and refuses an album-name-only or different-artist match', () => {
    const donor = song('donor', ' Band ', 'https://images.example/cover');
    const lookup = createLocalAlbumArtworkLookup([donor], cover);
    expect(lookup(song('same', 'BAND'))).toBe(cover(donor));
    expect(lookup(song('other', 'Other Band'))).toBeNull();
    expect(lookup(song('unknown', ''))).toBeNull();
    expect(lookup(song('own', 'Band', 'https://images.example/own'))).toBe('https://images.example/own');
});

it('prefers an explicit album assignment and never crosses contradictory stable group IDs by name', () => {
    const donor = song('donor', 'Artist', 'https://images.example/cover');
    const index = buildLocalLibraryIndex([entity('explicit'), entity('other')], [
        assigned('donor', 'explicit'),
        assigned('manual', 'explicit', true),
        assigned('different', 'other'),
    ]);
    const lookup = createLocalAlbumArtworkLookup([donor], cover, index);
    expect(lookup(song('manual', 'Different collaboration credit'))).toBe(cover(donor));
    expect(lookup(song('different', 'Artist'))).toBeNull();
});

it('does not match distinct provider albums and does not use unavailable members', () => {
    const donor = song('a', 'Band', 'https://images.example/one');
    donor.onlineMetadata!.albumId = '1';
    const target = song('b', 'Band', undefined, {
        onlineMetadata: { ...donor.onlineMetadata!, albumId: '2', coverUrl: undefined },
    });
    expect(createLocalAlbumArtworkLookup([donor], cover)(target)).toBeNull();
    expect(createLocalAlbumArtworkLookup([donor, target], cover)(song('third', 'Band'))).toBeNull();
    expect(createLocalAlbumArtworkLookup([{ ...donor, removedAt: 42 }], cover)(song('s', 'Band'))).toBeNull();
});

it('puts the fallback only on queue presentation, and refreshes when the donor changes', () => {
    const track = song('empty', 'Band');
    const first = song('donor', 'Band', 'https://images.example/one');
    const second = song('donor', 'Band', 'https://images.example/two');
    expect(buildLocalQueue([track, first])[0].album.coverUrl).toBe(cover(first));
    expect(buildLocalQueue([track, second])[0].album.coverUrl).toBe(cover(second));
    expect(buildLocalQueue([track])[0].album.coverUrl).toBeUndefined();
    expect(track.onlineMetadata).toBeUndefined();
});
