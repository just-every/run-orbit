import { agentErasureStatements, type Tombstone } from '../../../base/modules/agent-door/index.ts';
import { redactionStatements } from '@runeditrun/rer/modules/portability/journal';
import { createId } from '../../shared/ids';
import { contactAgentArtifacts, pendingTask } from './erasure';
import { unavailableContact } from '../records/erasure-identity';

// .68 redacted the event body for each merged identity but renamed only
// the last survivor's key. The tombstone and typed key survive even when
// there is no longer a deal, workflow snapshot or merge claim to follow.
export function repairContactEventKeys(db: D1Database) {
  const start = "instr(id,':contact:')+length(':contact:')";
  const renamed = `substr(id,1,${start}-1)||'erased-'||sequence`;
  return db.prepare(`WITH refs(sequence,id) AS (
    SELECT sequence,substr(id,${start}) FROM agent_door_events
    WHERE uri='' AND json_type(event,'$.tombstone')='object' AND json_extract(event,'$.id')=id
     AND instr(id,':contact:')>1 AND substr(id,1,instr(id,':contact:')-1) NOT GLOB '*[^a-zA-Z0-9-]*'
  ) UPDATE agent_door_events SET id=${renamed},event=json_set(event,'$.id',${renamed})
   WHERE sequence IN(SELECT sequence FROM refs WHERE ${unavailableContact}
    AND id NOT GLOB '*[^a-zA-Z0-9-]*' AND id<>'erased-'||sequence)`);
}

/**
 * Statements for the contact-erasure batch that redact what the agent door recorded about the contact:
 * held calls and approvals that saved their values, call outcomes, audit and events. The subject is the
 * contact's native IDs, exact addresses and linked task and review IDs. Each matches only as a whole token (al@example.com never
 * selects sal@example.com). The replay secret is the installation's SESSION_SECRET, the same one the door
 * uses, so a retried call for an erased contact answers `subject_erased` instead of creating it again.
 */
export async function contactAgentErasureStatements(db: D1Database, secret: string | undefined, contacts: ReadonlySet<string>, emails: string[], linkedIds: string[]) {
  const tombstone: Tombstone = { erasure_id: createId(), at: new Date().toISOString() };
  // A deal-only proposal cannot identify its intended contact. Leave a
  // count in Activity, without copying a title, note or approval. A system
  // entry keeps the responsible operator on an unassigned deal unchanged.
  const query = `SELECT json_group_array(json_object('opportunityId',deal,'count',n)) AS counts FROM (
    SELECT json_extract(saved,'$.args.id') deal,count(*) n FROM agent_door_approvals
    WHERE state='pending' AND ${pendingTask} GROUP BY deal ORDER BY deal)`;
  const ids = JSON.stringify([...contacts]);
  const counts = (await db.prepare(query).bind(ids).first<string>('counts'))!;
  const withdrawn: {opportunityId: string; count: number}[] = JSON.parse(counts);
  const notices = withdrawn.flatMap(({opportunityId, count}) => {
    const entry = createId();
    const payload = {
      count, text: `Orbit withdrew ${count} pending task ${count === 1 ? 'request' : 'requests'} when a contact was erased.`,
      note: 'These requests named only this deal. Check which work still applies. For each confirmed follow-up, go to Tasks → New task and choose Contact under “Link to”.',
    };
    return [
      db.prepare(`INSERT INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,actor_id,source,payload_json)
        VALUES(?,'approval.withdrawn',?,?,'system',NULL,'records',?)`).bind(entry, tombstone.at, tombstone.at, JSON.stringify(payload)),
      db.prepare("INSERT INTO timeline_entry_records VALUES(?,'opportunity',?)").bind(entry, opportunityId),
    ];
  });
  const mailboxes = [...new Set(emails.map(email => email.trim().toLowerCase()).filter(Boolean))].map(email => ({email}));
  // Some older decisions only named the draft. The migration can identify
  // the recipient from the exact version. Erase the decision with it even
  // if the draft has since been discarded. Prefer the approval's own ID.
  const {results: requests} = await db.prepare(`SELECT DISTINCT
    CASE WHEN json_extract(a.saved,'$.result.approval.id')=a.id THEN a.id ELSE r.draft_id END AS id
    FROM orbit_draft_requests r JOIN agent_door_approvals a ON a.id=r.approval_id
    WHERE r.contact_id IN (SELECT value FROM json_each(?)) AND r.draft_id IS NOT NULL
      AND json_extract(a.saved,'$.summary.nativeTarget.id') IS NULL`).bind(ids).all<{id:string}>();
  const statements = await agentErasureStatements({
    db, map: contactAgentArtifacts, secret: secret ?? '', subject: { values: JSON.stringify([...contacts, ...linkedIds, ...requests.map(row=>row.id), ...mailboxes]) },
    tombstone, checkpoint: () => redactionStatements(db),
  });
  // Base keeps a redacted event's row id, but Orbit's own timeline trigger builds that id from the contact's id
  // (`<timeline entry>:contact:<contact id>`). Run after Base's guarded redaction; the sequence keeps ids unique and
  // the row keeps its place in the feed. A cursor that still holds the old id resolves to this row (event-cursor.ts).
  for (const id of contacts) {
    statements.push(db.prepare("UPDATE agent_door_events SET id=replace(id,?1,'erased-'||sequence),event=json_set(event,'$.id',replace(id,?1,'erased-'||sequence)) WHERE instr(id,?1)>0").bind(id));
  }
  statements.unshift(db.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'task_request_fence',NULL WHERE (${query})<>?2`).bind(ids, counts));
  return {statements, notices, withdrawn};
}
