import type {SECOND_BATCH_SCHEMAS} from './workshopSecondBatch.mjs';
export const THIRD_BATCH_MIN_HOST:610;
export const THIRD_BATCH_SCHEMAS:typeof SECOND_BATCH_SCHEMAS;
export const THIRD_BATCH_METADATA:Readonly<Record<string,{slug:string;name:string;version:string;author:string;sourceUrl:string;sourceCommit:string;marketCommit:string;upstreamLicense:string;styles:readonly string[];audioReactive:boolean}>>;
export function thirdBatchSchema(id:string,version:number):typeof SECOND_BATCH_SCHEMAS[string]|undefined;
