export type DateOrder = 'day-first'|'month-first';
export type SendTime = {at:string;dayOnly:boolean} | {problem:string};

const months = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const numeric = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?:,?\s+(.+))?$/;
const isoDate = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s]+(.+))?$/i;
const dayMonth = /^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([a-z]{3,9})\.?,?[\s-]+(\d{4})(?:,?\s+(?:at\s+)?(.+))?$/i;
const monthDay = /^([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})(?:,?\s+(?:at\s+)?(.+))?$/i;
const clockText = /^(\d{1,2})(?::(\d{2})(?::(\d{2})(?:[.,]\d+)?)?)?\s*(?:([ap])\.?m\.?)?\s*(z|(?:utc|gmt)?\s*[+-]\d{1,2}(?::?\d{2})?|utc|gmt)?$/i;

export const isClock = (value:string) => /\d:\d{2}|\d\s*[ap]\.?m/i.test(value) && clockText.test(value.trim());

/** Turns a wall-clock time in one zone into an instant. The zone's offset is read once an hour, not once a row. */
function wallClock(zone:string) {
  const format = new Intl.DateTimeFormat('en-US',{timeZone:zone,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const offsets = new Map<number,number>();
  const offset = (at:number) => {
    const hour = Math.floor(at/3_600_000);
    let value = offsets.get(hour);
    if (value===undefined) {
      const part = Object.fromEntries(format.formatToParts(new Date(at)).map(item=>[item.type,Number(item.value)]));
      value = Date.UTC(part.year!,part.month!-1,part.day!,part.hour!,part.minute!,part.second!)-Math.floor(at/1000)*1000;
      offsets.set(hour,value);
    }
    return value;
  };
  return (wall:number) => wall-offset(wall-offset(wall));
}

export function validZone(zone:string) {
  try { new Intl.DateTimeFormat('en-US',{timeZone:zone}); return true; } catch { return false; }
}

/** Which way round 03/04/2026 is: decided by the file's own dates, or by the person loading it, never guessed. */
function writtenOrder(values:string[]):DateOrder|'unclear'|null {
  let seen = false, dayFirst = false, monthFirst = false;
  for (const value of values) {
    const match = numeric.exec(value.trim());
    if (!match) continue;
    seen = true;
    if (Number(match[1])>12) dayFirst = true;
    if (Number(match[2])>12) monthFirst = true;
  }
  if (!seen) return null;
  return dayFirst===monthFirst ? 'unclear' : dayFirst ? 'day-first' : 'month-first';
}

/** Reads the times one export uses. A time without a zone is read on the given clock. */
export function sendTimes(values:string[], zone:string, chosen?:DateOrder) {
  const order = chosen ?? writtenOrder(values), instant = wallClock(zone);
  const unreadable:SendTime = {problem:'the time could not be read'};

  function on(year:number, month:number, day:number, clock:string|undefined):SendTime {
    const date = new Date(Date.UTC(year,month-1,day));
    if (date.getUTCMonth()!==month-1 || date.getUTCDate()!==day || year<1990 || year>2200) return unreadable;
    if (!clock?.trim()) return {at:new Date(instant(date.getTime())).toISOString(),dayOnly:true};
    const match = clockText.exec(clock.replace(/\s*\([^)]*\)\s*$/,'').trim());
    if (!match) return unreadable;
    let hour = Number(match[1]);
    const minute = Number(match[2]??0), second = Number(match[3]??0), half = match[4]?.toLowerCase();
    if (match[2]===undefined && !half) return unreadable;
    if (half) {
      if (hour<1 || hour>12) return unreadable;
      hour = hour%12+(half==='p' ? 12 : 0);
    }
    if (hour>23 || minute>59 || second>60) return unreadable;
    const wall = date.getTime()+((hour*60+minute)*60+second)*1000;
    if (!match[5]) return {at:new Date(instant(wall)).toISOString(),dayOnly:false};
    const shift = /([+-])(\d{1,2}):?(\d{2})?$/.exec(match[5]);
    const minutes = shift ? (Number(shift[2])*60+Number(shift[3]??0))*(shift[1]==='-' ? -1 : 1) : 0;
    return {at:new Date(wall-minutes*60_000).toISOString(),dayOnly:false};
  }

  function read(raw:string):SendTime {
    const value = raw.trim().replace(/^(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+/i,'');
    if (!value) return {problem:'the time is empty'};
    if (/^\d{10}(?:\.\d+)?$/.test(value)) return {at:new Date(Math.floor(Number(value)*1000)).toISOString(),dayOnly:false};
    if (/^\d{13}$/.test(value)) return {at:new Date(Number(value)).toISOString(),dayOnly:false};
    let match = isoDate.exec(value);
    if (match) return on(Number(match[1]),Number(match[2]),Number(match[3]),match[4]);
    match = numeric.exec(value);
    if (match) {
      const first = Number(match[1]), second = Number(match[2]);
      const year = Number(match[3])+(match[3]!.length===2 ? 2000 : 0);
      if (first>12 || first===second) return on(year,second,first,match[4]);
      if (second>12) return on(year,first,second,match[4]);
      if (order==='unclear' || !order) return {problem:'the date could be day-first or month-first'};
      return order==='day-first' ? on(year,second,first,match[4]) : on(year,first,second,match[4]);
    }
    match = dayMonth.exec(value);
    const written = match ? [match[1],match[2],match[3],match[4]] : (match = monthDay.exec(value)) ? [match[2],match[1],match[3],match[4]] : null;
    const month = written ? months.indexOf(written[1]!.slice(0,3).toLowerCase())+1 : 0;
    return month ? on(Number(written![2]),month,Number(written![0]),written![3]) : unreadable;
  }

  return {order,read};
}
