import {ToolRefusal} from '../../../base/modules/agent-door/index.ts';
import {AccessError} from '../access/errors';
import {DelegationError} from '../delegation/protocol';
import {amongWithoutDealYet} from '../opportunities/reader-no-deal-yet';
import type {AccessService} from '../access/service';
import type {PlatformBindings} from '../../platform/assets';
import type {ActorContext,RecordProjection} from '../../shared/expansion-contracts';

/** Who reads, as the records themselves are read for them. */
interface Reader {access:AccessService;actor:ActorContext}

/** The currency every deal value in this workspace is in. */
export const workspaceCurrency = (db:D1Database) => db.prepare("SELECT currency FROM workspace_settings WHERE id='workspace'").first<string>('currency');

/** Orbit stores no price as 0. A reader gets null, so an unpriced deal is never taken for a free one. */
export const withKnownValue = (record:RecordProjection):RecordProjection =>
  record.kind==='opportunity' && record.fields.value_cents===0 ? {...record,fields:{...record.fields,value_cents:null}} : record;

/** A list shows the people being approached beside the deals, marked, so that nobody counts them as deals. */
async function withoutDealMarked({access,actor}:Reader,records:RecordProjection[]) {
  const marked=await amongWithoutDealYet(access,actor,records.flatMap(record=>record.kind==='opportunity'?[record.ref.id]:[]));
  return records.map(record=>marked.has(record.ref.id)?{...record,no_deal_yet:true}:record);
}

/** A deal's stage is saved as an id; a reader who may see that id also gets its name, as the owner's screens show it. */
export async function withStageNames(reader:Reader,saved:RecordProjection[]) {
  const {db}=reader.access,records=await withoutDealMarked(reader,saved.map(withKnownValue));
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
