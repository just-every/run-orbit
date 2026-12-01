import {identityMatch,identityPatterns} from '../records/erasure-identity';
import type {RecordKind} from '../records/shared';

const contactScope="EXISTS(SELECT 1 FROM json_each(operations_json) WHERE value='contact.read')";
const scopedRecord='EXISTS(SELECT 1 FROM json_each(records_json) WHERE value=?)';

/** Retiring a contact ID must never grant its authority to a survivor or a later import. */
export function contactCredentialWithdrawal(id:string){
 return [
  {sql:`DELETE FROM api_credentials WHERE ${contactScope} AND json_array_length(records_json)=1 AND ${scopedRecord}`,params:[id]},
  {sql:`UPDATE api_credentials SET records_json=json_remove(records_json,
    (SELECT fullkey FROM json_each(records_json) WHERE value=?)), revision=revision+1
    WHERE ${contactScope} AND ${scopedRecord}`,params:[id,id]},
 ];
}

/** Withdraw local authority before the native erasure removes graph edges. */
export function apiCredentialErasure(db:D1Database,kind:RecordKind,id:string,identities:string[]=[]){
 const deals=kind==='opportunity'?'SELECT ? AS id':kind==='contact'?'SELECT opportunity_id AS id FROM opportunity_contacts WHERE contact_id=?':'SELECT id FROM opportunities WHERE company_id=?';
 return [
  db.prepare(`DELETE FROM api_credentials WHERE NOT ${contactScope} AND EXISTS(SELECT 1 FROM json_each(records_json) r WHERE r.value IN(${deals}))`).bind(id),
  ...identities.map(identity=>db.prepare(`DELETE FROM api_credentials WHERE ${identityMatch('name')}`).bind(...identityPatterns(identity))),
  ...(kind==='contact'?contactCredentialWithdrawal(id).map(({sql,params})=>db.prepare(sql).bind(...params)):[]),
 ];
}
