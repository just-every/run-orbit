import type {RenderReview} from '../drafts/render';
import {refused} from './answers';

/** The address is part of the fingerprint. Keep the normalization used for earlier Nos. */
export const addressedEmail = (review:RenderReview) =>
  [review.recipientEmail,review.subject,review.body].map(text=>text.replace(/\s+/g,' ').trim().toLowerCase());

const requests = 'orbit_draft_requests r JOIN agent_door_approvals a ON a.id=r.approval_id';
/** A known draft can have an unknown refused version. Never attribute the
 * current subject to that decision or offer that draft as an unsent letter. */
export const declinedDrafts = `SELECT r.draft_id,r.revision,json_extract(a.saved,'$.declined.at') AS at,
    json_extract(a.saved,'$.declined.name') AS "by",json_extract(a.saved,'$.declined.reason') AS reason
  FROM ${requests} WHERE a.state='rejected' AND r.draft_id IS NOT NULL`;

export const refusedVersion = (draft:string) =>
  `no.draft_id=${draft}.id AND (no.revision=${draft}.revision OR no.revision IS NULL)`;
export const notDeclined = (draft:string) =>
  `NOT EXISTS(SELECT 1 FROM (${declinedDrafts}) no WHERE ${refusedVersion(draft)})`;

/** An unanswered request stops waiting at its deadline, even before the next scheduled cleanup. */
export const awaitedDrafts = (now=new Date().toISOString()) => `SELECT r.draft_id,r.revision FROM ${requests}
  WHERE a.state IN ('pending','executing') AND json_extract(a.saved,'$.expires_at')>'${now}'
    AND r.draft_id IS NOT NULL AND r.revision IS NOT NULL`;

// For old requests whose words have already been removed, a different draft
// for the recipient could be a copy. Follow a merged contact. Only a refusal
// with no identifiable recipient can put other people's mail on hold.
const exact = '(r.draft_id=?1 AND r.revision=?2 OR r.words=?3)';
const matches = `SELECT ${exact} AS confirmed FROM ${requests} WHERE a.state='rejected'
  AND (?5 IS NULL OR json_extract(a.saved,'$.declined.at') IS NULL OR json_extract(a.saved,'$.declined.at')>=?5)
  AND (${exact} OR (r.draft_id=?1 AND r.revision IS NULL)
    OR ((r.words IS NULL OR r.draft_id IS NULL) AND (r.contact_id IS NULL OR r.contact_id=?4
      OR EXISTS(SELECT 1 FROM record_merge_claims m WHERE m.record_type='contact' AND m.retired_id=r.contact_id AND m.survivor_id=?4))))`;

interface Email {id:string;revision:number;words:string;candidate:{contact_id:string}}

/** A standing yes never overrides a No. An exact yes that waits for sending
 * hours must still respect a later No, including one on a different draft. */
export function checkRefusals({id,revision,words,candidate}:Email,approvedAt:string|null=null) {
  const values = [id,revision,words,candidate.contact_id,approvedAt];
  return {
    async assert(db:D1Database) {
      const match = await db.prepare(`${matches} ORDER BY confirmed DESC LIMIT 1`).bind(...values).first<{confirmed:number|null}>();
      if (match) throw refused(match.confirmed?'draft_declined':'draft_refusal_unknown');
    },
    // Repeat the check in the queue and submission transactions.
    guard(db:D1Database) {
      return db.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'draft_declined',NULL WHERE EXISTS(${matches})`).bind(...values);
    }
  };
}
