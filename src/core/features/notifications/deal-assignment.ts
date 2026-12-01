import {createId} from '../../shared/ids';

export function dealAssignmentEventPrefix(dealId:string,actor:string,requestId:string){
 return `deal-assignment:${dealId}:by:${actor}:${requestId}:from:`;
}

/** Run after writing the deal, in the same batch. A removed recipient invalidates the assignment. */
export function dealAssignmentStatements(db:D1Database,dealId:string,owner:string,previous:string|null,actor:string,now:string,requestId?:string){
 const noticeId=createId(),eventKey=dealAssignmentEventPrefix(dealId,actor,requestId??noticeId)+(previous??'-')+':';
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

/** The notice can be held by a different operator. Keep its receipt and remove the attributed message. */
export function redactDealAssignmentNotices(db:D1Database,operatorId:string){
 return db.prepare(`UPDATE notifications SET message='Assignment details removed after operator erasure.'
  WHERE kind='record.assigned' AND event_key GLOB 'deal-assignment:*'
   AND (instr(event_key,':by:'||?||':')>0 OR instr(event_key,':from:'||?||':')>0)`).bind(operatorId,operatorId);
}
