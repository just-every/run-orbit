import {listSalesTasks} from '../../tasks/ui/api';

/** How many of the operator's own tasks are overdue, as "9" or "100+" when the first page does not hold them all, or null
 * for none. The Tasks page opens on the same person's tasks. */
export async function readOverdueTasks(){
 const {tasks,more}=await listSalesTasks(new URLSearchParams({view:'overdue',offset:'0'}));
 return tasks.length?`${tasks.length}${more?'+':''}`:null;
}
/** NOW's tasks line: the queue holds deals only, so late tasks are named here and an empty queue never reads as nothing to do. */
export function OverdueTasksLine({count}:{count:string|null}){
 return count?<p className="now-line now-line--review" data-testid="now-overdue-tasks"><span>You have {count} overdue {count==='1'?'task':'tasks'}</span><a href="/app/tasks">Open Tasks</a></p>:null;
}
