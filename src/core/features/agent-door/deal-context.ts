import {ToolRefusal} from '../../../base/modules/agent-door/index.ts';
import {AccessError} from '../access/errors';
import {DelegationError} from '../delegation/protocol';
import type {PlatformBindings} from '../../platform/assets';
import type {RecordProjection} from '../../shared/expansion-contracts';

/** A deal's stage is saved as an id; a reader who may see that id also gets its name, as the owner's screens show it. */
export async function withStageNames(db:D1Database,records:RecordProjection[]) {
  const ids=records.flatMap(record=>record.kind==='opportunity'&&typeof record.fields.stage_id==='string'?[record.fields.stage_id]:[]);
  if(!ids.length)return records;
  const rows=(await db.prepare('SELECT id,name FROM pipeline_stages WHERE id IN(SELECT value FROM json_each(?))').bind(JSON.stringify(ids)).all<{id:string;name:string}>()).results;
  const names=new Map(rows.map(row=>[row.id,row.name]));
  return records.map(record=>{const name=names.get(String(record.fields.stage_id));return record.kind==='opportunity'&&name?{...record,stage_name:name}:record;});
}

/** The people on a deal, primary first: only contacts this same reader may read through records.read. */
export async function dealContacts(db:D1Database,dealId:string,read:(contactId:string)=>Promise<unknown>) {
  const links=(await db.prepare('SELECT contact_id AS id,is_primary AS primaryContact FROM opportunity_contacts WHERE opportunity_id=? ORDER BY is_primary DESC,created_at,contact_id LIMIT 50').bind(dealId).all<{id:string;primaryContact:number}>()).results;
  const contacts:{id:string;primary:boolean}[]=[];
  for(const link of links) {
    try {await read(link.id);contacts.push({id:link.id,primary:Boolean(link.primaryContact)});}
    catch(error) {if(!(error instanceof AccessError||error instanceof ToolRefusal||error instanceof DelegationError))throw error;}
  }
  return contacts;
}
