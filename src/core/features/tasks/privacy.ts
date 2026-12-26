/** Delete exactly the guarded set used to withdraw import copies and agent
 * decisions. The sales_task_erase trigger removes each task's full history. */
export function taskContactErasure(db:D1Database,taskIds:ReadonlySet<string>){
 return db.prepare('DELETE FROM sales_tasks WHERE id IN(SELECT value FROM json_each(?))').bind(JSON.stringify([...taskIds]));
}
