import {ToolRefusal} from '../../../base/modules/agent-door/index.ts';
import {payloadHash} from '../../platform/source-security';
import {websiteEnquiryBasis} from '../ingestion/source-authority';
import {marketingWithdrawnSql} from '../prospecting/inquiry-authority';
import {customerSignalSql} from '../signals/test-events';
import {refused} from './answers';
import {conversationMail,safeMessageId,unavailable} from './conversation-history';
import {mayRefuse,plainStop} from './reply-reading';

/** People who have written to us, and clients. A good assistant answers them,
 * writes to them about something new, and stops chasing after a while. */
const unansweredInARow = 3, thenEveryDays = 30;
const day = 86_400_000;

const refusal = (message:string,next:string,details:object={}) =>
  new ToolRefusal('resource_unavailable',message+' Nothing was sent.',{reason:message,next,...details});

/** `letter`: a reply or an email brought from another CRM, which the reader may have to judge. */
interface Written {id:string|null;kind:'reply'|'brought'|'unlinked'|'form'|'enquiry';subject:string;body:string}
const letter = (row:Written) => row.kind==='reply' || row.kind==='brought';
// What a website adds about the visit is not the person speaking.
const aboutTheVisit = ['page','revision','source','medium','campaign'];

/** Everything this person has written since a person last lifted their stop,
 * including a letter still waiting to be linked, a form message, a website
 * enquiry and the mail brought with the company's history from another CRM. */
async function written(db:D1Database,contactId:string) {
  const {results} = await db.prepare(`WITH person AS (SELECT id,lower(trim(email)) AS email,coalesce((SELECT max(t.recorded_at) FROM timeline_entries t
      JOIN timeline_entry_records r ON r.timeline_entry_id=t.id AND r.record_type='contact' AND r.record_id=?1
      WHERE t.kind='contactability.cleared'),'') AS lifted FROM contacts WHERE id=?1)
    SELECT s.id,'reply' AS kind,s.subject,coalesce(json_extract(s.payload_json,'$.data.body'),
        (SELECT c.body FROM capture_items c WHERE c.signal_id=s.id AND c.kind='message' LIMIT 1),'') AS body
      FROM person p JOIN signal_links l ON l.record_type='contact' AND l.record_id=p.id
      JOIN signals s ON s.id=l.signal_id AND s.type='email.replied' AND s.received_at>p.lifted
    UNION ALL SELECT t.id,'brought',coalesce(json_extract(t.payload_json,'$.subject'),''),coalesce(json_extract(t.payload_json,'$.text'),'')
      FROM person p JOIN timeline_entry_records r ON r.record_type='contact' AND r.record_id=p.id
      JOIN timeline_entries t ON t.id=r.timeline_entry_id AND t.kind='import.email' AND json_extract(t.payload_json,'$.direction')='received' AND t.occurred_at>p.lifted
    UNION ALL SELECT NULL,'unlinked',u.subject,u.body FROM person p JOIN unlinked_replies u ON lower(trim(u.sender))=p.email AND u.occurred_at>p.lifted
    UNION ALL SELECT NULL,'form','',m.values_json FROM person p JOIN marketing_form_submissions m ON m.contact_id=p.id AND m.created_at>p.lifted
    UNION ALL SELECT s.id,'enquiry','',coalesce(json_extract(s.payload_json,'$.data'),'{}') FROM person p JOIN signal_links l ON l.record_type='contact' AND l.record_id=p.id
      JOIN signals s ON s.id=l.signal_id AND s.type='form.submitted' AND s.linking_basis='${websiteEnquiryBasis}' AND s.received_at>p.lifted`)
    .bind(contactId).all<Written>();
  return results.map(row=>row.kind!=='form' && row.kind!=='enquiry' ? row
    : {...row,body:Object.entries(JSON.parse(row.body) as Record<string,unknown>)
      .filter(([field,value])=>typeof value==='string' && !(row.kind==='enquiry' && aboutTheVisit.includes(field))).map(([,value])=>value).join('\n\n')});
}

