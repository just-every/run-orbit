import {identityMatch,identityPatterns} from '../records/erasure-identity';
import type {RecordKind} from '../records/shared';

/** Withdraw local authority before the native erasure removes graph edges. */
export function apiCredentialErasure(db:D1Database,kind:RecordKind,id:string,identities:string[]=[]){
 const deals=kind==='opportunity'?'SELECT ? AS id':kind==='contact'?'SELECT opportunity_id AS id FROM opportunity_contacts WHERE contact_id=?':'SELECT id FROM opportunities WHERE company_id=?';
 const contactScope="EXISTS(SELECT 1 FROM json_each(operations_json) WHERE value='contact.read')";
 const statements=[
  db.prepare(`DELETE FROM api_credentials WHERE NOT ${contactScope} AND EXISTS(SELECT 1 FROM json_each(records_json) r WHERE r.value IN(${deals}))`).bind(id),
  ...identities.map(identity=>db.prepare(`DELETE FROM api_credentials WHERE ${identityMatch('name')}`).bind(...identityPatterns(identity))),
 ];
 if(kind==='contact'){
  // Erasure drops just this record's authority unless it was the only record.
  const scopedRecord='EXISTS(SELECT 1 FROM json_each(records_json) WHERE value=?)';
  statements.push(
   db.prepare(`DELETE FROM api_credentials WHERE ${contactScope} AND json_array_length(records_json)=1 AND ${scopedRecord}`).bind(id),
   db.prepare(`UPDATE api_credentials SET records_json=json_remove(records_json,
    (SELECT fullkey FROM json_each(records_json) WHERE value=?)), revision=revision+1
    WHERE ${contactScope} AND ${scopedRecord}`).bind(id,id),
  );
 }
 return statements;
}
