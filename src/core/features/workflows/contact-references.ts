import {mailboxMatch} from '../records/erasure-identity';
import {uncertainWebhook} from './run-claims';

// Read decoded values in contact slots only. A company ID, custom field,
// action title or other free text is not a contact reference.
function definitionContacts(definition:string){
 return `SELECT ref.value AS id
  FROM json_each(${definition},'$.conditions') c,json_each(c.value,'$.value') ref
  WHERE ref.type='text' AND json_type(c.value,'$.value') IN('text','array') AND (
   (json_extract(${definition},'$.trigger.recordType')='contact' AND json_extract(c.value,'$.field')='id')
   OR (json_extract(${definition},'$.trigger.recordType')='opportunity'
    AND json_extract(c.value,'$.field') IN('primary_contact_id','contact_ids')))
  UNION ALL
  SELECT ref.value FROM json_each(${definition},'$.actions') a,json_each(a.value,'$.values.contact_ids') ref
  WHERE json_extract(a.value,'$.kind')='create_record' AND ref.type='text'
  UNION ALL
  SELECT json_extract(a.value,'$.values.primary_contact_id') FROM json_each(${definition},'$.actions') a
  WHERE json_extract(a.value,'$.kind')='create_record' AND json_type(a.value,'$.values.primary_contact_id')='text'`;
}

// A missing ID in a negative comparison can select every remaining person.
// Check the exact definition, including versions saved by older Workers.
export function missingContact(definition:string){
 return `EXISTS(SELECT 1 FROM (${definitionContacts(definition)}) ref
  WHERE ref.id<>'' AND NOT EXISTS(SELECT 1 FROM contacts WHERE id=ref.id))`;
}
export const availableContacts=`(WITH draft(body) AS (VALUES(?))
 SELECT NOT ${missingContact('draft.body')} FROM draft)`;

// Keep the version number occupied. Deleting the latest version could expose
// an older draft or let a new rule inherit old runs. No action survives, and
// even a pre-repair Worker's field validator rejects this non-field.
export const withdrawnDefinition=`json_object('trigger',json_extract(definition_json,'$.trigger'),
 'conditions',json('[{"field":"[erased]","operator":"not_empty"}]'),
 'actions',json('[]'),'withdrawn','contact_erased')`;

export function withdrawContactVersions(db:D1Database,ids:string,emails:string[]){
 return withdrawVersions(db,`EXISTS(SELECT 1 FROM (${definitionContacts('definition_json')}) WHERE id IN(SELECT value FROM json_each(?)))
   OR EXISTS(SELECT 1 FROM json_each(?) addr WHERE ${mailboxMatch('definition_json','addr.value')})`,ids,JSON.stringify(emails));
}

// On upgrade an older Worker may already have an active version, cached
// review or queued approval. Retire it without displacing a safe sibling.
export const staleVersion=missingContact('definition_json');
export function withdrawVersions(db:D1Database,where:string,...args:string[]){
 const at=new Date().toISOString();
 return [
  db.prepare(`UPDATE workflow_versions SET status='withdrawn',definition_json=${withdrawnDefinition},
   preview_id=NULL,preview_json=NULL
   WHERE ${where}`).bind(...args),
  db.prepare(`UPDATE workflow_runs SET status='stopped',reason='Workflow version withdrawn because a contact is no longer available',updated_at=?
   WHERE status IN('running','queued','needs_approval','failed','dead_letter')
    AND (workflow_id,version) IN(SELECT workflow_id,version FROM workflow_versions WHERE status='withdrawn')`).bind(at),
  db.prepare(`UPDATE workflow_approvals SET status='expired',decided_at=?
   WHERE status='pending' AND run_id IN(SELECT r.id FROM workflow_runs r JOIN workflow_versions v
    ON r.workflow_id=v.workflow_id AND r.version=v.version WHERE v.status='withdrawn')`).bind(at)
 ];
}

