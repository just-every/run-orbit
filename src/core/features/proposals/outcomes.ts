import {z} from 'zod';
import {ToolRefusal,type ToolContext} from '../../../base/modules/agent-door/index.ts';
import type {PlatformBindings} from '../../platform/assets';
import {payloadHash} from '../../platform/source-security';
import {createId} from '../../shared/ids';
import {AgentAccess,agentDatabase} from '../agent-door/native-access';
import {IngestionRepository} from '../ingestion/repository';
import {proposalSourceId} from '../ingestion/source-authority';
import type {SignalTarget} from '../ingestion/linking-repository';
import {contactEmailKey} from '../records/identity';

const statuses=['sent','changed','signed','declined','expired','withdrawn'] as const;
const text=(max:number)=>z.string().trim().min(1).max(max);
const recordId=text(200);

export const proposalInput=z.strictObject({
  opportunity_id:recordId.describe('The deal the proposal was made for.'),
  source:text(100).describe('The proposal tool’s name. Use the same name every time.'),
  proposal_id:text(200).describe('The proposal’s id in that tool.'),
  revision:z.number().int().min(1).max(1_000_000).describe('The revision this outcome is about, from that tool. Use 1 if it has none.'),
  status:z.enum(statuses).describe('changed: a new revision was made that the buyer has not been sent yet. signed: the buyer accepted it.'),
  occurred_at:z.union([z.iso.datetime({offset:true}),z.number().int().min(1_000_000_000_000).max(9_999_999_999_999)])
    .describe('When that happened in that tool, not when you read it: an ISO time with its zone, or milliseconds since 1970 as many tools give it. If the tool gives none, use the time you read it.'),
  title:text(200),
  buyer_email:z.email().max(320).describe('The address the proposal was made for. It must be a contact on this deal; it is checked and not stored with the record.'),
  amount_minor:z.number().int().min(0).max(100_000_000_000).optional().describe('Total in the currency’s smallest unit, such as cents. Give currency with it.'),
  currency:z.string().regex(/^[A-Z]{3}$/).optional(),
  url:z.url({protocol:/^https$/}).max(1000).optional().describe('Where a teammate opens it. Never a buyer’s private signing link.'),
  note:text(500).optional().describe('Such as the buyer’s reason for declining.'),
});
export const proposalFilter=z.strictObject({
  opportunity_id:recordId.optional(),proposal_id:text(200).optional(),status:z.enum(statuses).optional(),
  limit:z.number().int().min(1).max(100).optional(),
});
type ProposalInput=z.infer<typeof proposalInput>;
interface Row {id:string;subject:string;payload_json:string;received_at:string;opportunity_id:string|null;deal_title:string|null;deal_lifecycle:string|null}

const refuse=(message:string,field:string,next:string)=>new ToolRefusal('invalid_arguments',message,{field,next});
/** The door checks the JSON schema first. Trimming and URL rules can still refuse a value, and the refusal names it. */
function read<T>(schema:z.ZodType<T>,raw:unknown):T {
  const parsed=schema.safeParse(raw);
  if(parsed.success)return parsed.data;
  const issue=parsed.error.issues[0]!;
  throw new ToolRefusal('invalid_arguments',issue.message,{field:issue.path.join('.')||'proposal'});
}
const said={sent:'sent',changed:'changed, not sent yet',signed:'signed',declined:'declined',expired:'expired',withdrawn:'withdrawn'};
function amount(minor:number|undefined,currency:string|undefined) {
  if(minor===undefined||!currency)return '';
  const format=new Intl.NumberFormat('en-US',{style:'currency',currency});
  return format.format(minor/10**(format.resolvedOptions().maximumFractionDigits??2));
}
const select=`SELECT s.id,s.subject,s.payload_json,s.received_at,o.id AS opportunity_id,o.title AS deal_title,o.lifecycle AS deal_lifecycle
  FROM signals s LEFT JOIN signal_links l ON l.signal_id=s.id AND l.record_type='opportunity' LEFT JOIN opportunities o ON o.id=l.record_id
  WHERE s.source_id=?`;
const facts=(row:Row)=>JSON.parse(row.payload_json).proposal as Omit<ProposalInput,'opportunity_id'|'buyer_email'|'occurred_at'>&{occurred_at:string};

