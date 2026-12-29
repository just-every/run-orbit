import {recordedSend,saysStop} from './send-log';

/** Why a loaded send counts: any at all before a first email, those since the person asked before an answer, and those since
 * Orbit's own email, or that ended in a stop, before a second touch. */
export type LoggedReason = 'first'|'answer'|'second_touch';

/** Every loaded send to one contact: at their address, at any address a merge kept, or at one they had when it was loaded. */
const loggedTo = (contact:string) => `FROM outside_sends sent WHERE (sent.contact_id=${contact}
  OR sent.email_key=(SELECT lower(trim(email)) FROM contacts WHERE id=${contact})
  OR sent.email_key IN(SELECT identity_key FROM record_aliases WHERE record_type='contact' AND survivor_id=${contact}))`;
/** Someone who asked a question may be answered once whatever was sent before it. `since` (SQL, null for a first email)
 * keeps the later sends, and any whose time is unknown. A day-only send may fall anywhere in its day. */
const wentSince = (since:string) => `(${since} IS NULL OR sent.sent_at IS NULL OR julianday(sent.sent_at)+sent.day_only>=julianday(${since}))`;

export interface LoggedContact {sends:number;last:string|null;stopped:boolean;reason:LoggedReason}

/** What the company's own scripts already sent this contact, from the logs loaded now. A file loaded by an older version holds
 * nobody back for the stop it names, so a second touch reads that from the send itself. */
export async function loggedContact(db:D1Database, contact:string, since:string|null, reason:LoggedReason = since===null ? 'first' : 'answer'):Promise<LoggedContact|null> {
  const rows = (await db.prepare(`SELECT sent.fingerprint,sent.sent_at,sent.status,${wentSince('?2')} AS later ${loggedTo('?1')}`)
    .bind(contact,since).all<{fingerprint:string;sent_at:string|null;status:string|null;later:number}>()).results
    .map(row=>({...row,stopped:saysStop(row.status ?? '')})).filter(row=>row.later || (reason==='second_touch' && row.stopped));
  return rows.length ? {sends:new Set(rows.map(row=>recordedSend(row.fingerprint))).size,last:rows.flatMap(row=>row.sent_at ?? []).sort().at(-1) ?? null,stopped:rows.some(row=>row.stopped),reason} : null;
}

/** A file's first row for a send always holds the plain fingerprint. */
const firstPrint = (row:string) => `substr(${row}.fingerprint,1,instr(${row}.fingerprint||'~','~')-1)`;

/** A log loaded after this moment names a send to this contact that no log loaded before it knew. */
export const loggedSince = (db:D1Database, contact:string, at:string) => db.prepare(`SELECT 1 ${loggedTo('?1')}
  AND EXISTS(SELECT 1 FROM outside_send_logs later WHERE later.id=sent.log_id AND later.loaded_at>?2)
  AND NOT EXISTS(SELECT 1 FROM outside_sends known JOIN outside_send_logs earlier ON earlier.id=known.log_id WHERE known.fingerprint=${firstPrint('sent')} AND earlier.loaded_at<=?2) LIMIT 1`).bind(contact,at).first();

/** The same check inside another query. */
export const loggedContactSql = (contact:string, since:string) => `EXISTS(SELECT 1 ${loggedTo(contact)} AND ${wentSince(since)})`;

/** Rolls back the batch it sits in when a loaded log holds this contact, so a file loaded meanwhile still counts. */
export const loggedContactFence = (db:D1Database, contact:string, since:string|null) =>
  db.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'already_contacted',NULL WHERE ${loggedContactSql('?1','?2')}`).bind(contact,since);

/** An address a contact is leaving behind keeps its loaded sends with them. */
export const keepLoggedSends = (db:D1Database, contact:string, leaving:string) =>
  db.prepare('UPDATE outside_sends SET contact_id=? WHERE email_key=? AND contact_id IS NULL').bind(contact,leaving);

export const mergeLoggedSends = (db:D1Database, survivor:string, retired:string) =>
  db.prepare('UPDATE outside_sends SET contact_id=? WHERE contact_id=?').bind(survivor,retired);