/** Our own words, which their letters may quote. */
const sentTo = async(db:D1Database,contactId:string) => (await db.prepare(`WITH ${conversationMail}
  SELECT subject,body FROM mail WHERE contact_id=?1 AND state IN ('accepted','delivered')
  UNION ALL SELECT coalesce(json_extract(t.payload_json,'$.subject'),''),coalesce(json_extract(t.payload_json,'$.text'),'') FROM timeline_entry_records r
    JOIN timeline_entries t ON t.id=r.timeline_entry_id AND t.kind='import.email' AND json_extract(t.payload_json,'$.direction')='sent'
    WHERE r.record_type='contact' AND r.record_id=?1`).bind(contactId).all<{subject:string;body:string}>())
  .results.flatMap(row=>[row.subject,row.body]);

/** What this person wrote that plainly asks to be left alone. */
export async function askedToStop(db:D1Database,contactId:string) {
  const [letters,sent] = await Promise.all([written(db,contactId),sentTo(db,contactId)]);
  return letters.find(row=>plainStop(row.subject,row.body,sent)) ?? null;
}

/** The one stop no reading can lift. Every email an agent sends passes it. */
export async function refuseStopped(db:D1Database,contactId:string) {
  const stop = await askedToStop(db,contactId);
  if (stop) throw refusal('This person asked not to be written to.',
    'Record it with orbit.contacts.record_refusal, then leave them alone in every channel. Only a person can lift a refusal, in Orbit.',
    {field:'contact_id',...(stop.id ? {signal_ids:[stop.id]} : {})});
}

/** A letter nobody has linked to its writer may say anything, a stop included. */
export async function refuseUnlinked(db:D1Database,contactId:string) {
  if (await db.prepare('SELECT 1 FROM unlinked_replies u JOIN contacts c ON c.id=? AND lower(trim(c.email))=lower(trim(u.sender)) WHERE u.opportunity_id IS NULL')
    .bind(contactId).first()) throw refusal('A letter from this person has not been linked to them yet, so nobody has read it here.',
    'Ask a person to link it in Orbit (Review, Unlinked replies). Then read it with orbit.signals.list and answer it.');
}

/** Letters that could be a refusal and that no earlier letter of ours says how it read. */
async function unread(db:D1Database,contactId:string) {
  const [theirs,sent] = await Promise.all([written(db,contactId),sentTo(db,contactId)]);
  const letters = theirs.filter(row=>letter(row) && mayRefuse(row.subject,row.body,sent)).map(row=>row.id!);
  const {results} = await db.prepare(`SELECT DISTINCT j.value AS id FROM timeline_entries t
    JOIN timeline_entry_records r ON r.timeline_entry_id=t.id AND r.record_type='contact' AND r.record_id=?
    JOIN json_each(t.payload_json,'$.signalIds') j WHERE t.kind='reply.read'`).bind(contactId).all<{id:string}>();
  return letters.filter(id=>!results.some(row=>row.id===id));
}

/** Has written to us, or bought from us. Everybody else is still a stranger. */
export const isKnown = async(db:D1Database,contactId:string) => Boolean(await db.prepare(`SELECT 1 WHERE EXISTS(
    SELECT 1 FROM signal_links l JOIN signals s ON s.id=l.signal_id AND s.type='email.replied' WHERE l.record_type='contact' AND l.record_id=?1)
  OR EXISTS(SELECT 1 FROM opportunity_contacts oc JOIN opportunities o ON o.id=oc.opportunity_id AND o.lifecycle='won' WHERE oc.contact_id=?1)`)
  .bind(contactId).first());

/** They wrote to the old CRM's mailbox after the last letter Orbit knows. */
const wroteElsewhere = (contact:string,since:string) => `EXISTS(SELECT 1 FROM timeline_entry_records r JOIN timeline_entries t ON t.id=r.timeline_entry_id
  WHERE r.record_type='contact' AND r.record_id=${contact} AND t.kind='import.email' AND json_extract(t.payload_json,'$.direction')='received' AND t.occurred_at>${since})`;

interface Reply {
  id:string;source_event_id:string;subject:string;payload_json:string;received_at:string;occurred_at:string;payload_hash:string;
}
interface Accepted {
  id:string;store:string;acceptance:string;message_id:string;reference_ids:string|null;subject:string;body:string;approved_at:string;recorded_at:string;
}

