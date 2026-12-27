import {tables} from '../records/shared';
import type {Definition,Event} from './contracts';
import {activityMatches,liveFields,matches} from './repository';

export const pageSize=160;
export type Candidate={id:string;updated_at:string;name?:string;title?:string};

// Use the same strict JS comparisons for live records, retained snapshots and
// dispatch (including custom booleans, nulls and numbers). Advance on raw rows.
export async function recordPage(db:D1Database,d:Definition,at:string,after:string,schedulePrefix?:string){
 const args:string[]=[after];
 let where='r.id>?';
 if(d.trigger.kind==='schedule'){
  where+=' AND r.updated_at<=?';
  args.push(new Date(Date.parse(at)-(d.trigger.staleDays??14)*86400000).toISOString());
 }
 if(schedulePrefix){
  where+=' AND NOT EXISTS(SELECT 1 FROM workflow_events WHERE id=?||r.id)';
  args.push(schedulePrefix);
 }
 return (await db.prepare(`SELECT ${liveFields(d.trigger.recordType)} FROM ${tables[d.trigger.recordType]} r WHERE ${where} ORDER BY r.id LIMIT ${pageSize}`)
  .bind(...args).all<Candidate>()).results;
}

type JournalRow=Event&{position:number;values_json:string|null;activity:string|null};

// The journal has a rowid index, but no chronological index. Walk it once,
// then order only the matches for display. Equal times cannot split a tie.
// Load the root snapshot and visibility evidence in the same read as the event.
export async function historyPage(db:D1Database,d:Definition,actor:string,from:string,through:string,after:number){
 const kind=d.trigger.recordType;
 return (await db.prepare(`SELECT e.rowid AS position,e.*,s.values_json,t.kind AS activity
  FROM workflow_events e NOT INDEXED
  JOIN ${tables[kind]} r ON r.id=e.record_id
  LEFT JOIN workflow_event_snapshots s ON s.event_id=e.id AND s.record_type=e.record_type AND s.record_id=e.record_id
  LEFT JOIN timeline_entries t ON e.kind='activity_logged' AND t.id=substr(e.id,1,instr(e.id,':')-1)
    AND NOT EXISTS(SELECT 1 FROM entry_privacy p WHERE p.source='entry' AND p.entry_id=t.id AND p.author_id<>?)
  WHERE e.rowid>? AND e.kind=? AND e.record_type=? AND e.occurred_at BETWEEN ? AND ?
  ORDER BY e.rowid LIMIT ${pageSize}`).bind(actor,after,d.trigger.kind,kind,from,through).all<JournalRow>()).results;
}

export function historicalCandidate(e:JournalRow,d:Definition){
 if(e.kind==='activity_logged'&&!activityMatches(e.activity,d))return;
 if(!e.values_json)return null;
 const row=JSON.parse(e.values_json) as Candidate;
 if(matches(row,d,e.occurred_at))return row;
}
