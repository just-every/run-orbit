import type {D1Database} from '../../../modules/import-kit/d1/index';
import {ids,nativeId,type Row} from './source';
import {tables} from './targets';

const linkFields={company:'company_ids',contact:'contact_ids',deal:'deal_ids'} as const;
/**
 * A large export comes in as several files, and history often follows later. A row may name a company, contact or deal that an earlier
 * import from the same source and account brought, whether that import created the record or recognised one Orbit already had.
 * Only the source ID recorded then counts, and only while the record is still there.
 */
export async function earlierRecords(db:D1Database,namespace:string,rows:Row[],inThisImport:ReadonlyMap<string,string>){
 const found=new Map<string,string>();
 await Promise.all(Object.entries(linkFields).map(async([kind,field])=>{
  const wanted=[...new Set(rows.flatMap(row=>ids(row.data[field],row.separator)))].filter(id=>!inThisImport.has(`${kind}:${id}`));
  if(!wanted.length)return;
  const created=new Map(wanted.map(id=>[nativeId(namespace,kind,id),id])),recognised=new Map(wanted.map(id=>[nativeId(namespace,'reference',`${kind}:${id}`),id]));
  const [own,linked]=await Promise.all([
   db.prepare(`SELECT id FROM crm_import_targets WHERE kind=? AND id IN(SELECT value FROM json_each(?)) AND EXISTS(SELECT 1 FROM ${tables[kind]} native WHERE native.id=crm_import_targets.id)`).bind(kind,JSON.stringify([...created.keys()])).all<{id:string}>(),
   db.prepare(`SELECT id,record_id FROM crm_import_references WHERE record_kind=? AND id IN(SELECT value FROM json_each(?)) AND EXISTS(SELECT 1 FROM ${tables[kind]} native WHERE native.id=record_id)`).bind(kind,JSON.stringify([...recognised.keys()])).all<{id:string;record_id:string}>(),
  ]);
  for(const row of linked.results)found.set(`${kind}:${recognised.get(row.id)}`,row.record_id);
  for(const row of own.results)found.set(`${kind}:${created.get(row.id)}`,row.id);
 }));
 return found;
}
