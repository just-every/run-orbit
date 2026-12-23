import {taskInstant} from '../tasks/time';
import type {ImportInput} from './contracts';

const localTime=/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2})(?::(\d{2})(?:\.\d{1,3})?)?)?$/;
/** A spreadsheet writes the time people saw on their clock, so a time without a zone is the workspace's own. */
export function activityTime(value:string|undefined,vendor:ImportInput['vendor'],timezone:string|undefined){
 const local=vendor==='csv'?localTime.exec(value??''):null;
 return local?taskInstant(`${local[1]}T${local[2]??'00:00'}:${local[3]??'00'}`,timezone??'UTC'):value??'';
}
/** Every system spells these in its own capitals; “Highest” and “Lowest” have no step of their own here. */
export const taskDone=(status:string|undefined)=>/^completed$/i.test(status??'');
export const taskPriority=(priority:string|undefined)=>/^high(est)?$/i.test(priority??'')?'high' as const:/^low(est)?$/i.test(priority??'')?'low' as const:'normal' as const;
