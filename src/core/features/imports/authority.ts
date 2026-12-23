import type {AuthenticatedOperator} from '../identity';
import {nativePersonAdmission} from '../agent-door/people';
import {sql} from './targets';

/** An agent working for a full operator. A Business agent names the consent it came with. */
export interface ImportAgent {operatorId:string;agent:{id:string;consent?:string}}
export type ImportActor=Pick<AuthenticatedOperator,'operatorId'|'sessionId'>|ImportAgent;

const open="NOT EXISTS(SELECT 1 FROM runtime_controls WHERE name IN('restore','archive_import'))";
const fullOperator="o.status='active' AND m.workspace_id='workspace' AND m.status='active' AND m.role='legacy_operator' AND NOT EXISTS(SELECT 1 FROM access_collaborators WHERE operator_id=o.id)";

/** Read again inside every write of an import. A person needs their live session. An agent has none: the person it
 * works for must still be a full operator, and nobody may have stopped it or paused agents since the call began. */
export const importAuthority=(actor:ImportActor)=>'agent' in actor?agentAuthority(actor)
 :sql(`EXISTS(SELECT 1 FROM sessions s JOIN operators o ON o.id=s.operator_id JOIN access_memberships m ON m.operator_id=o.id WHERE s.id=? AND s.operator_id=? AND s.revoked_at IS NULL AND s.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now') AND ${fullOperator}) AND ${open}`,actor.sessionId,actor.operatorId);

function agentAuthority({operatorId,agent:{id,consent}}:ImportAgent){
 const person=sql(`EXISTS(SELECT 1 FROM operators o JOIN access_memberships m ON m.operator_id=o.id WHERE o.id=? AND ${fullOperator} AND ${nativePersonAdmission}) AND ${open}`,operatorId);
 const agent=sql(`EXISTS(SELECT 1 FROM agent_door_agents WHERE id=? AND sponsor=? AND revoked=0)
  AND NOT EXISTS(SELECT 1 FROM agent_door_installer_grants WHERE agent=? AND agent GLOB 'own:*' AND (revoked_at IS NOT NULL OR expires_at<=CAST(strftime('%s','now') AS INTEGER)*1000))
  AND NOT EXISTS(SELECT 1 FROM agent_door_state WHERE id=1 AND (local_paused=1 OR COALESCE(json_extract(envelope,'$.paused'),0)=1 OR EXISTS(SELECT 1 FROM json_each(envelope,'$.revoked.agents') WHERE value=?)))`,id,operatorId,id,id);
 // A Business agent comes with a consent, and both the consent and the link must still stand.
 const business=consent===undefined?sql('1'):sql(`EXISTS(SELECT 1 FROM bs_settings WHERE singleton=1 AND stopped=0)
  AND NOT EXISTS(SELECT 1 FROM agent_door_state WHERE id=1 AND EXISTS(SELECT 1 FROM json_each(envelope,'$.revoked.consents') WHERE value=?))`,consent);
 return sql(`${person.sql} AND ${agent.sql} AND ${business.sql}`,...person.params!,...agent.params!,...business.params!);
}
