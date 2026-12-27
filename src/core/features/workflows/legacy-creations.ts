// A .68 merge could delete both the original run and its write receipt.
// The workflow Activity entry committed in that same batch is independent
// evidence. A replacement has the same write ID but a different run ID.
// Stop that replay, including later steps of uncertain outcome. Neither a
// subsequent event nor an interrupted original run matches this predicate.
export function stopRepeatedCreations(db:D1Database,runId?:string){
 const reason='An earlier run already created a deal for this event. Check Activity before completing any remaining work.';
 const at=new Date().toISOString();
 const stop=db.prepare(`UPDATE workflow_runs SET status='stopped',reason=?,updated_at=? WHERE id IN(
  SELECT r.id FROM timeline_entries t JOIN workflow_runs r
   ON r.workflow_id=json_extract(t.payload_json,'$.workflowId')
    AND r.version=json_extract(t.payload_json,'$.version')
    AND r.event_id=json_extract(t.payload_json,'$.eventId')
  WHERE t.source='workflow' AND t.kind='workflow.record_changed'
   AND json_extract(t.payload_json,'$.field')='create_record'
   AND json_extract(t.payload_json,'$.undoOf') IS NULL
   AND json_extract(t.payload_json,'$.runId')<>r.id
   AND r.status IN('queued','running','needs_approval','failed','dead_letter')
   ${runId?'AND r.id=?':''}
   AND NOT EXISTS(SELECT 1 FROM workflow_record_writes WHERE id=json_extract(t.payload_json,'$.writeId'))
   AND EXISTS(SELECT 1 FROM json_each(r.plan_json) action,json_each(action.value,'$.writes') w
    WHERE json_extract(w.value,'$.field')='create_record'
     AND json_extract(w.value,'$.id')=json_extract(t.payload_json,'$.writeId'))
 )`).bind(reason,at,...(runId?[runId]:[]));
 // A newly collected run cannot have an approval yet.
 return runId?[stop]:[stop,db.prepare(`UPDATE workflow_approvals SET status='expired',decided_at=?
  WHERE status='pending' AND run_id IN(SELECT id FROM workflow_runs WHERE status='stopped' AND reason=? AND updated_at=?)`)
  .bind(at,reason,at)];
}
