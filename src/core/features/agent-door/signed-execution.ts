import type {ToolContext} from '../../../base/modules/agent-door/index.ts';

// Resolve the admitted decision in the same D1 snapshot as the native operation.
// Approved reads can be collected under their original, completed execution.
export function signedExecution(ctx:ToolContext,tool:string,collecting:boolean) {
  return {sql:`
    SELECT u.classes,json_extract(d.row,'$.consent') AS consent FROM agent_door_state s JOIN agent_door_audit d ON d.agent=?
    JOIN agent_door_usage u ON u.decision_id=d.id
    JOIN agent_door_agents agent ON agent.id=d.agent AND agent.sponsor=? AND agent.revoked=0
    JOIN bs_settings b ON b.singleton=1 AND b.stopped=0 AND length(b.owner_id)>0
    JOIN operators sponsor ON sponsor.id=agent.sponsor
    WHERE s.id=1 AND s.local_paused=0 AND json_extract(s.envelope,'$.paused')=0
     AND (sponsor.setup_owner=1 OR EXISTS(SELECT 1 FROM bs_team member
      WHERE member.operator_id=sponsor.id AND member.state='active' AND member.business_id IS NOT NULL))
     AND json_extract(s.envelope,'$.exp')>unixepoch('now')
     AND json_extract(s.envelope,'$.revision')=json_extract(d.row,'$.revision')
     AND json_extract(d.row,'$.operation_id')=? AND json_extract(d.row,'$.tool')=?
     AND json_extract(d.row,'$.outcome') IN ('running'${collecting?", 'done'":''}) AND json_extract(d.row,'$.tombstone') IS NULL
     AND NOT EXISTS(SELECT 1 FROM json_each(s.envelope,'$.revoked.agents') WHERE value=agent.id)
     AND NOT EXISTS(SELECT 1 FROM json_each(s.envelope,'$.revoked.consents') WHERE value=?)`,bindings:[ctx.agent.id,ctx.person.id,ctx.operationId,tool,ctx.consent!]};
}
