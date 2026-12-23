import {isRecordMailDatabase, draftMailDatabase} from '../outreach/record-mail-storage';
import {privacyMatcher, suppressionPredicate} from '../records/suppression';
import {conversationMail} from './conversation-history';
import {draftGone} from './discarded-drafts';

interface Saved {contact_id:string|null;deal_id:string|null;revision:number;updated_at:string;is_stale:number;recipient_email:string}

/** What a request to send this draft rests on. A change to one of these ends the waiting request and is named to the owner and the
 * agent. Anything else in the workspace may change meanwhile. The checks before every send stay as they are and decide on their own. */
export async function mailReads(root:D1Database, args:Record<string,unknown>) {
  const id = String(args.id), db = await draftMailDatabase(root,id);
  const deal = isRecordMailDatabase(db) ? 'coalesce(d.opportunity_id,(SELECT history_opportunity_id FROM record_mail_context WHERE draft_id=d.id))' : 'd.opportunity_id';
  const draft = await db.prepare(`SELECT d.recipient_contact_id AS contact_id,${deal} AS deal_id,d.revision,d.updated_at,d.is_stale,d.recipient_email FROM drafts d WHERE d.id=?`).bind(id).first<Saved>();
  // Nothing says any more whom it was for, so it would look as if everything had changed.
  if (!draft) throw await draftGone(root,id);
  const {contact_id,deal_id,...text} = draft, evidence = args.evidence_id ?? null;
  const person = await root.prepare(`SELECT email,timezone,contactability,contactability_revision,
    EXISTS(SELECT 1 FROM prospect_follow_up_stops WHERE contact_id=contacts.id) AS follow_up_stopped FROM contacts WHERE id=?`).bind(contact_id).first<{email:string|null}>();
  const suppressed = await root.prepare(`SELECT ${suppressionPredicate(await (await privacyMatcher(root,[]))(person?.email ?? draft.recipient_email))} AS held`).first<number>('held');
  const {results:letters} = await root.prepare(`WITH ${conversationMail}
    SELECT id FROM mail WHERE (contact_id=?1 OR lower(trim(recipient_email))=lower(trim(?2))) AND state IN('accepted','delivered','bounced','reconciling','delivery-unknown')
    UNION SELECT s.id FROM signal_links l JOIN signals s ON s.id=l.signal_id WHERE l.record_type='contact' AND l.record_id=?1 AND s.type='email.replied'
    UNION SELECT id FROM unlinked_replies WHERE opportunity_id IS NULL AND lower(trim(sender))=lower(trim(?2)) ORDER BY id`).bind(contact_id,person?.email ?? draft.recipient_email).all<{id:string}>();
  return {
    'whether this person may be written to':person && {...person,suppressed},
    'the draft':text,
    'the deal':await root.prepare('SELECT id,owner_id,lifecycle,stage_id,company_id FROM opportunities WHERE id=?').bind(deal_id).first(),
    'the evidence it cites':evidence===null ? null : await root.prepare(`SELECT value,invalidation,expires_at FROM prospect_evidence_claims WHERE id=?`).bind(evidence).first()
      ?? await root.prepare('SELECT payload_hash FROM signals WHERE id=?').bind(evidence).first(),
    'the letters with this person':letters.map(letter=>letter.id),
  };
}
