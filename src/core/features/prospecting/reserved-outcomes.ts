import { payloadHash } from '../../platform/source-security';
import { contactStopStatements } from '../records/suppression-effects';
import { doNotContactReason } from '../outreach/stop-reason';
import {stopExactContactFollowUps} from '../outreach/contact-follow-up-stop';

interface OutcomeTarget {
  handoff_id:string;
  opportunity_id:string;
  contact_id:string;
}

export async function reservedStopStatements(db:D1Database, target:OutcomeTarget, outcome:'reply'|'stop', actor:string, at:string) {
  const {contact_id} = target;
  const stopped = outcome === 'stop';
  const reason = stopped ? doNotContactReason : 'Operator reported a customer reply';
  return [
    ...(stopped ? await contactStopStatements(db,contact_id,[],'asked',{at}) : stopExactContactFollowUps(db,contact_id,at,reason)),
    ...(stopped ? [
      db.prepare(`UPDATE follow_up_obligations SET closed_at=?,closed_reason=?,closed_by=?
        WHERE contact_id=? AND closed_at IS NULL`).bind(at,reason,actor,contact_id),
    ] : []),
  ];
}

/** A separately selected, authenticated reply about the same native person
 * and deal. A by-hand outcome supplies no provider message or thread identity. */
export async function relatedProviderOutcome(
  db:D1Database, target:OutcomeTarget & {channel:string;destination:string;handoff_created_at:string}, signalId?:string,
) {
  if (target.channel === 'phone') {
    const related = await db.prepare(`SELECT c.id,c.status,c.received_at AS occurredAt
      FROM call_events c JOIN timeline_entries t ON t.id=c.entry_id AND t.source='twilio' AND t.actor_type='provider'
      WHERE c.contact_id=? AND c.to_number=? AND c.direction IN('outbound-dial','outbound-api') AND c.received_at>=?
      AND (? IS NULL OR c.id=? OR t.id=?)
      ORDER BY c.received_at DESC,c.sequence DESC,c.id LIMIT 1`)
      .bind(target.contact_id,target.destination,target.handoff_created_at,signalId??null,signalId??null,signalId??null)
      .first<{id:string; status:string; occurredAt:string}>();
    return related && {kind:'related_provider_call' as const,...related};
  }
  if (target.channel !== 'email' || !signalId) return null;
  const signal = await db.prepare(`SELECT s.id,s.source_event_id,s.payload_hash,s.occurred_at
    FROM signals s
    WHERE s.id=? AND s.source_id='sendgrid-replies' AND s.type='email.replied' AND s.confidence='observed'
    AND lower(trim(json_extract(s.payload_json,'$.email')))=lower(?)
    AND EXISTS(SELECT 1 FROM signal_links WHERE signal_id=s.id AND record_type='opportunity' AND record_id=?)
    AND EXISTS(SELECT 1 FROM signal_links WHERE signal_id=s.id AND record_type='contact' AND record_id=?)`)
    .bind(signalId,target.destination,target.opportunity_id,target.contact_id)
    .first<{id:string;source_event_id:string;payload_hash:string;occurred_at:string}>();
  if (!signal) return null;
  const receiptId = 'reply:' + await payloadHash(signal.source_event_id);
  if (!await db.prepare('SELECT 1 FROM mail_provider_events WHERE id=? AND payload_hash=?').bind(receiptId,signal.payload_hash).first()) return null;
  return {kind:'related_provider_reply' as const,signalId:signal.id,occurredAt:signal.occurred_at};
}
