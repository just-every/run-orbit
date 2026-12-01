import {targetsFor,type SignalTarget} from '../ingestion/linking-repository';

const meetingDealQuery=(contacts:string)=>`FROM opportunities o
 WHERE EXISTS(SELECT 1 FROM opportunity_contacts oc
  JOIN json_each(${contacts}) c ON c.value=oc.contact_id WHERE oc.opportunity_id=o.id)`;

export const meetingDealChoicesSql=`SELECT json_group_array(json_object('id',deal.id,'title',deal.title))
 FROM (SELECT o.id,o.title ${meetingDealQuery("json_extract(p.details_json,'$.contactIds')")} ORDER BY o.title,o.id) deal`;

export async function meetingDeals(db:D1Database,contactIds:string[]){
 return (await db.prepare(`SELECT o.id,o.title ${meetingDealQuery('?')} ORDER BY o.title,o.id`)
  .bind(JSON.stringify(contactIds)).all<{id:string;title:string}>()).results;
}

export function meetingDealFence(db:D1Database,contactIds:string[],opportunityId:string){
 return db.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'capture_meeting_deal',NULL
  WHERE NOT EXISTS(SELECT 1 ${meetingDealQuery('?')} AND o.id=?)`).bind(JSON.stringify(contactIds),opportunityId);
}

/** The company of each linked contact or opportunity, so captured evidence lands on the account too. */
export async function companyTargets(db:D1Database,targets:SignalTarget[]){
 const ids=new Set<string>();
 for(const target of targets){
  const row=target.type==='contact'?await db.prepare('SELECT company_id AS id FROM contacts WHERE id=?').bind(target.id).first<{id:string|null}>():target.type==='opportunity'?await db.prepare('SELECT company_id AS id FROM opportunities WHERE id=?').bind(target.id).first<{id:string|null}>():null;
  if(row?.id)ids.add(row.id);
 }
 return [...ids].filter(id=>!targets.some(t=>t.type==='company'&&t.id===id)).map(id=>({type:'company' as const,id,basis:'Company of a linked record'}));
}
/** The records a reviewed link appends to: each contact, its company, and its opportunities (SIGNAL-004). */
export async function linkTargets(db:D1Database,contactIds:string[],companyId:string|null,basis:string,opportunityId?:string|null){
 const targets:SignalTarget[]=[];
 for(const id of contactIds){
  const contact={type:'contact' as const,id,basis};
  for(const target of opportunityId===undefined?await targetsFor(db,contact):[contact])
   if(!targets.some(t=>t.type===target.type&&t.id===target.id))targets.push(target);
 }
 if(opportunityId)targets.push({type:'opportunity',id:opportunityId,basis});
 if(!contactIds.length&&companyId)targets.push({type:'company',id:companyId,basis});
 return [...targets,...await companyTargets(db,targets)];
}
