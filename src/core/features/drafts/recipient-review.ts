import { isRecordMailDatabase } from '../outreach/record-mail-storage';
import { privacyMatcher, suppressionTokenQuery } from '../records/suppression';
import { WorkbenchError } from '../workbench/repository';
import {
  additionalRecipientDeliveryBlock, draftRecipients, recipientFields, recipientLabels,
  type RecipientIssue
} from './recipients';

export async function savedDraftRecipientReview(db: D1Database, id: string) {
  const originCompany = isRecordMailDatabase(db)
    ? "(SELECT origin_id FROM record_mail_context WHERE draft_id=d.id AND origin_type='company'),"
    : '';
  const draft = await db.prepare(`
    SELECT d.revision, d.recipient_email, d.additional_recipients_json,
      COALESCE(${originCompany}o.company_id, primary_contact.company_id) AS company_id,
      primary_contact.email AS current_email, primary_contact.contactability
    FROM drafts d LEFT JOIN contacts primary_contact ON primary_contact.id=d.recipient_contact_id
    LEFT JOIN opportunities o ON o.id=d.opportunity_id WHERE d.id=?
  `).bind(id).first<{
    revision: number; recipient_email: string; additional_recipients_json: string | null;
    company_id: string | null; current_email: string | null; contactability: string | null;
  }>();
  if (!draft) return null;

  const recipients = draftRecipients(draft.recipient_email, draft.additional_recipients_json);
  const primary = draft.recipient_email.trim().toLowerCase();
  const issues: RecipientIssue[] = [];
  const primaryMatches = draft.current_email?.trim().toLowerCase() === primary;
  if (!primaryMatches || draft.contactability !== 'contactable') {
    const reason = primaryMatches && draft.contactability === 'do_not_contact'
      ? 'This contact is marked Do not contact.'
      : 'This address no longer matches a contactable recipient.';
    issues.push({ field: 'to', address: draft.recipient_email, reason });
  }

  const additional = recipientFields.flatMap(field =>
    (field === 'to' ? recipients.to.slice(1) : recipients[field]).map(address => ({ field, address }))
  );
  if (additional.length) {
    const match = await privacyMatcher(db, []);
    const lookups = await Promise.all(additional.map(async ({address}) => ({address, tokens: await match(address)})));
    const {results} = await db.prepare(`
      SELECT (
        SELECT c.contactability FROM contacts c WHERE lower(trim(c.email))=json_extract(item.value,'$.address') AND
          (c.company_id=?2 OR EXISTS(SELECT 1 FROM contact_company_relationships r
            WHERE r.contact_id=c.id AND r.company_id=?2))
        ORDER BY c.contactability='do_not_contact' DESC LIMIT 1
      ) AS contactability,
      ${suppressionTokenQuery("SELECT value FROM json_each(item.value,'$.tokens')", true)} AS suppressed
      FROM json_each(?1) item ORDER BY CAST(item.key AS INTEGER)
    `).bind(JSON.stringify(lookups), draft.company_id).all<{ contactability: string | null; suppressed: number }>();
    for (const [index, recipient] of additional.entries()) {
      const state = results[index]!;
      const reason = state.contactability === 'do_not_contact' ? 'This contact is marked Do not contact.'
        : state.suppressed ? 'This address is suppressed.'
        : recipient.address === primary ? 'This address is already the primary To recipient.'
        : state.contactability !== 'contactable' ? 'This address is unavailable for this company.'
        : null;
      if (reason) issues.push({ ...recipient, reason });
    }
  }
  return {
    revision: draft.revision,
    recipients,
    issues,
    deliveryBlock: additional.length ? additionalRecipientDeliveryBlock : null
  };
}

export async function requireDraftRecipientApproval(db: D1Database, id: string, revision: number) {
  const review = await savedDraftRecipientReview(db, id);
  if (review && review.revision !== revision) {
    throw new WorkbenchError(409, 'Revision already approved, changed, or is no longer permitted.');
  }
  if (review?.deliveryBlock) {
    const issues = review.issues.map(({field, address, reason}) => `${recipientLabels[field]} ${address}: ${reason}`);
    throw new WorkbenchError(409, [...issues, review.deliveryBlock].join(' '));
  }
}
