import {check} from '../access/errors';
import {captureAuthorizationSchema,type CaptureTerms} from './definition';
import type {SqlStatement} from '../../shared/expansion-contracts';

export function captureTerms(value:CaptureTerms){
 const terms=captureAuthorizationSchema.parse(value);
 if(terms.expiresAt!==null){
  check(Date.parse(terms.expiresAt)>Date.now(),'Choose a future capture expiry or explicitly leave it open.');
  terms.expiresAt=new Date(terms.expiresAt).toISOString();
 }
 return terms;
}

// A delegated publication is durable across bearer and envelope refreshes.
// A different policy revision needs a fresh decision. Native grants stay native.
export const currentAuthority=`
 a.form_id=p.form_id AND a.form_revision=p.form_revision AND a.artifact_hash=p.artifact_hash
 AND a.revoked_at IS NULL AND (a.expires_at IS NULL OR julianday(a.expires_at)>julianday('now'))
 AND EXISTS(SELECT 1 FROM operators o WHERE o.id=a.custodian_id AND o.status='active'
  AND NOT EXISTS(SELECT 1 FROM access_collaborators WHERE operator_id=o.id))
 AND (a.delegation_json IS NULL OR EXISTS(
  SELECT 1 FROM agent_door_state state JOIN agent_door_agents agent ON agent.id=json_extract(a.delegation_json,'$.agent')
  JOIN bs_settings b ON b.singleton=1 AND b.stopped=0 AND length(b.owner_id)>0
  JOIN access_memberships m ON m.operator_id=a.custodian_id AND m.status='active'
  JOIN operators sponsor ON sponsor.id=m.operator_id
  WHERE state.id=1 AND state.local_paused=0 AND json_extract(state.envelope,'$.paused')=0
   AND json_extract(state.envelope,'$.business')=json_extract(a.delegation_json,'$.business')
   AND json_extract(state.envelope,'$.revision')=json_extract(a.delegation_json,'$.revision')
   AND json_extract(state.envelope,'$.document') IS NOT NULL
   AND agent.sponsor=a.custodian_id AND agent.revoked=0
   AND (sponsor.setup_owner=1 OR EXISTS(SELECT 1 FROM bs_team member
    WHERE member.operator_id=sponsor.id AND member.state='active' AND member.business_id IS NOT NULL))
   AND NOT EXISTS(SELECT 1 FROM json_each(state.envelope,'$.revoked.agents') WHERE value=agent.id)
   AND NOT EXISTS(SELECT 1 FROM json_each(state.envelope,'$.revoked.consents') WHERE value=json_extract(a.delegation_json,'$.consent'))
 ))`;
export const hasCapacity='(a.max_records IS NULL OR a.captured_records<a.max_records)';

export const publicFormSql=`FROM publication_targets t JOIN publication_operations p ON p.id=t.operation_id AND p.slug=t.slug
 JOIN content_entities f ON f.id=p.form_id JOIN access_form_authorities a ON a.id=p.authority_id
 JOIN signal_sources ss ON ss.id='form:'||p.form_id AND ss.enabled=1 AND ss.removed_at IS NULL AND ss.type='fixed_form'
 WHERE p.state='published' AND f.revision=p.form_revision AND ${currentAuthority}
 AND NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN('restore','archive_import'))`;

export function newAuthority(id:string,formId:string,revision:number,custodian:string,hash:string,terms:CaptureTerms,delegation:string|null=null):SqlStatement{
 return {sql:`INSERT INTO access_form_authorities
  (id,form_id,form_revision,custodian_id,artifact_hash,max_records,expires_at,delegation_json)
  VALUES(?,?,?,?,?,?,?,?)`,bindings:[id,formId,revision,custodian,hash,terms.maxRecords,terms.expiresAt,delegation]};
}
