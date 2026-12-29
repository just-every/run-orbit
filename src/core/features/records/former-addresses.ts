import {alternateAddresses} from '../imports/alternate-addresses';

/** The addresses Orbit knows a contact had before, or has: where it wrote to them, what a loaded log or an import names them by, and what a person
 * changed. A merged record counts as the one that was kept. Two people can have had the same address one after the other. */
const addresses=`SELECT COALESCE((SELECT survivor_id FROM record_merge_claims m WHERE m.record_type='contact' AND m.retired_id=had.id),had.id) AS id,lower(trim(had.address)) AS address FROM (
  SELECT * FROM (SELECT contact_id AS id,recipient_email AS address FROM outbound_messages UNION SELECT contact_id,recipient_email FROM record_mail_outbound_messages UNION SELECT contact_id,email_key FROM outside_sends)
  UNION SELECT * FROM (SELECT id,json_extract(original_json,'$.row.email') FROM crm_import_targets WHERE kind='contact' UNION SELECT record_id,mailbox FROM crm_import_references WHERE record_kind='contact')
  UNION SELECT entity_id,json_extract(details_json,'$.formerEmail') FROM audit_entries WHERE action='record.updated' AND entity_type='contact') had
 WHERE had.id IS NOT NULL AND trim(COALESCE(had.address,''))<>''`;

/** The contacts in Orbit who had one of these addresses, whatever address they have now. `list` is SQL for a JSON list of lower-case addresses. */
export const formerOwnersSql=(list:string)=>`SELECT c.id,former.address FROM (${addresses}) former JOIN contacts c ON c.id=former.id WHERE former.address IN(SELECT value FROM json_each(${list}))`;
export async function formerOwners(db:D1Database,emails:readonly string[]){
 if(!emails.length)return [];
 return (await db.prepare(formerOwnersSql('?')).bind(JSON.stringify(emails)).all<{id:string;address:string}>()).results;
}

/** The addresses this contact had. One that is somebody else's now is theirs, so it is left out. */
export async function formerAddresses(db:D1Database,contact:string){
 const alternates=await alternateAddresses(db,contact);
 return (await db.prepare(`SELECT DISTINCT former.address FROM (
  ${addresses}
  UNION SELECT ?1,value FROM json_each(?2)
  UNION SELECT recipient_contact_id,lower(trim(recipient_email)) FROM drafts
  UNION SELECT recipient_contact_id,lower(trim(recipient_email)) FROM record_mail_drafts
  UNION SELECT contact_id,lower(trim(json_extract(values_json,'$.email'))) FROM marketing_form_submissions
 ) former WHERE former.id=?1 AND COALESCE(former.address,'')<>''
  AND NOT EXISTS(SELECT 1 FROM contacts c WHERE c.email_key=former.address AND c.id<>?1)
  AND NOT EXISTS(SELECT 1 FROM record_aliases a WHERE a.record_type='contact' AND a.identity_key=former.address AND a.survivor_id<>?1)`).bind(contact,JSON.stringify(alternates)).all<{address:string}>()).results.map(row=>row.address);
}
