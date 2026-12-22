import {check} from '../access/errors';
import {shiftTaskDay,taskDayWindow,taskLocalInput} from '../tasks/time';

export const maxWeeks = 53;
export const defaultWeeks = 8;

export interface Week {
  /** The Monday, on the workspace calendar. */
  start:string;
  end:string;
  from:string;
  to:string;
}

export const localDay = (instant:number, timezone:string) => taskLocalInput(new Date(instant).toISOString(),timezone).slice(0,10);

export function weekStart(day:string) {
  const weekday = new Date(day+'T12:00:00.000Z').getUTCDay();
  return shiftTaskDay(day,-((weekday+6)%7));
}

/** Whole Monday-to-Sunday weeks on the workspace clock, ending no later than this week. */
export function reportWeeks(timezone:string, now:number, from?:string, through?:string) {
  const current = weekStart(localDay(now,timezone));
  const last = through ? weekStart(through) : current;
  const first = from ? weekStart(from) : shiftTaskDay(last,-7*(defaultWeeks-1));
  check(last<=current,'Choose weeks up to the current one.');
  check(first<=last,'The first week must not be after the last.');
  const weeks:Week[] = [];
  for (let start = first; start<=last; start = shiftTaskDay(start,7)) {
    check(weeks.length<maxWeeks,`Choose at most ${maxWeeks} weeks.`);
    const end = shiftTaskDay(start,6);
    weeks.push({start,end,from:taskDayWindow(start,timezone)[0],to:taskDayWindow(end,timezone)[1]});
  }
  return weeks;
}
