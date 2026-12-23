import {readFile} from 'node:fs/promises';
import {dirname, resolve} from 'node:path';
import type {Item} from './pipedrive-batches';
import {readPipedriveExport, type PipedriveExport} from './pipedrive-export';

interface Receipt {timezone:string; readAt:number; digest:string; applied?:{staysBehind:{kind:string; id:string}[]}}
/** A record that is in Orbit from the earlier move and says something else in the newer export. */
export interface Change {kind:string; id:string; name:string; changes:string[]}
export interface NewerExport extends PipedriveExport {
 /** Every row that came with an earlier move, by its place in Pipedrive. */
 before:Map<string,Item>; changed:Change[];
}
const place = ({origin}:Item) => `${origin.kind} ${origin.id}`, short = (value:string) => value.length>80 ? `${value.slice(0,79)}…` : value || 'nothing';

/** Told by the person's permission, or by the field beside it. */
const repeats = new Set(['id','dnc','bounce']);
function changes(was:Item, is:Item):string[]{
 if((was.kind==='task')!==(is.kind==='task')) return [was.kind==='task' ? 'was planned and is done now' : 'was done and is planned again'];
 const [old,now] = [{...was.custom,...was.cells},{...is.custom,...is.cells}] as Record<string,string>[];
 return [...new Set([...Object.keys(old),...Object.keys(now)])].filter(field=>!repeats.has(field) && (old[field]??'')!==(now[field]??'')).map(field=>`${field}: ${short(old[field]??'')} → ${short(now[field]??'')}`);
}

/**
 * An export that follows one already in Orbit, named in “after”, brings only what is new, and the addresses of people who said no since.
 * A record that is there belongs to the people who work in Orbit now: it stays as it is, and whatever changed in Pipedrive is named for one of them.
 */
export async function readNewerExport(manifestPath:string, clock:{now:number; timezone:string}):Promise<NewerExport>{
 const source = await readPipedriveExport(manifestPath,clock), {after} = source.choices;
 if(!after) return {...source,before:new Map(),changed:[]};
 const beside = (file:string) => resolve(dirname(manifestPath),file);
 const receipt = JSON.parse(await readFile(beside(after.receipt),'utf8')) as Receipt;
 if(!receipt.applied) throw new Error('“after” names a move that is not in Orbit: its receipt has no finished apply.');
 const earlier = await readNewerExport(beside(after.manifest),{now:receipt.readAt,timezone:receipt.timezone});
 if(earlier.digest!==receipt.digest) throw new Error('“after” needs the earlier manifest and its files as they were at that move. They changed since, or belong to another receipt.');
 if(earlier.choices.account!==source.choices.account) throw new Error(`“account” was “${earlier.choices.account}” at the earlier move. Orbit knows its records by that name, so keep it.`);
 const left = new Set(receipt.applied.staysBehind.map(({kind,id})=>`${kind} ${id}`));
 const before = new Map([...earlier.before,...earlier.items.filter(item=>!left.has(place(item))).map(item=>[place(item),item] as const)]);
 const changed = source.items.flatMap(item=>{
  const was = before.get(place(item)), found = was && item.kind!=='suppression' ? changes(was,item) : [];
  return found.length ? [{kind:item.origin.kind,id:item.origin.id,name:short(item.cells.name || item.cells.title || item.cells.text),changes:found}] : [];
 });
 return {...source,before,changed,items:source.items.filter(item=>!before.has(place(item))),warnings:source.warnings.filter(({kind,id})=>!before.has(`${kind} ${id}`))};
}
