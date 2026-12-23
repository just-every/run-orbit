import {taskInstant} from '../tasks/time';

/** 03/04/2024 is 3 April in London and 4 March in New York. The file does not say which, so Orbit does not choose. */
const readsTwoWays=/^\s*\d{1,2}[/.\-\s]\d{1,2}[/.\-\s]\d{2,4}\b/;
export function refuseUnclearDate(value:string,label:string){
 if(readsTwoWays.test(value))throw new Error(`${label} “${value}” does not say which number is the day and which is the month. Write it as YYYY-MM-DD.`);
}

/** A date without a time is midnight on the workspace clock, as in the deal editor. */
export function sheetInstant(value:string,timezone:string,label:string){
 refuseUnclearDate(value,label);
 if(/^\d{4}-\d{2}-\d{2}$/.test(value))return taskInstant(`${value}T00:00`,timezone);
 const local=/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2})?)$/.exec(value);
 if(local)return taskInstant(`${local[1]}T${local[2]}`,timezone);
 const read=new Date(value);
 if(!Number.isFinite(read.getTime()))throw new Error(`${label} is invalid.`);
 if(/\d:\d/.test(value))return read.toISOString();
 const two=(part:number)=>String(part).padStart(2,'0');
 return taskInstant(`${read.getFullYear()}-${two(read.getMonth()+1)}-${two(read.getDate())}T00:00`,timezone);
}
