import {createId} from '../../shared/ids';
import {discardStatements} from '../drafts/discard';
import {signedSourcePredicate} from '../ingestion/source-authority';
import {IngestionError,type SignalEvent} from '../ingestion/contracts';
import {linkTargetFence} from '../ingestion/linking-fence';
import {resolveTarget} from '../ingestion/linking-repository';
import {recordMailDatabase} from '../outreach/record-mail-storage';
import {RecordMailRepository} from '../outreach/record-mail-repository';
import {audit} from '../records/shared';
import type {LetterData} from './contract';
import {mayWrite} from './permission';

const fence=(db:D1Database,name:string,unless:string,...values:unknown[])=>
  db.prepare(`INSERT INTO runtime_controls(name,value) SELECT '${name}',NULL WHERE NOT EXISTS(${unless})`).bind(...values);

export const lettersAllowed=async(db:D1Database,source:string)=>Boolean(await db.prepare('SELECT 1 FROM client_letter_sources WHERE source_id=?').bind(source).first());
/** Outcomes stay readable for letters already taken, also after the owner stops new ones. */
export const hasLetters=async(db:D1Database,source:string)=>await lettersAllowed(db,source)
  ||Boolean(await db.prepare("SELECT 1 FROM signals WHERE source_id=? AND type='client.letter' LIMIT 1").bind(source).first());

/** The owner's own switch. Nothing a source sends and no agent reaches it. */
export async function allowLetters(db:D1Database,source:string,enabled:boolean,actor:string) {
  const owner="SELECT 1 FROM operators WHERE id=? AND setup_owner=1 AND status='active'";
  if(!await db.prepare(owner).bind(actor).first())throw new IngestionError(403,'Only the owner decides which source may send client letters.');
  if(!await db.prepare(`SELECT 1 FROM signal_sources WHERE id=? AND removed_at IS NULL AND ${signedSourcePredicate}`).bind(source).first())throw new IngestionError(404,'Source not found.');
  await db.batch([
    fence(db,'letters_owner',owner,actor),
    enabled?db.prepare('INSERT OR IGNORE INTO client_letter_sources(source_id,enabled_at) VALUES(?,?)').bind(source,new Date().toISOString())
      :db.prepare('DELETE FROM client_letter_sources WHERE source_id=?').bind(source),
    audit(db,actor,enabled?'source.letters_allowed':'source.letters_stopped','signal_source',source),
  ]);
}

/** The deal this person's conversation stands on: where the last email went, then an open one, then the latest.
 * A won deal keeps its mail as history. A lost deal is never written on. */
async function conversationDeal(db:D1Database,contactId:string) {
  return db.prepare(`SELECT o.id,o.lifecycle,(SELECT a.id FROM operators a WHERE a.id=o.owner_id AND a.status='active'
      AND NOT EXISTS(SELECT 1 FROM access_collaborators WHERE operator_id=a.id)) AS owner_id
    FROM opportunities o JOIN opportunity_contacts oc ON oc.opportunity_id=o.id AND oc.contact_id=?1
    WHERE o.lifecycle IN('open','won') ORDER BY (SELECT max(at) FROM (
        SELECT m.approved_at AS at FROM outbound_messages m WHERE m.opportunity_id=o.id AND m.contact_id=?1 AND m.state IN('accepted','delivered')
        UNION ALL SELECT m.approved_at FROM record_mail_outbound_messages m LEFT JOIN record_mail_context x ON x.draft_id=m.draft_id
          WHERE coalesce(m.opportunity_id,x.history_opportunity_id)=o.id AND m.contact_id=?1 AND m.state IN('accepted','delivered'))) DESC NULLS LAST,
      o.lifecycle='open' DESC,o.updated_at DESC,o.id LIMIT 1`)
    .bind(contactId).first<{id:string;lifecycle:string;owner_id:string|null}>();
}
const installationOwner=(db:D1Database)=>db.prepare("SELECT id FROM operators WHERE setup_owner=1 AND status='active'").first<string>('id');

interface Letter {id:string;source:string;subject:string;text:string;occurredAt:string}

