import {deny,exactSelection,type Grant} from './protocol';

/** Each readable target kind, its table and the column a person knows it by. */
const tables={
 opportunities:{kind:'crm.opportunity',label:'Opportunities',name:'title'},
 contacts:{kind:'crm.contact',label:'Contacts',name:"COALESCE(NULLIF(name,''),email)"},
 companies:{kind:'crm.company',label:'Companies',name:'name'},
 signals:{kind:'crm.signal',label:'Signals',name:"COALESCE(NULLIF(subject,''),type)"},
} as const;
export const pickerKinds={...tables,handoff_tasks:{kind:'crm.handoff',label:'Handoff tasks',name:'title'}} as const;
export interface ListedRecord{target:string;kind:string;name:string}

/** The records a delegation may read, by name: its selected targets, plus the handoffs on legacy grants’ selected
 * opportunities, exactly the targets /evidence accepts. Names and target IDs only; nothing else is read out. */
export async function readableRecords(db:D1Database,grant:Grant):Promise<ListedRecord[]>{
 if(!JSON.parse(grant.scopes_json).includes('crm.evidence.read'))deny(403,'SCOPE_DENIED');
 return grantRecords(db,grant);
}
export function grantRecords(db:D1Database,grant:Pick<Grant,'targets_json'|'id'>){
 return recordsFor(db,JSON.parse(grant.targets_json),!exactSelection(grant));
}
/** Resolve the exact selection in one D1 statement, irrespective of page size.
 * Index lookups use bound IDs. Preserve consent order and deduplicate a handoff
 * selected both directly and through its opportunity. */
export async function recordsFor(db:D1Database,targets:readonly string[],includeHandoffs=false):Promise<ListedRecord[]>{
 if(!targets.length)return [];
 const parts=targets.map(target=>target.split('/'));
 const matches=Object.entries(tables).map(([table,source])=>`
  SELECT s.position, s.category||'/'||s.record_id target, '${source.kind}' kind, ${source.name} name, '' created
  FROM selected s JOIN ${table} r ON r.id=s.record_id
  WHERE s.category='${table}' AND s.task_id IS NULL`);
 matches.push(`
  SELECT s.position,'opportunities/'||s.record_id||'/handoffs/'||h.id,'crm.handoff',h.title,h.created_at
  FROM selected s JOIN handoff_tasks h ON h.opportunity_id=s.record_id
  WHERE s.category='opportunities' AND (s.task_id=h.id OR (s.task_id IS NULL AND ?2))`);
 const result=await db.prepare(`WITH selected AS (
   SELECT key position, json_extract(value,'$[0]') category, json_extract(value,'$[1]') record_id,
    json_extract(value,'$[3]') task_id
   FROM json_each(?1)
  )
  ${matches.join(' UNION ALL ')}
  ORDER BY position,created,target`).bind(JSON.stringify(parts),includeHandoffs?1:0).all<ListedRecord>();
 const records:ListedRecord[]=[],seen=new Set<string>();
 for(const {target,kind,name} of result.results){
  if(!seen.has(target)){seen.add(target);records.push({target,kind,name:name??target});}
 }
 return records;
}

/** One page of readableRecords, narrowed by kind and a case-insensitive name search. */
export function listingPage(records:ListedRecord[],query:{q?:string;kind?:string;cursor?:string;limit?:string}){
 const limit=query.limit===undefined?50:Number(query.limit),offset=query.cursor===undefined?0:Number(query.cursor);
 if(!Number.isInteger(limit)||limit<1||limit>100||!Number.isInteger(offset)||offset<0||(query.q?.length??0)>200)deny(400,'INVALID_REQUEST');
 if(query.kind!==undefined&&!Object.values(pickerKinds).some(t=>t.kind===query.kind))deny(400,'INVALID_REQUEST');
 const needle=query.q?.trim().toLowerCase()??'',matching=records.filter(record=>(!query.kind||record.kind===query.kind)&&(!needle||record.name.toLowerCase().includes(needle)));
 const items=matching.slice(offset,offset+limit);
 return{items,nextCursor:offset+limit<matching.length?String(offset+limit):null};
}
