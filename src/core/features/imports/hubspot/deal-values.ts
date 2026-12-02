import {taskInstant} from '../../tasks/time';

/** A reviewed export must fit Orbit's integral cents without rounding. */
export function hubSpotCents(value:string|undefined){
 const match=/^(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2})0*)?$/.exec(value??'');
 if(!match)throw new Error('Export a non-negative Amount that Orbit can store exactly in cents.');
 const cents=Number(match[1].replaceAll(',','')+(match[2]??'').padEnd(2,'0'));
 if(!Number.isSafeInteger(cents)||cents>100000000000)throw new Error('Deal amount exceeds the Orbit value limit.');
 return cents;
}

export function hubSpotInstant(value:string,timezone:string){
 const local=/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/.exec(value);
 if(local)return taskInstant(`${local[1]}T${local[2]??'00:00'}:${local[3]??'00'}.${(local[4]??'').padEnd(3,'0')}`,timezone);
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2})$/i.test(value))throw new Error('Use an ISO export date in the workspace time zone, or include its UTC offset.');
 return new Date(value).toISOString();
}
