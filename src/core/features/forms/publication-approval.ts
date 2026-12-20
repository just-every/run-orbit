import {check} from '../access/errors';
import {sha256} from '../access/mutations';
import type {PublicationApproval} from './definition';
import {captureTerms,currentAuthority,hasCapacity,newAuthority} from './capture-authority';
import type {Publication} from './service';
import type {SqlStatement} from '../../shared/expansion-contracts';

export async function captureStatus(db:D1Database,operation:Publication){
 const row=await db.prepare(`SELECT a.max_records AS maxRecords,a.captured_records AS capturedRecords,a.expires_at AS expiresAt,
  a.revoked_at AS revokedAt,(${currentAuthority}) AS active,${hasCapacity} AS capacity
  FROM publication_operations p JOIN access_form_authorities a ON a.id=p.authority_id
  WHERE p.id=? AND p.authority_id=?`).bind(operation.id,operation.authority_id)
  .first<{maxRecords:number|null;capturedRecords:number;expiresAt:string|null;revokedAt:string|null;active:number;capacity:number}>();
 if(!row)return {capture:null,requiresAuthorization:true};
 const {active,capacity,...terms}=row;
 return {capture:{...terms,exhausted:!capacity},requiresAuthorization:operation.state==='withdrawn'||!active||!capacity};
}

/** Restore carries reviewed content, never the authority to capture new visitors. */
export async function publicationApprovalStatements(db:D1Database,operation:Publication,actor:string,reviewed:PublicationApproval,
 delegated?:{delegation:string;approvedBy:string|null}){
 const {requiresAuthorization:renewal,capture:current}=await captureStatus(db,operation);
 check(['compiled','withdrawn','approved'].includes(operation.state)||(operation.state==='published'&&renewal),'Review a compiled page or one that needs fresh capture authority.');
 check(operation.artifact_hash===reviewed.artifactHash&&operation.form_revision===reviewed.formRevision,'Review this exact compiled artifact and form revision.');
 const artifact=await db.prepare("SELECT body_json FROM content_entities WHERE id=? AND kind='artifact'").bind(operation.artifact_id).first<{body_json:string}>(),html=artifact&&JSON.parse(artifact.body_json).html;
 check(typeof html==='string'&&await sha256(html)===operation.artifact_hash,'Artifact bytes changed.');
 check(!(renewal||delegated)||reviewed.capture,'Explicitly choose the new contact limit and expiry, including any open terms.');
 const capture=reviewed.capture&&captureTerms(reviewed.capture);
 if(delegated&&!renewal)check(current&&current.maxRecords===capture?.maxRecords&&current.expiresAt===capture?.expiresAt,'Use the compiled terms or compile a fresh publication.');
 const authorityId=capture?crypto.randomUUID():operation.authority_id,guard=crypto.randomUUID(),at=new Date().toISOString();
 const statements:SqlStatement[]=[{
  sql:`INSERT INTO access_write_guards VALUES(?,CASE WHEN EXISTS(SELECT 1 FROM publication_operations p JOIN content_entities f ON f.id=p.form_id
   LEFT JOIN access_form_authorities a ON a.id=p.authority_id
   WHERE p.id=? AND p.state=? AND p.authority_id=? AND p.artifact_hash=? AND p.form_revision=? AND f.revision=p.form_revision
   ${capture?'':`AND ${currentAuthority} AND ${hasCapacity}`}) THEN 1 ELSE 0 END)`,
  bindings:[guard,operation.id,operation.state,operation.authority_id,reviewed.artifactHash,reviewed.formRevision]
 },{sql:'DELETE FROM access_write_guards WHERE id=?',bindings:[guard]}];
 if(capture)statements.push(
  {sql:'UPDATE access_form_authorities SET revoked_at=coalesce(revoked_at,?) WHERE id=?',bindings:[at,operation.authority_id]},
  newAuthority(authorityId,operation.form_id,operation.form_revision,actor,operation.artifact_hash,capture,delegated?.delegation)
 );
 // An autonomous decision has no human approver. The agent never signs as its sponsor.
 const approver=delegated?delegated.approvedBy:actor;
 statements.push({sql:"UPDATE publication_operations SET state='approved',authority_id=?,approved_by=?,approved_at=?,published_at=NULL,receipt_json=NULL WHERE id=?",bindings:[authorityId,approver,approver?at:null,operation.id]});
 return {authorityId,statements};
}
