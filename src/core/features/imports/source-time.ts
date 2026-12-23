import {quoted} from '../../shared/quoted';
import {taskInstant} from '../tasks/time';

/** A date in numbers alone with the year last, also behind a weekday or a time. */
export const numericDate=/(?:^|\s)(\d{1,2})[-/.](\d{1,2})[-/.](?:\d{4}|\d{2})(?!\d)/;
/** 03/04/2024 is 3 April in London and 4 March in New York. The file does not say which, so Orbit does not choose. */
export function unclearDate(value:string){
 const [,first,second]=numericDate.exec(value)??/^\s*(\d{1,2})\s(\d{1,2})\s\d{2,4}\b/.exec(value)??[];
 return !!first&&first!==second&&Number(first)<=12&&Number(second)<=12;
}
const unclear=(value:string)=>`The date ${quoted(value)} does not say which number is the day and which is the month. Write it as YYYY-MM-DD.`;

/** When something in an export happened or is due, or null when the value says no moment. A date that reads two ways is refused. */
export function sourceMoment(value:string|undefined,timezone:string){
 if(!value)return null;
 if(unclearDate(value))throw new Error(unclear(value));
 try{return sourceInstant(value,timezone);}
 catch{
  const read=/^\d{4}-\d{2}-\d{2}(?:$|[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$)/.test(value)?NaN:Date.parse(value);
  if(!Number.isFinite(read))return null;
  // A written date such as 5 Dec 2024 9:00 AM names no zone, so its clock is the workspace's too.
  if(/\d:\d{2}.*(?:Z|[+-]\d{2}:?\d{2})\s*$|\b(?:GMT|UTC|[ECMP][SD]T)\b/i.test(value))return new Date(read).toISOString();
  const two=(part:number)=>String(part).padStart(2,'0'),clock=new Date(read);
  return sourceInstant(`${clock.getFullYear()}-${two(clock.getMonth()+1)}-${two(clock.getDate())}T${two(clock.getHours())}:${two(clock.getMinutes())}:${two(clock.getSeconds())}`,timezone);
 }
}

/** A date in an export is the clock on the wall of the business: a date without a time is midnight in the workspace time zone, and a
 * time without an offset is that time there. A value with an offset keeps it. */
export function sourceInstant(value:string,timezone:string){
 const local=/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/.exec(value);
 if(local)return taskInstant(`${local[1]}T${local[2]??'00:00'}:${local[3]??'00'}.${(local[4]??'').padEnd(3,'0')}`,timezone);
 if(unclearDate(value))throw new Error(unclear(value));
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2})$/i.test(value))throw new Error('Use an ISO export date in the workspace time zone, or include its UTC offset.');
 return new Date(value).toISOString();
}
