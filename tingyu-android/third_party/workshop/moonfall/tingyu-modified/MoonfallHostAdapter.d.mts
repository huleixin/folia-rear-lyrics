import type {ProjectedLine} from './stageContext';
import type {MoonfallLine,MoonfallCover,MoonfallOptions} from './MoonfallEngine.mjs';
export function moonfallOptions(settings:unknown):MoonfallOptions;
export function projectMoonfallLines(lines:readonly ProjectedLine[],colors:unknown):MoonfallLine[];
export function coverColorsOfPixels(pixels:Uint8ClampedArray):MoonfallCover|null;
