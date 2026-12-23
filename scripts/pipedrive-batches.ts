import type {ImportFile, ImportKind} from '../src/core/features/imports/contracts';
import type {Finding} from './pipedrive-tables';

export interface Item {kind:ImportKind; origin:Omit<Finding,'reason'>; cells:Record<string,string>; custom?:Record<string,string>}
/** The rows sent as one review, and the export row each of them came from. */
export interface Batch {files:ImportFile[]; items:Map<string,Item>}
const order:ImportKind[] = ['suppression','company','contact','deal','call','meeting','note','task'];
const linkFields = {company_ids:'company', contact_ids:'contact', deal_ids:'deal'} as const;
const maxBytes = 1_900_000, cell = (value:string) => '"' + value.replaceAll('"','""') + '"', size = (item:Item) => Buffer.byteLength(JSON.stringify([item.cells,item.custom]));
/**
 * What a row takes in the plan Orbit saves: its text four times over (as written, as read, as saved and in the source file), the proof around it,
 * and an owner's line of its own. Undo checks the saved plan of a part, and of each part it builds on, in one database message of 2 MiB. Quoted for
 * that message a plan grows by up to half, so one between 1.44 and 4 MB goes in and cannot come out. This estimate can be a few percent short.
 */
const maxPlan = 1_200_000, planned = (item:Item) => 1600+4*size(item)+(item.kind==='contact' || item.kind==='company' ? 2000 : 0);
export const itemKey = (item:Item) => `${item.kind}:${item.cells.id}`;
export const location = (artifact:string,row:number) => `${artifact}#${row}`;

function file(kind:ImportKind, items:Item[]):ImportFile{
 const mapped = [...new Set(items.flatMap(item=>Object.keys(item.cells)))], custom = [...new Set(items.flatMap(item=>Object.keys(item.custom??{})))];
 const lines = [[...mapped,...custom],...items.map(item=>[...mapped.map(field=>item.cells[field]??''),...custom.map(field=>item.custom?.[field]??'')])];
 return {kind, name:`pipedrive-${kind}.csv`, csv:lines.map(line=>line.map(cell).join(',')).join('\r\n'), mapping:Object.fromEntries(mapped.map(field=>[field,field])), ...custom.length ? {customFields:custom} : {}, separator:';'};
}
const batch = (groups:Map<ImportKind,Item[]>):Batch => {
 const files = order.flatMap(kind=>groups.get(kind)?.length ? [file(kind,groups.get(kind)!)] : []);
 return {files, items:new Map(files.flatMap(({kind,name})=>groups.get(kind)!.map((item,index)=>[location(`${kind}/${name}`,index+2),item] as const)))};
};
function pieces(items:Item[], most:number){
 const result:Item[][] = [];
 let bytes = Infinity;
 for(const item of items){
  const next = size(item)*1.1;
  if(!result.length || result.at(-1)!.length>=most || bytes+next>maxBytes){result.push([]); bytes = 0;}
  result.at(-1)!.push(item); bytes += next;
 }
 return result;
}
const byKind = (items:Item[]) => new Map(order.map(kind=>[kind,items.filter(item=>item.kind===kind)]));

/** The import, in parts that undo can take back. Whatever a row names comes with it or before it. */
export function applyBatches(items:Item[]):Batch[]{
 const parts:Item[][] = [];
 let plan = Infinity;
 for(const item of [...byKind(items).values()].flat()){
  if(plan+planned(item)>maxPlan){parts.push([]); plan = 0;}
  parts.at(-1)!.push(item); plan += planned(item);
 }
 return parts.map(part=>batch(byKind(part)));
}

/** The same rows as reviews that each stand alone, because nothing is in Orbit yet while the owner decides. A record that others name is repeated. */
export function reviewBatches(items:Item[]):Batch[]{
 const known = new Map(items.map(item=>[itemKey(item),item]));
 const suppression = items.filter(item=>item.kind==='suppression');
 const parts = [...byKind(items)].filter(([kind])=>kind!=='suppression').flatMap(([kind,rows])=>pieces(rows,kind==='company' || kind==='contact' ? 900 : 300).map(piece=>{
  const all = new Set(piece);
  for(const item of all) for(const [field,target] of Object.entries(linkFields)) for(const id of (item.cells[field]??'').split(';').filter(Boolean)){const record = known.get(`${target}:${id}`); if(record) all.add(record);}
  return all;
 }));
 if(suppression.length && !parts.length) parts.push(new Set());
 for(const item of suppression) parts[0].add(item);
 return parts.map(all=>batch(byKind([...all])));
}
