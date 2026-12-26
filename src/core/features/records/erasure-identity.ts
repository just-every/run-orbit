/** Scan mailbox occurrences inside SQLite rather than loading archive rows.
 * Only single boundary characters use GLOB: D1 limits full LIKE/GLOB patterns.
 */
export function identityMatch(column:string){
 const text=`(' ' || lower(COALESCE(${column},'')) || ' ')`;
 return `EXISTS (
  WITH RECURSIVE identity(value) AS (SELECT lower(?)),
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

export interface ContactErasureLinks {contacts:ReadonlySet<string>;taskIds:ReadonlySet<string>}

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
 const taskIds=new Set(await snapshot('SELECT id FROM sales_tasks WHERE contact_id=? OR opportunity_id IN(SELECT opportunity_id FROM opportunity_contacts WHERE contact_id=?)',id,id));
 for(const email of emails){
  const patterns=identityPatterns(email);
  for(const task of await snapshot(`SELECT id FROM sales_tasks WHERE ${identityMatch('title')} OR ${identityMatch('notes')}`,...patterns,...patterns))taskIds.add(task);
 }
 return {contacts:new Set([id,...retired]),taskIds,guards};
}
