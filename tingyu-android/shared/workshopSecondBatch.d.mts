export const SECOND_BATCH_SCHEMAS: Readonly<Record<string,{renderer:string;license:string;settings:readonly {id:string;type:'bool'|'number'|'enum'|'color';default:boolean|number|string;min?:number;max?:number;step?:number;values?:readonly (boolean|number|string)[]}[]}>>;

export const SECOND_BATCH_FIDELITY_SCHEMAS: typeof SECOND_BATCH_SCHEMAS;
export function secondBatchSchema(id:string, version:number): (typeof SECOND_BATCH_SCHEMAS)[string]|undefined;
