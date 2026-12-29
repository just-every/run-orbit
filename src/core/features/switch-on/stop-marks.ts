import {formerOwnersSql} from '../records/former-addresses';
import type {StopMark} from './model';

/** The rows that may ask to stop, by contact and by address. Like a stop, a mark counts for whoever holds the address now,
 * keeps it after a merge or had it before, so it moves with the person and goes with the file. */
export async function stopMarks(db:D1Database) {
  const marks = new Map<string,StopMark[]>();
  const rows = (await db.prepare(`SELECT l.name AS log,json_extract(m.value,'$.row') AS row,json_extract(m.value,'$.column') AS column_name,json_extract(m.value,'$.email') AS email
    FROM outside_send_logs l,json_each(l.reading_json,'$.mayAskToStop') m WHERE json_extract(m.value,'$.email') IS NOT NULL ORDER BY l.loaded_at,l.id,m.key`)
    .all<{log:string;row:number;column_name:string;email:string}>()).results;
  if (!rows.length) return marks;
  const holders = new Map<string,string[]>(), addresses = JSON.stringify([...new Set(rows.map(row=>row.email))]);
  for (const {id,address} of (await db.prepare(`SELECT id,email_key AS address FROM contacts WHERE email_key IN(SELECT value FROM json_each(?1))
    UNION SELECT survivor_id,identity_key FROM record_aliases WHERE record_type='contact' AND identity_key IN(SELECT value FROM json_each(?1))
    UNION SELECT id,address FROM (${formerOwnersSql('?1')})`).bind(addresses).all<{id:string;address:string}>()).results) holders.set(address,[...holders.get(address) ?? [],id]);
  for (const {log,row,column_name:column,email} of rows) for (const key of [email,...holders.get(email) ?? []])
    marks.set(key,[...marks.get(key) ?? [],{log,row,column}]);
  return marks;
}
