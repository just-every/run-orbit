import { auditInsert, newAudit, type AuditRow, type SqlGuard } from './audit.ts'
import { isOwnKeyAgent, KEY_STOPPED } from './own-keys.ts'
import type { Agent, Person, Runtime } from './types.ts'

/** The history row of something an owner did themselves. `guard` keeps a press that changes nothing out of the history, so it
 * belongs in the batch of the change, before it. */
async function ownerRow(rt: Runtime, person: Person, tool: string, agent: Agent, change: Partial<Pick<AuditRow, 'resource' | 'classes'>>, guard: SqlGuard) {
  const row = newAudit(rt, { person, agent, source: 'local', scopes: [] }, tool, 'mcp', null)
  return auditInsert(rt, { ...row, ...change, decision: 'owner', outcome: 'done' }, undefined, guard)
}

export const pauseRecord = (rt: Runtime, person: Person, paused: boolean) =>
  ownerRow(rt, person, paused ? 'agent-door.agents.paused' : 'agent-door.agents.resumed', { id: '', name: '' }, {},
    { sql: 'coalesce((SELECT local_paused FROM agent_door_state WHERE id=1),0)<>?', bindings: [paused ? 1 : 0] })

export const ownAiRecord = (rt: Runtime, person: Person, guard: SqlGuard) =>
  ownerRow(rt, person, 'agent-door.own-ai.resumed', { id: '', name: '' }, {}, guard)

/** `granted`: this app has the table that holds agents which may never have called. */
export async function stopRecord(rt: Runtime, person: Person, id: string, granted: boolean) {
  const own = isOwnKeyAgent(id)
  // After replacement the id in own:<id> still identifies the agent's first key.
  const known = `SELECT name FROM agent_door_agents WHERE id=?1${granted ? ' UNION ALL SELECT agent_name FROM agent_door_installer_grants WHERE agent=?1' : ''}`
  const source = own && granted
    ? `SELECT agent_name AS name,id AS key FROM agent_door_installer_grants WHERE agent=?1 ORDER BY revoked_at IS NULL DESC,rowid DESC LIMIT 1`
    : `${known} LIMIT 1`
  const target = await rt.options.db.prepare(source).bind(id).first<{ name: string; key?: string }>()
  const name = target?.name ?? ''
  return ownerRow(rt, person, own ? KEY_STOPPED : 'agent-door.agent.stopped', { id, name },
    { resource: own && target?.key ? { kind: 'agent-key', id: target.key } : { kind: 'agent', id }, classes: [{ class: 'access', facts: { measure: 1, direction: 'narrows' } }] },
    { sql: `NOT EXISTS(SELECT 1 FROM agent_door_agents WHERE id=? AND revoked=1) AND (EXISTS(SELECT 1 FROM agent_door_agents WHERE id=?)${granted ? ' OR EXISTS(SELECT 1 FROM agent_door_installer_grants WHERE agent=?)' : ''})`,
      bindings: granted ? [id, id, id] : [id, id] })
}