// The contact DELETE trigger deletes plans even on a merge. For a surviving
// trigger, keep its unique (workflow,version,event) receipt or collection
// would plan the event again against different contacts. REPLACE cascades
// the private steps and approvals, while independent writes keep their IDs.
function stopPrivateRuns(db:D1Database,where:string,params:(string|null)[],reason:string){
 return db.prepare(`INSERT OR REPLACE INTO workflow_runs
  (id,workflow_id,version,event_id,record_type,record_id,owner_id,status,reason,due_at,attempts,created_at,updated_at,plan_json,chain_json)
  SELECT id,workflow_id,version,event_id,record_type,record_id,owner_id,
   CASE WHEN status IN('completed','undone','skipped','ignored') THEN status ELSE 'stopped' END,
   ? || CASE WHEN ${uncertainWebhook('workflow_runs.id')} THEN ' Webhook outcome unknown. Check the receiving system before retrying.' ELSE '' END,
   due_at,attempts,created_at,?,'[]',chain_json
  FROM workflow_runs WHERE (${where}) AND event_id IN(SELECT id FROM workflow_events)`)
  .bind(reason,new Date().toISOString(),...params);
}

// Both an individual write and a run's array of planned actions use these
// slots. A literal title or a custom field with the same bytes is unrelated.
export function planContactSlot(plan:string){
 const path=`replace(ref.path,'"','')`;
 const association=(suffix:string)=>['createdValues','action.values','after'].map(key=>`${path} GLOB '*.${key}${suffix}'`).join(' OR ');
 return `ref.type='text' AND (
  (ref.key='recordId' AND json_extract(${plan},ref.path||'.recordType')='contact')
  OR (ref.key IN('primary_contact_id','contact_ids') AND (${association('')}))
  OR (${association('.contact_ids')}))`;
}

// The contact DELETE trigger also fires on a merge. Stop pending plans,
// but carry completed field sources forward before it drops their receipts.
// Use paths from the original JSON so only typed references move. The
// receipt's target, write ID, time and independent values never change.
export function mergeWorkflowContact(db:D1Database,retiredId:string,survivorId:string){
 return [
  stopPrivateRuns(db,'EXISTS(SELECT 1 FROM json_tree(plan_json) WHERE value=?)',
   [retiredId],'Contact merged. Review the remaining work before starting a new run.'),
  db.prepare(`UPDATE workflow_record_writes SET plan_json=(
   WITH RECURSIVE paths(n,path) AS (
    SELECT row_number() OVER (ORDER BY ref.id),ref.fullkey FROM json_tree(plan_json) ref
    WHERE ref.atom=?1 AND ${planContactSlot('plan_json')}
   ), moved(n,body) AS (
    SELECT 0,plan_json UNION ALL
    SELECT paths.n,json_set(moved.body,paths.path,?2) FROM moved JOIN paths ON paths.n=moved.n+1
   ) SELECT body FROM moved ORDER BY n DESC LIMIT 1)
   WHERE record_id<>?1 AND instr(plan_json,?1)>0`).bind(retiredId,survivorId)
 ];
}

export function eraseContactPlans(db:D1Database,survivor:string|null,ids:string,emails:string[]){
 const addresses=JSON.stringify(emails);
 const includesMailbox=(column:string)=>`EXISTS(SELECT 1 FROM json_each(?) addr WHERE ${mailboxMatch(column,'addr.value')})`;
 // Plans can be collected after a merge from a historical snapshot. Include
 // typed targets, related records, field sources and new deal associations.
 const references=(column:string)=>`EXISTS(SELECT 1 FROM json_tree(${column}) ref
  WHERE ref.atom IN(SELECT value FROM json_each(?)) AND ${planContactSlot(column)})`;
 const privatePlan=`${references('plan_json')} OR ${includesMailbox('plan_json')}`;
 // An interrupted run can have a step result without a saved outcome.
 const privateRun=`${privatePlan} OR ${references('outcome_json')}
   OR id IN(SELECT run_id FROM workflow_approvals WHERE ${privatePlan})
   OR id IN(SELECT run_id FROM workflow_steps WHERE ${references('result_json')})`;
 const args=[ids,addresses,ids,ids,addresses,ids];
 return [
  // The legacy trigger also deletes any exact scalar match for the live
  // ID. Keep its replay boundary even when the value was only a literal.
  stopPrivateRuns(db,`${privateRun} OR EXISTS(SELECT 1 FROM json_tree(plan_json) WHERE value=?)`,
   [...args,survivor],'Contact erased. Review the remaining work before starting a new run.'),
  // An erased event has no journal entry to protect against replay.
  db.prepare(`DELETE FROM workflow_runs WHERE event_id NOT IN(SELECT id FROM workflow_events) AND (${privateRun})`).bind(...args),
  db.prepare(`DELETE FROM workflow_record_writes WHERE ${privatePlan}`).bind(ids,addresses),
  db.prepare(`DELETE FROM workflow_event_snapshots WHERE ${includesMailbox('values_json')}`).bind(addresses)
 ];
}