/** One draft in the person's conversation, by the deal's own seller. It is only a draft: every send rule still stands before it. */
async function draftStatements(db:D1Database,letter:Letter,contactId:string,at:string,linkedBy:{type:'source'|'operator';id:string}) {
  const deal=await conversationDeal(db,contactId);
  const records=[['contact',contactId],...(deal?[['opportunity',deal.id]]:[])] as [string,string][];
  const statements=[
    db.prepare("INSERT INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,actor_id,source,payload_json) VALUES(?,'signal.recorded',?,?,?,?,?,?)")
      .bind(letter.id,letter.occurredAt,at,linkedBy.type,linkedBy.id,linkedBy.type==='source'?letter.source:'operator.review',JSON.stringify({signalId:letter.id,type:'client.letter',subject:letter.subject})),
    ...records.map(record=>db.prepare('INSERT INTO timeline_entry_records(timeline_entry_id,record_type,record_id) VALUES(?,?,?)').bind(letter.id,...record)),
  ];
  // Someone who must not be written to gets no draft. The outcome says so.
  if((await mayWrite(db,contactId))?.state==='refused')return statements;
  const writer=deal?.owner_id??await installationOwner(db);
  const contact=await db.prepare('SELECT email FROM contacts WHERE id=?').bind(contactId).first<string>('email');
  if(!writer||!contact)return statements;
  const name=await db.prepare('SELECT name FROM signal_sources WHERE id=?').bind(letter.source).first<string>('name');
  const prepared=await new RecordMailRepository(db).prepare(deal?'opportunity':'contact',deal?.id??contactId,
    {contactId,opportunityId:deal?.lifecycle==='open'?deal.id:null,subject:letter.subject,body:letter.text},writer,undefined,
    {id:letter.id,revision:1,source:letter.source,payload:{letterSignalId:letter.id,preparedBy:{label:name??letter.source}}});
  return [...statements,...prepared.statements];
}

/** What a newly received letter adds to its own saving, in the same commit. */
export async function letterAttachment(db:D1Database,source:string,event:SignalEvent) {
  const data=event.data as LetterData;
  // Only the address says who it is for. A record or domain in the event cannot put a letter on somebody else.
  const identity={...event,record:undefined,domain:undefined,identityBasis:undefined};
  const target=event.email?await resolveTarget(db,identity):undefined;
  return async(id:string,at:string)=>{
    const allowed=fence(db,'letters_allowed','SELECT 1 FROM client_letter_sources WHERE source_id=?',source);
    if(!target)return {basis:null,reason:event.email?'No single contact has this email address':'The letter names no email address',statements:[allowed]};
    return {basis:target.basis,reason:null,statements:[allowed,...linkTargetFence(db,identity,[target],false),
      ...await draftStatements(db,{id,source,subject:event.subject.trim(),text:data.text,occurredAt:event.occurredAt},target.id,at,{type:'source',id:source})]};
  };
}

/** A person says who a held letter is for. It is drafted then, exactly as on arrival. */
export async function linkLetter(db:D1Database,id:string,target:{type:string;id:string},actor:string):Promise<boolean> {
  const row=await db.prepare(`SELECT s.id,s.source_id AS source,s.subject,json_extract(s.payload_json,'$.data.text') AS text,s.occurred_at AS occurredAt
    FROM signals s JOIN unlinked_signals u ON u.signal_id=s.id AND u.resolved_at IS NULL WHERE s.id=? AND s.type='client.letter'`).bind(id).first<Letter>();
  if(!row)return false;
  if(target.type!=='contact')throw new IngestionError(400,'Choose the contact this letter is for.');
  if(!await db.prepare('SELECT 1 FROM contacts WHERE id=?').bind(target.id).first())throw new IngestionError(404,'Record not found.');
  const at=new Date().toISOString();
  await db.batch([
    fence(db,'letter_waiting','SELECT 1 FROM unlinked_signals WHERE signal_id=? AND resolved_at IS NULL',id),
    ...await draftStatements(db,{...row,subject:row.subject.trim()},target.id,at,{type:'operator',id:actor}),
    db.prepare('UPDATE unlinked_signals SET resolved_at=? WHERE signal_id=?').bind(at,id),
    audit(db,actor,'letter.linked','signal',id,{contactId:target.id}),
  ]);
  return true;
}

/** Write a letter's draft again after the conversation moved on. The old text goes in the same commit, so there is never a second. */
export async function rewriteLetter(db:D1Database,letter:{id:string;draftId:string|null},
  place:{kind:'contact'|'company'|'opportunity';id:string;contactId:string;opportunityId?:string|null},content:{subject:string;body:string},actor:string) {
  const mail=recordMailDatabase(db),at=new Date().toISOString();
  const revision=await db.prepare(`SELECT max(revision) AS revision FROM (SELECT revision FROM record_mail_drafts WHERE id=?1
    UNION ALL SELECT json_extract(t.payload_json,'$.revision') FROM timeline_entry_records r JOIN timeline_entries t ON t.id=r.timeline_entry_id
      WHERE r.record_type='contact' AND r.record_id=?2 AND t.kind='draft.discarded' AND json_extract(t.payload_json,'$.draftId')=?1)`)
    .bind(letter.id,place.contactId).first<number>('revision')??0;
  const prepared=await new RecordMailRepository(db).prepare(place.kind,place.id,{contactId:place.contactId,...content,
    ...(place.opportunityId!==undefined?{opportunityId:place.opportunityId}:{})},actor,undefined,{id:letter.id,revision:revision+1,payload:{letterSignalId:letter.id}});
  await mail.batch([...(letter.draftId?discardStatements(mail,letter.id,revision,actor,at,createId()):[]),...prepared.statements]);
  return {id:letter.id};
}
