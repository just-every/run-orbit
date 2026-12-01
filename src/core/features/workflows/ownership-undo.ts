import {ownershipFence} from '../ownership/authority';
import type {OwnershipBatch,OwnershipItem} from '../ownership/types';
import {undoOwnershipStatements} from '../ownership/writes';
import type {Run} from './contracts';

export async function workflowAssignmentUndoStatements(db:D1Database,run:Run,actor:string,at:string){
 // Older completed steps saved an array, while an interrupted step saves
 // the reviewed batch ID before applying it. Only applied items are writes.
 const assignments=(await db.prepare(`SELECT b.*,i.* FROM workflow_steps s
  JOIN ownership_batches b ON b.id=COALESCE(json_extract(s.result_json,'$.batchId'),json_extract(s.result_json,'$[0].batchId'))
  JOIN ownership_batch_items i ON i.batch_id=b.id
  WHERE s.run_id=? AND b.actor_id=? AND b.record_type=? AND i.record_id=? AND b.item_count=1
  AND b.state IN('applied','undone','held') AND i.applied=1 ORDER BY s.ordinal DESC`)
  .bind(run.id,run.owner_id,run.record_type,run.record_id).all<OwnershipBatch&OwnershipItem>()).results;
 if(!assignments.length)return [];

 return [...ownershipFence(db,actor),...assignments.flatMap(assignment=>{
  const receipt=db.prepare(`WITH receipt AS (
   SELECT json_object('kind','assign_owner','recordType',b.record_type,'recordId',i.record_id,
    'undone',json(CASE i.undone WHEN 1 THEN 'true' ELSE 'false' END),
    'skipped',json(CASE i.undone WHEN 1 THEN 'false' ELSE 'true' END),
    'previousOwnerId',i.previous_owner_id,'reason',CASE
     WHEN i.undone=1 THEN NULL
     WHEN b.state='held' THEN 'Restored ownership history requires a fresh review.'
     ELSE i.failure END,'changedBy',h.actor_id,'changedAt',h.occurred_at) AS result
   FROM ownership_batches b JOIN ownership_batch_items i ON i.batch_id=b.id
   LEFT JOIN record_ownership_history original ON original.batch_id=b.id AND original.record_type=b.record_type
    AND original.record_id=i.record_id AND original.action='assigned' AND original.revision=i.applied_revision
   LEFT JOIN record_ownership_history h ON h.id=(
    SELECT id FROM record_ownership_history WHERE record_type=b.record_type AND record_id=i.record_id
     AND (occurred_at>original.occurred_at OR (occurred_at=original.occurred_at AND revision>original.revision))
    ORDER BY occurred_at DESC,revision DESC,id DESC LIMIT 1)
    AND i.undone=0 AND (b.state='held' OR i.failure IN('Owner changed since assignment','Record changed during import','Record changed since assignment'))
   WHERE b.id=? AND i.record_id=? AND b.state IN('applied','undone','held') AND i.applied=1
  )
  UPDATE workflow_runs SET outcome_json=json_insert(outcome_json,'$[#]',json((SELECT result FROM receipt)))
  WHERE id=? AND EXISTS(SELECT 1 FROM receipt)`).bind(assignment.id,assignment.record_id,run.id);
  return assignment.state==='applied'
   ?undoOwnershipStatements(db,assignment,[assignment],actor,{at,ownerOnly:true,beforeFinish:receipt})
   :[receipt];
 })];
}
