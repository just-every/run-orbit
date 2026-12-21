import {z} from 'zod';
import {version,type Fence} from '../identity/store';
import {definition,WorkflowError,type Version} from './contracts';

// A closed subset of native definitions. Check every action and condition,
// even when no current candidate matches. No implicit targets or copy paths.
const internal=definition.extend({
 trigger:z.object({kind:z.literal('schedule'),recordType:z.literal('contact'),
  staleDays:z.number().optional()}).strict(),
 conditions:z.array(z.object({field:z.enum(['id','job_title','timezone']),
  operator:z.enum(['equals','not_equals','empty','not_empty']),value:z.string().nullable().optional()}).strict()),
 actions:z.array(z.object({kind:z.literal('set'),target:z.literal('trigger').optional(),
  field:z.enum(['timezone','job_title']),value:z.string().trim().min(1).max(500)}).strict()).min(1)
});

export function internalDraft(v:Pick<Version,'status'|'version'|'definition_json'>,expected:number){
 if(v.status!=='draft'||v.version!==expected)throw new WorkflowError(409,'Choose the current draft version.');
 const native=definition.safeParse(JSON.parse(v.definition_json));
 const parsed=native.success&&internal.safeParse(native.data);
 if(!parsed||!parsed.success)throw new WorkflowError(400,'Only scheduled internal contact timezone and job title rules can be delegated.');
 for(const action of parsed.data.actions)if(action.field==='timezone'){
  try{new Intl.DateTimeFormat('en',{timeZone:action.value});}
  catch{throw new WorkflowError(400,'Unknown contact timezone.');}
 }
 return parsed.data;
}

// Discover current candidates without granting the old active-list scope
// a draft inventory. Page on raw rows so an unsafe draft never hides later ones.
export async function eligibleDrafts(db:D1Database,offset:number){
 const limit=20;
 const [rows]=await db.batch<Pick<Version,'workflow_id'|'name'|'version'|'status'|'definition_json'>>([
  db.prepare(`SELECT workflow_id,name,version,status,definition_json FROM workflow_versions v
   WHERE status='draft' AND NOT EXISTS(SELECT 1 FROM workflow_versions other
    WHERE other.workflow_id=v.workflow_id AND (other.status='active' OR other.version>v.version))
   ORDER BY workflow_id LIMIT ? OFFSET ?`).bind(limit+1,offset)
 ]);
 const drafts=rows!.results.slice(0,limit).flatMap(row=>{
  try{internalDraft(row,row.version);}
  catch(error){if(error instanceof WorkflowError)return [];throw error;}
  return [{id:row.workflow_id,name:row.name,version:row.version}];
 });
 return {drafts,next_offset:rows!.results.length>limit?offset+limit:null};
}

// No bearer or consent in portable workflow data. The installation-local
// decision supplies the grant identity at dispatch. A renewal can refresh exp
// without changing the signed sequence, settings or native permission epoch.
export interface Grant {principal:string;epoch:number;sequence:number;settings:number}
export function sameManager(a:Grant|undefined,b:Grant|undefined){
 if(!a||!b)return a===b;
 return a.principal===b.principal&&a.epoch===b.epoch&&a.settings===b.settings;
}
export function sameGrant(a:Grant|undefined,b:Grant|undefined){
 return sameManager(a,b)&&a?.sequence===b?.sequence;
}
export interface DelegatedReview {version:number;grant:Grant;operationId:string;recheck?:{id:string;fence:Fence}}
export interface Activation extends Grant {operationId:string}
export function activation(v:Version):Activation|undefined{
 return JSON.parse(v.preview_json??'{}').delegation??undefined;
}

// Even a full operator must not expose protected CRM fields as standard.
// Includes the native preview label and the schedule's timestamp.
const publicContactFields=`NOT EXISTS(
 SELECT 1 FROM schema_types t,json_each(t.fields_json) f
 WHERE t.name='contact' AND f.key IN ('id','name','updated_at','timezone','job_title')
 AND f.type='object' AND lower(json_extract(f.value,'$.sensitivity')) IN ('private','restricted','internal'))`;

export function grantFence(grant:Grant):Fence{
 return {sql:`EXISTS(SELECT 1 FROM agent_door_state s JOIN bs_settings b ON b.singleton=1
  WHERE s.id=1 AND json_extract(s.envelope,'$.seq')=? AND b.rev=?
   AND json_extract(b.document,'$.business')=json_extract(s.envelope,'$.business'))
  AND ${publicContactFields}`,args:[grant.sequence,grant.settings]};
}

