import {identityMatch,identityPatterns} from '../records/erasure-identity';

const named = (columns:string[]) => columns.map(identityMatch).join(' OR ');
const sendText = ['name','subject','body','step','campaign','status'], proposalText = ['name','step','subject','body','reason'];

/** Erasing a person removes every send and proposal under their addresses. A send to someone else that names them
 * stays as a fact without its words. */
export function switchOnContactErasure(db:D1Database, contact:string, identities:string[]) {
  // A file's reading names addresses in two lists: the rows that may ask to stop, and the rows it reports.
  const unmarked = (theirs:string) => ['$.mayAskToStop','$.rowAddresses'].map(list=>`UPDATE outside_send_logs SET reading_json=json_set(reading_json,'${list}',json((SELECT json_group_array(json(m.value))
    FROM json_each(outside_send_logs.reading_json,'${list}') m WHERE NOT ${theirs})))
    WHERE EXISTS(SELECT 1 FROM json_each(outside_send_logs.reading_json,'${list}') m WHERE ${theirs})`);
  const address = "COALESCE(json_extract(m.value,'$.email'),'')";
  return [...unmarked(`EXISTS(SELECT 1 FROM outside_sends sent WHERE sent.log_id=outside_send_logs.id AND sent.contact_id=?1 AND sent.email_key=${address})`).map(sql=>db.prepare(sql).bind(contact)),
    db.prepare('DELETE FROM outside_sends WHERE contact_id=?').bind(contact),...identities.flatMap(identity=>{
    const patterns = identityPatterns(identity), key = identity.trim().toLowerCase(), each = (columns:string[]) => columns.flatMap(()=>patterns);
    return [
      db.prepare('DELETE FROM outside_sends WHERE email_key=?').bind(key),
      ...unmarked(`(${address}=?1)`).map(sql=>db.prepare(sql).bind(key)),
      db.prepare(`UPDATE outside_sends SET ${sendText.map(column=>`${column}=NULL`).join(',')} WHERE ${named(sendText)}`).bind(...each(sendText)),
      db.prepare(`UPDATE outside_send_logs SET name='Send log' WHERE ${named(['name'])}`).bind(...patterns),
      db.prepare(`DELETE FROM send_proposals WHERE email_key=? OR ${named(proposalText)}`).bind(key,...each(proposalText)),
      db.prepare(`DELETE FROM send_proposal_notes WHERE ${named(['summary','needs_json'])}`).bind(...patterns,...patterns),
    ];
  })];
}
