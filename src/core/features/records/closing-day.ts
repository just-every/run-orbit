import {taskInstant,taskLocalInput} from '../tasks/time';
import {RecordError} from './shared';

export class ClosingDayError extends RecordError {
  constructor(readonly reason:'invalid'|'in_future',message:string){super(400,message);}
}

/** When a deal closed: now, or midday of the earlier day somebody names, on the company's own calendar. The weekly report counts it there. */
export async function closingTime(db:D1Database, day:unknown, now=new Date()):Promise<string> {
  if(day===undefined)return now.toISOString();
  const timezone=(await db.prepare("SELECT timezone FROM workspace_settings WHERE id='workspace'").first<string>('timezone'))!,today=taskLocalInput(now.toISOString(),timezone).slice(0,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(day)))throw new ClosingDayError('invalid','Give the day it closed as a day, such as 2026-01-31.');
  if(String(day)>today)throw new ClosingDayError('in_future',`A deal cannot close after today, ${today}. Nothing changed.`);
  if(day===today)return now.toISOString();
  try {return taskInstant(`${day}T12:00`,timezone);}
  catch {throw new ClosingDayError('invalid','That is not a day in the calendar. Nothing changed.');}
}
