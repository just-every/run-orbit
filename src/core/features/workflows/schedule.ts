import {clearGuards,guard,refused,version} from '../identity/store';
import {tables} from '../records/shared';
import {pageSize,recordPage} from './candidates';
import type {Definition,Event,Version} from './contracts';
import {activeFence,authorityFence,matches} from './repository';

const pagesPerPass=8;
// Leave room for native planning, approvals and dispatch in this invocation.
// The elected hourly allowance is checked independently at write time.
const actionsPerPass=6;

// Keep only a position on the version, alongside (independent of) its review.
// The cursor is disposable on erasure, restore and reactivation. The durable
// day/version/record event identity, not the cursor, prevents repeat effects.
export async function scheduledEvents(db:D1Database,v:Version,d:Definition,at:string,start:string|null){
 const kind=d.trigger.recordType;
 const prefix=`schedule:${v.workflow_id}:${v.version}:${at.slice(0,10)}:`;
 const selected:{id:string;updated:string}[]=[];
 const limit=Math.max(1,Math.floor(actionsPerPass/d.actions.length));
 let after=start??'';
 scan:for(let page=0;page<pagesPerPass;page++){
  const rows=await recordPage(db,d,at,after,prefix);
  for(const row of rows){
   after=row.id;
   if(!matches(row,d,at))continue;
   selected.push({id:row.id,updated:row.updated_at});
   if(selected.length===limit)break scan;
  }
  if(rows.length<pageSize){after='';break;}
 }
 if(selected.length||after!==(start??'')){
  try{
   await db.batch([
    authorityFence(db,v.activated_by!,v.authority_version!),activeFence(db,v),
    guard(db,{sql:`EXISTS(SELECT 1 FROM workflow_versions WHERE workflow_id=? AND version=?
     AND activated_at=? AND json_extract(preview_json,'$.scheduleAfter') IS ?)`,
     args:[v.workflow_id,v.version,v.activated_at,start]}),
    ...(after?[guard(db,{sql:`EXISTS(SELECT 1 FROM ${tables[kind]} WHERE id=?)`,args:[after]})]:[]),
    // Capture only qualifying, unchanged records. The existing insert trigger
    // journals their values and relationships in this same transaction.
    db.prepare(`INSERT OR IGNORE INTO workflow_events(id,kind,record_type,record_id,occurred_at,evidence)
     SELECT ?||r.id,'schedule',?,r.id,?,'Scheduled stale check'
     FROM json_each(?) item JOIN ${tables[kind]} r ON r.id=json_extract(item.value,'$.id')
     WHERE r.updated_at=json_extract(item.value,'$.updated')`).bind(prefix,kind,at,JSON.stringify(selected)),
    db.prepare(`UPDATE workflow_versions SET preview_json=json_set(COALESCE(preview_json,'{}'),'$.scheduleAfter',?)
     WHERE workflow_id=? AND version=?`).bind(after||null,v.workflow_id,v.version),
    clearGuards(db)
   ]);
  }catch(error){
   if(!refused(error))throw error;
   // Another pass may have advanced or paused the version. Only a genuine
   // loss of activating authority calls for reactivation.
   await db.prepare(`UPDATE workflow_versions SET status='needs_reactivation'
    WHERE workflow_id=? AND version=? AND status='active' AND NOT EXISTS(
     SELECT 1 FROM operators o WHERE o.id=activated_by AND o.setup_owner=1 AND o.status='active' AND ${version('o')}=authority_version)`)
    .bind(v.workflow_id,v.version).run();
   return [];
  }
 }
 // Recover an interrupted collection from today's journal. Another schedule
 // on the same record type, or a past day's check, is never this rule's event.
 return (await db.prepare(`SELECT e.* FROM workflow_events e WHERE e.id>=? AND e.id<?
  AND e.id=?||e.record_id AND e.kind='schedule' AND e.record_type=? AND e.occurred_at>=?
  AND NOT EXISTS(SELECT 1 FROM workflow_runs r WHERE r.workflow_id=? AND r.version=? AND r.event_id=e.id)
  ORDER BY e.occurred_at,e.id LIMIT ?`)
  .bind(prefix,prefix+'\uffff',prefix,kind,v.activated_at,v.workflow_id,v.version,limit).all<Event>()).results;
}
