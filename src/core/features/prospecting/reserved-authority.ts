import { prospectFollowUpOpen } from '../outreach/contact-follow-up-stop';
import { z } from 'zod';
import type { Fence } from '../identity/store';
import { phonePattern } from '../calls/provider';
import { nativeFullPredicate } from '../delegation/authority';
import { deny } from '../delegation/protocol';

const id = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
export const reservedRevision = z.string().regex(/^[a-f0-9]{64}$/);
const body = z.string().min(1).max(100000).refine(value => value.trim().length > 0);
const prepared = z.discriminatedUnion('channel', [
  z.object({channel: z.literal('email'), destination: z.email().max(254), subject: z.string().min(1).max(998).regex(/^[^\r\n]+$/), body}).strict(),
  z.object({channel: z.literal('phone'), destination: z.string().regex(phonePattern), subject: z.null(), body}).strict(),
]);
export const reservedTarget = z.object({opportunityId: id, handoffId: id}).strict();
export const reservedSelection = reservedTarget.extend({
  contactId: id,
  assigneeId: id,
  sourceSignalId: id,
  opportunityRevision: reservedRevision,
  prepared,
}).strict();
export const reservedReport = z.object({
  revision: reservedRevision,
  outcome: z.enum(['unsent', 'no_answer', 'reply', 'stop']),
}).strict();

export type ReservedTarget = z.infer<typeof reservedTarget>;
export type ReservedSelection = z.infer<typeof reservedSelection>;
export type ReservedReport = z.infer<typeof reservedReport>;
export const nativeTarget = (target: ReservedTarget) => `opportunities/${target.opportunityId}/handoffs/${target.handoffId}`;

export interface ReservedRouteTarget {
  opportunityId: string;
  contactId: string;
  assigneeId: string;
  sourceSignalId: string;
  sourceRevision: string;
  preparedRevision: string;
  channel: ReservedSelection['prepared']['channel'];
  destination: string;
}

const reservation = z.object({
  revision: z.string().min(1).max(200),
  limitation: z.string().trim().min(1).max(1000),
  expiresAt: z.iso.datetime({precision: 3}),
}).strict();

type Reservation = z.infer<typeof reservation> & { fence: Fence };
export type ReservedRouteDecision =
  | { state: 'human_reserved'; reservation: Reservation }
  | { state: 'banned' | 'agent_eligible' | 'unavailable' };

/**
 * Server-side company policy and transport lookup for the exact prepared act.
 * A reservation certifies that the named person may take the act and that the
 * act requires that person. Transport failure or a policy hold supplies no
 * reservation. The SQL predicate checks current authority at native commit;
 * no request field supplies or selects the predicate.
 */
export type ReservedRouteAuthority = (target: Readonly<ReservedRouteTarget>) => Promise<ReservedRouteDecision>;

export const reservedAvailable = `NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN('restore','archive_import'))
  AND NOT EXISTS(SELECT 1 FROM agent_door_state WHERE id=1
    AND (local_paused<>0 OR json_extract(envelope,'$.paused')=1))`;

export async function requireReservedAvailable(db: D1Database) {
  if (!await db.prepare(`SELECT 1 WHERE ${reservedAvailable}`).first()) deny(409, 'RESERVED_ACT_UNAVAILABLE');
}

export async function routeDecision(authority: ReservedRouteAuthority, target: ReservedRouteTarget) {
  if (typeof authority !== 'function') return deny(403, 'RESERVED_TRANSPORT_REQUIRED');
  const decision = await authority(Object.freeze({...target}));
  if (decision?.state === 'banned' || decision?.state === 'agent_eligible') return {state: 'skipped' as const, reason: decision.state};
  if (decision?.state !== 'human_reserved') return deny(403, 'RESERVED_TRANSPORT_REQUIRED');
  const { fence, ...details } = decision.reservation;
  const current = reservation.safeParse(details);
  if (!current.success || typeof fence?.sql !== 'string' || !fence.sql.trim() || !Array.isArray(fence.args) || current.data.expiresAt <= new Date().toISOString()) {
    return deny(403, 'RESERVED_TRANSPORT_REQUIRED');
  }
  return {state: 'reserved' as const, ...current.data, fence};
}

const fullNativeMembers = `SELECT o.id FROM operators o
  JOIN access_memberships m ON m.operator_id=o.id
  JOIN access_legacy_mapping a ON a.workspace_id=m.workspace_id
  WHERE ${nativeFullPredicate} AND m.status='active'`;

export const currentNativeTarget = `SELECT o.owner_id, c.email, c.phone
  FROM opportunities o JOIN opportunity_contacts oc ON oc.opportunity_id=o.id
  JOIN contacts c ON c.id=oc.contact_id
  WHERE o.id=? AND c.id=? AND o.lifecycle='open' AND c.contactability='contactable'
    AND o.owner_id IN(${fullNativeMembers}) AND ? IN(${fullNativeMembers})`;

export const currentReservedSource = `SELECT json_array(s.source_id,s.source_event_id,s.type,s.payload_hash,
    s.occurred_at,s.received_at,l.linking_basis,l.linked_at) AS source_revision
  FROM signals s JOIN signal_sources src ON src.id=s.source_id
  JOIN signal_links l ON l.signal_id=s.id
  JOIN contacts recipient ON recipient.id=?
  WHERE s.id=? AND l.record_type='opportunity' AND l.record_id=? AND s.confidence='observed' AND src.enabled=1 AND src.removed_at IS NULL
    AND ${prospectFollowUpOpen('recipient.id','s.received_at')}
    AND NOT EXISTS(
      SELECT 1 FROM prospect_reserved_acts a JOIN handoff_tasks h ON h.id=a.handoff_id
      WHERE a.contact_id=recipient.id AND a.source_signal_id=s.id AND h.status='cancelled'
    )
    AND NOT EXISTS(
      SELECT 1 FROM signal_links related JOIN signals follow_up ON follow_up.id=related.signal_id
      WHERE related.record_type='contact' AND related.record_id=recipient.id
        AND follow_up.type IN('email.replied','meeting.booked') AND follow_up.confidence='observed'
        AND follow_up.received_at>=s.received_at
    )`;