/** What the agent read in another proposal tool, kept as immutable evidence on the deal it belongs to. */
export class ProposalOutcomes {
  static async record(bindings:PlatformBindings,ctx:ToolContext,raw:unknown) {
    const {opportunity_id:dealId,buyer_email:buyer,...input}=read(proposalInput,Object.fromEntries(Object.entries(raw as object).filter(([key])=>key in proposalInput.shape))),at=new Date(ctx.now()).toISOString();
    const occurredAt=new Date(input.occurred_at).toISOString(),db=bindings.DB;
    if(occurredAt>at)throw refuse('occurred_at is in the future. Nothing was saved.','occurred_at','Resend with the time the proposal tool gives for what already happened.');
    if((input.amount_minor===undefined)!==(input.currency===undefined))throw refuse('An amount needs its currency, and a currency its amount. Nothing was saved.','currency','Resend with both, or with neither.');
    // The proposal's own identity, whatever the capitals or spacing of the tool's name, prefixes each of its outcomes.
    const proposal='proposal:'+(await payloadHash(`${input.source.normalize('NFKC').toLowerCase().replace(/\s+/g,' ')}|${input.proposal_id}`)).slice(0,40);
    const eventId=`${proposal}:${input.revision}:${input.status}`;
    const saved={...input,occurred_at:occurredAt},payload=JSON.stringify({proposal:saved});
    const answer=(row:Row,recorded:boolean)=>({recorded,signal_id:row.id,subject:row.subject,recorded_at:row.received_at,proposal:facts(row)});
    const prior=async()=>{
      const rows=(await db.prepare(`${select} AND substr(s.source_event_id,1,?)=?`).bind(proposalSourceId,proposal.length+1,proposal+':').all<Row&{source_event_id:string}>()).results;
      const elsewhere=rows.find(row=>row.opportunity_id&&row.opportunity_id!==dealId);
      if(elsewhere)throw refuse(`This proposal is already recorded on another deal, ${elsewhere.deal_title} (${elsewhere.opportunity_id}). Nothing was saved.`,'opportunity_id',
        'Resend with that deal’s id. If the first record was on the wrong deal, tell the person you work for.');
      const row=rows.find(row=>{const one=facts(row);return one.revision===input.revision&&one.status===input.status;});
      if(!row)return null;
      const before=facts(row),different=(['amount_minor','currency'] as const).filter(key=>before[key]!==saved[key]);
      if(different.length)throw refuse(`This outcome is already recorded with a different ${different.join(' and ')}: ${different.map(key=>`${key} ${before[key]??'not given'}`).join(', ')}. The saved record was kept.`,different[0]!,
        'Read the proposal again in its tool. If the saved record is right, carry on; if it is wrong, tell the person you work for.');
      return row;
    };
    const known=await prior();
    if(known)return answer(known,false);

    const key=contactEmailKey(buyer);
    const contact=await db.prepare(`SELECT c.id FROM contacts c JOIN opportunity_contacts oc ON oc.contact_id=c.id WHERE oc.opportunity_id=?
      AND c.id IN(SELECT id FROM contacts WHERE email_key=? UNION SELECT survivor_id FROM record_aliases WHERE record_type='contact' AND identity_key=?)`).bind(dealId,key,key).first<{id:string}>();
    if(!contact)throw refuse('That buyer is not a contact on this deal. Nothing was saved.','buyer_email',
      'Check you have the right deal: orbit.records.list with the buyer’s address finds the contact. If the deal is right and the person is new to it, create the contact if needed, set the deal’s contact_ids with orbit.records.update (keep the ones already there), then resend with a new idempotency_key.');

    const access=new AgentAccess(bindings,ctx),actor=await access.fullOperator(),guarded=agentDatabase(db,access,actor,ctx),id=createId(Date.parse(at));
    const subject=[`Proposal ${said[input.status]}: ${input.title}`,`revision ${input.revision}`,amount(input.amount_minor,input.currency),input.note].filter(Boolean).join(' · ').slice(0,500);
    const type=`${proposalSourceId}:${input.status}`,basis='Buyer is a contact on this deal';
    const targets:SignalTarget[]=[{type:'opportunity',id:dealId,basis},{type:'contact',id:contact.id,basis}];
    try {
      await guarded.batch([
        guarded.prepare("INSERT OR IGNORE INTO signal_sources(id,name,type,enabled,created_at,updated_at) VALUES(?,'Proposals','proposal_record',1,?,?)").bind(proposalSourceId,at,at),
        // The agent reports what it read in another tool; Orbit did not observe it.
        guarded.prepare('INSERT INTO signals(id,source_id,source_event_id,type,subject,occurred_at,received_at,payload_hash,confidence,linking_basis,created_at,payload_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
          .bind(id,proposalSourceId,eventId,type,subject,occurredAt,at,await payloadHash(payload),'inferred',basis,at,payload),
        guarded.prepare('UPDATE signal_sources SET last_accepted_at=? WHERE id=?').bind(at,proposalSourceId),
        ...await new IngestionRepository(guarded).linkStatements(id,{eventId,type,subject,occurredAt,record:{type:'opportunity',id:dealId}},targets,ctx.person.id,at,'operator',input.source),
      ]);
    } catch(error) {
      // Another call saved the same outcome first.
      const first=await prior();
      if(first)return answer(first,false);
      throw error;
    }
    return {recorded:true,signal_id:id,subject,recorded_at:at,proposal:saved};
  }

  static async list(db:D1Database,raw:unknown) {
    const filter=read(proposalFilter,raw),limit=filter.limit??50;
    const rows=(await db.prepare(`WITH latest AS (SELECT s.id,row_number() OVER(PARTITION BY substr(s.source_event_id,1,49)
        ORDER BY json_extract(s.payload_json,'$.proposal.revision') DESC,
          CASE json_extract(s.payload_json,'$.proposal.status') WHEN 'changed' THEN 0 WHEN 'sent' THEN 1 ELSE 2 END DESC,s.occurred_at DESC,s.id DESC) AS place FROM signals s WHERE s.source_id=?)
      ${select} AND s.id IN(SELECT id FROM latest WHERE place=1) AND (? IS NULL OR o.id=?) AND (? IS NULL OR json_extract(s.payload_json,'$.proposal.proposal_id')=?)
        AND (? IS NULL OR json_extract(s.payload_json,'$.proposal.status')=?) ORDER BY s.occurred_at DESC,s.id DESC LIMIT ?`)
      .bind(proposalSourceId,proposalSourceId,...[filter.opportunity_id,filter.proposal_id,filter.status].flatMap(value=>[value??null,value??null]),limit+1).all<Row>()).results;
    return {proposals:rows.slice(0,limit).map(row=>({...facts(row),recorded_at:row.received_at,signal_id:row.id,
      deal:row.opportunity_id?{id:row.opportunity_id,title:row.deal_title,lifecycle:row.deal_lifecycle}:null})),incomplete:rows.length>limit};
  }
}