/** Every accepted letter to and from one person, across their deals and both mail stores, newest first. */
export async function letterThread(db:D1Database,contact:string) {
  const [{results:rows},{results:messages},unsettled] =await Promise.all([
    db.prepare(`SELECT id,source_event_id,subject,payload_json,received_at,occurred_at,payload_hash FROM signals s
      WHERE s.type='email.replied' AND EXISTS(SELECT 1 FROM signal_links l WHERE l.signal_id=s.id AND l.record_type='contact' AND l.record_id=?)
      ORDER BY received_at DESC,id`).bind(contact).all<Reply>(),
    db.prepare(`WITH ${conversationMail}
      SELECT m.id,m.store,m.message_id,m.reference_ids,m.subject,m.body,m.approved_at,t.id AS acceptance,t.recorded_at
      FROM mail m JOIN timeline_entries t ON t.kind='message.accepted' AND json_extract(t.payload_json,'$.messageId')=m.id
      WHERE m.contact_id=? AND m.state IN ('accepted','delivered') ORDER BY m.approved_at DESC,m.id`).bind(contact).all<Accepted>(),
    db.prepare(`WITH ${conversationMail} SELECT id,state FROM mail WHERE contact_id=? AND state NOT IN ('accepted','delivered','failed')
      AND NOT (state='cancelled' AND first_attempt_at IS NULL) LIMIT 1`).bind(contact).first<{id:string;state:string}>(),
  ]);
  if (unsettled) throw refusal(`An earlier email to this person is still ${unsettled.state}.`,
    `Read orbit://outreach/${unsettled.id} (drafts:read). Write again once it is settled, or leave a bounced address to the deal’s owner.`,{message_id:unsettled.id});

  const latest = rows[0], last = messages[0];
  return {rows,messages,latest,last,waiting:Boolean(latest && last && latest.received_at>last.recorded_at),
    // Letters whose order is unclear need a person until one of ours has answered them.
    unclear:rows.some((row,index)=>index>0 && rows[index-1]!.received_at>(last?.recorded_at??'')
      && (row.received_at===rows[index-1]!.received_at || row.occurred_at>rows[index-1]!.occurred_at))};
}

export const selectLatest = 'Select the latest verified letter from this person. Conflicting or incomplete history needs native review.';
const readAll = 'Read the draft with orbit.drafts.read and thread true';

/** What each of their letters says, and the evidence it rests on. One that cannot be shown whole stops the read. */
export function readLetters(rows:readonly Reply[]) {
  return Promise.all(rows.map(async row=>{
    let event;
    try { event = JSON.parse(row.payload_json); }
    catch { unavailable('Unreadable reply evidence needs native review.'); }
    // A person linked this letter by hand. It started a thread of its own.
    const linked = row.payload_hash==='reviewed', data = event?.data;
    const refs = typeof data?.references==='string' ? [...new Set(data.references.trim().split(/\s+/))].filter(Boolean) as string[] : [];
    if (!safeMessageId(row.source_event_id) || !linked && (refs.length!==1 || !safeMessageId(refs[0]!))
      || event.eventId!==row.source_event_id || event.subject!==row.subject || event.type!=='email.replied'
      || typeof data?.body!=='string' || !data.body.trim())
      unavailable('A letter from this person is incomplete or was only reported, so Orbit cannot show what it says. A person has to write this one.');
    return {text:[row.id,row.source_event_id,row.subject,data.body as string] as const,
      evidence:{id:row.id,event:row.source_event_id,linked,receipt:'reply:'+await payloadHash(row.source_event_id),
        reference:linked ? null : refs[0],payload:row.payload_json,hash:row.payload_hash,received:row.received_at,occurred:row.occurred_at}};
  }));
}

