/** Every loaded send to one contact: at their address, at any address a merge kept, or at one they had when it was loaded.
 * Someone who asked a question may be answered once whatever was sent before it. `asked` (SQL, null for an email nobody
 * asked for) keeps the sends since then, and any whose time is unknown. A day-only send may fall anywhere in its day. */
const loggedTo = (contact:string, asked:string) => `FROM outside_sends sent WHERE (sent.contact_id=${contact}
  OR sent.email_key=(SELECT lower(trim(email)) FROM contacts WHERE id=${contact})
  OR sent.email_key IN(SELECT identity_key FROM record_aliases WHERE record_type='contact' AND survivor_id=${contact}))
  AND (${asked} IS NULL OR sent.sent_at IS NULL OR julianday(sent.sent_at)+sent.day_only>=julianday(${asked}))`;

export interface LoggedContact {sends:number;last:string|null;asked:string|null}

/** What the company's own scripts already sent this contact, from the logs loaded now. */
export async function loggedContact(db:D1Database, contact:string, asked:string|null):Promise<LoggedContact|null> {
  const row = await db.prepare(`SELECT count(DISTINCT sent.fingerprint) AS sends,max(sent.sent_at) AS last ${loggedTo('?1','?2')}`).bind(contact,asked).first<{sends:number;last:string|null}>();
  return row?.sends ? {...row,asked} : null;
}

/** The same check inside another query. */
export const loggedContactSql = (contact:string, asked:string) => `EXISTS(SELECT 1 ${loggedTo(contact,asked)})`;

/** Rolls back the batch it sits in when a loaded log holds this contact, so a file loaded meanwhile still counts. */
export const loggedContactFence = (db:D1Database, contact:string, asked:string|null) =>
  db.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'already_contacted',NULL WHERE ${loggedContactSql('?1','?2')}`).bind(contact,asked);

/** An address a contact is leaving behind keeps its loaded sends with them. */
export const keepLoggedSends = (db:D1Database, contact:string, leaving:string) =>
  db.prepare('UPDATE outside_sends SET contact_id=? WHERE email_key=? AND contact_id IS NULL').bind(contact,leaving);

export const mergeLoggedSends = (db:D1Database, survivor:string, retired:string) =>
  db.prepare('UPDATE outside_sends SET contact_id=? WHERE contact_id=?').bind(survivor,retired);
