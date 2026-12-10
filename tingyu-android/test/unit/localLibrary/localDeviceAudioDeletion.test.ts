import { describe, expect, it } from 'vitest';
import type { LocalSong } from '@/types';
import { deviceAudioDeletionIdentity } from '@/services/nativeLocalMusic';

const indexed: LocalSong = {
    id: 'local-test', title: 'Test', titleOrigin: 'import', importedMetadata: { title: 'Test', titleSource: 'filename', artistNames: [] },
    fileName: 'test.wav', filePath: 'Music/test.wav', mimeType: 'audio/wav',
    duration: 5000, fileSize: 220_544, fileLastModified: 1_700_000_000_000, addedAt: 1,
    nativeAudioRef: '816', sourceUri: 'content://media/external/audio/media/816',
};

describe('device audio deletion eligibility', () => {
    it('uses the matching numeric MediaStore audio identity and its file revision', () => {
        expect(deviceAudioDeletionIdentity(indexed)).toEqual({
            ref: '816', source: indexed.sourceUri, name: 'test.wav', size: 220_544, modifiedMs: indexed.fileLastModified,
        });
    });

    it.each([
        { nativeAudioRef: 'imported-816' },
        { nativeAudioRef: 'ddd', sourceUri: 'content://media/external/audio/media/ddd' },
        { sourceUri: 'content://media/external/audio/media/817' },
        { sourceUri: 'content://com.android.externalstorage.documents/document/primary%3AMusic%2Ftest.wav' },
        { fileLastModified: undefined },
    ])('does not offer device deletion for %j', (patch) => {
        expect(deviceAudioDeletionIdentity({ ...indexed, ...patch })).toBeUndefined();
    });
});