/** The digest an answer carries: the whole thread, newest first, and the exact draft. */
export const clearRequest = (ids:{contact_id:unknown;opportunity_id:unknown;evidence_id:unknown;message_id:unknown;reply_signal_id:unknown},
  messages:readonly {id:string;subject:string;body:string}[],inbound:readonly (readonly string[])[],
  draft:{id:unknown;revision:unknown;recipientEmail:string;subject:string;body:string}) => payloadHash(JSON.stringify([
    'clear-request-v1',ids.contact_id,ids.opportunity_id,ids.evidence_id,ids.message_id,ids.reply_signal_id,
    messages.map(m=>[m.id,m.subject,m.body]),
    inbound,
    [draft.id,draft.revision,draft.recipientEmail,draft.subject,draft.body],
  ]));

/** Check the whole correspondence with one person against the letter this call would send. */
export async function correspondence(db:D1Database,args:Record<string,unknown>,now:number) {
  const contact = String(args.contact_id), {rows,messages,latest,last,waiting,unclear} = await letterThread(db,contact);
  if (latest && args.reply_signal_id!==null && latest.id!==args.reply_signal_id) throw refusal(`This person has written since: ${latest.id} is their latest letter.`,
    `${readAll}. If your answer still fits every letter, pass the answer fields it gives.`,{field:'reply_signal_id',signal_ids:[latest.id]});
  if (args.reply_signal_id!==null && !latest || unclear) unavailable(selectLatest);
  if (!last) throw refusal('Orbit holds no accepted email to this person.','A first email goes through orbit.prospects.contact.',{field:'message_id'});
  // A letter written after a deal is won or lost names no deal, so mail read by deal misses it.
  if (last.id!==args.message_id) throw refusal('message_id is not the latest accepted email to this person.',
    `The latest is ${last.id}, approved ${last.approved_at}. ${readAll}: it shows every letter, also one that names no deal, and what this call needs.`,{field:'message_id',message_id:last.id});
  if (messages.some(message=>!safeMessageId(message.message_id))) unavailable('An earlier email to this person has no usable thread identity.');

  const letters = await readLetters(rows), replies = letters.map(letter=>letter.evidence);
  if (args.reply_signal_id!==null && !waiting) unavailable('That letter was already answered. To write again pass reply_signal_id null.');
  if (args.reply_signal_id===null) {
    if (args.clear_request_sha256!==undefined) unavailable('A request review requires a verified reply.');
    if (await db.prepare(`SELECT 1 WHERE ${marketingWithdrawnSql('?1')}`).bind(contact).first()) throw refusal('This person withdrew their agreement to marketing, so you may answer their letters and not start one.',
      'Leave them until they write. Then answer that letter.',{field:'reply_signal_id'});
    if (waiting) throw refusal('Their latest letter is still unanswered.',`${readAll}, then answer it with the answer fields that read gives.`,{field:'reply_signal_id',signal_ids:[latest!.id]});
    const chased = messages.filter(message=>!latest || message.recorded_at>latest.received_at).length;
    const next = Date.parse(last.recorded_at)+thenEveryDays*day;
    if (chased>=unansweredInARow && now<next) throw refused('sending_limit',{retry_at:new Date(next).toISOString(),
      reason:`they have not answered the last ${chased} letters. After ${unansweredInARow} in a row write at most every ${thenEveryDays} days`});
  }
  const since = waiting ? latest!.received_at : last.recorded_at;
  if (await db.prepare(`SELECT 1 WHERE ${wroteElsewhere('?1','?2')}`).bind(contact,since).first()) throw refusal('A newer letter from this person came with the history from another CRM.',
    'Read it with orbit.records.history on the person. A person answers it from the mailbox it reached: save that as a task for the deal’s owner with orbit.tasks.create.');
  const open = await unread(db,contact);
  const reading = typeof args.reading==='string' ? args.reading.trim() : '';
  if (open.length && !reading) throw refusal('A letter from this person could be a refusal, so say how you read it.',
    'Read the letters in signal_ids with orbit.signals.read, or on the person with orbit.records.history when they came from another CRM. If they do not want to hear from us, record it with orbit.contacts.record_refusal and do not write. Otherwise resend with reading: what they said and why this letter is welcome. It is kept on their record.',
    {field:'reading',signal_ids:open});
  return {replies,messages,inbound:letters.map(letter=>letter.text),reading:open.length ? {text:reading,signalIds:open} : null,since};
}

