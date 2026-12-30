import {formerOwnersSql} from '../records/former-addresses';
import type {FileRow,LoadedLog,StopMark} from './model';

/** Whoever holds an address now, keeps it after a merge or had it before, beside the address itself. What a file says of it moves with the person. */
async function holdersOf(db:D1Database, emails:string[]) {
  const holders = new Map(emails.map(email=>[email,[email]]));
  if (emails.length) for (const {id,address} of (await db.prepare(`SELECT id,email_key AS address FROM contacts WHERE email_key IN(SELECT value FROM json_each(?1))
    UNION SELECT survivor_id,identity_key FROM record_aliases WHERE record_type='contact' AND identity_key IN(SELECT value FROM json_each(?1))
    UNION SELECT id,address FROM (${formerOwnersSql('?1')})`).bind(JSON.stringify(emails)).all<{id:string;address:string}>()).results) holders.get(address)?.push(id);
  return holders;
}

/** Why each row of a file was reported, or that it stops somebody. A repeated row needs no look, and what is true of every row is no news of one. */
function rowReasons({rows:all,stopRows=[],undeliveredRows,reports}:LoadedLog['reading']) {
  const reasons = new Map<number,Pick<FileRow,'stops'|'why'>[]>(), add = (row:number, stops:boolean, why:string) => reasons.set(row,[...reasons.get(row) ?? [],{stops,why}]);
  for (const row of stopRows) add(row,true,!undeliveredRows ? 'marked to stop' : undeliveredRows.includes(row) ? 'mail could not be delivered' : 'wants no more email, or no reason given');
  for (const {kind,reason,rows} of reports) if (kind!=='repeated' && (all<2 || rows.length<all)) for (const row of rows) add(row,false,reason);
  return reasons;
}

/** What the loaded files say of somebody by row, by contact and by address: rows that may ask to stop, rows that stop them and rows
 * not read in full. All of it goes with the file. */
export async function fileMarks(db:D1Database, logs:LoadedLog[]) {
  const asks = new Map<string,StopMark[]>(), rows = new Map<string,FileRow[]>(), oldestFirst = [...logs].reverse();
  const emails = oldestFirst.flatMap(({reading})=>[...reading.mayAskToStop ?? [],...reading.rowAddresses ?? []].flatMap(({email})=>email ?? []));
  const holders = await holdersOf(db,[...new Set(emails)]);
  const give = <T>(to:Map<string,T[]>, email:string, mark:T) => { for (const key of holders.get(email)!) { const list = to.get(key); if (list) list.push(mark); else to.set(key,[mark]); } };
  for (const {name:log,reading} of oldestFirst) {
    for (const {row,column,email} of reading.mayAskToStop ?? []) if (email) give(asks,email,{log,row,column});
    const reasons = rowReasons(reading);
    for (const {row,email} of reading.rowAddresses ?? []) for (const reason of reasons.get(row) ?? []) give(rows,email,{log,row,...reason});
  }
  return {asks,rows};
}
