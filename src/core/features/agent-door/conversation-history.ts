import {ToolRefusal} from '../../../base/modules/agent-door/index.ts';
import {payloadHash} from '../../platform/source-security';
import {customerSignalSql} from '../signals/test-events';

export function unavailable(reason:string):never {
  throw new ToolRefusal('resource_unavailable',reason,{reason,
    next:'Check orbit.drafts.read and orbit.signals.read for this contact and opportunity. Leave unresolved, declined or stopped conversations with the owner.'});
}

// This is a veto, never a positive intent test. Keep the original subject
// and body for review. A quoted percentage discount isn't a direction to
// take someone off a list. Never discard a subject just because it says Re.
function refusal(subject:string,body:string) {
  const normalize = (value:string) => value.normalize('NFKC').trim().toLowerCase().replace(/[’']/g,'');
  const heading = normalize(subject);
  const fields = [/^re:/.test(heading) ? heading.replace(/(\d\s*%)\s*off\b/g,'$1') : heading,normalize(body)];
  const words = fields.join(' ').replace(/[^a-z]+/g,' ');
  // Only veto ambiguous modifiers in the context of contact or personal
  // boundaries. Do not infer intent from a question mark or product terms.
  for (const field of fields) {
    const terms = field.replace(/[^a-z]+/g,' ').trim();
    if (!/\b(less|without|privacy)\b/.test(terms)) continue;
    const fragment = field.split(/[.!?;\n]/).some(part=>{
      const content = part.replace(/\b(re|please)\b/g,' ').replace(/[^a-z]+/g,' ').trim();
      return /^(less|without|privacy)$/.test(content);
    });
    if (fragment || /\b(contact\w*|reach\w*|emails?|mail\w*|calls?|calling|texts?|messages?|messaging|outreach|communications?|updates?|follow up|following up)\b/.test(terms)
      || /\b(permission|consent|data|personal|rights?|respect|leave|further|anymore|again|often|frequently)\b/.test(terms)
      || (/\bprivacy\b/.test(terms) && /\b(my|our|want|need)\b/.test(terms))
      || /\bwithout (me|us)\b/.test(terms)) return true;
  }
  return /\b(off|alone|erase|erasure|forget|fewer|withdraw|withdrawal|objection|object|bother|harass|harassing|complaint|unsolicited|unwanted|unsubscribe|unsub|removal|deletion|no|not|never|stop|opt out|opt me out|optout|remove|delete|quit|unlist|block|cancel|decline|pass|reject|uninterested|suppress|suppression|blacklist|exclude|dont|wont|cant|cannot|wouldnt|couldnt|shouldnt|isnt|arent|wasnt|didnt|discontinue|disinterested|refuse|wrong person|leave me|go away|take me off|take us off|get off|get rid of|lose my|mailing list|spam|cease|avoid|refrain|end these|end the|out of office|out of the office)\b/.test(words);
}

// Only the server may select a Message-ID for the native reference header.
export const safeMessageId = (value:string) => typeof value==='string' && value.length<=998 &&
  /^<[A-Za-z0-9.!#$%&'*+/=?^_~-]+@[A-Za-z0-9.-]+>$/.test(value);

interface Reply {
  id:string;source_event_id:string;subject:string;payload_json:string;
  received_at:string;occurred_at:string;payload_hash:string;
}

// Reconcile every inbound response on either record. A more recent question
// can replace an unsent answer, but cannot hide an earlier stop or ambiguity.
export async function replyHistory(db:D1Database,args:Record<string,unknown>) {
  if (args.reply_signal_id===null) {
    if (args.clear_request_sha256!==undefined) unavailable('A request review requires a verified reply.');
    return {replies:[],messages:[],inbound:[]};
  }
  const {results} = await db.prepare(`SELECT id,source_event_id,subject,payload_json,received_at,occurred_at,payload_hash
    FROM signals s WHERE s.type='email.replied' AND EXISTS(
      SELECT 1 FROM signal_links l WHERE l.signal_id=s.id AND
        ((l.record_type='contact' AND l.record_id=?) OR (l.record_type='opportunity' AND l.record_id=?)))
    ORDER BY received_at DESC,id`).bind(args.contact_id,args.opportunity_id).all<Reply>();
  const latest = results[0];
  if (!latest || latest.id!==args.reply_signal_id || results.some((row,index)=>
    index>0 && (row.received_at===results[index-1]!.received_at || row.occurred_at>results[index-1]!.occurred_at)))
    unavailable('Select the latest verified inbound request. Conflicting or incomplete history needs native review.');

  const reviewed = await Promise.all(results.map(async row=>{
    let event;
    try { event = JSON.parse(row.payload_json); }
    catch { unavailable('Unreadable reply evidence needs native review.'); }
    const data = event?.data;
    const refs = typeof data?.references==='string' ? [...new Set(data.references.trim().split(/\s+/))] : [];
    if (!safeMessageId(row.source_event_id) || refs.length!==1 || !safeMessageId(String(refs[0]))
      || typeof row.subject!=='string' || event.eventId!==row.source_event_id || event.subject!==row.subject || event.type!=='email.replied'
      || typeof data?.body!=='string' || !data.body.trim() || refusal(row.subject,data.body))
      unavailable('Incomplete correspondence, conflicting references or a possible refusal require native review.');
    return {text:[row.id,row.source_event_id,row.subject,data.body],
      evidence:{id:row.id,event:row.source_event_id,receipt:'reply:'+await payloadHash(row.source_event_id),
      reference:refs[0],payload:row.payload_json,hash:row.payload_hash,received:row.received_at,occurred:row.occurred_at}};
  }));

  const replies = reviewed.map(row=>row.evidence);
  const {results:messages} = await db.prepare(`WITH ${conversationMail}
    SELECT m.id,m.store,m.message_id,m.reference_ids,m.subject,m.body,m.approved_at,t.id AS acceptance,t.recorded_at
    FROM mail m JOIN timeline_entries t ON t.kind='message.accepted'
      AND json_extract(t.payload_json,'$.messageId')=m.id
    WHERE m.contact_id=? AND m.opportunity_id=? AND m.state IN ('accepted','delivered')
    ORDER BY m.approved_at DESC`).bind(args.contact_id,args.opportunity_id).all<Accepted>();
  // Walk backwards. An older turn must lead into the next acceptance via
  // the last buyer reply in that turn, or the one unanswered second touch.
  let cursor = 0;
  for (const [index,message] of messages.entries()) {
    const newer = messages[index-1];
    const start = cursor;
    while (replies[cursor] && replies[cursor]!.received>message.recorded_at) {
      const reply = replies[cursor++]!;
      if (reply.reference!==message.message_id || (newer && reply.received>=newer.approved_at))
        unavailable('The response does not belong to this turn.');
    }
    if (!safeMessageId(message.message_id) || (newer
      ? message.recorded_at>=newer.approved_at || newer.reference_ids!==(cursor>start ? replies[start]!.event : message.message_id)
      : message.id!==args.message_id || cursor===0))
      unavailable('Review the accepted messages and their exact thread in Orbit.');
  }
  if (messages.at(-1)?.reference_ids || cursor!==replies.length) unavailable('Incomplete reply history needs native review.');
  return {replies,messages,inbound:reviewed.map(row=>row.text)};
}

interface Accepted {
  id:string;store:string;acceptance:string;message_id:string;reference_ids:string|null;subject:string;body:string;approved_at:string;recorded_at:string;
}

const columns = 'id,draft_id,revision,opportunity_id,contact_id,operator_id,recipient_email,state,approved_at,first_attempt_at,updated_at,message_id,reference_ids,subject,body';
export const conversationMail = `mail AS NOT MATERIALIZED (
  SELECT ${columns},'opportunity' AS store FROM outbound_messages
  UNION ALL SELECT ${columns},'record' AS store FROM record_mail_outbound_messages
)`;

function exactLinks(table:string,key:string) {
  const links = `FROM ${table} WHERE ${key}`;
  return `(SELECT count(*) ${links} AND record_type IN ('contact','opportunity'))=2
    AND EXISTS(SELECT 1 ${links} AND record_type='contact' AND record_id=c.id)
    AND EXISTS(SELECT 1 ${links} AND record_type='opportunity' AND record_id=o.id)
    AND NOT EXISTS(SELECT 1 ${links} AND record_type='company' AND record_id IS NOT o.company_id)`;
}
export const exactSignal = (id:string) => exactLinks('signal_links','signal_id='+id);

// The acceptance entry, the approved recipient and the same two records
// must agree. State alone, an attestation or an unmatched event is insufficient.
export const acceptedHistory = `
  JOIN mail m ON m.id=i.message AND m.contact_id=c.id AND m.opportunity_id=o.id
    AND m.operator_id=?2 AND m.state IN ('accepted','delivered')
    AND (m.store='opportunity' OR EXISTS(SELECT 1 FROM record_mail_context x
      WHERE x.draft_id=m.draft_id AND x.history_opportunity_id IS NULL
        AND (x.origin_type<>'opportunity' OR x.origin_id=o.id)))
    AND lower(trim(m.recipient_email))=lower(trim(d.recipient_email))
  JOIN timeline_entry_records link ON link.record_type='opportunity' AND link.record_id=o.id
  JOIN timeline_entries t ON t.id=link.timeline_entry_id AND t.kind='message.accepted'
    AND t.source IN ('outreach','workbench') AND json_extract(t.payload_json,'$.messageId')=m.id
    AND json_extract(t.payload_json,'$.recipient')=m.recipient_email
    AND json_extract(t.payload_json,'$.subject')=m.subject AND json_extract(t.payload_json,'$.body')=m.body
    AND t.recorded_at>=m.approved_at AND t.recorded_at<d.created_at
    AND ${exactLinks('timeline_entry_records','timeline_entry_id=t.id')}`;

// All reviewed inbound messages must still match their signed receipts
// and the corresponding acceptance in their turn. Bind the original rows
// again at both writes, including the store, thread headers and exact copy.
export const verifiedReply = `
  JOIN signals latest ON latest.id=i.reply AND latest.received_at<d.created_at
  JOIN prospect_follow_up_stops stop ON stop.contact_id=c.id AND stop.stopped_at BETWEEN t.recorded_at AND latest.received_at
  AND (SELECT count(*) FROM mail x WHERE x.contact_id=c.id AND x.state IN ('accepted','delivered'))=json_array_length(?6,'$.messages')
  AND (SELECT count(*) FROM json_each(?6,'$.messages') a
    JOIN mail x ON x.id=json_extract(a.value,'$.id') AND x.store=json_extract(a.value,'$.store')
      AND x.message_id=json_extract(a.value,'$.message_id')
      AND x.reference_ids IS json_extract(a.value,'$.reference_ids') AND x.approved_at=json_extract(a.value,'$.approved_at')
      AND x.subject=json_extract(a.value,'$.subject') AND x.body=json_extract(a.value,'$.body')
      AND x.state IN ('accepted','delivered') AND x.contact_id=c.id AND x.opportunity_id=o.id
      AND (x.store='opportunity' OR EXISTS(SELECT 1 FROM record_mail_context r WHERE r.draft_id=x.draft_id
        AND r.history_opportunity_id IS NULL AND (r.origin_type<>'opportunity' OR r.origin_id=o.id)))
      AND (SELECT count(*) FROM mail y WHERE y.id=x.id OR y.message_id=x.message_id)=1
      AND NOT EXISTS(SELECT 1 FROM timeline_entries h JOIN mail_provider_conflicts f
        ON f.event_id=json_extract(h.payload_json,'$.providerEventId')
        WHERE h.source='sendgrid' AND json_extract(h.payload_json,'$.messageId')=x.id)
      AND NOT EXISTS(SELECT 1 FROM timeline_entries h WHERE h.kind IN
        ('provider.bounce','provider.dropped','provider.unsubscribe','provider.group_unsubscribe','provider.spamreport')
        AND json_extract(h.payload_json,'$.messageId')=x.id)
    JOIN timeline_entries accepted ON accepted.id=json_extract(a.value,'$.acceptance')
      AND accepted.kind='message.accepted' AND accepted.source IN ('outreach','workbench')
      AND accepted.recorded_at=json_extract(a.value,'$.recorded_at') AND accepted.recorded_at>=x.approved_at
      AND ${exactLinks('timeline_entry_records','timeline_entry_id=accepted.id')}
      AND json_extract(accepted.payload_json,'$.messageId')=x.id AND json_extract(accepted.payload_json,'$.recipient')=x.recipient_email
      AND json_extract(accepted.payload_json,'$.subject')=x.subject AND json_extract(accepted.payload_json,'$.body')=x.body
  )=json_array_length(?6,'$.messages')
  -- A retained provider reply for this mailbox cannot disappear from
  -- review just because both of its signal links are missing.
  AND NOT EXISTS(SELECT 1 FROM signals orphan WHERE orphan.type='email.replied'
    AND orphan.source_id='sendgrid-replies' AND CASE WHEN json_valid(orphan.payload_json)
      THEN lower(trim(json_extract(orphan.payload_json,'$.email')))=lower(trim(d.recipient_email)) END
    AND orphan.id NOT IN (SELECT json_extract(value,'$.id') FROM json_each(?6,'$.replies')))
  AND (SELECT count(*) FROM json_each(?6,'$.replies') q
    JOIN json_each(?6,'$.messages') prior ON json_extract(prior.value,'$.message_id')=json_extract(q.value,'$.reference')
    JOIN signals s ON s.id=json_extract(q.value,'$.id') AND s.type='email.replied' AND s.confidence='observed'
      AND s.source_id='sendgrid-replies' AND s.source_event_id=json_extract(q.value,'$.event')
      AND s.payload_json=json_extract(q.value,'$.payload') AND ${customerSignalSql()}
      AND s.payload_hash=json_extract(q.value,'$.hash') AND s.received_at=json_extract(q.value,'$.received')
      AND json_extract(s.payload_json,'$.data.replyClassification')='human'
      AND json_extract(s.payload_json,'$.data.messageId')=s.source_event_id
      AND lower(trim(json_extract(s.payload_json,'$.email')))=lower(trim(d.recipient_email))
      AND s.subject=json_extract(s.payload_json,'$.subject') AND ${exactSignal('s.id')}
      AND s.occurred_at=json_extract(q.value,'$.occurred')
      AND s.received_at>json_extract(prior.value,'$.recorded_at') AND s.created_at=s.received_at
      AND unixepoch(s.occurred_at) BETWEEN unixepoch(json_extract(prior.value,'$.recorded_at')) AND unixepoch(s.received_at)
      AND NOT EXISTS(SELECT 1 FROM signal_links changed WHERE changed.signal_id=s.id AND changed.linked_at>s.received_at)
      AND NOT EXISTS(SELECT 1 FROM mail x WHERE x.message_id=s.source_event_id)
    JOIN mail_provider_events e ON e.id=json_extract(q.value,'$.receipt') AND e.payload_hash=s.payload_hash
      AND e.created_at BETWEEN json_extract(prior.value,'$.recorded_at') AND s.received_at
      AND NOT EXISTS(SELECT 1 FROM mail_provider_conflicts WHERE event_id=e.id)
  )=json_array_length(?6,'$.replies')`;

// The only exemption during the second check is this execution's queued
// intent (?4). Count both stores, including contact-only and other-deal mail.
export const clearHistory = `
  AND (SELECT count(*) FROM mail x WHERE x.id=m.id OR x.message_id=m.message_id)=1
  AND (SELECT count(*) FROM timeline_entries a WHERE a.kind='message.accepted'
    AND json_extract(a.payload_json,'$.messageId')=m.id)=1
  AND NOT EXISTS(SELECT 1 FROM timeline_entries h WHERE h.kind IN
    ('provider.bounce','provider.dropped','provider.unsubscribe','provider.group_unsubscribe','provider.spamreport')
    AND json_extract(h.payload_json,'$.messageId')=m.id)
  AND NOT EXISTS(SELECT 1 FROM mail x WHERE x.id IS NOT ?4 AND x.id<>m.id AND (
    x.draft_id=d.id OR ((x.contact_id=c.id OR lower(trim(x.recipient_email))=lower(trim(c.email)))
      AND NOT (x.state='cancelled' AND x.first_attempt_at IS NULL)
      AND (i.reply IS NOT NULL AND x.state IN ('accepted','delivered') AND x.operator_id=?2
        AND x.contact_id=c.id AND x.opportunity_id=o.id AND x.approved_at<m.approved_at
        AND lower(trim(x.recipient_email))=lower(trim(c.email))
        AND (SELECT count(*) FROM timeline_entries earlier WHERE earlier.kind='message.accepted'
          AND json_extract(earlier.payload_json,'$.messageId')=x.id)=1) IS NOT TRUE)))
  AND NOT EXISTS(SELECT 1 FROM timeline_entries a
    JOIN timeline_entry_records l ON l.timeline_entry_id=a.id AND l.record_type='contact' AND l.record_id=c.id
    WHERE a.kind='message.accepted' AND NOT EXISTS(SELECT 1 FROM mail x
      WHERE x.id=json_extract(a.payload_json,'$.messageId') AND x.contact_id=c.id AND x.state IN ('accepted','delivered')))
  AND NOT EXISTS(SELECT 1 FROM timeline_entries h WHERE h.kind='draft.sent-by-hand' AND
    (json_extract(h.payload_json,'$.draftId')=d.id OR lower(trim(json_extract(h.payload_json,'$.recipient')))=lower(trim(c.email))
      OR EXISTS(SELECT 1 FROM timeline_entry_records l WHERE l.timeline_entry_id=h.id AND l.record_type='contact' AND l.record_id=c.id)))
  AND NOT EXISTS(SELECT 1 FROM unlinked_replies u WHERE lower(trim(u.sender))=lower(trim(c.email))
    AND (u.opportunity_id IS NOT o.id OR NOT EXISTS(SELECT 1 FROM json_each(?6,'$.replies') q
      WHERE json_extract(q.value,'$.event')=u.provider_event_id)))
  AND NOT EXISTS(SELECT 1 FROM signal_links l JOIN signals other ON other.id=l.signal_id
    WHERE ((l.record_type='contact' AND l.record_id=c.id) OR (l.record_type='opportunity' AND l.record_id=o.id))
      AND other.id NOT IN (SELECT json_extract(value,'$.id') FROM json_each(?6,'$.replies'))
      AND (other.type IN ('email.sent','email.replied','sendgrid-replies:email.auto_replied','email.bounced','email.unsubscribed','meeting.booked')
        OR (other.type='form.submitted' AND other.received_at>=m.approved_at)))
  AND NOT EXISTS(SELECT 1 FROM prospect_reserved_acts r JOIN handoff_tasks h ON h.id=r.handoff_id
    WHERE r.contact_id=c.id AND h.status='open')`;
