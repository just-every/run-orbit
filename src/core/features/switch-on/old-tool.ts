import {sendTimes} from './send-times';

/** An old tool that keeps sending beside Orbit. `loadedTo` is how far the loaded logs reach and `neededTo` how far
 * they must reach before the company starts an email: the start of today, or the end of its last day. */
export interface OldTool {sendsUntil:string;loadedTo:string|null;neededTo:string;outOfDate:boolean}

const dayMs = 86_400_000;
/** The first moment of a day on a clock. */
function dayStart(day:string, zone:string) {
  const time = sendTimes([],zone).read(day);
  if ('problem' in time) throw new Error(time.problem);
  return time.at;
}
const dayAfter = (day:string) => new Date(Date.parse(day)+dayMs).toISOString().slice(0,10);
const dayOn = (now:Date, zone:string) => new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(now);

/** What the newest log that names a last day says. Null when no loaded log names one. How far its tool is loaded is read
 * from the logs that name a last day too or have the same columns, for one without rows the same recipient column: another
 * tool's log says nothing of it. */
export async function readOldTool(db:D1Database, now:Date):Promise<OldTool|null> {
  const row = await db.prepare(`SELECT json_extract(old.reading_json,'$.sendsUntil') AS sends_until,
      coalesce((SELECT timezone FROM workspace_settings WHERE id='workspace'),'UTC') AS zone,
      (SELECT max(log.covered_to) FROM outside_send_logs log WHERE json_extract(log.reading_json,'$.sendsUntil') IS NOT NULL
        OR (json_extract(log.reading_json,'$.rows')=0 AND json_extract(log.reading_json,'$.columns.recipient')=json_extract(old.reading_json,'$.columns.recipient')) OR json_extract(log.reading_json,'$.columns')=json_extract(old.reading_json,'$.columns')) AS loaded_to
    FROM outside_send_logs old WHERE json_extract(old.reading_json,'$.sendsUntil') IS NOT NULL ORDER BY old.loaded_at DESC,old.id DESC LIMIT 1`)
    .first<{sends_until:string;zone:string;loaded_to:string|null}>();
  if (!row) return null;
  const neededTo = [dayStart(dayOn(now,row.zone),row.zone),dayStart(dayAfter(row.sends_until),row.zone)].sort()[0]!;
  return {sendsUntil:row.sends_until,loadedTo:row.loaded_to,neededTo,outOfDate:!row.loaded_to || row.loaded_to<neededTo};
}
