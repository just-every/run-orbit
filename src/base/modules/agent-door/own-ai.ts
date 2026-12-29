import type { SqlGuard } from './audit.ts'
import type { Trust } from './types.ts'

/**
 * Whether the AI an app runs by itself must stand still. Whoever pauses or stops the agents holds it too. It is held on
 * a positive stop only: a policy that ran out or never came, the policy of another installation, and a database without
 * these tables hold nothing. (`running` in standing.ts is another question: whether an agent of the Business may act.)
 */
export interface OwnAiHeld {
  /** `here`: Pause on Agents. `business`: the signed pause of this installation's own Business. `stopped`: the link to
   * the Business ended, so no Resume can be counted on, and the owner lets the AI go on in the app. */
  by: 'here' | 'business' | 'both' | 'stopped'
  /** Names this one Stop, for `letOwnAiGoOn`. Only while `by` is `stopped`. */
  stop?: string
}
/** The Business this installation trusts, as the door's `trust` names it, or null when it is linked to none. */
export type OwnAiLink = Pick<Trust, 'issuer' | 'installationId'> | null

const GONE_ON = 'own_ai_resumed'

/** One row: `held` (by whom, or NULL), `stop` (the Stop in force, or NULL) and `gone_on` (the owner's word on it). */
async function answer(db: D1Database, link: OwnAiLink): Promise<SqlGuard> {
  const { results } = await db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name IN ('agent_door_state','bs_settings','bs_audit','agent_door_business_asks')").all<{ name: string }>()
  const has = new Set(results.map(row => row.name)), door = has.has('agent_door_state')
  // Where the Business may only ask (modules/business-access), its Stop is a pause here (local_paused=2) that the owner ends on Agents.
  const stopped = !has.has('bs_settings') ? null : `FROM bs_settings b WHERE b.singleton=1 AND b.stopped=1${has.has('agent_door_business_asks')
    ? ' AND NOT EXISTS(SELECT 1 FROM agent_door_business_asks WHERE since>0 AND stopped=1)' : ''}`
  // The owner's word covers a Stop with the pause it came with. A pause signed later has a higher number, and holds again.
  return { sql: `(SELECT stop,gone_on,CASE WHEN stop IS NOT NULL AND NOT gone_on THEN 'stopped' WHEN here AND there AND stop IS NULL THEN 'both'
      WHEN here THEN 'here' WHEN there AND stop IS NULL THEN 'business' END AS held
    FROM (SELECT here,seq IS NOT NULL AS there,${stopped ? `(SELECT b.token||':'||COALESCE(seq,'') ${stopped})` : 'NULL'} AS stop,
        ${stopped && has.has('bs_audit') ? `EXISTS(SELECT 1 FROM bs_audit a JOIN bs_settings b ON b.singleton=1 WHERE a.action='${GONE_ON}' AND a.field GLOB b.token||':'||COALESCE(seq,'*'))` : '0'} AS gone_on
      FROM (SELECT ${door ? 'EXISTS(SELECT 1 FROM agent_door_state WHERE id=1 AND local_paused<>0)' : '0'} AS here,
        ${door && link ? "(SELECT COALESCE(json_extract(envelope,'$.seq'),-1) FROM agent_door_state WHERE id=1 AND json_extract(envelope,'$.paused') IS 1 AND json_extract(envelope,'$.iss') IS ? AND json_extract(envelope,'$.sub') IS ?)" : 'NULL'} AS seq)))`,
    bindings: door && link ? [link.issuer, link.installationId] : [] }
}

/** Who holds the app's own AI now, or null while it may work. Ask before each step that calls a model or acts on its answer. */
export async function ownAiHeld(db: D1Database, link: OwnAiLink): Promise<OwnAiHeld | null> {
  const { sql, bindings } = await answer(db, link)
  const row = await db.prepare(`SELECT held,stop FROM ${sql}`).bind(...bindings).first<{ held: OwnAiHeld['by'] | null; stop: string | null }>()
  return row?.held ? { by: row.held, ...(row.held === 'stopped' ? { stop: row.stop! } : {}) } : null
}

/** The same question as an SQL expression, 1 while held and else 0, for the app's own claim or write:
 * `… AND NOT ${held.sql}`, with `held.bindings` in that place. A Pause that lands first then refuses the write. */
export async function ownAiHeldSql(db: D1Database, link: OwnAiLink): Promise<SqlGuard> {
  const { sql, bindings } = await answer(db, link)
  return { sql: `(SELECT held IS NOT NULL FROM ${sql})`, bindings }
}

/** The owner's way on after a Stop, for the Stop that `stop` names and no other. `guard` holds while that Stop does. The
 * word is a row in the history of the Business settings, which every app with a Stop already has. */
export async function goingOn(db: D1Database, link: OwnAiLink, actor: string, stop: string): Promise<{ guard: SqlGuard; write: D1PreparedStatement }> {
  const { sql, bindings } = await answer(db, link)
  const guard = { sql: `EXISTS(SELECT 1 FROM ${sql} WHERE held='stopped' AND stop=?)`, bindings: [...bindings, stop] }
  return { guard, write: db.prepare(`INSERT INTO bs_audit(actor,action,field,changed_at) SELECT ?,'${GONE_ON}',?,? WHERE ${guard.sql}`)
    .bind(actor, stop, new Date().toISOString(), ...guard.bindings) }
}

/** For an app with a button of its own. The caller has checked that `actor` is the owner. False: that Stop no longer holds the AI. */
export async function letOwnAiGoOn(db: D1Database, link: OwnAiLink, actor: string, stop: string): Promise<boolean> {
  return (await (await goingOn(db, link, actor, stop)).write.run()).meta.changes > 0
}
