import {createId} from '../../shared/ids';

export function dealAssignmentEventKey(dealId:string,actor:string,requestId:string){
 return `deal-assignment:${dealId}:${actor}:${requestId}`;
}

/** Run after writing the deal, in the same batch. A removed recipient invalidates the assignment. */
export function dealAssignmentStatements(db:D1Database,dealId:string,owner:string,previous:string|null,actor:string,now:string,requestId?:string){
 const noticeId=createId(),eventKey=dealAssignmentEventKey(dealId,actor,requestId??noticeId);
 const guard=`deal_assignment_${noticeId}`;
 const eligible="SELECT id FROM operators WHERE id=? AND status='active' AND NOT EXISTS(SELECT 1 FROM access_collaborators WHERE operator_id=operators.id)";
 const statements=[
  db.prepare(`INSERT INTO runtime_controls(name,value) VALUES(?,(${eligible}))`).bind(guard,owner),
  db.prepare('DELETE FROM runtime_controls WHERE name=?').bind(guard)
 ];
 if(owner!==actor)statements.push(db.prepare(`INSERT INTO notifications(id,operator_id,opportunity_id,event_key,kind,message,created_at)
  SELECT ?,deal.owner_id,deal.id,?,'record.assigned',
   'Deal: '||deal.title||'. Previous owner: '||COALESCE(previous.display_name,'Unassigned')||'. Assigned by '||assigner.display_name||'.',?
  FROM opportunities deal JOIN operators assigner ON assigner.id=?
  LEFT JOIN operators previous ON previous.id=? WHERE deal.id=?`)
  .bind(noticeId,eventKey,now,actor,previous,dealId));
 return statements;
}