/** A letter answers in the thread it belongs to. A new subject starts its own. */
export function threadFor(subject:string,messages:readonly Accepted[]) {
  const topic = (text:string) => text.replace(/^\s*((re|aw|fwd?|wg|rv)\s*:\s*)+/i,'').trim().toLowerCase();
  return messages.find(message=>topic(message.subject)===topic(subject))?.message_id ?? '';
}

/** A closed deal keeps its mail as history, so its draft names the deal there. */
export const draftOnDeal = (record:boolean) => record ? `(d.opportunity_id=o.id OR d.opportunity_id IS NULL
  AND EXISTS(SELECT 1 FROM record_mail_context x WHERE x.draft_id=d.id AND x.history_opportunity_id=o.id))` : 'd.opportunity_id=o.id';

/** The correspondence read above must still be all there is, letter by letter.
 * The only exemption during the second check is this execution's own message (?4). */
export const sameCorrespondence = `
  AND d.created_at>json_extract(?6,'$.since')
  AND (SELECT count(*) FROM mail x WHERE x.contact_id=c.id AND x.state IN ('accepted','delivered') AND x.id IS NOT ?4)=json_array_length(?6,'$.messages')
  AND (SELECT count(*) FROM json_each(?6,'$.messages') a
    JOIN mail x ON x.id=json_extract(a.value,'$.id') AND x.store=json_extract(a.value,'$.store')
      AND x.message_id=json_extract(a.value,'$.message_id') AND x.reference_ids IS json_extract(a.value,'$.reference_ids')
      AND x.approved_at=json_extract(a.value,'$.approved_at')
      AND x.subject=json_extract(a.value,'$.subject') AND x.body=json_extract(a.value,'$.body')
      AND x.state IN ('accepted','delivered') AND x.contact_id=c.id AND x.operator_id=?2
      AND lower(trim(x.recipient_email))=lower(trim(d.recipient_email))
      AND (SELECT count(*) FROM mail y WHERE y.id=x.id OR y.message_id=x.message_id)=1
      AND NOT EXISTS(SELECT 1 FROM timeline_entries h WHERE h.kind IN
        ('provider.bounce','provider.dropped','provider.unsubscribe','provider.group_unsubscribe','provider.spamreport')
        AND json_extract(h.payload_json,'$.messageId')=x.id)
    JOIN timeline_entries accepted ON accepted.id=json_extract(a.value,'$.acceptance')
      AND accepted.kind='message.accepted' AND accepted.source IN ('outreach','workbench')
      AND accepted.recorded_at=json_extract(a.value,'$.recorded_at') AND accepted.recorded_at>=x.approved_at
      AND json_extract(accepted.payload_json,'$.messageId')=x.id AND json_extract(accepted.payload_json,'$.recipient')=x.recipient_email
      AND json_extract(accepted.payload_json,'$.subject')=x.subject AND json_extract(accepted.payload_json,'$.body')=x.body
  )=json_array_length(?6,'$.messages')
  AND (SELECT count(*) FROM signals s JOIN signal_links l ON l.signal_id=s.id AND l.record_type='contact' AND l.record_id=c.id
    WHERE s.type='email.replied')=json_array_length(?6,'$.replies')
  AND (SELECT count(*) FROM json_each(?6,'$.replies') q
    JOIN signals s ON s.id=json_extract(q.value,'$.id') AND s.type='email.replied' AND s.confidence='observed'
      AND s.source_id='sendgrid-replies' AND s.source_event_id=json_extract(q.value,'$.event')
      AND s.payload_json=json_extract(q.value,'$.payload') AND ${customerSignalSql()}
      AND s.payload_hash=json_extract(q.value,'$.hash') AND s.received_at=json_extract(q.value,'$.received')
      AND json_extract(s.payload_json,'$.data.replyClassification')='human'
      AND json_extract(s.payload_json,'$.data.messageId')=s.source_event_id
      AND lower(trim(json_extract(s.payload_json,'$.email')))=lower(trim(d.recipient_email))
      AND s.occurred_at=json_extract(q.value,'$.occurred')
      AND NOT EXISTS(SELECT 1 FROM signal_links other WHERE other.signal_id=s.id AND
        (other.record_type='contact' AND other.record_id<>c.id OR other.linked_at>s.received_at))
      AND NOT EXISTS(SELECT 1 FROM mail x WHERE x.message_id=s.source_event_id)
    WHERE CASE WHEN json_extract(q.value,'$.linked') THEN s.linking_basis='Operator reviewed contact reply'
      ELSE EXISTS(SELECT 1 FROM json_each(?6,'$.messages') prior
        JOIN mail_provider_events e ON e.id=json_extract(q.value,'$.receipt') AND e.payload_hash=s.payload_hash
          AND e.created_at BETWEEN json_extract(prior.value,'$.recorded_at') AND s.received_at
          AND NOT EXISTS(SELECT 1 FROM mail_provider_conflicts WHERE event_id=e.id)
        WHERE json_extract(prior.value,'$.message_id')=json_extract(q.value,'$.reference')
          AND s.received_at>json_extract(prior.value,'$.recorded_at')
          AND unixepoch(s.occurred_at) BETWEEN unixepoch(json_extract(prior.value,'$.recorded_at')) AND unixepoch(s.received_at)) END
  )=json_array_length(?6,'$.replies')`;

