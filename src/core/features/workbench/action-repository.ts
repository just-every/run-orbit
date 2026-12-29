import { createId } from '../../shared/ids';
import { WorkbenchError } from './repository';
import { evaluationStatements } from './evaluation-repository';

export async function completeAction(db:D1Database,id:string,actor:string,outcome:'completed'|'skipped',note:string){
  const current='SELECT opportunity_id FROM recommendations WHERE id=? AND is_current=1 AND completed_at IS NULL';
  const opportunityId=await db.prepare(current).bind(id).first<string>('opportunity_id');
  if(!opportunityId)throw new WorkbenchError(409,'Recommendation was replaced or already completed.');

  const now=new Date(),at=now.toISOString(),entry=createId(),reason=`Action ${outcome}`;
  await db.batch([
    // A second seller may have finished or replaced the action since the lookup.
    db.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'action_current',NULL WHERE NOT EXISTS(${current} AND opportunity_id=?)`).bind(id,opportunityId),
    db.prepare('INSERT INTO action_completions(recommendation_id,completed_at) VALUES(?,?)').bind(id,at),
    db.prepare('UPDATE recommendations SET is_current=0,completed_at=?,completion_outcome=?,completion_note=?,updated_at=? WHERE id=? AND is_current=1').bind(at,outcome,note,at,id),
    ...evaluationStatements(db,opportunityId,actor,reason,now),
    db.prepare("INSERT INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,actor_id,source,payload_json) VALUES(?,'action.completed',?,?,'operator',?,'recommendations',?)")
      .bind(entry,at,at,actor,JSON.stringify({recommendationId:id,outcome,note})),
    db.prepare("INSERT INTO timeline_entry_records(timeline_entry_id,record_type,record_id) VALUES(?,'opportunity',?)").bind(entry,opportunityId),
    db.prepare(`UPDATE opportunities SET queue_state=CASE WHEN EXISTS(SELECT 1 FROM recommendations WHERE opportunity_id=? AND is_current=1) THEN 'now' ELSE 'none' END,
      queue_reason=?,next_due_at=NULL WHERE id=? AND lifecycle='open'`).bind(opportunityId,reason,opportunityId),
  ]);
}
