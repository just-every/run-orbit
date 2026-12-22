/** Mail with one person since they wrote. An enquiry permits one direct answer, so any mail since it arrived, on any
 * of the person's deals, closes it. Mail from before it is history. Every place that offers, refuses or sends an
 * answer reads this one rule. Arguments are SQL expressions. */
const messages = ['outbound_messages','record_mail_outbound_messages']
  .map(table=>`SELECT id,contact_id,recipient_email,state,approved_at,first_attempt_at FROM ${table}`).join(' UNION ALL ');

const toPerson = (mail:string,contact:string,since:string) => `(${mail}.contact_id=${contact}
    OR lower(trim(${mail}.recipient_email))=(SELECT lower(trim(email)) FROM contacts WHERE id=${contact}))
  AND COALESCE(${mail}.first_attempt_at,${mail}.approved_at)>=${since}`;

/** A message that was tried or is about to be. A follow-up only scheduled can wait beside the answer to an enquiry
 * through Orbit's own form, and never beside one from a website tool. */
export const triedSince = (mail:string,contact:string,since:string,website:string) => `(${toPerson(mail,contact,since)}
  AND (${mail}.first_attempt_at IS NOT NULL OR ${mail}.state='queued' OR ${mail}.state='scheduled' AND ${website}))`;

/** A person sent it by hand, or a connected mailbox holds it. */
const elsewhereSince = (contact:string,since:string) => `(EXISTS(SELECT 1 FROM signal_links l JOIN signals wrote ON wrote.id=l.signal_id
    WHERE l.record_type='contact' AND l.record_id=${contact} AND wrote.type IN('email.sent','email.replied') AND wrote.occurred_at>=${since})
  OR ${byHandSince(contact,since)})`;

export const byHandSince = (contact:string,since:string) => `EXISTS(SELECT 1 FROM timeline_entry_records link
    JOIN timeline_entries entry ON entry.id=link.timeline_entry_id AND entry.kind='draft.sent-by-hand' AND entry.occurred_at>=${since}
    WHERE (link.record_type='contact' AND link.record_id=${contact}
      OR link.record_type='opportunity' AND link.record_id IN(SELECT opportunity_id FROM opportunity_contacts WHERE contact_id=${contact}))
      AND lower(trim(json_extract(entry.payload_json,'$.recipient')))=(SELECT lower(trim(email)) FROM contacts WHERE id=${contact}))`;

/** `except` is the message being sent now. */
export const mailSince = (contact:string,since:string,website:string,except='NULL') => `(EXISTS(SELECT 1 FROM (${messages}) mail
    WHERE mail.id IS NOT ${except} AND ${triedSince('mail',contact,since,website)}) OR ${elsewhereSince(contact,since)})`;

/** Each person's latest answer that is on its way or arrived. A failed, bounced or unconfirmed one leaves them waiting. */
export const lastAnswers = `SELECT contact_id,max(at) AS at FROM (
    SELECT contact_id,COALESCE(first_attempt_at,approved_at) AS at FROM (${messages}) WHERE state IN('queued','scheduled','reconciling','accepted','delivered')
    UNION ALL SELECT l.record_id,wrote.occurred_at FROM signals wrote JOIN signal_links l ON l.signal_id=wrote.id AND l.record_type='contact' WHERE wrote.type='email.sent'
    UNION ALL SELECT c.id,entry.occurred_at FROM timeline_entries entry JOIN contacts c ON c.email_key=lower(trim(json_extract(entry.payload_json,'$.recipient')))
      WHERE entry.kind='draft.sent-by-hand') GROUP BY contact_id`;
