import {ToolRefusal} from '../../../base/modules/agent-door/index.ts';
import {broughtMail} from './contact-refusal';

export function unavailable(reason:string):never {
  throw new ToolRefusal('resource_unavailable',reason,{reason,
    next:'Check orbit.drafts.read and orbit.signals.read for this contact and opportunity. Leave unresolved, declined or stopped conversations with the owner.'});
}

// Only the server may select a Message-ID for the native reference header.
export const safeMessageId = (value:string) => typeof value==='string' && value.length<=998 &&
  /^<[A-Za-z0-9.!#$%&'*+/=?^_~-]+@[A-Za-z0-9.-]+>$/.test(value);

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

// A stranger gets one follow-up to one accepted first email. The acceptance
// entry, the approved recipient and the same two records must agree. State
// alone, an attestation or an unmatched event is insufficient.
export const firstEmail = `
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

// The only exemption during the second check is this execution's queued
// intent (?4). Count both stores, including contact-only and other-deal mail.
export const nothingElse = `
  AND NOT ${broughtMail('o.id','c.id','m.approved_at')}
  AND NOT EXISTS(SELECT 1 FROM prospect_follow_up_stops WHERE contact_id=c.id)
  AND (SELECT count(*) FROM mail x WHERE x.id=m.id OR x.message_id=m.message_id)=1
  AND (SELECT count(*) FROM timeline_entries a WHERE a.kind='message.accepted'
    AND json_extract(a.payload_json,'$.messageId')=m.id)=1
  AND NOT EXISTS(SELECT 1 FROM timeline_entries h WHERE h.kind IN
    ('provider.bounce','provider.dropped','provider.unsubscribe','provider.group_unsubscribe','provider.spamreport')
    AND json_extract(h.payload_json,'$.messageId')=m.id)
  AND NOT EXISTS(SELECT 1 FROM mail x WHERE x.id IS NOT ?4 AND x.id<>m.id AND (
    x.draft_id=d.id OR ((x.contact_id=c.id OR lower(trim(x.recipient_email))=lower(trim(c.email)))
      AND NOT (x.state='cancelled' AND x.first_attempt_at IS NULL))))
  AND NOT EXISTS(SELECT 1 FROM timeline_entries a
    JOIN timeline_entry_records l ON l.timeline_entry_id=a.id AND l.record_type='contact' AND l.record_id=c.id
    WHERE a.kind='message.accepted' AND NOT EXISTS(SELECT 1 FROM mail x
      WHERE x.id=json_extract(a.payload_json,'$.messageId') AND x.contact_id=c.id AND x.state IN ('accepted','delivered')))
  AND NOT EXISTS(SELECT 1 FROM timeline_entries h WHERE h.kind='draft.sent-by-hand' AND
    (json_extract(h.payload_json,'$.draftId')=d.id OR lower(trim(json_extract(h.payload_json,'$.recipient')))=lower(trim(c.email))
      OR EXISTS(SELECT 1 FROM timeline_entry_records l WHERE l.timeline_entry_id=h.id AND l.record_type='contact' AND l.record_id=c.id)))
  AND NOT EXISTS(SELECT 1 FROM unlinked_replies u WHERE lower(trim(u.sender))=lower(trim(c.email)))
  AND NOT EXISTS(SELECT 1 FROM signal_links l JOIN signals other ON other.id=l.signal_id
    WHERE ((l.record_type='contact' AND l.record_id=c.id) OR (l.record_type='opportunity' AND l.record_id=o.id))
      AND (other.type IN ('email.sent','email.replied','sendgrid-replies:email.auto_replied','email.bounced','email.unsubscribed','meeting.booked')
        OR (other.type='form.submitted' AND other.received_at>=m.approved_at)))
  AND NOT EXISTS(SELECT 1 FROM prospect_reserved_acts r JOIN handoff_tasks h ON h.id=r.handoff_id
    WHERE r.contact_id=c.id AND h.status='open')`;
