/** Scan mailbox occurrences inside SQLite rather than loading archive rows.
 * Only single boundary characters use GLOB: D1 limits full LIKE/GLOB patterns.
 */
export function identityMatch(column:string){return mailboxMatch(column,'?');}
export function mailboxMatch(column:string,address:string){
 const text=`(' ' || lower(COALESCE(${column},'')) || ' ')`;
 return `EXISTS (
  WITH RECURSIVE identity(value) AS (SELECT lower(${address})),
  occurrences(rest,pos) AS (
   SELECT ${text},instr(${text},value) FROM identity
   UNION ALL
   SELECT substr(rest,pos+1),instr(substr(rest,pos+1),value)
   FROM occurrences,identity WHERE pos>0
  )
  SELECT 1 FROM occurrences,identity WHERE pos>0
   AND substr(rest,pos-1,1) NOT GLOB '[a-z0-9.!#$%&''*+/=?^_\`{|}~@-]'
   AND (substr(rest,pos+length(value),1) NOT GLOB '[a-z0-9_@.-]'
    OR (substr(rest,pos+length(value),1)='.' AND substr(rest,pos+length(value)+1,1) NOT GLOB '[a-z0-9_@.-]'))
 )`;
}
export function identityPatterns(identity:string){return [identity];}

export interface ContactErasureLinks {
 contacts:ReadonlySet<string>;
 deals:ReadonlySet<string>;
 taskIds:ReadonlySet<string>;
 dealTaskIds:ReadonlySet<string>;
 tasksWithContacts:ReadonlySet<string>;
}

/** Read the merge history and the tasks taskContactErasure will remove before
 * the native cascades run. Fail the batch if those links change meanwhile. */
export async function contactErasureLinks(db:D1Database,id:string,emails:string[]){
 const guards:D1PreparedStatement[]=[];
 async function snapshot(select:string,...args:string[]):Promise<string[]>{
  const query=`SELECT json_group_array(id) AS ids FROM (${select} ORDER BY id)`;
  const ids=(await db.prepare(query).bind(...args).first<string>('ids'))!;
  guards.push(db.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'contact_link_fence',NULL WHERE (${query})<>?`).bind(...args,ids));
  return JSON.parse(ids);
 }
 const retired=await snapshot("SELECT retired_id AS id FROM record_merge_claims WHERE record_type='contact' AND survivor_id=?",id);
 // Imported tasks keep only their primary record on sales_tasks. Follow
 // explicit people on the timeline even when the primary deal is different.
 const contacts=new Set([id,...retired]);
 const deals=new Set(await snapshot('SELECT opportunity_id AS id FROM opportunity_contacts WHERE contact_id=?',id));
 const people=`SELECT DISTINCT t.task_id AS id FROM sales_task_timeline t JOIN timeline_entry_records r ON r.timeline_entry_id=t.entry_id
  WHERE r.record_type='contact'`;
 const taskIds=new Set(await snapshot(`SELECT id FROM sales_tasks WHERE contact_id=? UNION
  ${people} AND r.record_id IN(SELECT value FROM json_each(?))`,id,JSON.stringify([...contacts])));
 const dealTaskIds=new Set(await snapshot('SELECT id FROM sales_tasks WHERE opportunity_id IN(SELECT value FROM json_each(?))',JSON.stringify([...deals])));
 const tasksWithContacts=new Set(await snapshot(`${people} AND t.task_id IN(SELECT value FROM json_each(?))`,JSON.stringify([...dealTaskIds])));
 for(const email of emails){
  const patterns=identityPatterns(email);
  for(const task of await snapshot(`SELECT id FROM sales_tasks WHERE ${identityMatch('title')} OR ${identityMatch('notes')}`,...patterns,...patterns))taskIds.add(task);
 }
 return {contacts,deals,taskIds,dealTaskIds,tasksWithContacts,guards};
}

// Workflow deal creation writes both a native record entry and a workflow
// entry. Their association lists predate any merges. Keep the creation and
// other contacts unless this contact was also a source of the values.
export function eraseTimelineContacts(db:D1Database,contacts:ReadonlySet<string>){
 const ids=JSON.stringify([...contacts]);
 const erased='WITH erased AS (SELECT value AS id FROM json_each(?))';
 const includes=(path:string)=>`EXISTS(SELECT 1 FROM json_each(payload_json,'${path}') WHERE value IN(SELECT id FROM erased))`;
 const remaining=(path:string)=>`json((SELECT json_group_array(value) FROM json_each(payload_json,'${path}') WHERE value NOT IN(SELECT id FROM erased)))`;
 const primary="json_extract(payload_json,'$.current.primary_contact_id')";
 return [
  db.prepare(`${erased} DELETE FROM timeline_entries WHERE source='workflow'
   AND EXISTS(SELECT 1 FROM json_each(payload_json,'$.relatedRecords') r
    WHERE json_extract(r.value,'$.recordType')='contact' AND json_extract(r.value,'$.recordId') IN(SELECT id FROM erased))`).bind(ids),
  db.prepare(`${erased} UPDATE timeline_entries SET payload_json=json_set(payload_json,
    '$.contactIds',${remaining('$.contactIds')},
    '$.current.contact_ids',${remaining('$.current.contact_ids')},
    '$.current.primary_contact_id',CASE WHEN ${primary} NOT IN(SELECT id FROM erased) THEN ${primary} END)
   WHERE kind='workflow.record_changed' AND json_extract(payload_json,'$.field')='create_record'
    AND (${includes('$.contactIds')} OR ${includes('$.current.contact_ids')} OR ${primary} IN(SELECT id FROM erased))`).bind(ids),
  db.prepare(`${erased} UPDATE timeline_entries SET payload_json=json_set(payload_json,'$.contactIds',${remaining('$.contactIds')})
   WHERE kind='record.created' AND source='records' AND ${includes('$.contactIds')}`).bind(ids),
  db.prepare(`${erased} DELETE FROM timeline_entries WHERE json_extract(payload_json,'$.contactId') IN(SELECT id FROM erased)
   OR ${includes('$.contactIds')}`).bind(ids)
 ];
}

export const lastErasure=`(SELECT id FROM audit_entries WHERE entity_type='contact' AND entity_id='erased'
 AND action='record.deleted' ORDER BY rowid DESC LIMIT 1)`;
// A still-live merge is not an erasure. Its original identities remain
// attributable via record_merge_claims until the survivor is erased.
export const unavailableContact=`id IS NOT NULL AND id<>'' AND NOT EXISTS(SELECT 1 FROM contacts c WHERE c.id=refs.id)
 AND NOT EXISTS(SELECT 1 FROM record_merge_claims m JOIN contacts c ON c.id=m.survivor_id
  WHERE m.record_type='contact' AND m.retired_id=refs.id)`;
