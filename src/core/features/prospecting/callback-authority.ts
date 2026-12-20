import {revision} from '../delegation/protocol';
import {inquiryDisclosure, prospectInquirySql} from './inquiry-authority';
import {currentReservedSource,type ReservedRouteAuthority} from './reserved-authority';

// The reserved act needs a finite deadline even on an open form. Its
// existing signed policy window bounds the owner's callback handoff.
const customerCallback = `SELECT i.payload_hash,coalesce(i.expires_at,strftime('%Y-%m-%dT%H:%M:%fZ',json_extract(policy.envelope,'$.exp'),'unixepoch')) AS expires_at,configured.ciphertext,json_extract(policy.envelope,'$.revision') AS policy_revision
  FROM (${prospectInquirySql}) i JOIN call_credentials configured ON configured.id=1
  JOIN agent_door_state policy ON policy.id=1 AND policy.local_paused=0 AND json_extract(policy.envelope,'$.paused')=0
  JOIN bs_settings business ON business.singleton=1 AND business.stopped=0 AND length(business.owner_id)>0
  JOIN opportunities deal ON deal.id=? AND deal.owner_id=? AND deal.lifecycle='open'
  JOIN operators assigned ON assigned.id=deal.owner_id AND assigned.setup_owner=1 AND assigned.status='active'
  WHERE i.id=? AND i.contact_id=? AND i.wording=?
  AND json_extract(policy.envelope,'$.exp')>unixepoch('now')
  AND json_extract(i.values_json,'$.phone')=? AND json_extract(i.values_json,'$.preferred_channel')='Phone'
  AND EXISTS(${currentReservedSource})
  AND EXISTS(SELECT 1 FROM json_each(i.reviewed_form,'$.form.fields') field
    WHERE json_extract(field.value,'$.id')='preferred_channel'
    AND json_extract(field.value,'$.type')='picklist' AND json_extract(field.value,'$.hidden') IS NULL)`;

export function reservedCallbackAuthority(db: D1Database): ReservedRouteAuthority {
  return async target => {
    if (target.channel !== 'phone') return {state: 'unavailable'};
    const args = [target.opportunityId, target.assigneeId, target.sourceSignalId, target.contactId, inquiryDisclosure, target.destination,
      target.contactId, target.sourceSignalId, target.opportunityId];
    const row = await db.prepare(customerCallback).bind(...args).first<{payload_hash:string;expires_at:string;ciphertext:string;policy_revision:number}>();
    if (!row) return {state: 'unavailable'};
    return {
      state: 'human_reserved',
      reservation: {
        limitation: 'The customer requested a phone callback. The calling connection bridges the owner’s line to the customer, so the owner must take the live conversation.',
        revision: await revision([row.payload_hash, row.expires_at, row.ciphertext, row.policy_revision]),
        expiresAt: row.expires_at,
        fence: {
          sql: `EXISTS(SELECT 1 FROM (${customerCallback}) live WHERE live.payload_hash=? AND live.expires_at=? AND live.ciphertext=? AND live.policy_revision=?)`,
          args: [...args, row.payload_hash, row.expires_at, row.ciphertext, row.policy_revision],
        },
      },
    };
  };
}
