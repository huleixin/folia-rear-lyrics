import { buildLyricFilterPreviewModel } from './buildLyricFilterPreviewModel';

self.onmessage = (event: MessageEvent<Parameters<typeof buildLyricFilterPreviewModel>>) => {
    self.postMessage(buildLyricFilterPreviewModel(...event.data));
};
