import {createId} from '../../shared/ids';
import {stopContactFollowUps} from '../outreach/contact-follow-up-stop';
import {doNotContactReason} from '../outreach/stop-reason';
import {formerOwnersSql} from '../records/former-addresses';
import {activeProof,privacyMatcher,suppressionContextFence} from '../records/suppression';

// A later export can name an address the contact has left. What they asked for still counts. That mail to it failed says nothing of their address now.
const recipients = `WITH stopped AS (SELECT value AS email FROM json_each(?))
  SELECT id FROM contacts WHERE email_key IN stopped
  UNION SELECT survivor_id FROM record_aliases WHERE record_type='contact' AND identity_key IN stopped
  UNION SELECT id FROM (${formerOwnersSql('?')})`;

/** A log says to hold mail. The send time is not a refusal time, and a suppression need not be a
 * personal opt-out. Keep an independent, anonymous proof in the same batch as the file.
 * `undelivered`: those of the addresses where the file says only that mail to them failed. */
export async function loggedStops(db:D1Database, emails:string[], undelivered:ReadonlySet<string>, at:string) {
  const statements:D1PreparedStatement[] = [];
  if (!emails.length) return statements;
  const addresses = [JSON.stringify(emails),JSON.stringify(emails.filter(email=>!undelivered.has(email)))];
  const known = await db.prepare(`WITH people AS (${recipients})
    SELECT email_key AS email FROM contacts WHERE id IN people AND email_key IS NOT NULL
    UNION SELECT identity_key FROM record_aliases WHERE record_type='contact' AND survivor_id IN people`)
    .bind(...addresses).all<{email:string}>();
  const match = await privacyMatcher(db,statements);
  const tokens = (await Promise.all([...new Set([...emails,...known.results.map(row=>row.email)])].map(match))).flat();
  statements.push(...suppressionContextFence(db,tokens));
  // Repeated reports keep the original proof. A proof owned by an undoable CRM import is not enough.
  for (let i=0;i<tokens.length;i+=250) {
    const proofs = tokens.slice(i,i+250).map(token=>[createId(),token]);
    statements.push(db.prepare(`INSERT INTO audit_entries(id,actor_id,action,entity_type,entity_id,details_json,occurred_at)
      SELECT json_extract(item.value,'$[0]'),NULL,'contact.suppressed','mailbox',json_extract(item.value,'$[1]'),'{}',? FROM json_each(?) item
      WHERE NOT EXISTS(SELECT 1 FROM audit_entries proof WHERE proof.entity_id=json_extract(item.value,'$[1]') AND ${activeProof}
        AND NOT EXISTS(SELECT 1 FROM crm_import_stops s WHERE instr(s.value_json,proof.id)>0))`).bind(at,JSON.stringify(proofs)));
  }
  const open = `SELECT id FROM contacts WHERE contactability<>'do_not_contact' AND id IN (${recipients})`;
  statements.push(...stopContactFollowUps(db,open,addresses,at,doNotContactReason),
    db.prepare(`UPDATE contacts SET contactability='do_not_contact',updated_at=? WHERE id IN (${open})`).bind(at,...addresses));
  return statements;
}

/** A row of a loaded file that holds mail to this address. `undelivered`: the file says only that mail to them failed. */
export interface LoggedHold {email:string;file:string;row:number;undelivered:boolean}
/** Rows with stops whose hold still stands. A file gives no day on which somebody refused, so these are no personal refusals. */
export async function loggedHolds(db:D1Database, active:ReadonlyMap<string,unknown>) {
  const rows = active.size ? (await db.prepare(`SELECT l.name AS file,json_extract(a.value,'$.row') AS row,json_extract(a.value,'$.email') AS email,
      EXISTS(SELECT 1 FROM json_each(l.reading_json,'$.undeliveredRows') u WHERE u.value=json_extract(a.value,'$.row')) AS undelivered
    FROM outside_send_logs l,json_each(l.reading_json,'$.rowAddresses') a
    WHERE json_extract(a.value,'$.row') IN(SELECT value FROM json_each(l.reading_json,'$.stopRows')) ORDER BY l.loaded_at,l.id,a.key`)
    .all<{file:string;row:number;email:string;undelivered:number}>()).results : [];
  const match = rows.length ? await privacyMatcher(db,[]) : null, tokens = new Map<string,string[]>();
  for (const email of new Set(rows.map(row=>row.email))) { const own = await match!(email); if (own.some(token=>active.has(token))) tokens.set(email,own); }
  return {tokens,holds:rows.filter(row=>tokens.has(row.email)).map(({undelivered,...row}):LoggedHold=>({...row,undelivered:Boolean(undelivered)}))};
}
