import {taskInstant} from '../tasks/time';

/** When something in an export happened or is due, or null when the value says no moment. */
export function sourceMoment(value:string|undefined,timezone:string){
 if(!value)return null;
 try{return sourceInstant(value,timezone);}
 catch{const instant=/^\d{4}-\d{2}-\d{2}(?:$|[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$)/.test(value)?NaN:Date.parse(value);return Number.isFinite(instant)?new Date(instant).toISOString():null;}
}

/** A date in an export is the clock on the wall of the business: a date without a time is midnight in the workspace time zone, and a
 * time without an offset is that time there. A value with an offset keeps it. */
export function sourceInstant(value:string,timezone:string){
 const local=/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/.exec(value);
 if(local)return taskInstant(`${local[1]}T${local[2]??'00:00'}:${local[3]??'00'}.${(local[4]??'').padEnd(3,'0')}`,timezone);
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2})$/i.test(value))throw new Error('Use an ISO export date in the workspace time zone, or include its UTC offset.');
 return new Date(value).toISOString();
}
