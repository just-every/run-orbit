/** What a sending tool writes beside somebody who must not be written to again. `%` stands for any letters between. */
const stops = ['unsubscri','opt%out','complain','spam','bounce','suppress','do%not%contact','do%not%mail'];
const stopWords = new RegExp(stops.join('|').replaceAll('%','.*'),'i');
export const saysStop = (status:string|null) => status!==null && stopWords.test(status);
const saysStopSql = (status:string) => `(${stops.map(word=>`${status} LIKE '%${word}%'`).join(' OR ')})`;

/** Why a loaded send counts: any at all before a first email, those since the person asked before an answer, and those since
 * Orbit's own email, or that ended in a stop, before a second touch. */
export type LoggedReason = 'first'|'answer'|'second_touch';

/** Every loaded send to one contact: at their address, at any address a merge kept, or at one they had when it was loaded.
 * Someone who asked a question may be answered once whatever was sent before it. `since` (SQL, null for a first email)
 * keeps the later sends, and any whose time is unknown. A day-only send may fall anywhere in its day. */
const loggedTo = (contact:string, since:string, reason:LoggedReason) => `FROM outside_sends sent WHERE (sent.contact_id=${contact}
  OR sent.email_key=(SELECT lower(trim(email)) FROM contacts WHERE id=${contact})
  OR sent.email_key IN(SELECT identity_key FROM record_aliases WHERE record_type='contact' AND survivor_id=${contact}))
  AND (${since} IS NULL OR sent.sent_at IS NULL OR julianday(sent.sent_at)+sent.day_only>=julianday(${since})
    ${reason==='second_touch' ? `OR ${saysStopSql('sent.status')}` : ''})`;

export interface LoggedContact {sends:number;last:string|null;stopped:number;reason:LoggedReason}

/** What the company's own scripts already sent this contact, from the logs loaded now. */
export async function loggedContact(db:D1Database, contact:string, since:string|null, reason:LoggedReason = since===null ? 'first' : 'answer'):Promise<LoggedContact|null> {
  const row = await db.prepare(`SELECT count(DISTINCT sent.fingerprint) AS sends,max(sent.sent_at) AS last,coalesce(max(${saysStopSql('sent.status')}),0) AS stopped
    ${loggedTo('?1','?2',reason)}`).bind(contact,since).first<{sends:number;last:string|null;stopped:number}>();
  return row?.sends ? {...row,reason} : null;
}

/** The same check inside another query. */
export const loggedContactSql = (contact:string, asked:string) => `EXISTS(SELECT 1 ${loggedTo(contact,asked,'answer')})`;

/** Rolls back the batch it sits in when a loaded log holds this contact, so a file loaded meanwhile still counts. */
export const loggedContactFence = (db:D1Database, contact:string, since:string|null, reason:LoggedReason) =>
  db.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'already_contacted',NULL WHERE EXISTS(SELECT 1 ${loggedTo('?1','?2',reason)})`).bind(contact,since);

/** An address a contact is leaving behind keeps its loaded sends with them. */
export const keepLoggedSends = (db:D1Database, contact:string, leaving:string) =>
  db.prepare('UPDATE outside_sends SET contact_id=? WHERE email_key=? AND contact_id IS NULL').bind(contact,leaving);

export const mergeLoggedSends = (db:D1Database, survivor:string, retired:string) =>
  db.prepare('UPDATE outside_sends SET contact_id=? WHERE contact_id=?').bind(survivor,retired);
