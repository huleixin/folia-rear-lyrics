import type { ObsBrowserSourceConfig } from './obsBrowserSource';
import type { StageProDisplayOutput } from '../services/stageProRuntimeBridge';
import type { RearUploadedFont } from '../services/rearLyricsFont';

/** App-private television document. No URL, service credential or remote JS is needed. */
export interface TvStageConfig extends ObsBrowserSourceConfig {
    tvStagePro?: StageProDisplayOutput;
    /** Native current track/style paint lease. Changes only when a fresh renderer is required. */
    tvPaintToken?: number;
    tvUploadedFont?: RearUploadedFont | null;
    tvFallbackMode?: ObsBrowserSourceConfig['visualizerMode'];
}