// Use the same predicate before collecting work and inside each delayed write,
// including an elected per-record acceptance. Native activations have no grant.
export const standingAuthority=`EXISTS(
 SELECT 1 FROM agent_door_audit d
 JOIN agent_door_agents agent ON agent.id=d.agent AND agent.sponsor=v.activated_by AND agent.revoked=0
 JOIN operators o ON o.id=agent.sponsor AND o.setup_owner=1 AND o.status='active'
 JOIN access_memberships m ON m.operator_id=o.id AND m.status='active'
 JOIN access_workspaces w ON w.id=m.workspace_id
 JOIN agent_door_state s ON s.id=1 AND s.local_paused=0
 JOIN bs_settings b ON b.singleton=1 AND b.stopped=0 AND length(b.owner_id)>0
 WHERE d.id=json_extract(v.preview_json,'$.delegation.operationId')
 AND json_extract(d.row,'$.door')='mcp' AND json_extract(d.row,'$.tool')='orbit.workflows.activate'
 AND json_extract(d.row,'$.sponsor.id')=o.id AND json_extract(d.row,'$.agent.specialist') IS agent.specialist
 AND json_extract(d.row,'$.resource.kind')='workflow' AND json_extract(d.row,'$.resource.id')=v.workflow_id
 AND json_extract(d.row,'$.classes[0].class')='live'
 AND (SELECT count(DISTINCT value) FROM json_each(d.row,'$.scopes')
  WHERE value IN ('workflows:activate','records:read','records:write'))=3
 AND json_extract(d.row,'$.consent') IS NOT NULL AND json_extract(d.row,'$.tombstone') IS NULL
 AND json_extract(s.envelope,'$.paused')=0 AND json_extract(s.envelope,'$.exp')>unixepoch('now')
 AND json_extract(s.envelope,'$.business')=json_extract(b.document,'$.business')
 AND json_extract(s.envelope,'$.document') IS NOT NULL
 AND json_extract(s.envelope,'$.revision')=json_extract(d.row,'$.revision')
 AND json_extract(s.envelope,'$.seq')=json_extract(v.preview_json,'$.delegation.sequence')
 AND b.rev=json_extract(v.preview_json,'$.delegation.settings')
 AND w.policy_epoch=json_extract(v.preview_json,'$.delegation.epoch')
 AND ${version('o')}=v.authority_version
 AND NOT EXISTS(SELECT 1 FROM access_collaborators WHERE operator_id=o.id)
 AND NOT EXISTS(SELECT 1 FROM json_each(s.envelope,'$.revoked.agents') WHERE value=agent.id)
 AND NOT EXISTS(SELECT 1 FROM json_each(s.envelope,'$.revoked.consents') WHERE value=json_extract(d.row,'$.consent'))
 AND ${publicContactFields})`;

export async function retireDelegations(db:D1Database){
 await db.prepare(`UPDATE workflow_versions AS v SET status='needs_reactivation'
  WHERE status='active' AND json_extract(preview_json,'$.delegation') IS NOT NULL
  AND NOT ${standingAuthority}`).run();
}

// Local Pause has no signed sequence number. Record its effect before the
// owner can resume, even if no Cron tick happens while the door is paused.
export async function withdrawPausedDelegations(db:D1Database){
 const paused='EXISTS(SELECT 1 FROM agent_door_state WHERE id=1 AND local_paused=1)';
 await db.batch([
  db.prepare(`UPDATE workflow_versions SET status='needs_reactivation'
   WHERE ${paused} AND status='active' AND json_extract(preview_json,'$.delegation') IS NOT NULL`),
  db.prepare(`UPDATE workflow_versions SET preview_json=NULL,preview_id=NULL
   WHERE ${paused} AND status='draft' AND json_extract(preview_json,'$.review.grant') IS NOT NULL`)
 ]);
}

// Stop outstanding work on pause or native takeover, before the version
// can acquire a different authority. Leave completed writes available for undo.
export function stopDelegatedRuns(db:D1Database,id:string,at:string,selection?:{only:number}|{include:number}){
 const condition=!selection?"status='active'":'only' in selection?'version=?':"(status='active' OR version=?)";
 const affected=`SELECT version FROM workflow_versions WHERE workflow_id=?
  AND json_extract(preview_json,'$.delegation') IS NOT NULL AND ${condition}`;
 const args=selection?[id,id,'only' in selection?selection.only:selection.include]:[id,id];
 return [
  db.prepare(`UPDATE workflow_approvals SET status='expired',decided_at=? WHERE status='pending'
   AND run_id IN(SELECT id FROM workflow_runs WHERE workflow_id=? AND version IN(${affected}))`).bind(at,...args),
  db.prepare(`UPDATE workflow_runs SET status='stopped',reason='Delegated activation ended',updated_at=?
   WHERE workflow_id=? AND version IN(${affected}) AND status IN('running','queued','failed','dead_letter','needs_approval')`).bind(at,...args)
 ];
}

// Keep the original manager, sponsor and approvers on native audit and timeline
// entries. A delegated edit cannot fan out into another rule's outward action.
export function delegatedWrite(db:D1Database,operationId:string){
 return {
  before:[
   db.prepare(`INSERT INTO orbit_agent_write_context(singleton,actor_json)
    VALUES(1,(SELECT json_object('preparedBy',json_extract(details_json,'$.preparedBy'),
      'approvers',json_extract(details_json,'$.approvers')) FROM audit_entries
     WHERE id=? AND action='workflow.activated' AND json_extract(details_json,'$.preparedBy') IS NOT NULL))`).bind(operationId),
   db.prepare("INSERT INTO runtime_controls(name,value) VALUES('workflow_suppressed','delegated')")
  ],
  after:[db.prepare("DELETE FROM runtime_controls WHERE name='workflow_suppressed'"),
   db.prepare('DELETE FROM orbit_agent_write_context WHERE singleton=1')]
 };
}