/** Nothing else is under way with this person, and nobody stopped the work after their last sign of life. */
export const nothingInTheWay = `
  AND (json_extract(?6,'$.answers') IS NOT NULL OR NOT ${marketingWithdrawnSql('c.id')})
  AND NOT ${wroteElsewhere('c.id',"json_extract(?6,'$.since')")}
  AND NOT EXISTS(SELECT 1 FROM mail x WHERE x.id IS NOT ?4 AND (x.draft_id=d.id
    OR (x.contact_id=c.id OR lower(trim(x.recipient_email))=lower(trim(c.email)))
      AND NOT (x.state='cancelled' AND x.first_attempt_at IS NULL) AND x.state<>'failed'
      AND NOT (x.contact_id=c.id AND x.state IN ('accepted','delivered'))))
  AND NOT EXISTS(SELECT 1 FROM timeline_entries h WHERE h.kind='draft.sent-by-hand' AND json_extract(h.payload_json,'$.draftId')=d.id)
  AND NOT EXISTS(SELECT 1 FROM unlinked_replies u WHERE lower(trim(u.sender))=lower(trim(c.email))
    AND NOT EXISTS(SELECT 1 FROM json_each(?6,'$.replies') q WHERE json_extract(q.value,'$.event')=u.provider_event_id))
  AND NOT EXISTS(SELECT 1 FROM signal_links l JOIN signals other ON other.id=l.signal_id
    WHERE l.record_type='contact' AND l.record_id=c.id AND other.type IN ('email.bounced','email.unsubscribed'))
  AND NOT EXISTS(SELECT 1 FROM prospect_reserved_acts r JOIN handoff_tasks h ON h.id=r.handoff_id
    WHERE r.contact_id=c.id AND h.status='open')
  AND NOT EXISTS(SELECT 1 FROM prospect_follow_up_stops stop WHERE stop.contact_id=c.id AND stop.stopped_at>coalesce((
    SELECT max(at) FROM (SELECT s.received_at AS at FROM signal_links l JOIN signals s ON s.id=l.signal_id
      WHERE l.record_type='contact' AND l.record_id=c.id AND s.type IN ('email.replied','meeting.booked')
      UNION ALL SELECT h.recorded_at FROM timeline_entries h JOIN timeline_entry_records r ON r.timeline_entry_id=h.id
      WHERE r.record_type='contact' AND r.record_id=c.id AND h.kind='contactability.cleared')),''))
  AND NOT EXISTS(SELECT 1 FROM prospect_evidence_claims doubt WHERE doubt.contact_id=c.id AND doubt.dimension='email_eligibility'
    AND doubt.value<>'supports' AND doubt.invalidation IS NULL AND doubt.recorded_at>coalesce(json_extract(?6,'$.replies[0].received'),''))`;
