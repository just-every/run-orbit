import {createId} from '../../shared/ids';

/** Count actual tasks, separately from pending creation requests and from
 * import markers that outlived their task. Guard the counts in the same
 * transaction that deletes the tasks and their history. */
export async function taskContactErasure(db:D1Database,taskIds:ReadonlySet<string>){
 const ids=JSON.stringify([...taskIds]);
 const query=`SELECT json_group_array(json_object('opportunityId',deal,'count',n)) AS counts FROM (
  SELECT opportunity_id deal,count(*) n FROM sales_tasks
  WHERE opportunity_id IS NOT NULL AND id IN(SELECT value FROM json_each(?))
  GROUP BY opportunity_id ORDER BY opportunity_id)`;
 const counts=(await db.prepare(query).bind(ids).first<string>('counts'))!;
 const removed:{opportunityId:string;count:number}[]=JSON.parse(counts);
 const at=new Date().toISOString();
 const notices=removed.flatMap(({opportunityId,count})=>{
  const entry=createId();
  const payload={count,text:`${count} ${count===1?'task was':'tasks were'} removed when a contact was erased.`,
   note:'Check which work still applies. Recreate only confirmed follow-ups in Tasks → New task and link each to the right contact.'};
  return [
   db.prepare(`INSERT INTO timeline_entries(id,kind,occurred_at,recorded_at,actor_type,actor_id,source,payload_json)
    VALUES(?,'tasks.erased',?,?,'system',NULL,'records',?)`).bind(entry,at,at,JSON.stringify(payload)),
   db.prepare("INSERT INTO timeline_entry_records VALUES(?,'opportunity',?)").bind(entry,opportunityId)
  ];
 });
 return {removed,notices,statements:[
  db.prepare(`INSERT INTO runtime_controls(name,value) SELECT 'removed_task_fence',NULL WHERE (${query})<>?`).bind(ids,counts),
  db.prepare('DELETE FROM sales_tasks WHERE id IN(SELECT value FROM json_each(?))').bind(ids)
 ]};
}
