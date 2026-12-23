import type {ImportFile, ImportKind} from '../src/core/features/imports/contracts';
import type {Finding} from './pipedrive-tables';

export interface Item {kind:ImportKind; origin:Omit<Finding,'reason'>; cells:Record<string,string>; custom?:Record<string,string>}
/** The rows sent as one review, and the export row each of them came from. */
export interface Batch {files:ImportFile[]; items:Map<string,Item>}
const order:ImportKind[] = ['suppression','company','contact','deal','call','meeting','note','task'];
const linkFields = {company_ids:'company', contact_ids:'contact', deal_ids:'deal'} as const;
/** Orbit reads the whole part again at every step, so three parts of 1,500 rows go in, and come out again, much sooner than one of 4,500. */
const maxRows = 1500, maxBytes = 1_900_000, cell = (value:string) => '"' + value.replaceAll('"','""') + '"';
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
  const size = Buffer.byteLength(JSON.stringify([item.cells,item.custom]))*1.1;
  if(!result.length || result.at(-1)!.length>=most || bytes+size>maxBytes){result.push([]); bytes = 0;}
  result.at(-1)!.push(item); bytes += size;
 }
 return result;
}
const byKind = (items:Item[]) => new Map(order.map(kind=>[kind,items.filter(item=>item.kind===kind)]));

/** The import, at most 1,000 rows of a kind and 1,500 in all at a time. Whatever a row names comes with it or before it. */
export function applyBatches(items:Item[]):Batch[]{
 const groups:Map<ImportKind,Item[]>[] = [new Map()];
 for(const [kind,rows] of byKind(items)) for(const piece of pieces(rows,1000)){
  const part = groups.at(-1)!, rowsInPart = [...part.values()].reduce((sum,own)=>sum+own.length,0);
  if(part.has(kind) || part.size && rowsInPart+piece.length>maxRows) groups.push(new Map());
  groups.at(-1)!.set(kind,piece);
 }
 return groups.filter(group=>group.size).map(batch);
}

/** The same rows as reviews that each stand alone, because nothing is in Orbit yet while the owner decides. A record that others name is repeated. */
export function reviewBatches(items:Item[]):Batch[]{
 const known = new Map(items.map(item=>[itemKey(item),item]));
 const suppression = items.filter(item=>item.kind==='suppression');
 return [...byKind(items)].filter(([kind])=>kind!=='suppression').flatMap(([kind,rows])=>pieces(rows,kind==='company' || kind==='contact' ? 900 : 300).map((piece,index)=>{
  const all = new Set(piece);
  for(const item of all) for(const [field,target] of Object.entries(linkFields)) for(const id of (item.cells[field]??'').split(';').filter(Boolean)){const record = known.get(`${target}:${id}`); if(record) all.add(record);}
  if(kind==='company' && index===0) for(const item of suppression) all.add(item);
  return batch(byKind([...all]));
 }));
}