/** Finish after native writes and cascades. Some erasure writes journal
 * fresh snapshots. Never infer a historical primary from today's deal. */
export function eraseWorkflowAssociations(db:D1Database,contacts:ReadonlySet<string>){
 const ids=JSON.stringify([...contacts]);
 return [
  db.prepare("DELETE FROM workflow_events WHERE record_type='contact' AND record_id IN(SELECT value FROM json_each(?))").bind(ids),
  db.prepare("DELETE FROM workflow_event_snapshots WHERE record_type='contact' AND record_id IN(SELECT value FROM json_each(?))").bind(ids),
  db.prepare(`WITH erased AS (SELECT value AS id FROM json_each(?))
   UPDATE workflow_event_snapshots SET values_json=json_set(values_json,
    '$.erasedAssociations.contact_ids',1,
    '$.erasedAssociations.primary_contact_id',CASE WHEN json_extract(values_json,'$.primary_contact_id') IS NULL
     OR json_extract(values_json,'$.primary_contact_id') IN(SELECT id FROM erased)
     THEN 1 ELSE coalesce(json_extract(values_json,'$.erasedAssociations.primary_contact_id'),0) END,
    '$.contact_ids',json((SELECT json_group_array(value) FROM json_each(values_json,'$.contact_ids')
     WHERE value NOT IN(SELECT id FROM erased))),
    '$.primary_contact_id',CASE WHEN json_extract(values_json,'$.primary_contact_id') NOT IN(SELECT id FROM erased)
     THEN json_extract(values_json,'$.primary_contact_id') END)
   WHERE record_type='opportunity' AND (json_extract(values_json,'$.primary_contact_id') IN(SELECT id FROM erased)
    OR EXISTS(SELECT 1 FROM json_each(values_json,'$.contact_ids') WHERE value IN(SELECT id FROM erased)))`).bind(ids),
  ...stopLostConditions(db)
 ];
}

// A collected task may name only its deal. A surviving primary can pass the
// live check, but it cannot supply evidence missing from the original trigger.
// As in matches(), a null primary with remaining contacts is incomplete
// evidence. A null primary on a genuinely empty deal remains usable.
export const lostCondition=`record_type='opportunity' AND status IN('running','queued','needs_approval','failed','dead_letter')
 AND EXISTS(SELECT 1 FROM workflow_versions v JOIN json_each(v.definition_json,'$.conditions') c
  LEFT JOIN workflow_event_snapshots s ON s.event_id=workflow_runs.event_id
   AND s.record_type='opportunity' AND s.record_id=workflow_runs.record_id
  WHERE v.workflow_id=workflow_runs.workflow_id AND v.version=workflow_runs.version
   AND json_extract(c.value,'$.field') IN('primary_contact_id','contact_ids')
   AND (json_type(s.values_json,'$.'||json_extract(c.value,'$.field')) IS NULL
    OR json_extract(s.values_json,'$.erasedAssociations.'||json_extract(c.value,'$.field'))=1
    OR (json_extract(c.value,'$.field')='primary_contact_id'
     AND json_type(s.values_json,'$.primary_contact_id')='null' AND json_array_length(s.values_json,'$.contact_ids')>0)))`;
export function stopLostConditions(db:D1Database){
 const reason='Trigger association erased. Review the remaining work.',at=new Date().toISOString();
 return [
  db.prepare(`UPDATE workflow_runs SET status='stopped',reason=?,updated_at=? WHERE ${lostCondition}`).bind(reason,at),
  db.prepare(`UPDATE workflow_approvals SET status='expired',decided_at=?
   WHERE status='pending' AND run_id IN(SELECT id FROM workflow_runs WHERE status='stopped' AND reason=? AND updated_at=?)`).bind(at,reason,at)
 ];
}
